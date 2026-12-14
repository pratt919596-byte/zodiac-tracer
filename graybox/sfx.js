// 音效（2026-12-15）：錄製的 CC0 音效（graybox/sfx/*.mp3，來源見那裡的 來源.txt）。sfx('fire_hit') 播一個；設定頁可以關（soundOn）
// 2026-12-14 第一版是程式合成的，聽起來太廉價、太復古，整個換掉
import { soundOn } from './settings.js';

// 一個聲音＝幾層同時播。每層：[檔名（多個＝每次隨機挑一個，連打才不會像機關槍）, 音量, 播放速度（>1 比較高比較短）, 延遲秒]
const SOUNDS = {
  tap: [[['hit_m1', 'hit_m2', 'hit_m3'], 0.35, 1.5]],                       // 法杖小星星打中：輕、高
  star3: [[['hit_h2', 'hit_h3'], 0.55, 1.25], [['ding'], 0.25, 1.3, 0.03]],  // 第三下星爆
  charge: [[['hit_h1', 'hit_h2', 'hit_h3'], 0.9, 0.85]],                     // 蓄力射擊打中：重、低
  whoosh: [[['swing1', 'swing2', 'swing3'], 0.4, 0.8]],                      // 法術飛出去
  fire_hit: [[['fire1', 'fire2', 'fire3'], 0.9, 1]],                         // 火球爆開
  wind: [[['wind1', 'wind2', 'wind3'], 0.8, 1]],                             // 旋風捲一圈
  shield: [[['heal1', 'heal2'], 0.7, 1]],                                    // 護盾
  hurt: [[['hit_m1', 'hit_m2', 'hit_m3'], 0.7, 0.75]],                       // 主角被打到：同一組撞擊聲放慢變悶
  dodge: [[['shing'], 0.5, 1.2]],                                            // 完美閃避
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
// 手機瀏覽器要等玩家碰過畫面才准出聲：第一次碰到時建立／喚醒，這時才開始抓音檔（不拖慢開場）
addEventListener('pointerdown', () => { try { if (!ctx) { ctx = new AudioContext(); load(ctx).then(b => bufs = b); } if (ctx.state === 'suspended') ctx.resume(); } catch { /* 沒有聲音裝置：安靜就好 */ } }, { capture: true });
export function sfx(name, vol = 1) { if (ctx?.state === 'running' && soundOn()) play(ctx, bufs, name, ctx.currentTime, vol); }
