// 存檔（docs/系統設計.md §7），全部存在手機（localStorage）：
// - 目前的狀態：star:hero（主角的 HP、MP、星砂、道具、裝備、外觀）＋ story:<島>（劇情旗標）。一有變動就寫，背包、商店頁（iframe）讀寫同一份
// - 記錄檔 star:slots：最多 5 個。在記錄點（宿屋住一晚）自己選一格存（主角＋所有島的劇情旗標＋在哪間宿屋醒來、時間）；star:slot＝這一輪是從哪一格讀的
// - 2026-12-13 拿掉中斷記錄和「回到標題畫面」：關掉、重新整理就回到標題畫面，只能從記錄檔接著玩（沒記錄就是重玩）。
//   只有遊戲自己要重新整理（換 3D 效果、體力耗盡）時，用 sessionStorage 帶著目前的狀態和位置過去（keep）
import { LOCAL } from './settings.js';
const params = new URLSearchParams(location.search);
export const NEW_HERO = () => ({
  lv: 1, hp: 100, maxHp: 100, mp: 50, maxMp: 50, money: 50,   // Lv1：HP 100、MP 50（系統設計 §3）；序章宿屋一晚 20 星砂
  base: { 攻擊: 10, 魔攻: 10, 防禦: 10, HP: 100, 速度: 100 },
  bag: { hp_s: 2 }, gear: [], eq: { weapon: 'w0', robe: 'r0', shoes: 's0', acc: [null, null, null] }, quick: ['hp_s', null, null],   // 一開始穿著旅人法袍、草編鞋（2026-12-11）
  look: {},
});
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const hero = () => ({ ...NEW_HERO(), ...read('star:hero') });
export const saveHero = h => localStorage.setItem('star:hero', JSON.stringify(h));
// 主角性別：新的冒險時在標題畫面選，存在 star:hero.gender；網址 ?hero=girl 可以蓋過（測試用）
export const heroKind = () => params.get('hero') || hero().gender || 'boy';
// 名字：Y02 朔丟手冊時取（story.js askName）。會塞進對話的 HTML，所以拿掉標籤會用到的字元、空白，最多 8 個字；空的就用預設
export const cleanName = s => String(s ?? '').replace(/[<>&"'`\s]/g, '').slice(0, 8) || '阿斯克';
console.assert(cleanName(' <b>小明</b> ') === 'b小明/b' && cleanName('') === '阿斯克', 'cleanName');
export const SLOTS = 5;
export const slots = () => { const s = read('star:slots') ?? []; return Array.from({ length: SLOTS }, (_, i) => s[i] ?? null); };
export const curSlot = () => { const v = localStorage.getItem('star:slot'); return v !== null && slots()[+v] ? +v : -1; };   // 這一輪是從哪一格讀的（沒有＝-1）
{ const old = read('star:save'); if (old && !read('star:slots')) localStorage.setItem('star:slots', JSON.stringify([old])); localStorage.removeItem('star:save'); localStorage.removeItem('star:suspend'); }   // 舊版的一個記錄 → 記錄 1
export const hasProgress = () => slots().some(Boolean);   // 標題畫面的「繼續冒險」：有記錄檔才出現
const wipe = () => { for (const k of [...storyKeys(), 'star:hero', 'star:slot']) localStorage.removeItem(k); };   // 只清目前的狀態，記錄檔留著
// 新的冒險：清掉目前的狀態（記錄檔不動），記下性別；換頁後 boot 看到 star:new 就從頭開始
export function newGame(gender, sawIntro) { wipe(); saveHero({ ...NEW_HERO(), gender }); sessionStorage.setItem('star:new', sawIntro ? 'intro' : '1'); }   // sawIntro：開頭動畫已經在標題畫面播過了
export let freshStart = false;   // 這一頁是剛選完「新的冒險」或體力耗盡：不再顯示標題畫面，直接開場
export let revived = false, introDone = false;   // introDone：開頭動畫在標題畫面播過了   // 體力耗盡、沒有記錄，從海邊重新開始：不再播開頭動畫
// 體力耗盡（戰鬥 HP 歸零，2026-12-12）：有正式記錄就回到宿屋那一晚（主角、劇情旗標都回到那時候）；沒有就整個回到海邊剛醒來（留性別）。呼叫完重新整理頁面
export function fallBack() {
  if (curSlot() < 0) { const gender = hero().gender; wipe(); saveHero({ ...NEW_HERO(), gender }); }
  sessionStorage.setItem('star:new', 'ko');
}
const storyKeys = () => Object.keys(localStorage).filter(k => k.startsWith('story:'));
const snapshot = () => ({ hero: hero(), story: Object.fromEntries(storyKeys().map(k => [k, localStorage.getItem(k)])) });
function restore(s) {
  saveHero(s.hero);
  for (const k of storyKeys()) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(s.story)) localStorage.setItem(k, v);
}
export function writeSave(isle, at, i) {   // 存進第 i 格（0 起算），之後體力耗盡就回到這一格
  const s = slots(); s[i] = { ...snapshot(), isle, at, time: Date.now() };
  localStorage.setItem('star:slots', JSON.stringify(s)); localStorage.setItem('star:slot', String(i));
}
export function loadSlot(i) {   // 標題畫面選了記錄檔：換成那時候的狀態，回傳要去哪座島（呼叫完換頁）
  const sv = slots()[i]; restore(sv); localStorage.setItem('star:slot', String(i)); sessionStorage.setItem('star:new', 'load'); return sv.isle;
}
// 存檔搬家（2026-12-14）：測試網址一換，手機瀏覽器就當成另一個網站，讀不到舊存檔。所有 star:、story: 的資料打包成一段文字（ZT1. 開頭），到新的那邊貼回去（設定頁；固定網址之後主要是 iPhone 的 Safari → 主畫面版）
const MOVE = 'ZT1.', ours = k => /^(star|story):/.test(k);
export function exportCode() {
  const o = Object.fromEntries(Object.keys(localStorage).filter(ours).map(k => [k, localStorage.getItem(k)]));
  let s = ''; for (const c of new TextEncoder().encode(JSON.stringify(o))) s += String.fromCharCode(c);   // 名字是中文：先轉成 UTF-8 再 btoa
  return MOVE + btoa(s);
}
export function importCode(code) {   // 玩家貼上來的文字：格式不對就回傳 false，原本的存檔一點都不動
  const c = String(code ?? '').replace(/\s/g, ''); let o;
  if (!c.startsWith(MOVE)) return false;
  try { o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.slice(MOVE.length)), ch => ch.charCodeAt(0)))); } catch { return false; }
  if (!o || typeof o !== 'object' || Array.isArray(o) || !Object.keys(o).length) return false;
  if (!Object.entries(o).every(([k, v]) => ours(k) && typeof v === 'string')) return false;
  for (const k of Object.keys(localStorage).filter(ours)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v);
  return true;
}
console.assert(!importCode('亂打') && !importCode('ZT1.e30=') && !importCode('ZT1.eyJ4IjoiMSJ9'), 'importCode');   // {}、{"x":"1"}（不是遊戲的資料）都不收

// 遊戲自己要重新整理（設定頁換了 3D 效果）：目前的狀態留著，記下站在哪，換頁後不出現標題畫面
export function keep(isle, at) { sessionStorage.setItem('star:new', 'keep'); sessionStorage.setItem('star:here', JSON.stringify({ isle, at })); }

// 開頁時（劇情讀旗標之前）呼叫：回傳要站的位置（{ x, z, ry } 世界座標，或 { room } 宿屋名字），沒有就是 null（站在傳送石）
export function boot(isle, arriving) {
  if (LOCAL && params.has('reset')) { wipe(); return null; }   // 測試用：整個從頭開始
  const nw = sessionStorage.getItem('star:new');
  sessionStorage.removeItem('star:new');
  if (nw === 'ko') { freshStart = revived = true; const sv = slots()[curSlot()]; if (sv) { restore(sv); return sv.isle === isle ? sv.at : null; } return null; }   // shortcut: 記錄在別座島時應該換頁過去
  if (nw === 'load') { freshStart = introDone = true; const sv = slots()[curSlot()]; return sv?.isle === isle ? sv.at : null; }   // loadSlot 已經換好狀態了
  if (nw === 'keep') { freshStart = introDone = true; const h = JSON.parse(sessionStorage.getItem('star:here') ?? 'null'); sessionStorage.removeItem('star:here'); return h?.isle === isle ? h.at : null; }
  if (nw) { freshStart = true; introDone = nw === 'intro'; return null; }
  if (arriving) freshStart = introDone = true;   // 換島：照目前的狀態，站在傳送石，不出現標題畫面
  return null;   // 一般打開：標題畫面
}
