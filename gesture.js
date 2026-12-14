// 手勢辨識：Protractor 演算法（$1 Unistroke Recognizer 的快速版）
// 與大小、位置、旋轉、筆順方向無關；每次辨識只是幾百次乘法，手機上不到 1ms。
// 新增法術：在 SHAPES 加一筆關鍵點即可，正反筆順會自動產生。
const N = 32;

function resample(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const step = total / (N - 1), out = [pts[0]];
  let acc = 0, prev = pts[0];
  for (let i = 1; i < pts.length; i++) {
    const cur = pts[i];
    let d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    while (d > 0 && acc + d >= step) {
      const k = (step - acc) / d;
      prev = { x: prev.x + k * (cur.x - prev.x), y: prev.y + k * (cur.y - prev.y) };
      out.push(prev);
      d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      acc = 0;
    }
    acc += d;
    prev = cur;
  }
  while (out.length < N) out.push(pts[pts.length - 1]);
  return out.slice(0, N);
}

// 尖角數：筆畫方向在短距離內轉超過 60° 的地方（圓 0 個，三角形 2~3 個，Z 2 個）
// 只比輪廓的話，角畫得圓一點的三角形會很像圓，所以另外數尖角來區分
function corners(p) {
  let n = 0, inCorner = false;
  for (let i = 3; i < p.length - 3; i++) {
    const a = Math.atan2(p[i].y - p[i - 3].y, p[i].x - p[i - 3].x);
    const b = Math.atan2(p[i + 3].y - p[i].y, p[i + 3].x - p[i].x);
    let d = Math.abs(b - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    const c = d > 1.05;
    if (c && !inCorner) n++;
    inCorner = c;
  }
  return n;
}

// 重新取樣 → 移到重心 → 長度正規化成單位向量，順便數尖角
function features(pts) {
  const p = resample(pts);
  const cx = p.reduce((s, q) => s + q.x, 0) / N, cy = p.reduce((s, q) => s + q.y, 0) / N;
  const v = p.flatMap(q => [q.x - cx, q.y - cy]);
  const mag = Math.hypot(...v) || 1;
  return { v: v.map(n => n / mag), c: corners(p) };
}

// 在所有旋轉角度中取最佳對齊時的餘弦相似度（0~1）
function similarity(v1, v2) {
  let a = 0, b = 0;
  for (let i = 0; i < v1.length; i += 2) {
    a += v1[i] * v2[i] + v1[i + 1] * v2[i + 1];
    b += v1[i] * v2[i + 1] - v1[i + 1] * v2[i];
  }
  return Math.hypot(a, b);
}

const circle = Array.from({ length: 25 }, (_, i) => [Math.cos(i / 24 * Math.PI * 2), Math.sin(i / 24 * Math.PI * 2)]);
// 每個法術可以有多個模板（同一個符號的不同畫法）
export const SHAPES = {
  fire: [ // △ 三角形：標準、瘦長、扁平、直角
    [[0, 1], [0.5, 0], [1, 1], [0, 1]],
    [[0.2, 1], [0.5, 0], [0.8, 1], [0.2, 1]],
    [[0, 0.7], [0.5, 0.2], [1, 0.7], [0, 0.7]],
    [[0, 1], [0, 0], [1, 1], [0, 1]],
  ],
  thunder: [[[0, 0], [1, 0], [0, 1], [1, 1]]], // Z 字
  shield: [circle],                            // ○ 圓
};

// 把一組關鍵點做成模板，正反筆順都收
const toTemplates = (name, list) => list.flatMap(pts => {
  const p = pts.map(([x, y]) => ({ x, y }));
  return [{ name, ...features(p) }, { name, ...features([...p].reverse()) }];
});
// 和一組模板比，取最高分；尖角數差 1 個不扣分（起筆在邊中間會多一個角），差越多扣越多
const bestScore = (f, ts) => Math.max(...ts.map(t => similarity(f.v, t.v) - 0.06 * Math.max(0, Math.abs(f.c - t.c) - 1)));
// 有多細：0＝一直線，1＝圓
function thinness(v) {
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < v.length; i += 2) { a += v[i] ** 2; b += v[i] * v[i + 1]; c += v[i + 1] ** 2; }
  const m = (a + c) / 2, d = Math.hypot((a - c) / 2, b);
  return Math.sqrt(Math.max(0, (m - d) / (m + d))); // 斜的直線算出來可能是 -0.0000001，開根號會變 NaN
}
// 幾乎是一直線的筆畫：單獨不算任何法術，但可能是兩筆畫符號的第一筆
export const isLine = pts => pts.length >= 5 && thinness(features(pts).v) < 0.1;

// shapes 的格式同 SHAPES；回傳的辨識函式：pts [{x, y}] → { name, score, ranking }
// score 越接近 1 越像；ranking 是每個法術的最高分，由高到低（給測試頁看第二、三名）
export function makeRecognizer(shapes) {
  const templates = Object.entries(shapes).flatMap(([name, list]) => toTemplates(name, list));
  return pts => {
    if (pts.length < 5) return null;
    const f = features(pts), best = {};
    // 幾乎是一直線的筆畫（隨手一劃）不算任何法術：拉長的符號（藤蔓、鋸齒）會和直線很像
    if (thinness(f.v) < 0.1) return { name: null, score: 0, ranking: [] };
    for (const t of templates) {
      const s = similarity(f.v, t.v) - 0.06 * Math.max(0, Math.abs(f.c - t.c) - 1);
      if (!(s <= best[t.name])) best[t.name] = s;
    }
    const ranking = Object.entries(best).map(([name, score]) => ({ name, score })).sort((a, b) => b.score - a.score);
    return { ...ranking[0], ranking };
  };
}

export const recognize = makeRecognizer(SHAPES);

// ---------- 兩筆畫：✕ 極星封印（seal）、⚕ 執蛇（serpent：斜杖＋蛇） ----------
// 兩個符號的第一筆都是一條直線，第二筆才分出來：直線交叉＝✕，沿著杖纏繞的波浪＝執蛇。
// 每一筆先和自己的模板比形狀，再檢查兩筆的關係（交叉、角度、纏了幾圈），每差一項扣 0.15 分。
const LINE = toTemplates('line', [[[0, 0], [1, 0]]]);
const SNAKE = toTemplates('snake', [1, 1.5, 2, 2.5, 3].flatMap(w => [0.1, 0.18, 0.28].flatMap(amp => [0, Math.PI / 2].map(ph =>
  Array.from({ length: 41 }, (_, i) => [i / 40, amp * Math.sin(2 * Math.PI * w * i / 40 + ph)])))));
const chord = p => ({ a: p[0], b: p[p.length - 1], dx: p[p.length - 1].x - p[0].x, dy: p[p.length - 1].y - p[0].y });
const pathLen = p => p.reduce((s, q, i) => i ? s + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0, 0);
const angleBetween = (c1, c2) => { // 兩條線的夾角，0～90°
  const t = Math.abs(Math.atan2(c1.dx * c2.dy - c1.dy * c2.dx, c1.dx * c2.dx + c1.dy * c2.dy));
  return Math.min(t, Math.PI - t) * 180 / Math.PI;
};
// p 的每個點相對於直線 c：沿線的位置 u（0～1 是線段上）和偏到哪一邊 side
const onLine = (p, c) => { const L2 = c.dx ** 2 + c.dy ** 2 || 1; return p.map(q => ({ u: ((q.x - c.a.x) * c.dx + (q.y - c.a.y) * c.dy) / L2, side: (q.x - c.a.x) * c.dy - (q.y - c.a.y) * c.dx })); };
function crossings(p, c) { // p 穿過線段 c 幾次
  let n = 0, prev = 0;
  for (const { u, side } of onLine(p, c)) {
    if (u < -0.1 || u > 1.1 || side === 0) continue;
    const sg = Math.sign(side);
    if (prev && sg !== prev) n++;
    prev = sg;
  }
  return n;
}

export function recognize2(s1, s2) {
  if (s1.length < 5 || s2.length < 5) return null;
  const f1 = features(s1), f2 = features(s2), c1 = chord(s1), c2 = chord(s2);
  const wiggle = p => { p = resample(p); return pathLen(p) / (Math.hypot(chord(p).dx, chord(p).dy) || 1); }; // 彎來彎去的程度：直線是 1（先重新取樣，手抖的小鋸齒不算）
  // ✕：兩筆都是直線、互相交叉、夾角夠大
  const line1 = bestScore(f1, LINE), line2 = bestScore(f2, LINE), ang = angleBetween(c1, c2);
  const den = c1.dx * c2.dy - c1.dy * c2.dx || 1e-9; // 兩條線交在哪：t、u 是交點在第一、二筆上的位置（0～1）
  const t = ((c2.a.x - c1.a.x) * c2.dy - (c2.a.y - c1.a.y) * c2.dx) / den, u = ((c2.a.x - c1.a.x) * c1.dy - (c2.a.y - c1.a.y) * c1.dx) / den;
  const seal = Math.min(line1, line2) - 0.15 * [
    t > 0.15 && t < 0.85 && u > 0.15 && u < 0.85, // 交叉在兩條線的中間段（V 字、T 字不算）
    ang >= 30,
    wiggle(s1) < 1.12 && wiggle(s2) < 1.12,
  ].filter(ok => !ok).length
    - 0.08 * (90 - ang) / 60 - 0.1 * (Math.abs(t - 0.5) + Math.abs(u - 0.5)); // 完美：接近直角、交在正中間
  // 執蛇：比較直的那一筆是杖，另一筆是蛇；蛇要大致順著杖、在杖上纏 2 次以上、長度蓋住大半根杖
  const [staff, snake, fStaff, fSnake] = line1 >= line2 ? [s1, s2, f1, f2] : [s2, s1, f2, f1];
  const cs = chord(staff), us = onLine(snake, cs).map(q => q.u);
  const serpent = Math.min(bestScore(fStaff, LINE), bestScore(fSnake, SNAKE)) - 0.15 * [
    angleBetween(cs, chord(snake)) <= 35,
    crossings(snake, cs) >= 2,
    Math.min(1, Math.max(...us)) - Math.max(0, Math.min(...us)) >= 0.5,
    wiggle(snake) >= 1.12 && wiggle(staff) < 1.12,
  ].filter(ok => !ok).length;
  const ranking = [{ name: 'seal', score: seal }, { name: 'serpent', score: serpent }].sort((a, b) => b.score - a.score);
  return { ...ranking[0], ranking };
}
