// 背景音樂（2026-12-18）：graybox/bgm/<編號>.mp3，編號和曲子見 docs/配樂清單.md「你選定的」。只在島上的遊戲頁（最上層）播，跟音效共用同一個 AudioContext（sfx.js）
// 大小聲照設定頁的「背景音樂」滑桿（bgm，0＝關），整體大約是音效的三分之一
// home(編號)：這座島平常放的；play(編號)：暫時換掉（標題、戰鬥、劇情緊張）；back()：回到 home
// sting(編號)：任務完成、重要道具、稀有掉落的短旋律：原本的曲子不停，只是先小聲，放完再回來
// dim(true)：解封前變暗（切掉高音、小聲一點）；jingle(編號)：放一次不循環（解封），先把音樂收掉
// 變速過的曲子是用 rubberband 先做好的檔，這裡一律原速播（在這裡調速度會變調）
import { onAudio } from './sfx.js';
import { setting } from './settings.js';

const BASE = 0.35, FADE = 1, FIRST_FADE = 0.8, DIM_HZ = 900, DIM_GAIN = 0.6;
const INTRO = [];   // 循環段前面另有前奏檔（<編號>_intro.mp3）的曲子：第一次播先放前奏。只有 GegX 的有，2026-12-19 停用，現在沒有
// 剪好的循環檔（2026-12-19）：從頭播到第二個數字，跳回第一個數字繼續（秒）；接點的交叉淡入已經做在檔案裡。沒列的：整首循環
const LOOP = { bgm_title: [21.9877, 93.4792], bgm_isle_hengjia: [23.503, 136.7092], bgm_isle_tianheng: [39.259, 160.1214], bgm_battle: [39.589, 97.02], bgm_boss: [48.3557, 100.4533], bgm_shop: [15.839, 137.5555], bgm_isle_zongwang: [26.8437, 77.8273], bgm_isle_liuti: [6.8783, 118.4634], bgm_merchant: [33.893, 139.9053], bgm_story_tense: [11.0763, 62.7684], bgm_starmap: [56.0264, 113.1703], bgm_battle_elite: [18.6985, 75.1691], bgm_beach: [0.15, 44.9722], bgm_story_shuo: [0.15, 64.15] };
// 各檔的響度（LUFS，ffmpeg 的 ebur128 量的）：原檔從 -11 到 -30 都有，播的時候全部拉到 -18。換曲子要重量、改這裡
const LUFS = { bgm_title: -17.1, bgm_isle_hengjia: -17.1, bgm_isle_tianheng: -17.2, bgm_isle_zongwang: -16.8, bgm_isle_liuti: -16.8, bgm_battle: -17.4, bgm_boss: -17.5, bgm_shop: -18.5, bgm_story_tense: -8.8, jingle_win: -18.2, jingle_lose: -17.2, jingle_inn: -17.5, bgm_merchant: -13.9, bgm_starmap: -19.1, bgm_battle_elite: -9.1, bgm_story_sad: -17.2, bgm_story_grandpa: -17.2, jingle_unseal: -13.7, jingle_keyitem: -14.1, jingle_quest: -14.9, jingle_rare: -9.6, bgm_story_shuo: -10.5, jingle_opening: -20.2, bgm_beach: -20.2 };   // bgm_beach 實際是 -24.2：海浪故意比音樂小聲，跟開頭動畫裡的海浪一樣大
const level = name => 10 ** ((-18 - (LUFS[name] ?? -18)) / 20);
const base = new URL('./bgm/', import.meta.url);
const vol = () => Math.max(0, Math.min(1, setting('bgm', 70) / 100));

let ctx = null, bus, lp, duck, stinging = 0, homeName = null, temp = null, now = null, dimmed = false, once = false, fails = 0;   // once：現在放的是只放一次的短旋律
// 解碼後的音檔很大（3 分鐘的立體聲約 65 MB），手機記憶體吃不消：只留最近用的兩首
// shortcut: 長的曲子（2～3 分鐘）整首解碼；手機真的當掉再改成分段解碼或轉單聲道
const cache = new Map(), bytes = new Map();   // bytes：還沒解碼的 mp3（一首 2～3 MB），留著就不用再下載
function grab(name) {
  if (!bytes.has(name)) {
    const p = fetch(new URL(name + '.mp3', base), { signal: AbortSignal.timeout?.(30000) }).then(r => r.ok ? r.arrayBuffer() : Promise.reject());   // 30 秒還沒下載完：當作失敗，等一下重抓
    bytes.set(name, p); p.catch(() => bytes.delete(name));
  }
  return bytes.get(name).then(b => b.slice(0));   // 解碼會把原本那份用掉，給它一份拷貝
}
function load(name) {
  if (cache.has(name)) { const p = cache.get(name); cache.delete(name); cache.set(name, p); return p; }
  const p = grab(name).then(a => ctx.decodeAudioData(a));
  cache.set(name, p); p.then(() => { p.done = true; }, () => { if (cache.get(name) === p) cache.delete(name); });
  const big = [...cache.keys()].filter(n => !n.startsWith('jingle_')); if (big.length > 2) cache.delete(big[0]);   // 短旋律只有幾秒，不佔名額（不然每打完一場，島上的曲子都要重抓）
  return p;
}
const loadIntro = name => fetch(new URL(name + '_intro.mp3', base)).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(a => ctx.decodeAudioData(a));

// 頭尾的靜音（mp3 編碼多出來的）不算進循環，接回開頭才不會頓一下
function edges(buf) {
  const d = buf.getChannelData(0); let a = 0, z = d.length - 1;
  while (a < z && Math.abs(d[a]) < 1e-3) a++;
  while (z > a && Math.abs(d[z]) < 1e-3) z--;
  return [a / buf.sampleRate, (z + 1) / buf.sampleRate];
}

function setup(c) {
  if (ctx) { if (now?.g) remember(now); now = null; for (const [k, p] of cache) if (!p.done) cache.delete(k); }   // 聲音重開了一套（sfx.js）：舊的接點都不能用，從剛才的地方重新放
  ctx = c; lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; bus = ctx.createGain(); duck = ctx.createGain(); stinging = 0;
  lp.connect(duck).connect(bus).connect(ctx.destination);
  applyDim(0); applyVol();
  if (!once) start(want());
}
const want = () => temp ?? homeName;
const dark = () => dimmed && !!want()?.startsWith('bgm_isle_');   // 只有島上的曲子變暗；標題、戰鬥、劇情、室內的照常
function applyVol() { if (bus) bus.gain.setTargetAtTime(vol() * BASE * (dark() ? DIM_GAIN : 1), ctx.currentTime, 0.1); }
function applyDim(sec) {
  if (!lp) return;
  const t = ctx.currentTime, f = dark() ? DIM_HZ : 20000;
  lp.frequency.cancelScheduledValues(t); lp.frequency.setValueAtTime(lp.frequency.value, t);
  sec ? lp.frequency.exponentialRampToValueAtTime(f, t + sec) : lp.frequency.setValueAtTime(f, t);
  applyVol();
}

// 島上的曲子被換掉時記住播到第幾秒，回來從那裡接著放（2026-12-19）；戰鬥、室內等其他曲子每次從頭。換島、重開遊戲是新的一頁，也從頭
const resume = new Map();
function remember(o) {
  if (!o.name?.startsWith('bgm_isle_') || !o.srcs?.[0]) return;
  const { loopStart: a, loopEnd: b } = o.srcs[0]; let p = o.from + ctx.currentTime - o.t0;
  if (p < o.from) return;   // 還在放前奏：不記，回來照樣從前奏開始
  if (p >= b) p = a + (p - a) % (b - a);
  resume.set(o.name, p);
}
// 換曲：舊的淡出、新的淡入（第一次播短一點）。同一首在播就不動
async function start(name) {
  if (!ctx || now?.name === name) return;
  const old = now; now = name ? { name } : null;
  if (old?.g) fadeOut(old);
  if (!name || vol() <= 0) { if (now) now.muted = true; return; }   // 關掉音樂：不抓檔
  const me = now, from = resume.get(name);
  let buf, ibuf = null;
  try { [buf, ibuf] = await Promise.all([load(name), INTRO.includes(name) && from === undefined ? loadIntro(name).catch(() => null) : null]); } catch {   // 下載或解碼失敗（訊號不好、手機記憶體不夠）：5 秒後再試，最多 5 次。以前失敗一次，這首就一直沒有聲音
    if (now !== me) return;
    now = null; if (++fails <= 5) setTimeout(() => { if (!now && !once && want() === name) start(name); }, 5000);
    return;
  }
  fails = 0;
  if (now !== me) return;   // 載的時候又換了
  const g = ctx.createGain(), lv = level(name), t = ctx.currentTime, src = ctx.createBufferSource();
  g.connect(lp); src.buffer = buf; src.loop = true; const head = from ?? (LOOP[name] ? 0 : edges(buf)[0]); [src.loopStart, src.loopEnd] = LOOP[name] ?? edges(buf); src.connect(g);
  me.g = g; me.srcs = [src]; me.from = head; me.t0 = t + (ibuf?.duration ?? 0);
  if (ibuf) {   // 前奏本身就是淡入，不用再淡
    const i = ctx.createBufferSource(); i.buffer = ibuf; i.connect(g); i.start(t); me.srcs.push(i);
    g.gain.setValueAtTime(lv, t); src.start(t + ibuf.duration, head);
  } else {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + (old ? FADE : FIRST_FADE)); src.start(t, head);
  }
  if (name.startsWith('bgm_isle_')) for (const n of ['bgm_battle', 'bgm_battle_elite', 'jingle_win', 'jingle_lose', 'jingle_inn', 'jingle_quest', 'jingle_keyitem', 'jingle_rare']) grab(n).catch(() => {});
  if (name === 'bgm_beach') for (const n of ['bgm_story_shuo', 'jingle_keyitem']) grab(n).catch(() => {});   // 走幾步朔就出來了   // 先下載好：以前碰到怪才開始抓，手機上打完了戰鬥曲還沒出來
}
function fadeOut(o, sec = FADE) {
  remember(o);
  const t = ctx.currentTime; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + sec);
  for (const s of o.srcs) try { s.stop(t + sec + 0.05); } catch {}
}

export function home(name) { if (homeName !== name) { homeName = name; if (!temp) applyDim(FADE); } if (!temp) start(name); }
export function play(name) { once = false; temp = name; applyDim(FADE); start(name); }
export function back() { once = false; temp = null; applyDim(FADE); start(homeName); }
export const ready = async name => { if (vol() > 0) await (ctx ? load(name) : grab(name)).catch(() => {}); };   // 聲音還沒開：先下載就好   // 先抓好，要放的時候才不會慢半拍
export function dim(on) { if (dimmed === on) return; dimmed = on; applyDim(3); }
// 放一次（解封、勝利的短旋律）：音樂先收掉；wait：等幾秒才開始放，原本的曲子用這段時間慢慢收；sync：要跟影片對時間的，晚載好就從中間接著放；回傳的函式＝淡出收掉（影片播完叫），之後由 back() 接回島上的曲子
export function jingle(name, wait = 0, sync = false) {
  once = true; temp = name; applyDim(0.5); const old = now; now = { name }; if (old?.g) fadeOut(old, Math.max(0.5, wait));
  if (!ctx || vol() <= 0) return () => {};
  const me = now, at = ctx.currentTime + wait;
  load(name).then(buf => {
    if (now !== me) return;
    const g = ctx.createGain(), s = ctx.createBufferSource(); s.buffer = buf; g.gain.value = level(name); g.connect(bus); s.connect(g); s.start(at, sync ? Math.max(0, ctx.currentTime - at) : 0);   // 不經過變暗的濾波：解封的那一刻是亮的
    me.g = g; me.srcs = [s];
  }, () => {});
  return () => { if (me.g && now === me) { fadeOut(me, 1.5); now = { name: null }; } };
}
export function sting(name) {
  if (!ctx || vol() <= 0 || once || stinging > ctx.currentTime) return;   // 正在放勝利、睡一晚，或上一段還沒放完：不疊
  const t0 = ctx.currentTime, c = ctx; stinging = t0 + 2;
  load(name).then(buf => {
    if (ctx !== c || once || ctx.currentTime > t0 + 2) return;   // 太慢才載好：不放了，免得講到別的事才響
    const t = ctx.currentTime, g = ctx.createGain(), s = ctx.createBufferSource(); s.buffer = buf; g.gain.value = level(name); g.connect(bus); s.connect(g); s.start();
    duck.gain.setTargetAtTime(0.2, t, 0.08); duck.gain.setTargetAtTime(1, t + buf.duration - 0.6, 0.5); stinging = t + buf.duration;
  }, () => {});
}
export const bgmState = () => ({ ctx: ctx?.state ?? '還沒建立', home: homeName, temp, now: now?.name ?? null, dimmed, dark: dark(), playing: !!now?.g, stinging: !!ctx && stinging > ctx.currentTime, duck: duck?.gain.value, from: now?.from, resume: Object.fromEntries(resume), vol: vol(), cached: [...cache.keys()] });   // 測試用

// 設定頁（iframe）改了滑桿：別的頁改 localStorage 會收到 storage 事件
addEventListener('storage', e => { if (e.key !== 'star:settings' || !ctx) return; applyVol(); if (now?.muted && vol() > 0) { const n = now.name; now = null; start(n); } });
onAudio(setup);
