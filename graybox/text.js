// 對話換行：只在標點後面換行，不把一個詞切成兩半（「法術也只／能用到這樣」）。設計文件 §11
// 每一段（到標點為止）包成 inline-block：放得下就接在後面，放不下整段換到下一行；一段比一行還長才在段裡面換
export const phrases = t => String(t).replace(/([，。！？、…）」』；：]+)/g, '$1\u0000').split('\u0000').filter(Boolean).map(p => `<span class="ph">${p}</span>`).join('');
// 打字機效果：對話框裡 .ph 的字一個一個出來（字先排好位置、只是藏起來，換行不會跳）。cps＝每秒幾個字，0＝不用。
// 打字中點一下 → skipTyping() 回傳 true，整句馬上出來（這一下不算「下一句」）
let done = null;
export const skipTyping = () => { if (!done) return false; done(); return true; };
export function typeIn(el, cps) {
  done?.();
  if (!el || !cps) return;
  const cs = [];
  for (const ph of el.querySelectorAll('.ph')) {
    const t = [...ph.textContent]; ph.textContent = '';
    for (const c of t) { const s = document.createElement('span'); s.textContent = c; s.className = 'tw'; ph.append(s); cs.push(s); }
  }
  let k = 0, raf = 0; const t0 = performance.now();
  done = () => { cancelAnimationFrame(raf); for (; k < cs.length; k++) cs[k].className = ''; done = null; };
  const tick = () => { const n = Math.min(cs.length, Math.floor((performance.now() - t0) / 1000 * cps) + 1); while (k < n) cs[k++].className = ''; if (k < cs.length) raf = requestAnimationFrame(tick); else done = null; };
  tick();
}
console.assert(phrases('哼，殘缺的。好') === '<span class="ph">哼，</span><span class="ph">殘缺的。</span><span class="ph">好</span>', 'phrases');
