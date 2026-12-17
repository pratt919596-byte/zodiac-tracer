// 灰盒地形：島的資料有 terrain 才用。地面照區域起伏、地表混色，撒樹、石頭、草、花、熔岩噴口，熔岩會發光、飄火星。
// 尺寸以「放大 3 倍的角色」為準（主角約 4.2 公尺），所以草約 1.2 公尺、樹約 12 公尺。
import * as THREE from '../lib/three.module.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';
import { foliage, foliageMats } from './foliage.js';
import { wobD, wobR } from './wobble.js';
const fancy = new URLSearchParams(location.search).get('look') !== 'old';   // 精緻版的草、花、樹叢、松樹（2026-12-11 起預設；?look=old 看舊版）

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function makeNoise(seed) { // 值雜訊，傳回 0～1
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = (x - xi) ** 2 * (3 - 2 * (x - xi)), v = (y - yi) ** 2 * (3 - 2 * (y - yi));
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y, oct = 3) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oct; i++) { s += a * n(x * f, y * f); t += a; a *= 0.5; f *= 2; } return s / t; };
}

// ---------- 小物件的形狀（頂點色烘進去，一種物件一個 InstancedMesh） ----------
function paint(geo, hex) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  geo.deleteAttribute('uv');
  return geo;
}
function lumpy(geo, rnd, k) { // 把多面體的頂點推亂一點，看起來像石頭、樹叢
  const p = geo.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 1 + (rnd() - 0.5) * k);
    const s = seen.get(key); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  return geo;
}
function shapes(rnd) {
  const m = parts => { const g = mergeGeometries(parts); g.computeVertexNormals(); return g; };
  const grass = m([0, 1, 2, 3, 4].map(i => paint(new THREE.ConeGeometry(0.09, 1 + rnd() * 0.5, 3)
    .translate(0, 0.6, 0).rotateZ((rnd() - 0.5) * 0.6).rotateX((rnd() - 0.5) * 0.6).translate((rnd() - 0.5) * 0.6, 0, (rnd() - 0.5) * 0.6), 0xffffff)));
  const flower = m([
    paint(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 4).translate(0, 0.45, 0), 0x4f7f32),
    ...[0, 1, 2].map(i => paint(new THREE.IcosahedronGeometry(0.2, 0).translate(Math.cos(i * 2.1) * 0.22, 0.95, Math.sin(i * 2.1) * 0.22), [0xff8a3d, 0xffc53d, 0xff5a3d][i])),
  ]);
  const rock = m([paint(lumpy(new THREE.IcosahedronGeometry(1, 0), rnd, 0.5).translate(0, 0.35, 0), 0xffffff)]);
  const bush = m([paint(lumpy(new THREE.IcosahedronGeometry(1, 1), rnd, 0.35).scale(1.3, 0.85, 1.3).translate(0, 0.6, 0), 0xffffff)]);
  const pine = m([
    paint(new THREE.CylinderGeometry(0.35, 0.55, 3.5, 6).translate(0, 1.75, 0), 0x6b4a2f),
    paint(new THREE.ConeGeometry(3.4, 4.6, 7).translate(0, 4.8, 0), 0x3f7a35),
    paint(new THREE.ConeGeometry(2.7, 4, 7).translate(0, 7.3, 0), 0x4a8a3c),
    paint(new THREE.ConeGeometry(1.9, 3.4, 7).translate(0, 9.6, 0), 0x56994a),
  ]);
  const burnt = m([ // 炭木林：燒黑的枯樹，頂上剩一點暗綠
    paint(new THREE.CylinderGeometry(0.35, 0.75, 10, 6).translate(0, 5, 0), 0x2b2320),
    paint(new THREE.CylinderGeometry(0.12, 0.25, 4, 5).translate(0, 2, 0).rotateZ(0.9).translate(0.3, 6, 0), 0x2b2320),
    paint(new THREE.CylinderGeometry(0.1, 0.22, 3.4, 5).translate(0, 1.7, 0).rotateZ(-1).rotateY(2).translate(-0.2, 7.4, 0.2), 0x2b2320),
    paint(lumpy(new THREE.IcosahedronGeometry(1.6, 0), rnd, 0.4).translate(1.6, 8.4, 0), 0x4b5a32),
    paint(lumpy(new THREE.IcosahedronGeometry(1.9, 0), rnd, 0.4).translate(-0.3, 10.4, 0), 0x55663a),
  ]);
  const vent = m([0, 1, 2, 3, 4, 5].map(i => paint(lumpy(new THREE.IcosahedronGeometry(0.7, 0), rnd, 0.5)
    .translate(Math.cos(i * 1.05) * 1.3, 0.2, Math.sin(i * 1.05) * 1.3), 0x3a2622)));
  const ventGlow = new THREE.CircleGeometry(1.15, 10).rotateX(-Math.PI / 2).translate(0, 0.18, 0);
  return { grass, flower, rock, bush, pine, burnt, vent, ventGlow };
}

// 線段的格子索引：只查附近幾格的線段，超過 cell 就回傳 cell（地形只需要知道「近不近」）
function segIndex(lines, cell = 40) {
  const map = new Map(), key = (cx, cy) => (cx + 50) * 4096 + cy + 50;
  for (const { pts, half = 0 } of lines) for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    for (let cx = Math.floor(Math.min(ax, bx) / cell); cx <= Math.floor(Math.max(ax, bx) / cell); cx++)
      for (let cy = Math.floor(Math.min(ay, by) / cell); cy <= Math.floor(Math.max(ay, by) / cell); cy++) {
        const k = key(cx, cy); if (!map.has(k)) map.set(k, []); map.get(k).push([ax, ay, bx - ax, by - ay, half]);
      }
  }
  return (x, y) => {
    let best = cell; const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [ax, ay, dx, dy, half] of map.get(key(cx + i, cy + j)) ?? []) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy) - half);
    }
    return best;
  };
}

// 把形狀先畫在一張圖上（1 格＝地圖 1 像素），之後查「在不在裡面」只要讀一個像素
function mask(draw) {
  const W = 1000, H = 1240, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.translate(50, 50); draw(g);
  const d = g.getImageData(0, 0, W, H).data;
  return (x, y) => { const X = Math.round(x) + 50, Y = Math.round(y) + 50; return X >= 0 && Y >= 0 && X < W && Y < H && d[(Y * W + X) * 4 + 3] > 127; };
}
const shape = (g, o) => {
  if (o.ellipse) { const [cx, cy, rx, ry] = o.ellipse; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 7); g.fill(); }
  else if (o.rect) g.fillRect(...o.rect);
  else g.fill(new Path2D(o.path));
};

// 熔岩流動（2026-12-16）：岩殼和發亮的裂縫用不同速度移動（graybox.js 的 lavaLook 各給一份貼圖）。河往下游流；池子（userData.pool）慢慢打轉
function lavaFlow(m, t) {
  if (m.userData.pool) { m.map.offset.set(0.12 * Math.sin(t * 0.07), 0.12 * Math.cos(t * 0.06)); m.emissiveMap.offset.set(0.2 * Math.sin(t * 0.05 + 1), 0.2 * Math.cos(t * 0.08)); return; }
  m.map.offset.set(0.03 * Math.sin(t * 0.2), -t * 0.06); m.emissiveMap.offset.set(0.02 * Math.sin(t * 0.3), -t * 0.1);
}

export function makeTerrain(I, k) {
  const { S, wx, wz, mx, my, outline, roads, walls, inPoly, sample, scene } = k;
  const onLand = mask(g => {
    g.fill(new Path2D(I.outline)); (I.lands ?? []).forEach(l => shape(g, l));
    if (!I.seaColor) for (const w of I.walkways ?? []) { g.lineWidth = w.width; g.strokeStyle = '#000'; g.stroke(new Path2D(w.d)); }
  });
  // 雲海的島（2026-12-17）：雲橋太窄，2.5 公尺的地形格子畫出來是鋸齒岩壁，所以不算進地形；走在上面的高度固定 0（跟以前一樣）
  const onWalk = I.seaColor ? mask(g => { for (const w of I.walkways ?? []) { g.lineWidth = w.width + 4; g.strokeStyle = '#000'; g.stroke(new Path2D(w.d)); } }) : () => false;
  const inBlock = mask(g => I.blocks.forEach(b => shape(g, b)));
  const T = I.terrain, noise = makeNoise(T.seed ?? 3);
  let seed = 11; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const roadHalf = (I.roadWidth ?? 11) / 2;
  const zones = [...(I.lands ?? []).filter(l => l.color !== undefined), ...I.zones].map(z => ({ ...z, poly: z.path && sample(z.path) }));   // 有顏色的 lands（天衡島的雲上庭）也當一區上色
  const markers = I.markers.map(m => ({ x: m.at[0], y: m.at[1], r: (m.r ?? 5) + 6 }))   // 標記、店門口、模型（烽火台、小道具）附近壓平、不長草和樹叢
    .concat((I.rooms ?? []).map(r => ({ x: r.door[0], y: r.door[1], r: 12 })), (I.props ?? []).map(p => ({ x: p.at[0], y: p.at[1], r: 10 })));

  function zoneW(z, x, y) { // 0～1，邊緣柔和
    if (z.ellipse) { const [cx, cy, rx, ry] = z.ellipse; return smooth(1.1, 0.85, z.wobble !== undefined ? wobD(z.ellipse, z.wobble, x, y) : Math.hypot((x - cx) / rx, (y - cy) / ry)); }   // wobble：邊界不規則（wobble.js）
    if (z.rect) { const [rx, ry, w, h] = z.rect; return smooth(8, -4, Math.max(rx - x, x - rx - w, ry - y, y - ry - h)); }
    return inPoly(x, y, z.poly) ? 1 : 0;
  }
  const roadD = segIndex(roads.map(pts => ({ pts }))), coastD = segIndex([{ pts: outline }]), lavaD = segIndex(walls.map(w => ({ pts: w.pts, half: w.width / 2 })));

  // 高度（地圖像素座標 → 公尺）：大範圍緩坡＋各區域的小丘；道路、標記、建築附近壓平，熔岩河挖成一道淺溝，海岸往下斜
  function exactHeight(px, py) {
    const coast = coastD(px, py) * S;
    if (!onLand(px, py)) return I.seaColor ? -0.25 - Math.min(coast, 6) * 1.5 : -0.25 - Math.min(coast, 20) * 0.25;   // 雲海的島（seaColor）：一出岸就是陡的岩壁（2026-12-17）   // 2026-12-13：從岸邊（-0.25）連續往下斜。以前一出岸就掉到 -2.5，水面跟著 2.5 公尺的網格切成鋸齒
    let amp = T.hill ?? 2;
    for (const z of zones) if (z.hill !== undefined) amp += (z.hill - amp) * zoneW(z, px, py);
    const roll = noise(px * S / 150, py * S / 150, 2) * (T.roll ?? 3);
    let detail = Math.max(0, noise(px * S / 32 + 17, py * S / 32 - 5, 3) - 0.3) * amp * 2.2;
    const road = roadD(px, py), lava = lavaD(px, py);
    let flat = smooth(roadHalf + 4, roadHalf + 30, road) * smooth(4, 24, lava);
    for (const m of markers) flat *= smooth(m.r, m.r + 14, Math.hypot(px - m.x, py - m.y));
    if (inBlock(px, py)) flat = 0;
    let h = roll + detail * flat - (1 - smooth(0, 5, lava)) * 0.8;
    for (const z of zones) if (z.dip !== undefined) h += (z.dip - h) * zoneW(z, px, py);   // dip：窪地，裡面壓平到這個高度（公尺），邊緣是斜坡（橫甲湖的湖底，2026-12-14）
    return -0.25 + (h + 0.25) * smooth(0, 10, coast);
  }

  // ---------- 地面網格 ----------
  const step = 2.5, x0 = -40, x1 = 940, y0 = -40, y1 = 1160;   // 地圖像素範圍
  const nx = Math.ceil((x1 - x0) * S / step), ny = Math.ceil((y1 - y0) * S / step);
  const geo = new THREE.PlaneGeometry((x1 - x0) * S, (y1 - y0) * S, nx, ny).rotateX(-Math.PI / 2)
    .translate(wx((x0 + x1) / 2), 0, wz((y0 + y1) / 2));
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color(), t = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const px = mx(pos.getX(i)), py = my(pos.getZ(i)), h = exactHeight(px, py);
    pos.setY(i, h);
    c.set(T.ground ?? 0x9cc46a);
    for (const z of zones) { const w = zoneW(z, px, py); if (w > 0) c.lerp(t.set(z.color), w); }
    if (!onLand(px, py)) c.set(T.seabed ?? 0xb89f6a);
    else c.lerp(t.set(T.sand ?? 0xe7cf95), 1 - smooth(4, 11, coastD(px, py) * S));
    c.multiplyScalar(0.86 + 0.26 * noise(px * S / 7, py * S / 7, 2)).offsetHSL(0, 0, Math.max(-0.08, Math.min(0.08, (h - 2) * 0.012)));
    c.toArray(cols, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  // 拿掉的三角形（2026-12-17）：坑（I.pits，海羯島採石場）裡面開洞；雲海的島，比岩壁底還深的整片不要（雲海在 -30 公尺，不然被蓋住）
  const inPit = (px, py) => (I.pits ?? []).some(([x, y, w, h]) => px > x && px < x + w && py > y && py < y + h);
  const keep = [], ix = geo.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, d] = [ix[i], ix[i + 1], ix[i + 2]], cx = (pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3, cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3;
    if (inPit(mx(cx), my(cz)) || (I.seaColor && Math.max(pos.getY(a), pos.getY(b), pos.getY(d)) < -9)) continue;
    keep.push(a, b, d);
  }
  geo.setIndex(keep);
  geo.computeVertexNormals();
  // 物件和角色的高度直接從網格內插，跟看到的地面一致、也快
  const X0 = wx(x0), Z0 = wz(y0), DX = (x1 - x0) * S / nx, DZ = (y1 - y0) * S / ny, H = pos.array;
  function heightAt(px, py) {
    if (onWalk(px, py) && !onLand(px, py)) return 0;
    const fx = Math.max(0, Math.min(nx - 1e-6, (wx(px) - X0) / DX)), fz = Math.max(0, Math.min(ny - 1e-6, (wz(py) - Z0) / DZ));
    const c0 = Math.floor(fx), r0 = Math.floor(fz), u = fx - c0, v = fz - r0, y = (r, c) => H[(r * (nx + 1) + c) * 3 + 1];
    return (y(r0, c0) * (1 - u) + y(r0, c0 + 1) * u) * (1 - v) + (y(r0 + 1, c0) * (1 - u) + y(r0 + 1, c0 + 1) * u) * v;
  }
  scene.add(new THREE.Mesh(geo, Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true }), { userData: { ground: true } })));   // ground：look.js 加地面質感

  // ---------- 撒東西 ----------
  const S0 = shapes(rnd), flatMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const swayMat = Object.assign(flatMat.clone(), { userData: { sway: true } });   // 草、花、樹：look.js 讓它們跟著風搖（石頭不搖）
  // 大石頭擋路的半徑照模型量（2026-12-14）：以前固定 0.9 倍，石頭的角凸出去 1～2 公尺，主角可以從角穿過去。地面以上最凸的那一點算十成，取九成五
  // 2026-12-15：九成五還是會從角穿進去一點（大石頭的角凸 5%＝快 0.4 公尺），小石頭固定 0.6 倍更多。改成每顆照自己的大小、高矮量：露出地面的部分最凸那一點
  // shortcut: 擋路是圓的，石頭凹進去的那一面主角會停在離石頭一點點的地方；要貼著走得照模型的形狀做碰撞
  const reach = geo => { const p = geo.attributes.position, pts = Array.from({ length: p.count }, (_, i) => [p.getY(i), Math.hypot(p.getX(i), p.getZ(i))]);
    return (s, sy, sink) => s * Math.max(0.3, ...pts.filter(([y]) => y * sy > sink + 0.05).map(([, r]) => r)); };   // sink：模型往地下埋了幾公尺
  const rockReach = reach(S0.rock), ventReach = reach(S0.vent);
  const lists = { grass: [], flower: [], rock: [], bush: [], pine: [], burnt: [], vent: [] }, obstacles = [];
  const roadGap = { grass: roadHalf + 1, flower: roadHalf + 3, rock: roadHalf + 6, bush: roadHalf + 6, pine: roadHalf + 10, burnt: roadHalf + 10, vent: roadHalf + 12 };
  const clearings = I.clearings ?? [];   // [x, y, w, h]：村子這種地方不撒草堆、石頭、高草（花可以），免得擋在店門口
  let zbig;   // 這一區大石頭的比例（峽谷多、其他少，大石頭也離路遠一點）
  const spots = (I.cast ?? []).flatMap(c => [c.at, c.to].filter(Boolean)).map(([x, y]) => ({ x, y, r: 14 }));   // 大石頭半徑最多 4.5 公尺（11 px）。怪物巡邏的兩端：不撒石頭、樹叢（2026-12-13：怪站在石頭裡）
  function scatter(kind, n, inside, tint) {
    for (let tries = 0, got = 0; got < n && tries < n * 30; tries++) {
      const [x, y] = inside();
      if (!onLand(x, y) || inBlock(x, y) || (kind !== 'flower' && clearings.some(([cx, cy, cw, ch]) => x > cx && x < cx + cw && y > cy && y < cy + ch)) || lavaD(x, y) < 2 || roadD(x, y) < roadGap[kind] || markers.some(m => Math.hypot(x - m.x, y - m.y) < m.r) || (kind !== 'grass' && kind !== 'flower' && spots.some(m => Math.hypot(x - m.x, y - m.y) < m.r))) continue;
      const big = kind === 'rock' && rnd() < (zbig ?? 0.04) && roadD(x, y) > 30, s = { grass: 0.8 + rnd() * 0.6, flower: 0.8 + rnd() * 0.5, rock: big ? 3 + rnd() * 2 : 0.6 + rnd() * 1.2,
        bush: 1.2 + rnd() * 0.8, pine: 0.8 + rnd() * 0.45, burnt: 0.8 + rnd() * 0.45, vent: 1 + rnd() * 0.4 }[kind];
      const X = wx(x), Z = wz(y), col = new THREE.Color(tint ?? 0xffffff).multiplyScalar(0.85 + rnd() * 0.3);
      const o = { X, Z, Y: heightAt(x, y) - (kind === 'rock' ? s * 0.25 : 0), s, sy: kind === 'rock' && big ? s * (0.8 + rnd() * 0.8) : s, rot: rnd() * 6.28, col };
      lists[kind].push(o);
      if (['pine', 'burnt'].includes(kind)) obstacles.push({ x: X, z: Z, r: (kind === 'burnt' ? 0.75 : 0.55) * s + 0.1 });   // 只擋樹幹的根部（樹葉在頭頂上）；以前一律 1.4 公尺，看起來夠寬的樹縫走不過去
      if (kind === 'rock') obstacles.push({ x: X, z: Z, r: rockReach(s, o.sy, s * 0.25) });   // 石頭不管大小都擋路（2026-12-15：原本小的可以直接穿過去，看起來像沒做碰撞）
      if (kind === 'vent') obstacles.push({ x: X, z: Z, r: ventReach(s, s, 0) });   // 冒火的石堆（2026-12-15：以前沒擋，走得上去）
      if (kind === 'bush') obstacles.push({ x: X, z: Z, r: s * 0.9 });   // 草堆（樹叢）
      got++;
    }
  }
  for (const z of zones) for (const [kind, n] of Object.entries(z.props ?? {})) {
    const bb = P => { const xs = P.map(p => p[0]), ys = P.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
    const [bx, by, bw, bh] = z.ellipse ? [z.ellipse[0] - z.ellipse[2], z.ellipse[1] - z.ellipse[3], z.ellipse[2] * 2, z.ellipse[3] * 2] : z.rect ?? bb(z.poly);   // path 的區域用外框
    const tint = kind === 'grass' ? (z.grass ?? new THREE.Color(z.color).offsetHSL(0, 0.08, -0.1).getHex()) : kind === 'rock' ? (z.rock ?? 0x8a5a48)
      : kind === 'bush' ? (z.bush ?? 0x5d8a3c) : undefined;
    zbig = z.big;
    scatter(kind, n, () => { for (;;) { const x = bx + rnd() * bw, y = by + rnd() * bh; if (zoneW(z, x, y) > 0.6) return [x, y]; } }, tint);
  }
  for (const f of I.forests ?? []) {
    const [cx, cy, rx, ry] = f.ellipse;
    scatter(f.kind ?? 'pine', f.count, () => { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * (f.wobble !== undefined ? 0.92 * wobR(f.wobble, a) : 1); return [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]; });
  }
  // 指定位置的大石頭（I.terrain.boulders：[x, y, 大小]，地圖座標）：劇情用的，朔繞到大石頭後面不見（2026-12-13）
  for (const [x, y, s] of I.terrain.boulders ?? []) { const X = wx(x), Z = wz(y); lists.rock.push({ X, Z, Y: heightAt(x, y) - s * 0.25, s, sy: s * 1.15, rot: 0.6, big: true, col: new THREE.Color(0x9a8a7a) }); obstacles.push({ x: X, z: Z, r: rockReach(s, s * 1.15, s * 0.25) }); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const setAt = (im, i, o, k = 1) => im.setMatrixAt(i, m4.compose(v.set(o.X, o.Y, o.Z), q.setFromAxisAngle(up, o.rot), sc.set(o.s * k, (o.sy ?? o.s) * k, o.s * k)));
  const tall = [];   // 松樹、枯樹：擋在鏡頭和主角中間的先藏起來（update）
  const place = (geom, mat, list, kind) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geom, mat, list.length);
    list.forEach((o, i) => { setAt(im, i, o); im.setColorAt(i, o.col); });
    scene.add(im);
    if (kind === 'pine' || kind === 'burnt') tall.push({ im, list });
  };
  const F = fancy && foliage(7, T.petals), FM = fancy && foliageMats();
  // I.bigGrass＝[[x, y, 大小]]：在這個點種一大叢高草（藏了東西的大草堆要認得出來，2026-12-14）；顏色照最近的那一株
  for (const [x, y, s] of I.bigGrass ?? []) {
    const X = wx(x), Z = wz(y), near = lists.grass.reduce((a, o) => !a || Math.hypot(o.X - X, o.Z - Z) < Math.hypot(a.X - X, a.Z - Z) ? o : a, null);
    for (let i = 0; i < 5; i++) { const a = i * 1.257, r = i ? s * 0.35 : 0; lists.grass.push({ X: X + Math.cos(a) * r, Z: Z + Math.sin(a) * r, Y: heightAt(x, y), s: i ? s * 0.8 : s, sy: i ? s * 0.8 : s, rot: a * 2.3, col: near?.col ?? new THREE.Color(0x6f8f3f) }); }
  }
  for (const kind of ['grass', 'flower', 'rock', 'bush', 'pine', 'burnt', 'vent']) {
    if (F && kind === 'flower') { F.flowers.forEach((g, k) => place(g, FM.soft, lists.flower.filter((_, i) => i % 3 === k))); continue; }   // 三種顏色的花輪流
    if (F && F[kind]) { place(F[kind], kind === 'grass' ? FM.grass : FM.soft, lists[kind], kind); continue; }
    place(S0[kind], ['rock', 'vent'].includes(kind) ? flatMat : swayMat, lists[kind], kind);
  }
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
  place(S0.ventGlow, glowMat, lists.vent.map(o => ({ ...o, col: new THREE.Color(1, 1, 1) })));

  // ---------- 熔岩發光、飄火星 ----------
  const lavaMats = [];
  const embers = [];
  if (T.embers) {
    const src = [...walls.flatMap(w => w.pts.filter((_, i) => i % 3 === 0).map(([x, y]) => [wx(x), heightAt(x, y), wz(y), w.width * S / 2])),
      ...lists.vent.map(o => [o.X, o.Y, o.Z, 1])];
    const N = 600, P = new Float32Array(N * 3), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    for (let i = 0; i < N; i++) embers.push({ life: rnd() * 4, src, i });
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffa040, size: 0.45, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; scene.add(pts);
    embers.geo = g;
  }
  function respawn(e) {
    const [x, y, z, r] = e.src[Math.floor(rnd() * e.src.length)];
    e.x = x + (rnd() - 0.5) * r * 2; e.y = y + 0.3; e.z = z + (rnd() - 0.5) * r * 2;
    e.vx = (rnd() - 0.5) * 0.6; e.vy = 1.5 + rnd() * 2.5; e.vz = (rnd() - 0.5) * 0.6; e.life = 2 + rnd() * 2.5;
  }
  // 樹擋住主角（2026-12-13 走在樹林裡常被遮住）：樹冠（半徑約 3.6 公尺×大小）蓋到「鏡頭→主角」這條線的，縮成 0 藏起來，離開了再長回來
  // shortcut: 直接藏、不做半透明（InstancedMesh 每棵不能各自調透明度）；要淡入淡出時改成每棵自己的 Mesh 或寫 shader
  function hideTrees(cam, me) {
    const dx = me.x - cam.x, dz = me.z - cam.z, L2 = dx * dx + dz * dz || 1;
    for (const { im, list } of tall) {
      let dirty = false;
      list.forEach((o, i) => {
        const t = ((o.X - cam.x) * dx + (o.Z - cam.z) * dz) / L2, d = Math.hypot(cam.x + dx * t - o.X, cam.z + dz * t - o.Z);
        const hid = t > 0 && t < 1 && d < 3.6 * o.s;
        if (hid !== !!o.hid) { o.hid = hid; setAt(im, i, o, hid ? 0 : 1); dirty = true; }
      });
      if (dirty) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    }
  }
  function update(dt, time, cam, me) {
    if (cam && me) hideTrees(cam, me);
    for (const m of lavaMats) { m.emissiveIntensity = m.map ? 0.75 + 0.2 * Math.sin(time * 1.7) : 0.55 + 0.25 * Math.sin(time * 1.7); if (m.map) lavaFlow(m, time); }   // 有貼圖的（熔岩）：流動
    glowMat.color.setHSL(0.06, 1, 0.5 + 0.1 * Math.sin(time * 2.3));
    if (!embers.length) return;
    const P = embers.geo.attributes.position.array;
    for (const e of embers) {
      e.life -= dt;
      if (e.life <= 0 || e.x === undefined) respawn(e);
      e.x += (e.vx + Math.sin(time + e.i) * 0.3) * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      P[e.i * 3] = e.x; P[e.i * 3 + 1] = e.y; P[e.i * 3 + 2] = e.z;
    }
    embers.geo.attributes.position.needsUpdate = true;
  }
  return { heightAt, obstacles, update, lavaMats, boulders: lists.rock.filter(r => r.big), lavaD };   // lavaD(x, y)：離熔岩河邊幾像素（劇情的提示用）
}
