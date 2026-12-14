// 海岸線產生器（開發用）：把太圓滑的島邊變成不規則的形狀，網址加 ?verify 會一起載入。
// rough(d, { seed, pins }) → 新的 path 字串，有凸出的岬角也有凹進去的海灣（地圖色塊超出海岸的部分由畫面裁掉）；
// 牆、窄橋、障礙物靠近海岸的地方不動，不然改形狀之後可能多出繞過去的路。
const G = window.graybox;

const rng = seed => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); };
export const ellipsePath = ([cx, cy, rx, ry]) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
export const rectPath = ([x, y, w, h]) => `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
const shapePath = s => s.path ?? (s.ellipse ? ellipsePath(s.ellipse) : rectPath(s.rect));

// 會擋路的東西（牆、窄橋、障礙物、吊橋）的輪廓點：海岸靠近它們時不動
export function pinsOf(I = G.I) {
  const ds = [...(I.walls ?? []).map(w => w.d), ...(I.walkways ?? []).map(w => w.d), ...(I.blocks ?? []).map(shapePath),
    ...[...(I.bridges ?? []), ...(I.gates ?? []).map(g => g.rect)].map(rectPath)];
  return [...ds.flatMap(d => G.sample(d, 4)), ...(I.markers ?? []).map(m => m.at)]; // 標記也算，免得掉進海裡
}

export function rough(d, { seed = 1, pins = [], amp, inward, step = 7, near = 10, far = 55 } = {}) {
  const raw = G.sample(d, 1);
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const per = cum.at(-1), n = Math.max(24, Math.round(per / step)), P = [];
  for (let i = 0, j = 0; i < n; i++) { const L = per * i / n; while (cum[j + 1] < L) j++; P.push(raw[j]); }
  let area = 0;
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const A = amp ?? Math.min(40, Math.max(8, per * 0.016)), IN = inward ?? A * 0.7, r = rng(seed), TAU = Math.PI * 2;
  const wave = ks => { const h = ks.map(k => [k, (0.4 + 0.6 * r()) / k ** 0.6, r() * TAU]); return t => h.reduce((s, [k, a, ph]) => s + a * Math.sin(k * TAU * t + ph), 0); };
  const big = wave([2, 3, 4, 5, 6, 7]), small = wave([9, 11, 13, 16, 19, 23, 27]);
  const bumps = [[1.4, r()], [1.1, r()], [-1.3, r()], [-1, r()]].map(([h, c]) => [h, c, 0.025 + 0.03 * r()]);
  const f = P.map((_, i) => { const t = i / n; return [big(t), small(t)]; });
  const mb = Math.max(...f.map(v => Math.abs(v[0]))), ms = Math.max(...f.map(v => Math.abs(v[1])));
  const out = P.map((p, i) => {
    const t = i / n;
    let v = f[i][0] / mb + 0.4 * f[i][1] / ms;
    for (const [h, c, w] of bumps) { const dt = Math.min(Math.abs(t - c), 1 - Math.abs(t - c)); v += h * Math.exp(-((dt / w) ** 2)); }
    let disp = v * A;
    if (disp < 0) disp = -IN * Math.tanh(-disp / IN);
    let dmin = Infinity;
    for (const q of pins) { const dd = Math.hypot(q[0] - p[0], q[1] - p[1]); if (dd < dmin) dmin = dd; }
    const s = Math.min(1, Math.max(0, (dmin - near) / (far - near))), wgt = s * s * (3 - 2 * s);
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    let nx = b[1] - a[1], ny = a[0] - b[0]; // 外法線（依繞行方向翻正）
    if (area < 0) { nx = -nx; ny = -ny; }
    const l = Math.hypot(nx, ny) || 1;
    return [p[0] + nx / l * disp * wgt, p[1] + ny / l * disp * wgt];
  });
  return 'M' + out.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join(' L') + ' Z';
}

// 疊一張 SVG 在畫面上看新舊海岸：紅＝舊，黑＝新，藍＝固定點
export function preview(pairs, pins = []) {
  document.getElementById('roughPreview')?.remove();
  const box = document.createElement('div');
  box.id = 'roughPreview';
  box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#2f7fb8';
  box.innerHTML = `<svg viewBox="0 0 900 1120" style="width:100%;height:100%">${pairs.map(([o, nw]) =>
    `<path d="${nw}" fill="#e7cf95" stroke="#333" stroke-width="2"/><path d="${o}" fill="none" stroke="red" stroke-width="1.5" stroke-dasharray="4 3"/>`).join('')}
    ${pins.filter((_, i) => i % 3 === 0).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5" fill="#0af"/>`).join('')}</svg>`;
  document.body.append(box);
  box.onclick = () => box.remove();
}

// 同一條路徑試好幾個 seed，排成一排看哪個最自然（點一下關掉）
export function pick(ds, seeds = [1, 2, 3, 4], opt = {}) {
  document.getElementById('roughPreview')?.remove();
  const box = document.createElement('div');
  box.id = 'roughPreview';
  box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#2f7fb8;display:flex';
  box.innerHTML = seeds.map(sd => `<svg viewBox="0 0 900 1120" style="flex:1;height:100%"><text x="20" y="60" font-size="60" fill="#fff">${sd}</text>${
    ds.map((d, i) => `<path d="${rough(d, { ...opt, seed: sd * 10 + i })}" fill="#e7cf95" stroke="#333" stroke-width="3"/>`).join('')}</svg>`).join('');
  document.body.append(box);
  box.onclick = () => box.remove();
}

// 讀寫專案檔（寫入要開著 scratchpad 的 savesrv.py）
export const load = f => fetch('/' + f + '?t=' + Date.now()).then(r => r.text());
export async function save(file, content) {
  const t = await (await fetch('http://127.0.0.1:8081/', { method: 'POST', body: JSON.stringify({ file, content }) })).text();
  if (t !== 'ok') throw new Error(t);
  return t;
}
export const swapAll = (s, a, b) => { if (!s.includes(a)) throw new Error('找不到：' + a.slice(0, 50)); return s.split(a).join(b); };
// 地圖：把 start 到 end 之間的地面色塊包進裁切，只畫在陸地上
export function clipWrap(s, start, end, ds) {
  const clip = `<clipPath id="land">${ds.map(d => `<path d="${d}"/>`).join('')}</clipPath>`;
  s = s.includes('<defs>') ? s.replace('<defs>', '<defs>' + clip) : s.replace(/(<svg[^>]*>)/, `$1\n  <defs>${clip}</defs>`);
  if (s.split(start).length !== 2 || s.split(end).length !== 2) throw new Error('裁切的頭尾要剛好出現一次');
  return s.replace(start, '<g clip-path="url(#land)">\n  ' + start).replace(end, '</g>\n  ' + end);
}

window.rough = rough; window.pinsOf = pinsOf; window.roughPreview = preview; window.ellipsePath = ellipsePath; window.rectPath = rectPath;

// 一次改好一座島：灰盒與地圖的主島輪廓換成不規則的，more(g, s, clipDs) 可以再改其他形狀，最後把地圖色塊包進裁切
export async function applyIsle(name, seed, clipA, clipB, more, opt = {}) {
  const old = G.I.outline, nw = rough(old, { ...opt, seed, pins: pinsOf() });
  const gf = 'graybox/' + name + '.html', mf = 'docs/地圖/' + name + '.html';
  let g = swapAll(await load(gf), old, nw), s = await load(mf);
  if (s.includes(old)) s = swapAll(s, old, nw); // 有些地圖用橢圓畫，交給 more 處理
  const clipDs = [nw];
  if (more) [g, s] = await more(g, s, clipDs, nw);
  if (clipA) s = clipWrap(s, clipA, clipB, clipDs);
  await save(gf, g); await save(mf, s);
  return 'saved ' + name;
}

// 左右對稱：留下 x ≤ axis 的那一半，再鏡射出右半（天衡島）
export function mirrorHalf(d, axis = 450) {
  const pts = [...d.matchAll(/(-?\d+) (-?\d+)/g)].map(m => [+m[1], +m[2]]), n = pts.length;
  const start = pts.findIndex((p, i) => p[0] <= axis && pts[(i - 1 + n) % n][0] > axis);
  const left = [];
  for (let i = 0; i < n && pts[(start + i) % n][0] <= axis; i++) left.push(pts[(start + i) % n]);
  left[0] = [axis, left[0][1]]; left[left.length - 1] = [axis, left.at(-1)[1]];
  const all = [...left, ...left.slice(1, -1).reverse().map(([x, y]) => [2 * axis - x, y])];
  return 'M' + all.map(([x, y]) => `${x} ${y}`).join(' L') + ' Z';
}
// 整條路徑左右翻（對語島：西島是東島的鏡像）
export const mirrorAll = (d, axis = 450) => d.replace(/(-?\d+) (-?\d+)/g, (_, x, y) => `${2 * axis - x} ${y}`);
