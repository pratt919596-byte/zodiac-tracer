// 精緻版的草、花、樹叢、松樹（灰盒網址加 ?look=new 才用，見 look.js）：取代 terrain.js 裡用幾個角錐、多面體拼的版本。
// 做法（卡通風格遊戲常用的）：
// - 草：一叢 9 片彎彎的細葉子，根部深、葉尖淺；法線全部朝上，草叢的明暗跟地面一樣，看起來長在地上而不是插在地上
// - 花：細莖＋兩片葉子＋5 片花瓣（裡深外淺）＋花心，三種顏色
// - 樹叢、松樹：圓滑著色，法線往外推成「一整顆」，不會一面一面的；下深上淺；松樹每層裙邊是波浪
// 形狀用自己的亂數（不吃 terrain.js 的 rnd），撒的位置跟原本一樣，方便新舊比較。
import * as THREE from '../lib/three.module.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 三角形清單 → BufferGeometry（位置、法線、頂點色）
function build(tris) {
  const n = tris.length, P = new Float32Array(n * 9), N = new Float32Array(n * 9), C = new Float32Array(n * 9);
  tris.forEach((t, i) => t.forEach(([p, nn, c], k) => { P.set(p, i * 9 + k * 3); N.set(nn, i * 9 + k * 3); C.set(c, i * 9 + k * 3); }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return g;
}
const lerpC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// 一片彎彎的葉子（帶狀，4 節，越上面越窄，尖端收成一點）
function blade(tris, { x, z, yaw, h, w, lean, base, tip, up = true }) {
  const seg = 4, cs = Math.cos(yaw), sn = Math.sin(yaw), row = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, half = w * (1 - t) ** 0.8, f = lean * h * t * t, y = h * t * (1 - 0.15 * Math.abs(lean) * t);
    const c = lerpC(base, tip, t);
    row.push([-half, half].map(s => [x + s * cs + f * sn, y, z - s * sn + f * cs, c]));
  }
  for (let i = 0; i < seg; i++) {
    const [a, b] = row[i], [c, d] = row[i + 1], nn = up ? [0, 1, 0] : null;
    const V = v => [[v[0], v[1], v[2]], nn ?? [sn, 0.4, cs], v[3]];
    tris.push([V(a), V(b), V(d)]);
    if (i < seg - 1) tris.push([V(a), V(d), V(c)]);
  }
}

// 把網格的法線往外推（從 center 往外的方向），再跟原本的法線混一點：整叢看起來是一顆圓圓的
function puff(geo, center, k = 0.7) {
  const p = geo.attributes.position, n = geo.attributes.normal, v = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(center).normalize(); m.fromBufferAttribute(n, i).multiplyScalar(1 - k).addScaledVector(v, k).normalize();
    n.setXYZ(i, m.x, m.y, m.z);
  }
  return geo;
}
function colorBy(geo, f) {   // 依位置上色：f(x, y, z) → [r, g, b]
  const p = geo.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) a.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function bumpy(geo, rnd, k) {   // 表面推得凹凸一點（同一個位置的頂點推一樣多，不會裂開）
  const p = geo.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 1 + (rnd() - 0.5) * 2 * k);
    const s = seen.get(key), n = geo.attributes.normal;
    p.setXYZ(i, p.getX(i) + n.getX(i) * (s - 1), p.getY(i) + n.getY(i) * (s - 1), p.getZ(i) + n.getZ(i) * (s - 1));
  }
  return geo;
}
const dapple = (c, x, y, z) => { const n = Math.sin(x * 7.1 + y * 3.3) * Math.sin(z * 6.7 - y * 4.1) * Math.sin(x * 2.3 + z * 2.9 + y * 5.3); return c.map((v, i) => v * (0.9 + 0.22 * n + (i === 1 ? 0.03 * n : 0))); };   // 葉子一點一點的亮暗
const solid = geo => { geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv'); return geo; };

export function foliage(seed = 7, petals) {   // petals：三種花的 [花心, 花瓣尖] 顏色（0～1），不給就是焰角島的紅、黃、粉
  const rnd = rng(seed);

  // 草：9 片葉子，往四面八方彎
  const gt = [];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.28, r = rnd() * 0.32;
    blade(gt, { x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: rnd() * 6.28, h: 0.7 + rnd() * 0.7, w: 0.06 + rnd() * 0.03, lean: 0.25 + rnd() * 0.45, base: [0.42, 0.5, 0.36], tip: [1.12, 1.15, 0.86] });
  }
  const grass = build(gt);

  // 花：三種顏色，各一株兩朵
  const petalCols = petals ?? [[[0.85, 0.22, 0.18], [1, 0.55, 0.42]], [[0.95, 0.62, 0.1], [1, 0.9, 0.45]], [[0.92, 0.6, 0.75], [1, 0.95, 0.97]]];
  const flowers = petalCols.map(([inner, outer]) => {
    const parts = [], lt = [];
    for (const [h, ox, oz, tilt, face] of [[1.05, 0, 0, -0.08, 0.2], [0.75, 0.24, 0.12, 0.3, 2.4], [0.6, -0.2, 0.18, -0.35, 4.3]]) {   // 一株三朵，高低不同、朝不同方向
      parts.push(colorBy(solid(new THREE.CylinderGeometry(0.022, 0.032, h, 5).translate(0, h / 2, 0).rotateZ(tilt).translate(ox, 0, oz)), () => [0.33, 0.55, 0.25]));
      const top = new THREE.Vector3(0, h, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), tilt).add(new THREE.Vector3(ox, 0, oz));
      const bloom = [];
      for (let p = 0; p < 6; p++) {   // 花瓣：扁的橢圓，從花心往外、往上翹成杯子形
        const g = solid(new THREE.CircleGeometry(0.17, 8).scale(1, 0.62, 1).translate(0.17, 0, 0).rotateX(-Math.PI / 2).rotateZ(0.5).rotateY(p * 1.0472 + rnd()));
        bloom.push(colorBy(g, (x, y, z) => lerpC(inner, outer, Math.min(1, Math.hypot(x, z) / 0.3))));
      }
      bloom.push(colorBy(solid(new THREE.IcosahedronGeometry(0.08, 1)).translate(0, 0.03, 0), () => [0.98, 0.78, 0.2]));
      for (const g of bloom) parts.push(g.rotateZ(0.55).rotateY(face).translate(top.x, top.y, top.z));   // 整朵花側過來，從旁邊也看得到花面
    }
    for (const yaw of [0.4, 3.3]) blade(lt, { x: 0, z: 0, yaw, h: 0.42, w: 0.07, lean: 0.9, base: [0.28, 0.45, 0.22], tip: [0.55, 0.8, 0.4], up: false });
    const leaves = build(lt), all = [...parts, leaves].map(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; });
    return mergeGeometries(all);
  });

  // 樹叢：6 顆圓球疊成一叢，整叢往外推法線
  const bushParts = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.28 + rnd() * 0.5, r = i ? 0.75 : 0, s = i ? 0.55 + rnd() * 0.2 : 0.85;
    bushParts.push(solid(new THREE.IcosahedronGeometry(s, 2)).translate(Math.cos(a) * r, 0.45 + (i ? rnd() * 0.25 : 0.5), Math.sin(a) * r));
  }
  const bush = puff(bumpy(mergeGeometries(bushParts), rnd, 0.07), new THREE.Vector3(0, 0.2, 0), 0.75);
  colorBy(bush, (x, y, z) => dapple(lerpC([0.5, 0.58, 0.42], [1.12, 1.12, 0.85], Math.min(1, Math.max(0, (y - 0.1) / 1.4))), x, y, z));

  // 松樹：樹幹＋4 層裙子，每層下緣波浪、下深上淺，越上面越淺
  const pineParts = [colorBy(solid(new THREE.CylinderGeometry(0.28, 0.5, 4, 7).translate(0, 2, 0)), (x, y) => lerpC([0.32, 0.22, 0.14], [0.5, 0.36, 0.24], y / 4))];
  const tiers = [[3.5, 4.2, 3.2], [2.9, 3.8, 5.6], [2.2, 3.3, 7.8], [1.4, 2.8, 9.8]];
  tiers.forEach(([R, H, y0], t) => {
    const g = solid(new THREE.ConeGeometry(R, H, 12, 2, true));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {   // 下緣做成波浪、半徑亂一點
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      if (y < -H / 2 + 0.01) { const k = 1 + 0.08 * Math.sin(a * 5 + t); p.setXYZ(i, x * k, y + 0.35 * Math.sin(a * 6 + t * 2), z * k); }
    }
    g.translate(0, y0 + H / 2, 0);   // 法線沿用圓錐本來的（圓滑），波浪只改一點點形狀
    puff(g, new THREE.Vector3(0, y0 + H * 0.3, 0), 0.55);
    const lo = [0.18, 0.36, 0.2].map(v => v * (1 + t * 0.12)), hi = [0.42, 0.66, 0.34].map(v => v * (1 + t * 0.1));
    pineParts.push(colorBy(g, (x, y) => lerpC(lo, hi, Math.min(1, Math.max(0, (y - y0) / H)))));
  });
  const pine = mergeGeometries(pineParts);

  // 炭木林：燒黑的樹幹（有分枝），頂上剩幾團暗綠的葉子
  const burntParts = [colorBy(solid(new THREE.CylinderGeometry(0.3, 0.75, 10, 8, 4).translate(0, 5, 0)), (x, y) => lerpC([0.07, 0.055, 0.05], [0.2, 0.15, 0.12], y / 10))];
  for (const [len, rz, ry, y] of [[3.6, 0.9, 0, 6], [3, -1, 2, 7.4], [2.4, 0.8, 4.2, 8.6]])
    burntParts.push(colorBy(solid(new THREE.CylinderGeometry(0.08, 0.22, len, 6).translate(0, len / 2, 0).rotateZ(rz).rotateY(ry).translate(0, y, 0)), () => [0.17, 0.14, 0.12]));
  const crown = [];
  for (const [x, y, z, r] of [[1.6, 8.6, 0.2, 1.5], [-0.3, 10.5, 0, 1.8], [-1.4, 8.2, 1.2, 1.2], [0.6, 9.6, -1.3, 1.3]]) crown.push(solid(new THREE.IcosahedronGeometry(r, 2)).translate(x, y, z));
  const leaves = puff(bumpy(mergeGeometries(crown), rnd, 0.1), new THREE.Vector3(0, 9.2, 0), 0.65);
  burntParts.push(colorBy(leaves, (x, y, z) => dapple(lerpC([0.14, 0.25, 0.09], [0.36, 0.52, 0.2], Math.min(1, Math.max(0, (y - 7) / 5))), x, y, z)));
  const burnt = mergeGeometries(burntParts);
  return { grass, flowers, bush, pine, burnt };
}

// 材質：草要兩面都畫（葉子很薄）；全部圓滑著色、會跟著風搖（look.js 看 userData.sway）
export function foliageMats() {
  const grass = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const soft = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  grass.userData.sway = soft.userData.sway = true;
  grass.userData.noFlip = soft.userData.noFlip = true;
  return { grass, soft };
}
