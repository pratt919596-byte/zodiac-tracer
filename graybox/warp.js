// 島和島之間的傳送動畫（約 4 秒，見 docs/系統設計.md「傳送」）：
// 出發（這一頁）：腳下的星光陣轉出來 → 主角化成星光往上飛、鏡頭跟著抬頭 → 星圖：一道光從這座島的星座劃到目的地 → 換頁
// 抵達（下一頁）：一打開就是星圖（光已經停在目的地），島載完才淡出 → 星光從天上落下來聚回主角 → 浮出島名
// 換頁中間用 sessionStorage 記著「從哪裡到哪裡」，只有這一次有效。
import { ISLES } from './waystone.js';

const KEY = 'warp';
export const incoming = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
export const setIncoming = v => v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const badge = icon => new URL(`../models/icons/zodiac_${icon}.png`, import.meta.url).href;
const ring = ISLES.filter(i => !i.hidden);

// ---------- 星圖（DOM）：夜空、黃道一圈的星點、兩座島的星座徽章、一道光 ----------
export function starMap(from, to, { arrived = false } = {}) {
  const el = document.createElement('div');
  el.id = 'warp';
  el.style.cssText = `position:fixed;inset:0;z-index:60;background:radial-gradient(ellipse at 50% 45%,#1d2a5a,#070b1e 75%);opacity:${arrived ? 1 : 0};transition:opacity .45s`;
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const label = document.createElement('div');
  label.style.cssText = 'position:absolute;left:0;right:0;bottom:calc(16% + env(safe-area-inset-bottom));text-align:center;color:#ffe9a8;font:700 18px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;letter-spacing:4px;text-shadow:0 0 10px #ffcf40';
  label.textContent = `✦ 前往${to} ✦`;
  el.append(cv, label); document.body.append(el);
  const W = innerWidth, H = document.body.clientHeight, g = cv.getContext('2d');
  cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio; g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const R = Math.min(W, H) * 0.36, cx = W / 2, cy = H * 0.44;
  const pos = name => { const k = Math.max(0, ring.findIndex(i => i.name === name)), a = k / ring.length * 2 * Math.PI; return [cx + R * Math.sin(a), cy - R * Math.cos(a)]; };
  const A = pos(from), B = pos(to), C = [cx + (A[0] + B[0] - 2 * cx) * 0.15, cy + (A[1] + B[1] - 2 * cy) * 0.15];   // 光走的弧線往圓心彎
  const Q = t => [(1 - t) ** 2 * A[0] + 2 * (1 - t) * t * C[0] + t * t * B[0], (1 - t) ** 2 * A[1] + 2 * (1 - t) * t * C[1] + t * t * B[1]];
  const img = {};
  for (const n of [from, to]) { const i = ring.find(x => x.name === n); if (i) (img[n] = new Image()).src = badge(i.icon); }
  const stars = Array.from({ length: 220 }, () => [Math.random() * W, Math.random() * H, 0.3 + Math.random() * 1.3, Math.random() * 6.3]);
  let p = arrived ? 1 : 0, raf = 0;
  const draw = now => {
    const t = now / 1000;
    g.clearRect(0, 0, W, H);
    for (const [x, y, r, ph] of stars) { g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + ph); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = '#ffffff22'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    for (const i of ring) { const [x, y] = pos(i.name); g.fillStyle = '#aab6ff88'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    // 光：頭亮、尾巴漸漸淡掉
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    const tail = Math.max(0, p - 0.4), n = 24;
    for (let k = 0; k < n && p > 0; k++) {
      const a = tail + (p - tail) * k / n, b = tail + (p - tail) * (k + 1) / n, [x0, y0] = Q(a), [x1, y1] = Q(b), f = (k + 1) / n;
      g.strokeStyle = `rgba(255,220,120,${0.15 + 0.6 * f})`; g.lineWidth = 2 + 8 * f; g.shadowColor = '#ffcf40'; g.shadowBlur = 18;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    if (p > 0 && p < 1) { const [x, y] = Q(p); g.fillStyle = '#fff'; g.shadowBlur = 30; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
    g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
    for (const [n, [x, y]] of [[from, A], [to, B]]) {   // 星座徽章；目的地被光碰到之後亮起來、一閃一閃
      const lit = n === from || p >= 1, s = n === to && lit ? 74 + 6 * Math.sin(t * 6) : 64;
      if (lit) { g.shadowColor = '#ffe9a0'; g.shadowBlur = 28; }
      g.globalAlpha = lit ? 1 : 0.45;
      if (img[n]?.complete && img[n].naturalWidth) g.drawImage(img[n], x - s / 2, y - s / 2, s, s);
      else { g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); }
      g.globalAlpha = 1; g.shadowBlur = 0;
    }
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return {
    el,
    show: () => requestAnimationFrame(() => { el.style.opacity = 1; }),
    streak: ms => new Promise(res => { const t0 = performance.now(); const go = now => { p = Math.min(1, (now - t0) / ms); if (p < 1) requestAnimationFrame(go); else res(); }; requestAnimationFrame(go); }),
    hide: () => { el.style.opacity = 0; el.style.pointerEvents = 'none'; },   // 淡出，元素先留著（story.js 看到 #warp 就先不開始劇情）
    remove: () => { cancelAnimationFrame(raf); el.remove(); },
  };
}

// ---------- 地上的星光陣和星光粒子（3D），跟著 graybox.js 的 frame(dt) 跑 ----------
function tex(THREE, paint) { const c = document.createElement('canvas'); c.width = c.height = 256; paint(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
export function warpFx(THREE, scene, at, size) {
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...add, map: tex(THREE, g => {   // 兩圈金線、12 個刻度、中間一顆星
    g.translate(128, 128); g.strokeStyle = '#ffd86a'; g.fillStyle = '#fff3c0'; g.shadowColor = '#ffcf40'; g.shadowBlur = 10;
    g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 92, 0, 7); g.stroke();
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.beginPath(); g.arc(Math.sin(a) * 105, -Math.cos(a) * 105, 5, 0, 7); g.fill(); }
    g.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, r = k % 2 ? 22 : 56; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } g.closePath(); g.globalAlpha = 0.6; g.fill();
  }) }));
  disc.position.copy(at).y += 0.08; scene.add(disc);
  const M = 160, geo = new THREE.BufferGeometry(), xyz = new Float32Array(M * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  const dots = new THREE.Points(geo, new THREE.PointsMaterial({ ...add, size: 0.32 * size, color: 0xffe9a0, map: tex(THREE, g => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, '#fff'); r.addColorStop(0.3, '#ffe9a0aa'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  }) }));
  dots.frustumCulled = false; scene.add(dots);
  const P = Array.from({ length: M }, () => ({ a: Math.random() * 6.3, r: Math.random() * 0.35 * size, h: Math.random() * 1.8 * size, d: Math.random() * 0.5, v: (5 + Math.random() * 6) * size / 2.4 }));
  let job = null;
  return {
    // mode 'out'：星光從身上往上飛；'in'：從天上落下來聚到身上。onT(t)：每格回報經過幾秒（給 graybox.js 縮放主角、移鏡頭）
    run(mode, dur, onT) { return new Promise(res => { job = { mode, dur, t: 0, onT, res }; }); },
    update(dt) {
      if (!job) return;
      const j = job, t = (j.t += dt), out = j.mode === 'out';
      const ringK = out ? smooth(t / 0.5) * (1 - smooth((t - j.dur + 0.3) / 0.3)) : 1 - smooth((t - j.dur + 0.5) / 0.5);
      disc.scale.setScalar(Math.max(0.01, ringK * 2.6 * size)); disc.rotation.y += dt * 1.5; disc.material.opacity = ringK;
      for (let i = 0; i < M; i++) {
        const q = P[i];
        const u = out ? Math.max(0, t - 0.45 - q.d) : Math.max(0, 1 - (t - q.d) / 0.8);   // out：飛了幾秒；in：還離身體多遠（1＝天上，0＝到了）
        const up = out ? q.v * u * u * 2 : 22 * u * u;
        xyz[i * 3] = at.x + Math.cos(q.a + up * 0.15) * q.r; xyz[i * 3 + 1] = at.y + q.h + up; xyz[i * 3 + 2] = at.z + Math.sin(q.a + up * 0.15) * q.r;
      }
      geo.attributes.position.needsUpdate = true;
      dots.material.opacity = out ? smooth((t - 0.4) / 0.2) * (1 - smooth((t - j.dur + 0.3) / 0.3)) : 1 - smooth((t - j.dur + 0.3) / 0.3);
      j.onT?.(t);
      if (t >= j.dur) { job = null; j.res(); }
    },
    dispose() { for (const o of [disc, dots]) { scene.remove(o); o.geometry.dispose(); o.material.map.dispose(); o.material.dispose(); } },
  };
}

// ---------- 抵達時浮出來的島名 ----------
export function islandTitle(name) {   // 抵達時的島名；解封過的島用解封後的敘述（titleLit），不再寫「熄火的」這類解封前的樣子
  const i = ISLES.find(x => x.name === name), el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:0;right:0;top:28%;z-index:45;text-align:center;color:#fff;pointer-events:none;font-family:Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;text-shadow:0 2px 12px #000c,0 0 24px #ffcf4088';
  el.innerHTML = `<div style="font-size:46px;font-weight:900;letter-spacing:10px">${name}</div>${i?.title ? `<div style="font-size:17px;font-weight:700;margin-top:8px;letter-spacing:3px;color:#ffe9a8">${(i.sealed?.() && i.titleLit) || i.title}</div>` : ''}`;
  document.body.append(el);
  el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 2800, easing: 'ease-out' }).finished.then(() => el.remove());
}
export { sleep, smooth };
