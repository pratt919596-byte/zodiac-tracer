// 設定頁（docs/介面/設定.html）存在 localStorage star:settings 的東西：每次用的時候現讀，改了設定不用重新載入
// 版本號：開發時是 dev；python deploy.py 部署時換成「月日-時分」。畫面角落和回報內容（設定.html）都用這個
export const VERSION = '1220-1113';
// 測試用的網址參數（?reset 清存檔、?flags= 跳關、?all 傳送石全開）只有在自己電腦上才有效；線上版一律不理（2026-12-15：連結被亂傳時，點到的人存檔會不見）
export const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
// 線上版剛更新的 10 分鐘內，手機會拿到新舊混在一起的檔案（GitHub Pages 每個檔案都暫存 10 分鐘），按鈕沒反應、模型怪怪的（2026-12-15）。
// 每次開頁面都跳過暫存讀一次這個檔案的版本號：跟手上這份不一樣，就把這個分頁用過的程式檔和介面頁全部重抓（存回暫存），再重新整理一次。
// shortcut: 只看 settings.js 新不新；別的檔案比它晚過期就抓不到（同一頁一起載入的，過期時間差不多）。真的漏掉再讓每個 import 都帶版本號（要改 deploy.py）
export const fresh = VERSION === 'dev' ? null : (async () => {
  const now = (await (await fetch(import.meta.url.split('?')[0], { cache: 'no-store' })).text()).match(/VERSION = '([^']*)'/)?.[1];
  if (!now || now === VERSION || sessionStorage.getItem('star:fresh') === now) return false;
  sessionStorage.setItem('star:fresh', now);   // 同一個版本只重來一次，不會一直重新整理
  const same = w => { try { return w.location.origin === location.origin; } catch { return false; } }, top = same(window.top) ? window.top : window;
  const wins = [top, ...Array.from(top.frames)].filter(same), code = /\.(js|html|json|css)(\?|#|$)/i;
  const urls = new Set([...wins.flatMap(w => [w.location.href.split('#')[0], ...w.performance.getEntriesByType('resource').map(e => e.name)]),
    ...['商店與背包', '戰鬥介面', '星圖手冊', '設定'].map(n => new URL(`../docs/介面/${n}.html`, import.meta.url).href)]);   // 還沒打開過的介面頁也先換新
  await Promise.all([...urls].filter(u => u.startsWith(location.origin) && code.test(u)).map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
  top.location.reload();
  return true;
})().catch(() => false);
export const setting = (k, def) => { try { return JSON.parse(localStorage.getItem('star:settings'))?.[k] ?? def; } catch { return def; } };
// 文字速度：每秒幾個字（0＝一次全部出來）
export const textCps = () => ({ slow: 20, mid: 40, fast: 80, now: 0 })[setting('text', 'mid')] ?? 40;
export const shakeOn = () => setting('shake', true) !== false;
export const sfxVol = () => Math.max(0, Math.min(1, setting('sfx', 80) / 100));   // 設定頁「音效」滑桿：0～1，0＝關
// 搖桿大小和高度：用 transform 縮放、往上移（以左下角為準），拖曳的判斷照縮放後的外框，不用改
export function applyStick(el) {
  const k = { s: 0.8, m: 1, l: 1.3 }[setting('stick', 'm')] ?? 1, up = { low: 0, mid: 60, high: 130 }[setting('stickUp', 'low')] ?? 0;
  el.style.transformOrigin = 'left bottom'; el.style.transform = `translateY(${-up}px) scale(${k})`;
}
