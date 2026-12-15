// 設定頁（docs/介面/設定.html）存在 localStorage star:settings 的東西：每次用的時候現讀，改了設定不用重新載入
// 版本號：開發時是 dev；python deploy.py 部署時換成「月日-時分」。畫面角落和回報內容（設定.html）都用這個
export const VERSION = '1215-1704';
// 測試用的網址參數（?reset 清存檔、?flags= 跳關、?all 傳送石全開）只有在自己電腦上才有效；線上版一律不理（2026-12-15：連結被亂傳時，點到的人存檔會不見）
export const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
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
