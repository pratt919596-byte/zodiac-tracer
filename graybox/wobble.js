// 不規則的橢圓（森林、峽谷這種區域的邊界）：半徑跟著角度起伏，地形（terrain.js）和地圖 SVG 用同一個公式，兩邊形狀一樣
// wobble：一個數字當種子，換數字就換形狀
const K = [[2, 0.11], [3, 0.08], [5, 0.05], [7, 0.03]];   // [第幾個起伏, 幅度]
export const wobR = (seed, a) => 1 + K.reduce((s, [k, amp], i) => s + amp * Math.sin(k * a + seed * (i + 1) * 1.7), 0);
// 點到中心的「距離」：1 是邊上，跟 Math.hypot((x-cx)/rx, (y-cy)/ry) 一樣用法
export const wobD = ([cx, cy, rx, ry], seed, x, y) => Math.hypot((x - cx) / rx, (y - cy) / ry) / wobR(seed, Math.atan2((y - cy) / ry, (x - cx) / rx));
// 給 SVG 用的邊界路徑
export const wobPath = ([cx, cy, rx, ry], seed, n = 72) => Array.from({ length: n }, (_, i) => {
  const a = i / n * 2 * Math.PI, r = wobR(seed, a);
  return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rx * r).toFixed(0)} ${(cy + Math.sin(a) * ry * r).toFixed(0)}`;
}).join(' ') + ' Z';
console.assert(Math.abs(wobD([0, 0, 10, 20], 3, 10 * wobR(3, 0), 0) - 1) < 1e-9 && wobPath([0, 0, 1, 1], 1).startsWith('M'), 'wobble');
