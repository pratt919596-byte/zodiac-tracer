// 觸控（2026-12-19）：手機有時候收不到「手指放開」（拉下通知中心、滑回主畫面、手指按著時畫面換掉），搖桿就停在那裡、主角一直走。
// 島上（graybox.js）和戰鬥頁（戰鬥介面.html）共用。

// el 上的手指不見了就叫 fn。每次有任何觸控事件，都看一次還有沒有手指是從 el 開始按的，不只等 el 自己的 pointerup
export function onLost(el, fn) {
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, e => fn(e.pointerId));
  for (const ev of ['touchstart', 'touchend', 'touchcancel']) addEventListener(ev, e => { if (![...e.touches].some(t => el.contains(t.target))) fn(); }, { capture: true, passive: true });
  for (const ev of ['blur', 'pagehide']) addEventListener(ev, () => fn());
  document.addEventListener('visibilitychange', () => { if (document.hidden) fn(); });
}

// 搖桿：set(x, y) 是 -1～1（往右、往下是正的）。回傳「強制放開」
export function bindStick(stick, knob, max, set) {
  let id = null;
  const move = e => {
    const r = stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const len = Math.hypot(dx, dy);
    if (len > max) { dx *= max / len; dy *= max / len; }
    knob.style.transform = `translate(${dx}px,${dy}px)`; set(dx / max, dy / max);
  };
  const release = p => {   // p：哪根手指；沒寫＝不管哪根都放開
    if (id === null || (p !== undefined && p !== id)) return;
    const old = id; id = null; knob.style.transform = ''; set(0, 0);
    try { stick.releasePointerCapture(old); } catch { /* 已經放掉了 */ }
  };
  stick.addEventListener('pointerdown', e => { id = e.pointerId; try { stick.setPointerCapture(id); } catch { /* 手指已經離開 */ } move(e); });
  stick.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  onLost(stick, release);
  return () => release();
}

// 按鈕：手機在另一根手指還按著（搖桿）的時候不會產生 click，按鈕就像壞掉。改成手指在同一顆按鈕上放開就算按到，瀏覽器之後補的那次 click 丟掉
export function fastTap(sel = 'button') {
  const downs = new Map(); let eat = null;
  addEventListener('pointerdown', e => {
    eat = null; if (e.pointerType === 'mouse' || e.target.closest?.('input,textarea,select')) return;
    const el = e.target.closest?.(sel); if (el) downs.set(e.pointerId, { el, x: e.clientX, y: e.clientY });
  }, true);
  addEventListener('pointercancel', e => downs.delete(e.pointerId), true);
  addEventListener('pointerup', e => {
    const d = downs.get(e.pointerId), el = d?.el; downs.delete(e.pointerId); if (!el?.isConnected || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 40) return;   // 滑太遠是在拖，不是按
    const r = el.getBoundingClientRect(), m = 12;   // 手指滑出按鈕也不算
    if (e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) return;
    eat = { x: e.clientX, y: e.clientY, t: performance.now() }; el.click();
  }, true);
  addEventListener('click', e => {
    if (!e.isTrusted || !eat || performance.now() - eat.t > 700 || Math.hypot(e.clientX - eat.x, e.clientY - eat.y) > 30) return;
    eat = null; e.stopImmediatePropagation(); e.preventDefault();
  }, true);
  addEventListener('focusout', () => setTimeout(() => scrollTo(0, 0), 60));   // iPhone：取名字的鍵盤收起來之後，畫面可能還被往上推著，看到的按鈕和按得到的位置對不上
}
