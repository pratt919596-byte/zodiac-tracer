// 音效（2026-12-15）：錄製的 CC0 音效（graybox/sfx/*.mp3，來源見那裡的 來源.txt）。sfx('fire_hit') 播一個；大小聲照設定頁的「音效」滑桿（sfxVol，0＝關）
// 2026-12-14 第一版是程式合成的，聽起來太廉價、太復古，整個換掉
import { sfxVol } from './settings.js';

// 一個聲音＝幾層同時播。每層：[檔名（多個＝每次隨機挑一個，連打才不會像機關槍）, 音量, 播放速度（>1 比較高比較短）, 延遲秒]
const SOUNDS = {
  tap: [[['hit_m1', 'hit_m2', 'hit_m3'], 0.35, 1.5]],                       // 法杖小星星打中：輕、高
  star3: [[['hit_h2', 'hit_h3'], 0.55, 1.25], [['ding'], 0.25, 1.3, 0.03]],  // 第三下星爆
  charge: [[['hit_h1', 'hit_h2', 'hit_h3'], 0.9, 0.85]],                     // 蓄力射擊打中：重、低
  whoosh: [[['swing1', 'swing2', 'swing3'], 0.4, 0.8]],                      // 法術飛出去
  fire_hit: [[['fire1', 'fire2', 'fire3'], 0.9, 1]],                         // 火球爆開
  wind: [[['wind1', 'wind2', 'wind3'], 0.8, 1]],                             // 旋風捲一圈
  shield: [[['heal2'], 0.7, 1]],                                             // 護盾（2026-12-15 試聽後固定用 heal2）
  hurt: [[['hit_m1', 'hit_m2', 'hit_m3'], 0.7, 0.75]],                       // 主角被打到：同一組撞擊聲放慢變悶
  dodge: [[['swing2'], 0.5, 1]],                                             // 完美閃避（2026-12-15 試聽後固定用 swing2）
  perfect: [[['ding'], 0.5, 1, 0.05]],                                       // 畫得很準：多一聲叮
};
export const FILES = [...new Set(Object.values(SOUNDS).flat().flatMap(L => L[0]))];

// 把所有音檔抓下來解碼。ctx＝現場的 AudioContext 或測試用的 OfflineAudioContext
export async function load(ctx, base = new URL('./sfx/', import.meta.url)) {
  const bufs = {};
  await Promise.all(FILES.map(async f => { try { bufs[f] = await ctx.decodeAudioData(await (await fetch(new URL(f + '.mp3', base))).arrayBuffer()); } catch { /* 少一個檔：那個聲音安靜就好，遊戲照玩 */ } }));
  return bufs;
}
export function play(ctx, bufs, name, t0 = ctx.currentTime, vol = 1) {
  for (const [files, v, rate = 1, delay = 0] of SOUNDS[name] ?? []) {
    const buf = bufs[files[Math.random() * files.length | 0]]; if (!buf) continue;
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; src.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = v * vol;   // 每次音高差一點點
    src.connect(g).connect(ctx.destination); src.start(t0 + delay);
  }
}

let ctx, bufs = {};
// 2026-12-15：戰鬥頁、背包頁是蓋在島上的 iframe，每場戰鬥都是新的一頁。以前每頁自己開一套聲音：iPhone 要等手指在那一頁放開才出聲、音檔那時才開始抓，
// 每場開頭幾下沒聲音；丟掉的頁的聲音也不一定收得掉，打多場之後 iPhone 不再給開新的，整場沒聲音。
// 現在：島上的遊戲頁（最上層）開一套就好，碰一下畫面就解鎖、先把音檔載好；iframe 裡的頁直接借用（同一個網站才借得到，單獨打開的頁自己開）
const host = () => { try { const t = window.top; return t !== window && t.__sfx ? t.__sfx : null; } catch { return null; } };
// 手機瀏覽器要等玩家碰過畫面才准出聲，這時才建立並開始抓音檔（不拖慢開場）。
// 2026-12-15：原本只聽 pointerdown，手機上沒聲音：觸控的「按下」不算解鎖，要「放開」（pointerup／touchend）或 click 才算
function unlock() {
  const h = host(); if (h) return h.unlock();   // iframe 裡碰的也算：在同一個觸控事件裡叫上層接回來
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';   // iPhone：開著靜音鍵也出聲（遊戲音效，不是提示音）
    if (!ctx) { ctx = new AudioContext(); load(ctx).then(b => bufs = b); }
    if (ctx.state !== 'running') ctx.resume();
  } catch { /* 沒有聲音裝置：安靜就好 */ }
}
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, unlock, { capture: true });
// 2026-12-15：跳去別的 app 再回來，手機會把聲音停掉。回到畫面就試著接回來；接不回來的（iPhone 要等手指碰一下）由上面那排和 sfx 自己補
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) unlock(); });
export function sfx(name, vol = 1) {
  const h = host(); if (h) return h.sfx(name, vol);
  const k = sfxVol(); if (!ctx || k <= 0) return;
  if (ctx.state === 'running') play(ctx, bufs, name, ctx.currentTime, vol * k);
  else ctx.resume().then(() => play(ctx, bufs, name, ctx.currentTime, vol * k), () => {});   // 被停掉的時候：先接回來再播，這一聲不漏
}
export const NAMES = Object.keys(SOUNDS);
export const sfxState = () => host()?.state() ?? ({ ctx: ctx?.state ?? '還沒建立', loaded: Object.keys(bufs).length, total: FILES.length, vol: sfxVol() });   // 音效測試頁用
if (window.top === window) window.__sfx = { sfx, unlock, state: sfxState };   // 給 iframe 裡的頁借用
