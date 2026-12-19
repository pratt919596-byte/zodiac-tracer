// 音效（2026-12-15）：錄製的 CC0 音效（graybox/sfx/*.mp3，來源見那裡的 來源.txt）。sfx('fire_hit') 播一個；大小聲照設定頁的「音效」滑桿（sfxVol，0＝關）
// 2026-12-14 第一版是程式合成的，聽起來太廉價、太復古，整個換掉
import { sfxVol } from './settings.js';

// 一個聲音＝幾層同時播。每層：[檔名（多個＝每次隨機挑一個，連打才不會像機關槍）, 音量, 播放速度（>1 比較高比較短）, 延遲秒]
// 2026-12-15：使用者覺得其他聲音都不搭，只留指定過的兩個。其他名字照樣可以叫 sfx()，只是不出聲
// 2026-12-18：試聽頁（docs/音效_收集/sfx_試聽/）使用者挑過的，Kenney 疊好的單聲道 mp3；tap、star3、hurt、boss_hit、encounter 都不要，維持不出聲
const SOUNDS = {
  shield: [[['heal2'], 0.7, 1]],                                             // 護盾（2026-12-15 試聽後固定用 heal2）
  dodge: [[['swing2'], 0.5, 1]],                                             // 完美閃避（2026-12-15 試聽後固定用 swing2）
  whoosh: [[['whoosh1', 'whoosh2', 'whoosh3'], 0.5]],                        // 法術飛出去：揮擊聲調低＋衣服摩擦
  charge: [[['charge1', 'charge2', 'charge3'], 0.8]],                        // 蓄力彈打中、岩牆彈回滾石：厚木頭
  roll: [[['roll1', 'roll2', 'roll3'], 0.5]],                                // 翻滾：衣服摩擦
  draw_fail: [[['draw_fail1', 'draw_fail2'], 0.6]],                          // 描星失敗：軟悶擊兩下往下
  fire_hit: [[['fire1', 'fire2', 'fire3'], 0.7]],                            // 火焰爆開（12-15 的原檔）
  fire_cast: [[['fire1', 'fire2', 'fire3'], 0.4, 1.3], [['whoosh1', 'whoosh2', 'whoosh3'], 0.4]],   // 火球從法杖噴出去（2026-12-19）：火焰聲調高變短＋揮出去的風聲；打中是 fire_hit
  wind: [[['wind1', 'wind2', 'wind3'], 0.6]],                                // 風（12-15 的原檔）
  rockwall_up: [[['rockwall1', 'rockwall2'], 0.8]],                          // 岩牆升起：礦石撞擊疊三層
  foe_die: [[['foe_die1', 'foe_die2'], 0.7]],                                // 怪倒下：重擊＋木頭
  battle_start: [[['battle_start'], 0.6]],                                   // 戰鬥開始：拔刀
  levelup: [[['levelup'], 0.6]],                                             // 升級（2026-12-19 使用者選的，Pixabay）
  chest_open: [[['chest_open'], 0.6]],                                       // 開寶箱：木頭嘎吱＋開門
  get_item: [[['coins'], 0.7]],                                              // 拿到東西：錢幣
  buy: [[['coins'], 0.6]],                                                   // 買賣：錢幣（跟 get_item 同一個檔）
  ui_tap: [[['ui_tap1', 'ui_tap2'], 0.35]],                                  // 點按鈕
  ui_open: [[['ui_open'], 0.45]],                                            // 打開背包、商店：翻頁
  ui_close: [[['ui_close'], 0.45]],                                          // 關掉：書放下
  ui_error: [[['ui_error'], 0.5]],                                           // 不能按（星砂不夠）：軟悶擊連兩下
};
export const FILES = [...new Set(Object.values(SOUNDS).flat().flatMap(L => L[0]))];

// 把所有音檔抓下來解碼。ctx＝現場的 AudioContext 或測試用的 OfflineAudioContext。載好一個就能用一個（bufs 邊載邊填），不用等全部
export async function load(ctx, base = new URL('./sfx/', import.meta.url), bufs = {}) {
  await Promise.all(FILES.filter(f => !bufs[f]).map(async f => { try { bufs[f] = await ctx.decodeAudioData(await (await fetch(new URL(f + '.mp3', base))).arrayBuffer()); } catch { /* 少一個檔：那個聲音安靜就好，遊戲照玩 */ } }));
  return bufs;
}
export function play(ctx, bufs, name, t0 = ctx.currentTime, vol = 1) {
  for (const [files, v, rate = 1, delay = 0] of SOUNDS[name] ?? []) {
    const buf = bufs[files[Math.random() * files.length | 0]]; if (!buf) continue;
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; src.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = v * vol;   // 每次音高差一點點
    src.connect(g).connect(ctx.destination); src.start(t0 + delay);
  }
}

let ctx, loading = null;
const bufs = {}, subs = [];   // subs：背景音樂（bgm.js）拿 ctx 用；聲音重開一套的時候會再叫一次
export function onAudio(fn) { subs.push(fn); if (ctx) fn(ctx); }
const fetchAll = () => loading ??= load(ctx, undefined, bufs).finally(() => { loading = null; });   // 沒抓到的下次播的時候再抓
// 2026-12-15：戰鬥頁、背包頁是蓋在島上的 iframe，每場戰鬥都是新的一頁。以前每頁自己開一套聲音：iPhone 要等手指在那一頁放開才出聲、音檔那時才開始抓，
// 每場開頭幾下沒聲音；丟掉的頁的聲音也不一定收得掉，打多場之後 iPhone 不再給開新的，整場沒聲音。
// 現在：島上的遊戲頁（最上層）開一套就好，碰一下畫面就解鎖、先把音檔載好；iframe 裡的頁直接借用（同一個網站才借得到，單獨打開的頁自己開）
const host = () => { try { const t = window.top; return t !== window && t.__sfx ? t.__sfx : null; } catch { return null; } };
// 手機瀏覽器要等玩家碰過畫面才准出聲，這時才建立並開始抓音檔（不拖慢開場）。
// 2026-12-15：原本只聽 pointerdown，手機上沒聲音：觸控的「按下」不算解鎖，要「放開」（pointerup／touchend）或 click 才算
// 2026-12-19：手機的聲音會「壞掉」：接電話、鎖屏、切 app 之後，狀態寫著在播但時間不動，或怎麼叫都叫不回來，以前只能重開遊戲。
// 現在每秒看一次時間有沒有在走。壞了：先自動叫回來；玩家碰過畫面還是不行，下一次碰畫面就整套重開（音檔不用重抓）
let clock = -1, stuck = false, tried = false, sick = 0, reopened = 0, ran = false;
function open() {
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';   // iPhone：跟著靜音鍵，開了靜音就不出聲（2026-12-16 使用者要求；以前是 playback）。只在開的時候設，每碰一下就設一次會打斷聲音
  const old = ctx; ctx = new AudioContext(); clock = -1; stuck = tried = false; sick = 0;
  try { old?.close().catch(() => {}); } catch { /* 壞掉的關不掉也沒關係 */ }
  fetchAll(); for (const fn of subs) fn(ctx);
}
function unlock(e) {
  const h = host(); if (h) return h.unlock(e);   // iframe 裡碰的也算：在同一個觸控事件裡叫上層接回來
  try {
    if (!ctx) open();
    if (ctx.state === 'running' && !stuck) return;
    const real = !!e && e.type !== 'pointerdown';   // 手指「放開」才算解鎖
    if (real && tried && sick >= 2 && reopened < 3) { reopened++; open(); }   // 叫過了、過了兩秒還是沒聲音
    if (real && !tried) { tried = true; sick = 0; }
    if (ctx.state === 'running') ctx.suspend().catch(() => {});   // 時間卡住的：停掉再開
    ctx.resume().catch(() => {});
  } catch { /* 沒有聲音裝置：安靜就好 */ }
}
setInterval(() => {
  if (!ctx || document.hidden) return;
  const t = ctx.currentTime, ok = ctx.state === 'running' && t !== clock;
  stuck = ctx.state === 'running' && t === clock; clock = t;
  if (ok) { ran = true; tried = false; sick = reopened = 0; return; }
  if (tried) sick++;
  if (ran && !stuck) ctx.resume().catch(() => {});   // 響過的：不用等玩家碰，自己試著接回來
}, 1000);
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, unlock, { capture: true });
// 跳去別的 app：自己先停（不會在背景繼續放音樂），回來再接；接不回來的（iPhone 要等手指碰一下）由上面那些補
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {}); else { clock = -1; unlock(); }
});
export const prepare = () => { if (!host()) unlock(); };   // 開場載完就先開好、音檔先載好：玩家第一次碰畫面就有聲音，不是碰了才開始下載
export function sfx(name, vol = 1) {
  const h = host(); if (h) return h.sfx(name, vol);
  const k = sfxVol(); if (!ctx || k <= 0) return;
  if ((SOUNDS[name] ?? []).some(L => L[0].some(f => !bufs[f]))) fetchAll();   // 上次沒抓到的：再抓一次
  if (ctx.state === 'running') return play(ctx, bufs, name, ctx.currentTime, vol * k);
  const t0 = performance.now(); ctx.resume().then(() => { if (performance.now() - t0 < 400) play(ctx, bufs, name, ctx.currentTime, vol * k); }, () => {});   // 被停掉的時候：先接回來再播；隔太久才接回來的就算了，不然會一次全部響
}
export const NAMES = Object.keys(SOUNDS);
export const sfxState = () => host()?.state() ?? ({ ctx: ctx?.state ?? '還沒建立', loaded: Object.keys(bufs).length, total: FILES.length, vol: sfxVol(), stuck, sick, reopened });   // 音效測試頁用
if (window.top === window) window.__sfx = { sfx, unlock, state: sfxState };   // 給 iframe 裡的頁借用
