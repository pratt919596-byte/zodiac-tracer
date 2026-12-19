// 灰盒的描星：全螢幕紫色畫面，手指畫出金色的線，放開就辨識（跟戰鬥介面 docs/介面/戰鬥介面.html 同一套 gesture.js、symbols.js、門檻）。
// trace('fire', { msg, guide }) → 畫對了才 resolve（回傳分數）；guide＝畫面中間先畫一個淡淡的符號讓玩家照著描。
import { makeRecognizer } from '../gesture.js';
import { SYMBOLS, INFO } from '../symbols.js';
import { shakeOn } from './settings.js';

const recognize = makeRecognizer(Object.fromEntries(Object.entries(SYMBOLS).filter(([k]) => !['seal', 'serpent'].includes(k))));   // 兩筆的符號先不收（同戰鬥介面）
console.assert(recognize([{ x: 0, y: 90 }, { x: 30, y: 45 }, { x: 60, y: 0 }, { x: 110, y: 100 }, { x: 0, y: 90 }])?.name === 'fire', '三角形應該是火球');

export function trace(sym, { msg = '', guide = false } = {}) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:50;background:radial-gradient(circle at 50% 45%,#3b1d7a99,#14062ee6);touch-action:none;user-select:none;-webkit-user-select:none';
  box.innerHTML = `<div style="position:absolute;left:16px;right:16px;top:calc(70px + env(safe-area-inset-top));text-align:center;color:#fff;font:700 17px Chocolate Classical Sans,system-ui,'Noto Sans TC',sans-serif;text-shadow:0 1px 4px #000">描星　<span style="color:#ffe38a">${INFO[sym].shape}</span><div class="m" style="font-size:14px;font-weight:500;margin-top:6px;opacity:.9">${msg}</div></div>
    <div class="r" style="position:absolute;left:0;right:0;bottom:calc(120px + env(safe-area-inset-bottom));text-align:center;color:#fff;font:700 18px Chocolate Classical Sans,system-ui;text-shadow:0 1px 4px #000"></div>`;
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  box.prepend(cv); document.body.append(box);
  const W = innerWidth, H = document.body.clientHeight, dpr = devicePixelRatio, g = cv.getContext('2d');
  cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const res = box.querySelector('.r');
  const drawGuide = () => {   // 淡淡的虛線符號，畫在畫面中間
    if (!guide) return;
    // 2026-12-14：照符號自己的範圍置中（△ 的座標是 0～1，○ 是 -1～1：以前 ○ 的虛線畫成兩倍大、圓心在框的左上角）
    const raw = SYMBOLS[sym][0], xs = raw.map(p => p[0]), ys = raw.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
    const s = Math.min(W, H) * 0.55, pts = raw.map(([x, y]) => [(x - x0) / k, (y - y0) / k]), ox = (W - s * (Math.max(...xs) - x0) / k) / 2, oy = H * 0.45 - s * (Math.max(...ys) - y0) / k / 2;
    g.save(); g.setLineDash([10, 10]); g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,227,138,0.45)';
    g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](ox + x * s, oy + y * s)); g.stroke(); g.restore();
  };
  const clear = () => { g.clearRect(0, 0, W, H); drawGuide(); };
  clear();
  let pts = [], drawing = false;
  return new Promise(done => {
    cv.onpointerdown = e => { drawing = true; pts = [{ x: e.clientX, y: e.clientY }]; clear(); res.textContent = ''; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => {
      if (!drawing) return; const p = { x: e.clientX, y: e.clientY }, q = pts.at(-1); pts.push(p);
      g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';   // 外面金色光暈、中間白芯（同戰鬥介面）
      for (const [w, c, blur] of [[22, 'rgba(255,190,60,0.35)', 40], [11, 'rgba(255,230,140,0.8)', 24], [4, '#fff', 12]]) {
        g.strokeStyle = c; g.lineWidth = w; g.shadowColor = '#ffd24a'; g.shadowBlur = blur;
        g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(p.x, p.y); g.stroke();
      }
      g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0;
    };
    cv.onpointerup = cv.onpointercancel = () => {
      if (!drawing) return; drawing = false;
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y), size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const r = pts.length > 4 ? recognize(pts) : null;
      const fail = why => { res.textContent = `${why}`; if (shakeOn()) navigator.vibrate?.([20, 40, 20]); setTimeout(clear, 500); };
      if (size < 90) return fail('畫大一點');
      if (!r?.name || r.score < 0.88) return fail('線條太歪了，再畫一次');
      if (r.name !== sym) return fail(`這是 ${INFO[r.name].shape}，要畫 ${INFO[sym].shape}`);
      res.textContent = `${r.score >= 0.95 ? '完美' : '成功'}！（${Math.floor(r.score * 100)}%）`;   // 95% 以上完美、88% 以上成功
      cv.onpointerdown = cv.onpointermove = cv.onpointerup = null;
      setTimeout(() => { box.remove(); done(r.score); }, 700);
    };
  });
}
