// 輸入代碼（設定頁）：打對代碼拿道具、裝備、星砂，或打開額外功能（2026-12-12，要給什麼之後再設計）
// 代碼不直接寫在這裡，只存「大寫、去掉空白之後」的 SHA-256，翻程式看不到代碼本身。
// shortcut: 沒有伺服器，獎勵內容翻程式還是看得到、清掉存檔可以再兌換一次；要防作弊、限量發送時再改成伺服器驗證
// 加新代碼：node -e "console.log(require('crypto').createHash('sha256').update('代碼大寫').digest('hex'))"，把結果和獎勵加進 CODES
// 獎勵：text 顯示給玩家看的（沒寫就照 id 列出來）、items 道具 { id: 個數 }、gear 裝備 id 的陣列、money 星砂、feat 額外功能的名字（存在 star:hero.feats，遊戲之後照這個開功能）
export const CODES = {
  '6b7d371c3c1974e5784a7af68b37e11504dfd2c7acaa3c7936ba4010a382e722': { items: { card_guanyu: 1 }, text: '魔關羽 SSR 收藏卡' },   // 2026-12-13，純收藏
  ce524b1fc951518104b788c59c6aa421c3e3312974f7cbe45c6e8ee5a7cb2aaf: { items: { hp_s: 3 }, money: 100, text: '小回復藥 ×3、星砂 100' },   // 測試用（代碼 ZODIAC2026，正式上線前刪掉）
};
export const norm = s => String(s ?? '').toUpperCase().replace(/\s+/g, '');
export async function hashCode(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm(s)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// 兌換：回傳要顯示的訊息；h＝主角存檔（star:hero），兌換成功會直接改（呼叫的人負責存回去）
export async function redeem(h, s) {
  if (!norm(s)) return '請輸入代碼';
  const k = await hashCode(s), r = CODES[k];
  if (!r) return '代碼不對喔';
  h.codes ??= [];
  if (h.codes.includes(k)) return '這個代碼已經用過了';
  h.codes.push(k);
  const got = [];
  for (const [id, n] of Object.entries(r.items ?? {})) { h.bag ??= {}; h.bag[id] = Math.min(9, (h.bag[id] ?? 0) + n); got.push(`${id} ×${n}`); }   // 每種道具最多 9 個（系統設計 §3）
  for (const id of r.gear ?? []) { h.gear ??= []; h.gear.push(id); got.push(id); }
  if (r.money) { h.money = (h.money ?? 0) + r.money; got.push(`星砂 ${r.money}`); }
  if (r.feat) { h.feats ??= []; if (!h.feats.includes(r.feat)) h.feats.push(r.feat); got.push('開啟了新的功能'); }
  return `兌換成功，獲得${r.text ?? got.join('、')}，請至背包查看`;   // 2026-12-14：玩家要的固定句型
}
