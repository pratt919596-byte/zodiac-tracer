// 音效（2026-12-14 試做）：全部用程式合成，沒有音檔。sfx('fire_hit') 播一個；設定頁可以關（soundOn）
// shortcut: 只有振盪器＋雜訊，聽起來偏電子；要更有質感時，把 SOUNDS 裡那幾個換成錄製的音檔
import { soundOn } from './settings.js';

// 一個聲音＝幾層。音：[波形, 開始頻率, 結束頻率, 長度秒, 音量, 延遲秒]；雜訊：['noise', 濾波器種類, 開始頻率, 結束頻率, 長度, 音量, 延遲]
const SOUNDS = {
  tap: [['triangle', 950, 520, 0.07, 0.5], ['noise', 'highpass', 3000, 3000, 0.04, 0.3]],                                   // 法杖小星星打中
  star3: [['triangle', 700, 1400, 0.1, 0.3], ['sine', 1400, 2100, 0.16, 0.2, 0.05], ['noise', 'highpass', 2500, 2500, 0.08, 0.15]],   // 第三下星爆
  charge: [['sine', 190, 55, 0.24, 0.6], ['triangle', 900, 300, 0.12, 0.25], ['noise', 'lowpass', 2400, 300, 0.2, 0.3]],              // 蓄力射擊打中
  whoosh: [['noise', 'bandpass', 500, 1800, 0.22, 1.6]],                                                                      // 法術飛出去
  fire_hit: [['noise', 'lowpass', 2200, 140, 0.5, 0.55], ['sine', 150, 42, 0.4, 0.6], ['sawtooth', 320, 90, 0.14, 0.14]],              // 火球爆開
  wind: [['noise', 'bandpass', 500, 2600, 0.3, 1.6], ['noise', 'bandpass', 2600, 700, 0.35, 1.2, 0.25], ['sine', 520, 880, 0.5, 0.12]], // 旋風捲一圈
  shield: [['sine', 523, 523, 0.3, 0.22], ['sine', 784, 784, 0.3, 0.2, 0.07], ['sine', 1047, 1047, 0.45, 0.18, 0.14]],                 // 護盾：三個音往上
  hurt: [['sawtooth', 230, 85, 0.2, 0.28], ['noise', 'lowpass', 900, 200, 0.14, 0.35]],                                        // 主角被打到
  dodge: [['sine', 1250, 1900, 0.14, 0.25], ['sine', 1900, 2500, 0.2, 0.15, 0.08]],                                            // 完美閃避
  perfect: [['sine', 1568, 1568, 0.35, 0.16, 0.04], ['sine', 2093, 2093, 0.4, 0.12, 0.1]],                                     // 畫得很準：多一聲叮
};

let noiseBuf;
// 把一個聲音排進 ctx（現場的 AudioContext 或測試用的 OfflineAudioContext），t0＝開始的時間
export function render(ctx, name, t0 = ctx.currentTime, vol = 1) {
  for (const L of SOUNDS[name] ?? []) {
    const noise = L[0] === 'noise', [f0, f1, dur, v, delay = 0] = noise ? L.slice(2) : L.slice(1), t = t0 + delay, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);   // 快起、指數衰減：聽起來才像「打到」
    let src;
    if (noise) {
      noiseBuf ??= (() => { const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
      src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = L[1]; f.Q.value = L[1] === 'bandpass' ? 1.6 : 0.7; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); src.connect(f).connect(g);
    } else { src = ctx.createOscillator(); src.type = L[0]; src.frequency.setValueAtTime(f0, t); src.frequency.exponentialRampToValueAtTime(f1, t + dur); src.connect(g); }
    g.connect(ctx.destination); src.start(t); src.stop(t + dur + 0.02);
  }
}

let ctx;
// 手機瀏覽器要等玩家碰過畫面才准出聲：第一次碰到時建立／喚醒
addEventListener('pointerdown', () => { try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); } catch { /* 沒有聲音裝置：安靜就好 */ } }, { capture: true });
export function sfx(name, vol = 1) { if (ctx?.state === 'running' && soundOn()) render(ctx, name, ctx.currentTime, vol * 0.6); }
