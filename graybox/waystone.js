// 傳送石：選島畫面＝一個可以轉的星盤。12 座島照黃道順序排成一圈（不寫「章節」），手指左右滑就轉，轉到最前面的島放大、下面顯示資料和「傳送」。
// 第 13 個圈（執蛇島）在鉤尾和弓手中間，終章打開前不畫。
// 哪些島亮著，看各島劇情的旗標（localStorage 的 story:島名，見 story.js）；網址加 ?all 全部打開（灰盒測試用）。
// 解封的島：徽章和插圖更亮、更鮮豔，外圈一閃一閃發光，插圖上有一道光掃過（星座回到天上）；能去還沒解封：照原本的顏色、稍微淡一點（不能變灰，玩家會以為不能選）；還不能去：暗暗的圈，只有一個星點，不寫名字。
// shortcut: 焰角島以外還沒有劇情，解封、打開的條件先寫死；那些島做劇情時，在 sealed、open 裡補上旗標。
import { LOCAL } from './settings.js';
const params = new URLSearchParams(location.search);
const flagsOf = island => new Set(JSON.parse(localStorage.getItem(`story:${island}`) ?? '[]'));
const ch1 = () => flagsOf('焰角島').has('yj.done');
const COLOR = { 火: '#ff7a3c', 水: '#4dabf7', 風: '#9be7c4', 土: '#e0a060', 無: '#c9a0ff' };
// 黃道順序（牡羊 → 雙魚），順時針排；open：什麼時候亮起來（故事裡的章節，只是畫面上不寫）；titleLit：解封後換的敘述（選島卡片和抵達時的標題都用；每座有 title 的島都要有）。格式照使用者定的（2026-12-18）：「解封後，○○都回來了」這種句子，上面已經有島名，不要再寫一次島名或地名
export const ISLES = [
  { name: '焰角島', art: 'yanjiao', title: '火全熄了', titleLit: '解封後，火都回來了', el: '火', icon: 'yanjiao', open: () => true, sealed: () => flagsOf('焰角島').has('yj.sealed') },
  { name: '鎏蹄島', el: '土', icon: 'liuti', open: () => false },
  { name: '對語島', el: '風', icon: 'duiyu', open: () => false },
  { name: '橫甲島', art: 'hengjia', title: '退潮的月光海岸', titleLit: '解封後，潮水都回來了', el: '水', icon: 'hengjia', open: ch1, sealed: () => flagsOf('橫甲島').has('hj.sealed') },
  { name: '鬃王島', el: '火', icon: 'zongwang', open: () => false },
  { name: '純穗島', el: '土', icon: 'chunsui', open: () => false },
  { name: '天衡島', art: 'tianheng', title: '無法決定的天空之庭', titleLit: '解封後，風都回來了', el: '風', icon: 'tianheng', open: ch1, sealed: () => flagsOf('天衡島').has('tq.sealed') },   // 2026-12-14 接上了
  { name: '鉤尾島', el: '水', icon: 'gouwei', open: () => false },
  { name: '執蛇島', el: '無', icon: 'zhishe', open: () => false, hidden: true },   // 第 13 個：鉤尾和弓手中間
  { name: '弓手島', el: '火', icon: 'gongshou', open: () => false },
  { name: '海羯島', art: 'haijie', title: '永不下班的斷崖工坊', titleLit: '解封後，大家終於下班了', el: '土', icon: 'haijie', open: ch1, sealed: () => flagsOf('海羯島').has('hk.sealed') },   // 2026-12-17 接上了（改正式版）
  { name: '傾瓶島', el: '風', icon: 'qingping', open: () => false },
  { name: '雙鰭島', el: '水', icon: 'shuangqi', open: () => false },
];

const art = a => new URL(`../models/art/isle_${a}.webp`, import.meta.url).href;   // 卡片上的島嶼插圖（docs/美術/插圖_*_v1.png 縮小）；還沒畫的島沒有 art
const badge = icon => new URL(`../models/icons/zodiac_${icon}.png`, import.meta.url).href;   // 星座徽章（make_zodiac.py 做的，星星排成法術符號）

export function openWaystone(here, { fade, onClose, onGo }) {   // onGo(島名)：傳送動畫（warp.js）；沒給就直接轉黑換頁
  const isles = ISLES.map(i => {
    const open = (LOCAL && params.has('all')) || i.open(), sealed = !!i.sealed?.();
    return { ...i, open, sealed, hidden: i.hidden && !open };
  }).filter(i => !i.hidden);
  const N = isles.length, step = 360 / N;
  const box = document.createElement('div');
  box.id = 'waystone';
  box.innerHTML = `<style>
    #waystone{position:fixed;inset:0;z-index:40;background:radial-gradient(ellipse at 50% 42%,#1d2a5a,#070b1e 72%);color:#fff;overflow:hidden;font-family:Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;touch-action:none;user-select:none}
    #waystone h1{position:absolute;top:calc(14px + env(safe-area-inset-top));left:0;right:0;margin:0;text-align:center;font-size:20px;color:#ffe066;letter-spacing:4px}
    #waystone .count{position:absolute;top:calc(42px + env(safe-area-inset-top));left:0;right:0;text-align:center;color:#99a;font-size:13px}
    #waystone .stage{position:absolute;left:0;right:0;top:calc(62px + env(safe-area-inset-top));height:40%}
    #waystone .ring{position:absolute;left:50%;top:50%;border:2px solid #ffffff22;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 30px #6a8cff22 inset}
    #waystone .isle{position:absolute;left:0;top:0;width:80px;height:80px;margin:-40px 0 0 -40px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid #556;background:#141a36}
    #waystone .isle img{width:100%;height:100%;border-radius:50%;pointer-events:none}
    #waystone .isle.open{border-color:#8890b0}
    #waystone .isle.open img{filter:saturate(.8) brightness(.9)}
    #waystone .isle.sealed{border-color:#fff;box-shadow:0 0 22px var(--c),0 0 6px var(--c);animation:twinkle 2.4s ease-in-out infinite alternate}
    #waystone .isle.sealed img{filter:saturate(1.35) brightness(1.12)}
    @keyframes twinkle{to{box-shadow:0 0 34px var(--c),0 0 12px var(--c),0 0 4px #fff}}
    #waystone .isle.locked i{width:8px;height:8px;border-radius:50%;background:#556;box-shadow:0 0 6px #889}
    #waystone .isle b{position:absolute;top:100%;margin-top:4px;white-space:nowrap;font-size:13px;color:#ccd;text-shadow:0 1px 3px #000}
    #waystone .isle.front b{display:none}
    #waystone .isle.here::after{content:'';position:absolute;inset:-8px;border-radius:50%;border:3px solid #7f7}
    #waystone .card{position:absolute;left:16px;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));max-width:420px;margin:0 auto;padding:0 0 14px;border-radius:16px;background:#ffffff12;border:1px solid #ffffff22;text-align:center;overflow:hidden}
    #waystone .card .art{display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:16/9;margin-bottom:10px;background:radial-gradient(#1d2a5a,#0b1030);color:#556;font-size:40px}
    #waystone .card .art img{width:100%;height:100%;object-fit:cover}
    #waystone .card .art img.badge{width:auto;height:55%;opacity:.5}
    #waystone .card .art{position:relative}
    #waystone .card .art.dim img{filter:saturate(.85) brightness(.9)}
    #waystone .card .art.lit img{filter:saturate(1.35) brightness(1.1)}
    #waystone .card .art.lit::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,#fff7 50%,transparent 65%);background-size:250% 100%;animation:shine 3.2s ease-in-out infinite}
    @keyframes shine{from{background-position:150% 0}to{background-position:-100% 0}}
    #waystone .card h2{margin:0;font-size:22px}
    #waystone .card p{margin:4px 0 0;color:#bbc;font-size:14px}
    #waystone .confirm{position:absolute;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:#0009}
    #waystone .confirm div{padding:20px 22px;border-radius:18px;background:#1b2350;border:2px solid #ffd86a;text-align:center;box-shadow:0 8px 30px #000a}
    #waystone .confirm b{display:block;font-size:19px;margin-bottom:16px}
    #waystone .confirm button{font:700 17px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;padding:9px 24px;margin:0 6px;border-radius:999px;border:2px solid #fffa;background:#0008;color:#fff}
    #waystone .confirm button.go{border-color:#ffd86a;background:#ffcf40;color:#332}
    #waystone .arrow{position:absolute;top:38%;font:700 28px Chocolate Classical Sans,system-ui;color:#fff8;background:none;border:none;padding:10px}
    #waystone .close{position:absolute;left:50%;bottom:calc(20px + env(safe-area-inset-bottom));transform:translateX(-50%);font:700 16px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;padding:9px 26px;border-radius:999px;border:2px solid #fffa;background:#0008;color:#fff}
  </style><h1>傳送石</h1><div class="count">✦ 回到天上的星座：${isles.filter(i => i.sealed).length}／12・點最前面的島就能傳送</div>
  <div class="stage"><div class="ring"></div></div>
  <button class="arrow" style="left:4px">‹</button><button class="arrow" style="right:4px">›</button>
  <div class="card"></div>`;
  const stage = box.querySelector('.stage'), ring = box.querySelector('.ring'), card = box.querySelector('.card');
  const els = isles.map((i, k) => {
    const e = document.createElement('div');
    e.className = `isle ${i.sealed ? 'sealed' : i.open ? 'open' : 'locked'}${i.name === here ? ' here' : ''}`;
    e.style.setProperty('--c', COLOR[i.el]);
    e.innerHTML = i.open ? `<img src="${badge(i.icon)}" alt=""><b>${i.name}</b>` : '<i></i>';
    e.onclick = () => { if (moved) return; if (k === front) ask(isles[k]); else goTo(k); };   // 點旁邊的島：轉過來；點最前面的島：問要不要傳送
    stage.append(e);
    return e;
  });

  // 角度：theta＝整個星盤轉了幾度；第 k 座島在 k*step + theta，0 度＝最前面（畫面下方）
  let theta = -isles.findIndex(i => i.name === here) * step, target = theta, front = -1;
  const wrap = a => ((a % 360) + 540) % 360 - 180;
  const goTo = k => { target = theta + wrap(-k * step - theta); };
  function layout() {
    const H = Math.max(160, card.offsetTop - stage.offsetTop - 8);   // 星盤只用卡片上面的空間，最前面那座不壓到插圖
    stage.style.height = `${H}px`;
    const W = stage.clientWidth, R = Math.min(W * 0.4, 240), ry = Math.max(30, Math.min(H / 2 - 62, R * 0.72));
    ring.style.width = `${R * 2}px`; ring.style.height = `${ry * 2}px`;
    let best = 0, bestC = -2;
    isles.forEach((_, k) => {
      const a = (k * step + theta) * Math.PI / 180, c = Math.cos(a);   // c＝1 在最前面
      const f = (c + 1) / 2, s = 0.45 + 0.5 * f + 0.45 * f ** 20;   // 越前面越大，最前面那一座特別大
      const e = els[k];
      e.style.transform = `translate(${W / 2 + R * Math.sin(a)}px,${H / 2 + ry * c}px) scale(${s})`;
      e.style.zIndex = Math.round((c + 1) * 50);
      e.style.opacity = 0.35 + 0.65 * (c + 1) / 2;
      if (c > bestC) { bestC = c; best = k; }
    });
    if (best !== front) { els[front]?.classList.remove('front'); els[best].classList.add('front'); front = best; showCard(isles[best]); }   // 最前面那座的名字寫在卡片上
  }
  function showCard(i) {
    // 插圖的框永遠在（16:9，不裁圖），卡片高度不變，星盤才不會跟著跳；還沒畫插圖的島先放淡淡的星座徽章
    if (!i.open) { card.innerHTML = `<div class="art">？</div><h2>？？？</h2><p>星光還照不到這裡。讓更多星座回到天上，這座島就會亮起來。</p>`; return; }
    const status = i.name === here ? '你在這裡' : i.sealed ? `✦ ${i.name.replace('島', '座')}已經回到天上` : '星座還被封著';
    const pic = i.art ? `<img src="${art(i.art)}" alt="">` : `<img class="badge" src="${badge(i.icon)}" alt="">`;
    card.innerHTML = `<div class="art ${i.sealed ? 'lit' : 'dim'}">${pic}</div><h2 style="color:${i.sealed ? COLOR[i.el] : '#fff'}">${i.name}</h2><p>${i.title ? `${(i.sealed && i.titleLit) || i.title}・` : ''}${status}</p>`;
  }
  card.onclick = () => ask(isles[front]);
  function ask(i) {   // 浮出來的「確定傳送？」；現在這座島、還不能去的島不問
    if (!i.open || i.name === here || box.querySelector('.confirm')) return;
    const c = document.createElement('div');
    c.className = 'confirm';
    c.innerHTML = `<div><b>傳送到${i.name}？</b><button class="no">取消</button><button class="go">傳送</button></div>`;
    c.querySelector('.no').onclick = () => c.remove();
    c.onclick = e => { if (e.target === c) c.remove(); };
    c.querySelector('.go').onclick = () => {   // 轉黑，再換到那座島的灰盒頁（主角性別等網址參數帶過去）
      if (onGo) { cancelAnimationFrame(raf); removeEventListener('keydown', keys); box.remove(); return onGo(i.name); }
      fade?.classList.add('on');
      const q = new URLSearchParams(location.search); q.delete('flags'); q.delete('reset');
      setTimeout(() => { location.href = `${i.name}.html${q.size ? `?${q}` : ''}`; }, 400);
    };
    box.append(c);
  }

  // 手指左右滑：轉星盤；放開時吸到最近的一座島
  let drag = null, moved = false;
  box.addEventListener('pointerdown', e => { if (e.target.closest('.card,.close,.arrow,.confirm')) return; drag = { x: e.clientX, t: theta }; moved = false; });
  box.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) moved = true; theta = target = drag.t + dx * 0.45; });
  const release = () => { if (!drag) return; drag = null; target = Math.round(theta / step) * step; };
  box.addEventListener('pointerup', release); box.addEventListener('pointercancel', release);
  const [left, right] = box.querySelectorAll('.arrow');
  left.onclick = () => { target = Math.round(target / step) * step + step; };
  right.onclick = () => { target = Math.round(target / step) * step - step; };
  const keys = e => { if (e.key === 'ArrowLeft') left.onclick(); if (e.key === 'ArrowRight') right.onclick(); if (e.key === 'Escape') { const c = box.querySelector('.confirm'); c ? c.remove() : close.onclick(); } };
  addEventListener('keydown', keys);

  let raf = 0, last = performance.now();
  const tick = now => {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (!drag) theta += (target - theta) * (1 - Math.exp(-10 * dt));
    layout();
    raf = requestAnimationFrame(tick);
  };
  const close = Object.assign(document.createElement('button'), { className: 'close', textContent: '✕ 取消傳送' });
  close.onclick = () => { cancelAnimationFrame(raf); removeEventListener('keydown', keys); box.remove(); onClose?.(); };
  box.append(close);
  document.body.append(box);
  isles.forEach(i => { if (i.art && i.open) new Image().src = art(i.art); });   // 先載好，轉到時不會閃
  raf = requestAnimationFrame(tick);
  window.waystone = { goTo, ask: () => ask(isles[front]), get front() { return isles[front]?.name; } };   // 測試用
}
