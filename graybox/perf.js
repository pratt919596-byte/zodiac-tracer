// 手機效能測試：灰盒網址加 ?perf 就會出現（例如 焰角島.html?perf）。
// 在主角身邊一次多放 10 個會動的角色（主角、赤鬥、炎老輪流），量每秒幾格、畫面上有幾個三角面，
// 「自動測試」跑完一輪後按「複製結果」貼回對話，用來訂 docs/美術設計.md「手機預算」的上限。
import { loadHero } from '../models/hero_glb.js?v=7';

const CHAR = 2.4;   // 同 graybox.js：角色放大的倍數
const KINDS = ['boy', 'chidou', 'girl', 'yanlao'];
const STEPS = [0, 10, 20, 40];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function perf(G) {
  const { renderer, scene, player } = G, extra = [];
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;top:calc(110px + env(safe-area-inset-top));z-index:70;padding:8px 10px;border-radius:10px;background:#000c;color:#fff;font:13px/1.5 Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;max-width:min(330px,calc(100vw - 16px))';
  box.innerHTML = `<b>⏱ 效能測試</b><div class="v"></div>
    <div class="b" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px"></div><pre class="r" style="margin:6px 0 0;white-space:pre-wrap;font:12px/1.45 ui-monospace,monospace;color:#cfe"></pre>`;
  document.body.append(box);
  const v = box.querySelector('.v'), res = box.querySelector('.r');
  const btn = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'font:700 13px Chocolate Classical Sans,system-ui;padding:5px 9px;border-radius:8px;border:1px solid #fff8;background:#333;color:#fff'; b.onclick = f; box.querySelector('.b').append(b); return b; };

  // 每格：多出來的角色播走路動作；記下每一格花幾毫秒
  let times = [], last = performance.now();
  const loop = now => {
    const dt = (now - last) / 1000; last = now; times.push(now);
    for (const h of extra) h.userData.update(Math.min(dt, 0.05), true);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const measure = ms => {   // 最近 ms 毫秒：平均 fps、最慢的一格
    const now = performance.now(), t = times.filter(x => x > now - ms);
    if (t.length < 2) return { fps: 0, worst: 0 };
    let worst = 0; for (let i = 1; i < t.length; i++) worst = Math.max(worst, t[i] - t[i - 1]);
    return { fps: (t.length - 1) / ((t.at(-1) - t[0]) / 1000), worst: 1000 / worst };
  };
  const info = () => renderer.info.render;
  const show = () => {
    const m = measure(2000), r = renderer.getPixelRatio(), c = renderer.domElement;
    v.innerHTML = `${m.fps.toFixed(0)} fps（最慢一格 ${m.worst.toFixed(0)}）<br>三角面 ${(info().triangles / 1e4).toFixed(1)} 萬・draw ${info().calls}<br>多放 ${extra.length} 個角色・解析度 ×${r.toFixed(2)}（${c.width}×${c.height}）`;
    times = times.filter(x => x > performance.now() - 5000);
  };
  setInterval(show, 500);

  async function setCount(n) {   // 多放的角色調成 n 個：繞著主角一圈一圈排
    while (extra.length > n) { const h = extra.pop(); scene.remove(h); }
    while (extra.length < n) {
      const i = extra.length, h = await loadHero(KINDS[i % KINDS.length]);
      const a = i * 2.4, r = 5 + 2.2 * Math.sqrt(i);
      h.scale.setScalar(CHAR); h.position.set(player.position.x + Math.sin(a) * r, player.position.y, player.position.z + Math.cos(a) * r); h.rotation.y = a;
      h.userData.play('walk'); scene.add(h); extra.push(h);
    }
  }
  const setRatio = r => { renderer.setPixelRatio(r); renderer.setSize(innerWidth, document.body.clientHeight); };
  const full = Math.min(devicePixelRatio, 2);

  btn('+10 個', () => setCount(extra.length + 10));
  btn('清掉', () => setCount(0));
  btn('解析度', () => setRatio(renderer.getPixelRatio() > 1.01 ? 1 : full));
  const auto = btn('▶ 自動測試', async () => {
    auto.disabled = true; const lines = [`效能測試：${G.I.name}`, `螢幕 ${innerWidth}×${innerHeight}、像素比 ${devicePixelRatio}`, navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 120)];
    for (const r of full > 1 ? [full, 1] : [1]) {
      setRatio(r);
      for (const n of r === full ? STEPS : [0, 40]) {
        res.textContent = `${lines.join('\n')}\n測試中：解析度 ×${r}、多放 ${n} 個…`;
        await setCount(n); await sleep(1500);   // 先跑一下，等新角色的貼圖、著色器準備好
        times = []; await sleep(4000);
        const m = measure(4000);
        lines.push(`×${r} 多放 ${String(n).padStart(2)} 個：${m.fps.toFixed(0)} fps（最慢 ${m.worst.toFixed(0)}）・三角面 ${(info().triangles / 1e4).toFixed(1)} 萬・draw ${info().calls}`);
      }
    }
    setRatio(full); await setCount(0);
    res.textContent = lines.join('\n'); auto.disabled = false;
  });
  btn('複製結果', async () => {
    const t = res.textContent || v.innerText;
    try { await navigator.clipboard.writeText(t); res.textContent = t + '\n（已複製）'; }
    catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); res.textContent = t + '\n（已複製）'; }
  });
}
