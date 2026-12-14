// 灰盒驗證（開發用）：網址加上 ?verify 就會載入，主控台可以用 await check('base') 記下基準、await check() 跟基準比較。
// 檢查的是「路走不走得通」：每隻中型怪擋住時、魔王之域的門關著時，哪些標記到不了；以及各標記離出生點的秒數。
const G = window.graybox, st = 2, NX = 450, NY = 560;
const idx = (x, y) => Math.round((y - 1) / st) * NX + Math.round((x - 1) / st);

const grids = {}; // 門開／門關各算一次能不能走（walkable 很慢）
function grid(open) {
  if (grids[open]) return grids[open];
  G.gates.forEach(g => (g.open = open && !g.after)); // after：打倒魔王之後才開的門，路線檢查一律當作關著
  const ok = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) ok[j * NX + i] = G.walkable(i * st + 1, j * st + 1) ? 1 : 0;
  return (grids[open] = ok);
}

export function solve(from, { block = [], open = false } = {}) {
  const ok = grid(open).slice();
  for (const [bx, by] of block) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++)
    if (Math.hypot(i * st + 1 - bx, j * st + 1 - by) < 12.5) ok[j * NX + i] = 0;
  const D = new Float64Array(NX * NY).fill(Infinity);
  const near = (p, rad) => { const out = []; for (let dy = -rad; dy <= rad; dy += st) for (let dx = -rad; dx <= rad; dx += st) { const k = idx(p[0] + dx, p[1] + dy); if (ok[k]) out.push(k); } return out; };
  const h = [];
  const push = (d, k) => { h.push([d, k]); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
  for (const k of near(from, 6)) { D[k] = 0; push(0, k); }
  const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (h.length) {
    const [d, k] = pop(); if (d > D[k]) continue;
    const i = k % NX, j = (k / NX) | 0;
    for (const [di, dj, c] of nb) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
      const kk = jj * NX + ii; if (!ok[kk]) continue;
      const nd = d + c * st; if (nd < D[kk]) { D[kk] = nd; push(nd, kk); }
    }
  }
  const to = p => { let best = Infinity; for (const k of near(p, 10)) best = Math.min(best, D[k]); return best === Infinity ? null : +(best * 0.4 / 9).toFixed(1); };
  to.far = () => { let best = 0; for (const d of D) if (d < Infinity && d > best) best = d; return +(best * 0.4 / 9).toFixed(1); }; // 離起點最遠的地方
  return to;
}

async function markers() {
  const src = await (await fetch(location.pathname)).text();
  const list = [...src.matchAll(/\{ n: (\d+), at: \[(\d+), (\d+)\][^}]*\}/g)].map(m => ({ n: +m[1], at: [+m[2], +m[3]], mid: /mid: true/.test(m[0]) }));
  return { list, spawn: +src.match(/spawn: (\d+)/)[1] };
}

// 結果：open＝門全開時各標記的秒數（從 ② 出發，沒有 ② 就從出生點）；其餘＝那種情況下到不了的標記
export async function signature() {
  const { list, spawn } = await markers();
  const from = (list.find(m => m.n === 2) ?? list.find(m => m.n === spawn)).at;
  const res = {}, f = solve(from, { open: true });
  res.open = Object.fromEntries(list.map(m => [m.n, f(m.at)]));
  res.far = f.far();
  const lost = opt => { const g = solve(from, opt); return list.filter(m => g(m.at) === null).map(m => m.n).join(',') || '—'; };
  res.closed = lost({ open: false });
  for (const m of list.filter(m => m.mid)) res['no' + m.n] = lost({ open: true, block: [m.at] });
  return res;
}

window.check = async (mode = 'cmp') => {
  const key = 'verify:' + decodeURIComponent(location.pathname), s = await signature();
  if (mode === 'base') { localStorage.setItem(key, JSON.stringify(s)); return s; }
  const b = JSON.parse(localStorage.getItem(key) || 'null');
  if (!b) return { 沒有基準: s };
  const diff = {};
  for (const k of Object.keys(s)) if (k !== 'open' && k !== 'far' && s[k] !== b[k]) diff[k] = `${b[k]} → ${s[k]}`;
  for (const n of Object.keys(s.open)) {
    const a = b.open[n], c = s.open[n];
    if ((a === null) !== (c === null) || (a !== null && Math.abs(a - c) >= 1.5)) diff['到' + n] = `${a} → ${c}`;
  }
  return { 跟基準不同: Object.keys(diff).length ? diff : '沒有', 最遠: `${b.far} → ${s.far}`, open: s.open };
};
window.solve = solve;
