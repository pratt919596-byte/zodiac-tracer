// 記錄檔畫面（2026-12-13，docs/系統設計.md §7）：5 格，標題畫面「繼續冒險」選一格讀（load），宿屋住一晚選一格存（save）
// 每格：小插圖（記錄點的插圖，美術提示詞第 25 節；那間宿屋還沒畫就用那座島的星座徽章）、島＋地點、日期、時間、等級
import * as save from './save.js';
import { ISLES } from './waystone.js';

const pad = n => String(n).padStart(2, '0');
const when = t => { const d = new Date(t); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}　${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const place = s => `${s.isle}${s.at?.room ? `的${s.at.room}` : ''}`;
const SLOT_ART = new Set(['yanjiao', 'hengjia', 'tianheng', 'haijie']);   // 有 models/art/slot_*.webp 的島（宿屋客房看窗外）
const icon = s => { const i = ISLES.find(x => x.name === s.isle) ?? ISLES[0]; return SLOT_ART.has(i.art) ? `../models/art/slot_${i.art}.webp` : `../models/icons/zodiac_${i.icon}.png`; };

// 回傳選了第幾格（0 起算），按「返回」或「這次不記錄」回傳 -1
export function pickSlot(mode) {
  return new Promise(done => {
    const box = document.createElement('div'), list = save.slots(), cur = save.curSlot();
    let sel = mode === 'load' ? list.findIndex(Boolean) : (cur >= 0 ? cur : Math.max(0, list.findIndex(s => !s)));
    box.id = 'slots';
    // 2026-12-13：做成一本冒險筆記——米色紙、橫線、左邊的裝訂孔和紅色邊線，字是深棕色的墨水
    box.innerHTML = `<style>
      #slots{position:fixed;inset:0;z-index:60;background:#0b0f2ae8;display:flex;align-items:center;justify-content:center;padding:calc(14px + env(safe-area-inset-top)) 12px calc(14px + env(safe-area-inset-bottom));font-family:Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;touch-action:manipulation}
      #slots .book{position:relative;width:min(94vw,430px);max-height:100%;display:flex;flex-direction:column;align-items:center;padding:18px 16px 16px 40px;border-radius:6px 14px 14px 6px;color:#3b2a1a;
        background:linear-gradient(90deg,transparent 30px,#d8705a66 30px 32px,transparent 32px),repeating-linear-gradient(#f6ecd2 0 33px,#dccaa0 33px 34px);box-shadow:0 10px 30px #000a,inset 0 0 40px #b8955a55}
      #slots .book::before{content:"";position:absolute;left:8px;top:18px;bottom:18px;width:14px;background:radial-gradient(circle at 7px 7px,#2a2238 5px,transparent 6px) 0 0/14px 46px repeat-y}   /* 裝訂孔 */
      #slots h2{margin:0 0 2px;font-size:21px;color:#6b3d1e;letter-spacing:4px}
      #slots .tip{color:#8a6a4a;font-size:12px;margin-bottom:8px}
      #slots ol{list-style:none;margin:0;padding:0;width:100%;display:flex;flex-direction:column;gap:4px;overflow:auto}
      #slots li{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:8px;border:2px solid transparent;border-bottom:1.5px dashed #c8b58a}
      #slots li.on{border-color:#c9952e;background:#ffe9a8aa}
      #slots li.empty{color:#a8926e}
      #slots li img,#slots li i.ph{width:58px;height:58px;border-radius:6px;background:#e8dbb8;flex:none;box-shadow:0 1px 3px #6b3d1e66;transform:rotate(-2deg)}   /* 像貼在筆記上的小照片 */
      #slots li .n{width:22px;color:#b0452c;font-weight:700;flex:none;text-align:center;font-size:18px}
      #slots li b{display:block;font-size:15px}
      #slots li small{color:#7a6040;font-size:12px}
      #slots .row{display:flex;gap:12px;margin-top:12px}
      #slots button.act{min-width:116px;font:700 16px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;padding:9px 18px;border-radius:999px;border:0;background:#c9572e;color:#fff8e8}
      #slots button.act.back{background:transparent;color:#6b3d1e;border:2px solid #6b3d1e}
      #slots button.act:disabled{opacity:.4}
    </style>
    <div class="book">
    <h2>${mode === 'load' ? '冒險筆記' : '寫進冒險筆記'}</h2>
    <div class="tip">${mode === 'load' ? '選一頁，按「確定」接著冒險' : '寫在已經有字的那頁，舊的會被蓋掉'}</div>
    <ol>${list.map((s, i) => s
      ? `<li data-i="${i}"><span class="n">${i + 1}</span><img src="${icon(s)}" alt=""><div><b>${place(s)}</b><small>${when(s.time)}　Lv ${s.hero?.lv ?? 1}</small></div></li>`
      : `<li data-i="${i}" class="empty"><span class="n">${i + 1}</span><i class="ph"></i><div><b>（空白的一頁）</b></div></li>`).join('')}</ol>
    <div class="row"><button class="act back" data-a="back">${mode === 'load' ? '返回' : '這次不記錄'}</button><button class="act" data-a="ok">確定</button></div>
    </div>`;
    const show = () => { for (const li of box.querySelectorAll('li')) li.classList.toggle('on', +li.dataset.i === sel); box.querySelector('[data-a="ok"]').disabled = sel < 0 || (mode === 'load' && !list[sel]); };
    box.onclick = e => {
      const li = e.target.closest('li'), b = e.target.closest('button');
      if (li && (mode === 'save' || list[+li.dataset.i])) { sel = +li.dataset.i; show(); }
      if (b?.dataset.a === 'back') { box.remove(); done(-1); }
      if (b?.dataset.a === 'ok' && !b.disabled) { box.remove(); done(sel); }
    };
    document.body.append(box); show();
  });
}
