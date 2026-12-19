// 劇情：旗標（存在 localStorage）、事件表、演出（對話、轉黑、鏡頭）、主線目標、靠近時出現的動作按鈕。
// 用法（見 焰角島.html）：startGraybox(withStory({ 島的資料 }, 'key', script))，把劇情的 hook 掛在同一個資料物件上（graybox.js 每格讀 I.tick、I.cine）。
// 事件表的寫法照 docs/劇情_焰角島_事件與觸發.md：每個事件 { id, when（每格檢查）或 talk（跟誰說完話）, run（演出）}，觸發一次就記進旗標。
// 戰鬥：開打前自己選「戰鬥／跳過戰鬥」，跳過算贏；有戰鬥畫面的（赤鬥）才能真的打。描星是真的（trace.js）。
import { trace } from './trace.js';
import { boot, heroKind, cleanName } from './save.js';
import { phrases, typeIn, skipTyping } from './text.js';
import { textCps, LOCAL } from './settings.js';
import { incoming } from './warp.js';
import * as bgm from './bgm.js';
const params = new URLSearchParams(location.search);

export function withStory(I, key, script) {
  const store = `story:${key}`;
  I.resume = boot(key, incoming()?.to === key);   // 存檔（save.js）：中斷記錄、正式記錄要在讀旗標之前換回來
  if (LOCAL && params.has('reset')) localStorage.removeItem(store);
  const flags = new Set(JSON.parse(localStorage.getItem(store) ?? '[]'));
  for (const f of (LOCAL ? params.get('flags') ?? '' : '').split(',').filter(Boolean)) flags.add(f);   // 測試用：?flags=yj.fire,yj.b_south 直接跳到中間
  localStorage.setItem(store, JSON.stringify([...flags]));   // 傳送石（waystone.js）也讀得到
  I.flags = flags;
  let g = null, S = null, running = false, skipping = false, started = false;
  const girl = heroKind() === 'girl';
  const fill = t => t.replace(/\{name\}/g, g?.stats?.name ?? '阿斯克')   // {name}：玩家取的名字（Y02 才取，之前用預設）
    .replace(/\{([^/}]*)\/([^}]*)\}/g, (_, a, b) => girl ? b : a);   // {小伙子/小姑娘}：照主角性別

  // 設到這些旗標的時候放短旋律（2026-12-19）：任務完成；學會新法術、拿到劇情道具；打贏中型怪掉的飾品
  const KEY = ['yj.fire', 'hj.shield', 'hk.wall', 'tq.spiral', 'sq2.got', 'hq2.got', 'kq3.got', 'kq1.on', 'hj.s_spiral', 'tq.staff_kept'], RARE = ['hj.crab', 'hk.cart', 'tq.eagle'];
  const tuneOf = f => /^(sq|hq|kq|tq)\d\.done$/.test(f) ? 'jingle_quest' : KEY.includes(f) ? 'jingle_keyitem' : RARE.includes(f) ? 'jingle_rare' : null;
  let tuned = false;   // 劇情換了曲子，還沒換回來
  I.story = api => {
    g = api;
    const el = (id, css) => { const e = document.createElement('div'); e.id = id; e.style.cssText = css; document.body.append(e); return e; };
    const goalEl = el('goal', 'position:fixed;left:10px;top:calc(78px + env(safe-area-inset-top));max-width:calc(100vw - 160px);padding:4px 14px;border-radius:999px;background:#0008;color:#ffe066;font:700 15px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;display:none');
    const skipBtn = Object.assign(document.createElement('button'), { textContent: '跳過' });   // 畫面正上方置中、小小的（2026-12-13）
    skipBtn.style.cssText = 'position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);display:none;font:700 12px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;padding:3px 14px;border-radius:999px;border:1.5px solid #fffa;background:#0006;color:#fff;z-index:30';
    skipBtn.onclick = () => { skipping = true; next?.(); say?.(); };
    const actBtn = Object.assign(document.createElement('button'), { id: 'act' });
    actBtn.style.cssText = 'position:fixed;left:50%;bottom:calc(196px + env(safe-area-inset-bottom));transform:translateX(-50%);display:none;font:700 13px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif;padding:4px 12px;border-radius:999px;border:1.5px solid #fff;background:#ff8a3c;color:#fff;box-shadow:0 1px 4px #0006';
    const reset = Object.assign(document.createElement('button'), { textContent: '劇情重來' });
    reset.onclick = () => { if (confirm('清掉劇情進度，從海邊醒來重新開始？')) { localStorage.removeItem(store); location.search = location.search.replace(/[?&](flags|reset)=?[^&]*/g, ''); } };
    if (!I.formal) document.getElementById('btns')?.append(reset);   // 正式版的島沒有（網址加 ?reset 一樣能從頭開始）
    document.body.append(skipBtn, actBtn);

    // 對話框：點一下（或空白鍵）往下；跳過時直接過
    let next = null, say = null;   // say：對話框正在等玩家點。跟 next（S.wait 等的）分開放，不然旁邊有動作在計時，對話就再也點不掉（2026-12-19）
    const tap = () => (say ?? next)?.();
    g.dlg.addEventListener('click', () => { if (running && !g.talking && !skipTyping()) tap(); });
    addEventListener('keydown', e => { if (running && (e.code === 'Space' || e.code === 'Enter')) tap(); });
    const wait = ms => skipping ? Promise.resolve() : new Promise(res => { const t = setTimeout(res, ms); next = () => { clearTimeout(t); res(); }; });
    const face = kind => kind ? `<img src="../models/portraits/${script.portrait?.(S, kind) ?? kind}.png?v=3" alt="" onerror="this.remove()">` : '';   // script.portrait：同一個角色依劇情換頭像（附身的赤鬥）

    S = {
      flags, g, fill,
      get skipping() { return skipping; },
      has: f => flags.has(f),
      set(...fs) { const t = fs.filter(f => !flags.has(f)).map(tuneOf).find(Boolean); if (t) bgm.sting(t); for (const f of fs) flags.add(f); localStorage.setItem(store, JSON.stringify([...flags])); g.openGates(); S.goal(); },
      sting: bgm.sting,
      // 劇情中間換曲子（難過、回憶爺爺）；不帶名字＝換回來。沒換回來的，演完會自己換（run）
      tune(name) { if (name ? skipping : !tuned) return; tuned = !!name; name ? bgm.play(name) : bgm.back(); },
      // 主角離某個地圖座標幾公尺（室內算很遠）
      dist: at => g.room ? Infinity : Math.hypot(g.player.position.x - g.wx(at[0]), g.player.position.z - g.wz(at[1])),
      actor: kind => g.actors.find(a => a.kind === kind),
      // 一句台詞；kind＝頭像。說話的人在場（S.cast[名字]，或地圖上同 kind 的角色）就是 3D 對話：
      // 兩人面對面，會說話的角色（script.talkers）做 talk 動作，沒有指定鏡頭時自動拉一個側面的雙人鏡頭
      line(name, text, kind) {
        if (skipping) return Promise.resolve();
        kind ??= S.cast[name]?.userData.kind;   // 沒指定頭像：用劇情叫出來的那個角色自己的（朔）
        // 先照名字找（2026-12-13：換色的路人也是同一個模型，以前照 kind 找到旁邊搓手的小孩，鏡頭對錯人）
        const who = S.cast[name] ?? (g.room ? null : g.actors.find(a => a.name === name)?.h ?? (kind && S.actor(kind)?.h)), P = g.player.position, auto = who && (!I.cine || S.autoCam);
        if (who) {
          who.rotation.y = Math.atan2(P.x - who.position.x, P.z - who.position.z);
          g.player.rotation.y = who.rotation.y + Math.PI;
          if (script.talkers?.includes(kind || name)) who.userData.play('talk');
          if (auto) {
            const V = g.THREE.Vector3, mid = new V().addVectors(P, who.position).multiplyScalar(0.5), d = new V().subVectors(who.position, P);
            const side = new V(-d.z, 0, d.x).normalize().multiplyScalar(Math.max(8, d.length() * 1.4)), k = g.CHAR / 2.4;
            const look = mid.clone().setY(mid.y + 1.6 * k), at = (o, h) => o.clone().setY(o.y + h * k), u = d.clone().setY(0).normalize();
            // 候選：先從主角斜後方（肩膀後面偏一邊，約 30°）看對方（兩個人都看得到全身，2026-12-11 使用者選的；2026-12-12 改斜的：正後方會被主角擋住對方），
            // 被擋住才換另一邊的斜後方、兩人側面（左右、低高）、從對方後面看主角、正上方。挑兩人頭和胸口被擋最少的（柵欄細條擋一點沒關係），一樣就照順序
            const perp = new V(-u.z, 0, u.x).multiplyScalar(4 * k);
            const tries = [P.clone().addScaledVector(u, -7 * k).add(perp).setY(P.y + 5 * k), P.clone().addScaledVector(u, -7 * k).sub(perp).setY(P.y + 5 * k),
              side.clone().add(mid).setY(mid.y + 4.5 * k), side.clone().negate().add(mid).setY(mid.y + 4.5 * k),
              side.clone().add(mid).setY(mid.y + 9 * k), side.clone().negate().add(mid).setY(mid.y + 9 * k),
              who.position.clone().addScaledVector(u, 7 * k).setY(who.position.y + 5 * k), side.clone().multiplyScalar(0.5).add(mid).setY(mid.y + 16 * k)];
            const marks = [at(P, 1.2), at(P, 2.6), at(who.position, 1.2), at(who.position, 2.6)];
            const hidden = c => !g.clearView ? 0 : marks.filter(m => !g.clearView(c, m)).length
              + (g.clearView(c, c.clone().add(look.clone().sub(c).setLength(5 * k))) ? 0 : 3);   // 鏡頭前 5 公尺就有東西（卡在瞭望台的木架裡）：很糟
            let pos = tries[0], best = 9;
            for (const c of tries) { const n = hidden(c); if (n < best) { best = n; pos = c; } if (!n) break; }
            if (!S.autoCam || S.autoCam.who !== who) I.cine = { pos, look };   // 同一段對話裡鏡頭不換（旁白那句也停在這裡），換人說話才重算
            S.autoCam = { who };
          }
        }
        g.dlg.innerHTML = `${face(kind)}<div>${name ? `<b>${name}</b>` : ''}${phrases(fill(text))}<small>點一下繼續 ▶</small></div>`;
        g.dlg.style.display = 'flex'; typeIn(g.dlg.querySelector('div'), textCps());
        return new Promise(res => { say = () => {
          say = null; g.dlg.style.display = 'none';
          if (who && script.talkers?.includes(kind || name)) who.userData.play('idle');
          res();
        }; });
      },
      async lines(name, kind, ...ts) { for (const t of ts) await S.line(name, t, kind); },
      ask(name, text, options, kind) {   // 選項不能跳過：回傳選了第幾個
        g.dlg.innerHTML = `${face(kind)}<div>${name ? `<b>${name}</b>` : ''}${phrases(fill(text))}<span class="ask">${options.map(o => `<button>${o}</button>`).join('')}</span></div>`;
        g.dlg.style.display = 'flex';
        return new Promise(res => g.dlg.querySelectorAll('.ask button').forEach((b, i) => b.onclick = e => { e.stopPropagation(); g.dlg.style.display = 'none'; res(i); }));
      },
      askName(text) {   // 取名字：輸入框＋確定，不能跳過；存進主角資料（star:hero.name）
        g.dlg.innerHTML = `<div>${phrases(fill(text))}<span class="ask name"><input maxlength="8" value="${g.stats.name ?? '阿斯克'}" aria-label="名字"><button>確定</button></span></div>`;
        g.dlg.style.display = 'flex';
        const inp = g.dlg.querySelector('input');
        return new Promise(res => {
          const ok = e => { e?.stopPropagation(); g.stats.name = cleanName(inp.value); g.saveStats(); g.dlg.style.display = 'none'; res(g.stats.name); };
          g.dlg.querySelector('button').onclick = ok;
          inp.onclick = e => e.stopPropagation();
          inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') ok(e); };   // 打字時不要動到主角（WASD）
        });
      },
      test: !params.has('release'),   // 測試階段才有的方便功能（橫甲島的抄近路、魔王前的「再準備一下」）；正式版把這行改成 false。?release=1 可以先看正式版的樣子
      // 開打前自己選：「戰鬥」開戰鬥畫面（boss＝戰鬥介面.html 有的魔王），「跳過戰鬥」直接算贏。回傳 2＝真的打贏、1＝跳過、false＝輸了
      async fight(who, kind, boss, { noSkip } = {}) {   // boss：魔王名字，或一般的怪 { mob, n, time, bg }（見 graybox.js battle）；noSkip：野外的怪，直接開打
        const real = !!boss && !!g.battle;
        // 中型怪、限時戰：劇情裡單挑一隻（不是野外碰到的、不是一群），或有時間限制的；放緊張一點的戰鬥曲（bgm.js）
        const elite = typeof boss === 'object' && (!!boss.time || (!noSkip && !boss.with && !(boss.n > 1)));
        if (real && noSkip) return await g.battle(boss, elite) ? 2 : false;
        const i = await S.ask('', real ? `要跟${who}戰鬥嗎？` : `跟${who}的戰鬥。`, real ? ['戰鬥', '跳過戰鬥'] : ['跳過戰鬥'], kind);
        if (!real || i === 1) return 1;
        return await g.battle(boss, elite) ? 2 : false;
      },
      // 打贏魔王之後（各島共用，2026-12-19）：最後一擊 → 變暗、播解封動畫 → 勝利的對話框（這三步在戰鬥畫面裡）→ 寫冒險筆記 → 再演戰後的劇情
      // 按「跳過戰鬥」的（won＝1）沒有戰鬥畫面：在這裡描星、播動畫。done：解封後的旗標；存檔裡先算解封完、在宿屋醒來，戰後的劇情還沒演所以現場先不設
      async unsealed(won, sym, msg, ...done) {
        if (won !== 2) { await S.trace(sym, { msg }); await g.unsealVideo(); }
        Object.assign(g.stats, { hp: g.stats.maxHp, mp: g.stats.maxMp }); g.saveStats();
        localStorage.setItem(store, JSON.stringify([...flags, ...done]));
        await g.record('宿屋');
        localStorage.setItem(store, JSON.stringify([...flags]));
      },
      trace: (sym, o = {}) => { g.dlg.style.display = 'none'; return skipping || window.__autoTrace ? Promise.resolve(1) : trace(sym, { ...o, msg: fill(o.msg ?? '') }); },   // 描星：畫對了才往下
      wait,
      frame: () => new Promise(r => (S.frames ??= []).push(r)),   // 等下一格，回傳這一格幾秒。移動角色和鏡頭用這個，不要用計時器：計時器跟畫面不同步，走路會抖（2026-12-20）
      toast: t => g.say(fill(t)),
      async black(on) { g.fade.classList.toggle('on', on); if (!skipping) await new Promise(r => setTimeout(r, 300)); },
      // 鏡頭：從 from（地圖座標、離地幾公尺）看向 look（地圖座標）；cam() 不帶參數＝還給玩家
      cam(from, h, look, lh = 0) {
        S.autoCam = null;
        if (!from) { I.cine = null; return; }
        const P = (p, y) => new g.THREE.Vector3(g.wx(p[0]), g.G(...p) + y, g.wz(p[1]));
        I.cine = { pos: P(from, h), look: P(look, lh) };
      },
      teleport(at, faceAt) {
        const p = g.player.position; p.x = g.wx(at[0]); p.z = g.wz(at[1]);
        // 目標點剛好擋住（漂流木、柱子）就挪到最近能走的地方，不然主角醒來會動不了
        const open = (x, z) => g.ok(x, z) || g.deckAt(x, z, 99) !== null;   // 平台、樓梯上也算能站
        free: for (let r = 0.5; !open(p.x, p.z) && r <= 6; r += 0.5) for (let k = 0; k < 16; k++) {
          const x = p.x + r * Math.cos(k / 16 * 6.283), z = p.z + r * Math.sin(k / 16 * 6.283);
          if (open(x, z)) { p.x = x; p.z = z; break free; }
        }
        if (faceAt) g.player.rotation.y = Math.atan2(g.wx(faceAt[0]) - p.x, g.wz(faceAt[1]) - p.z);
      },
      cast: {},   // 劇情裡臨時出場、會說話的角色：名字 → 模型
      async spawn(kind, at, faceAt, opt = {}) {   // 劇情用的臨時角色（朔、考驗的史萊姆）；opt.name：之後 line(name) 時當說話的人
        const h = await g.loadHero(kind, opt);
        h.scale.setScalar((opt.scale ?? 1) * g.CHAR);
        h.position.set(g.wx(at[0]), g.G(...at), g.wz(at[1]));
        if (faceAt) h.rotation.y = Math.atan2(g.wx(faceAt[0]) - h.position.x, g.wz(faceAt[1]) - h.position.z);
        g.scene.add(h); (S.temp ??= []).push(h);
        if (opt.name) { S.cast[opt.name] = h; h.userData.kind = kind; }
        return h;
      },
      remove(h) { for (const k in S.cast) if (S.cast[k] === h) delete S.cast[k]; g.scene.remove(h); const i = g.actors.findIndex(a => a.h === h); if (i >= 0) g.actors.splice(i, 1)[0].dot?.remove(); },   // 小地圖上的點一起拿掉
      goal() {
        let t = script.goal(S);
        if (!t) { const q = (script.book?.(S) ?? []).find(q => q && !q.done); if (q) t = `支線「${q.name}」：${q.hint}`; }   // 主線沒事做的時候，左上角換成進行中的支線（2026-12-14）
        goalEl.textContent = t ? `▶ ${t}` : ''; goalEl.style.display = t ? 'block' : 'none';
      },
      // 演出：鎖住玩家、出現「跳過」；noSkip＝操作教學不能跳
      async run(fn, { noSkip, tense, tune } = {}) {   // tense：魔王出場前的那段，放劇情緊張的曲子（打完、演完回島上的曲子）；tune：整段放別首
        running = true; skipping = false;
        if (tense || tune) S.tune(tune ?? 'bgm_story_tense');
        g.busy(true); actBtn.style.display = 'none';
        skipBtn.style.display = noSkip ? 'none' : 'block';
        try { await fn(); } finally {
          running = false; skipping = false; next = say = null; skipBtn.style.display = 'none';
          I.cine = null; S.autoCam = null; g.fade.classList.remove('on'); g.dlg.style.display = 'none'; g.busy(false);
          S.tune();
        }
      },
    };
    script.setup?.(S);
    S.goal();

    // 靠近時的動作按鈕（點烽火台、開打…）：script.actions 每格挑第一個條件成立的
    actBtn.onclick = () => { const a = actBtn.act; if (a && !running) { actBtn.style.display = 'none'; S.run(() => a.run(S), a); } };
    I.tick = dt => {
      const f = S.frames; S.frames = null; f?.forEach(r => r(dt));
      if (!started) { if (document.getElementById('help') || document.getElementById('warp')) return; started = true; }   // 說明畫面關掉才開始
      script.each?.(S, dt);   // 每格：同步畫面（打倒的怪拿掉、火焰晃動）
      if (S.temp) { S.temp = S.temp.filter(h => h.parent); for (const h of S.temp) h.userData.update?.(dt); }   // 劇情叫出來的角色（朔、村長）也要播動作；以前沒更新，走路是定格滑過去（像在飄）
      goalEl.style.visibility = running || g.talking ? 'hidden' : '';   // 演劇情、說話的時候不顯示目標（2026-12-13：打完赤鬥還寫著「進入角鬥場」）
      if (running || g.talking) return;
      if (document.getElementById('mini')?.classList.contains('big')) return;   // 2026-12-14：看地圖的時候跟看背包一樣，怪不會撞上來開打、劇情也不觸發
      for (const e of script.events) if (!flags.has(`ev.${e.id}`) && e.when?.(S)) return fire(e);
      for (const h of script.hints ?? []) {   // 一行提示：走進範圍時說一次，離開再回來才會再說；once：旗標名，整場遊戲只說一次
        const inside = h.when(S) && !(h.once && flags.has(h.once));
        if (inside && !h.inside) { S.toast(typeof h.text === 'function' ? h.text(S) : h.text); if (h.once) S.set(h.once); }
        h.inside = inside;
      }
      const a = (script.actions ?? []).find(a => a.when(S));
      const label = a ? (typeof a.label === 'function' ? a.label(S) : a.label) : '';   // label 可以是函式（例如「打倒 赤哥布林」）
      if (a !== actBtn.act || actBtn.textContent !== label) { actBtn.act = a; actBtn.textContent = label; }
      actBtn.style.display = a ? 'block' : 'none';
    };
    function fire(e) {
      if (e.once !== false) flags.add(`ev.${e.id}`);
      S.run(() => e.run(S), e).then(() => S.set());   // set()：存檔、更新目標
    }
    // 跟人說話（graybox.js）：有劇情、支線的對話就直接演，不先說平常那幾句（2026-12-13）；after: true 的（只跳一行提示）才等平常的話說完
    const talkEv = (a, after) => script.events.find(e => !flags.has(`ev.${e.id}`) && e.talk?.includes(a.name) && !!e.after === after && (!e.needs || e.needs(S)));
    I.talkEvent = a => talkEv(a, false);
    I.fireTalk = e => { if (e.once !== false) flags.add(`ev.${e.id}`); return S.run(() => e.run(S), e).then(() => S.set()); };
    I.onTalk = a => { const e = talkEv(a, true); if (e) fire(e); };
  };
  I.book = () => S ? { main: script.goal(S), side: script.book?.(S) ?? [] } : {};   // 星圖手冊的任務頁（graybox.js 開手冊前存進 star:book）
  I.bodies = () => S?.temp?.filter(h => h.parent && h.visible) ?? [];   // 劇情叫出來的角色也擋路（graybox.js 的 bump）
  I.noStaff = () => !!S && !!script.noStaff?.(S);   // 法杖寄放在別人那裡：主角空手（graybox.js 的 wear）
  I.waystoneOpen = () => !!S && (!script.waystone || script.waystone(S));   // 傳送石什麼時候能用（graybox.js）
  // 居民台詞照進度挑：talk 寫成 { A: [...], B: [...] }，沒有寫的階段用前一個階段的
  I.lines = (a, key = 'talk') => {   // key：'after'＝店長交易完說的
    const h = new Date().getHours(), T = ((h >= 18 || h < 6) && a[key + 'Night']) || a[key];
    if (typeof T === 'function') return S ? T(S).map(fill) : undefined;   // 台詞看旗標挑（天衡島的議員：投票前後、支線前後不一樣，2026-12-14）   // talkNight：手機時間 18:00～06:00 說的（沒寫就照白天）
    if (!T || !S) return undefined;
    if (Array.isArray(T)) return T.map(fill);   // 不分階段的台詞也要換 {name}、{你/妳}
    const order = script.stages, now = script.stage(S);
    for (let i = order.indexOf(now); i >= 0; i--) if (T[order[i]]) return T[order[i]].map(fill);
    return [];
  };
  return I;
}

// 全螢幕播一段影片（開頭動畫、各島的解封動畫），播完或播不了就繼續；2026-12-14 從 story_yj.js 搬來給各島共用
// 野外碰到小怪：一場隨機 1～3 隻。第一隻一定是碰到的那一種，其他從 pool（同一座島、同一類的小怪）隨機挑（2026-12-14）
// 回傳戰鬥頁的參數（mob＝碰到的、with＝其他幾隻）和總共幾隻
export function pack(kind, pool, rnd = Math.random) {
  const n = 1 + Math.floor(rnd() * 3), more = Array.from({ length: n - 1 }, () => pool[Math.floor(rnd() * pool.length)]);
  return { n, q: { mob: kind, ...(more.length ? { with: more.join(',') } : {}) } };
}
console.assert([0, 0.5, 0.99].every(r => { const p = pack('a', ['a', 'b'], () => r); return p.q.mob === 'a' && p.n === 1 + Math.floor(r * 3) && (p.q.with ?? '').split(',').filter(Boolean).length === p.n - 1; }), 'pack：1～3 隻，第一隻是碰到的');
// 劇情中的卡通短片（2026-12-14）：對話框上方跳出一個小視窗（不是全螢幕，後面的 3D 場景還看得到），播完自己收起來。
// 點一下可以跳過；劇情按了「跳過」就不播；檔案還沒做、載不到、不准自動播：什麼都不出現，直接繼續
export function playClip(S, src) {
  if (S.skipping) return Promise.resolve();
  return new Promise(done => {
    const box = document.createElement('div'), v = Object.assign(document.createElement('video'), { src, muted: true, playsInline: true, preload: 'auto' });
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    box.style.cssText = 'position:fixed;left:50%;top:15%;width:min(90vw,520px);aspect-ratio:16/9;transform:translateX(-50%) scale(.6);opacity:0;transition:transform .25s cubic-bezier(.2,1.4,.4,1),opacity .2s;border:4px solid #fff;border-radius:18px;box-shadow:0 10px 30px #0009;overflow:hidden;background:#000;z-index:45';
    v.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;display:block';   // 2026-12-14：iPhone 上高度 100% 沒算到，影片比框矮，下面露出一條黑底；改成絕對定位貼滿整個框
    let over = false;
    const end = () => { if (over) return; over = true; clearTimeout(late); box.style.opacity = 0; setTimeout(() => { box.remove(); done(); }, 200); };
    const late = setTimeout(() => v.currentTime || end(), 4000);   // 4 秒還沒開始播（網路慢）：不等了
    v.onplaying = () => { box.style.opacity = 1; box.style.transform = 'translateX(-50%) scale(1)'; };   // 真的開始播才彈出來
    v.onended = end; v.onerror = end; box.onclick = end;
    box.append(v); document.body.append(box);
    v.play().catch(end);
  });
}
export function playVideo(S, src) {
  const unseal = /unseal_/.test(src), LIGHT = 2.5; let quiet = null;   // 解封動畫（影片是靜音的）：前 2.5 秒光柱升起，戰鬥曲慢慢收掉；光聚成一團、開始畫星座的時候放解封旋律，播完回島上的曲子
  return new Promise(done0 => {
    // 解封動畫（2026-12-19）：畫面先用 0.5 秒變暗（黑色，透明度 30%＝蓋掉七成），同時載影片，真的開始播才蓋上去
    const dim = unseal && document.createElement('div');
    if (dim) { dim.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;transition:opacity .5s;z-index:44'; document.body.append(dim); void dim.offsetWidth; dim.style.opacity = 0.7; }
    const done = () => { if (dim) { dim.remove(); try { quiet?.(); bgm.back(); } catch { /* 聲音壞了也要讓劇情往下走 */ } } done0(); };
    const v = Object.assign(document.createElement('video'), { src, muted: true, playsInline: true, preload: 'auto' });
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');   // iPhone：要有 muted 屬性才准自動播、playsinline 才不會跳成全螢幕播放器
    v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:45' + (unseal ? ';opacity:0;transition:opacity .3s' : '');
    let over = false, end = () => { if (over) return; over = true; clearTimeout(late); v.remove(); done(); };
    let late; const arm = () => { clearTimeout(late); late = setTimeout(() => end(), 15000); };   // 解封動畫等 15 秒還播不了（網路斷了）：不等了，免得卡在打贏的畫面
    if (unseal) { arm(); v.onwaiting = arm; }
    v.onplaying = () => { clearTimeout(late); v.style.opacity = 1; if (unseal) quiet ??= bgm.jingle('jingle_unseal', LIGHT); };
    v.onended = () => end(); v.onerror = () => end();
    document.body.append(v);
    const start = () => v.play().catch(() => {   // 不准自動播（iPhone 省電模式之類）：中間出現「▶ 播放」，點了再播；播不了才直接進遊戲
      if (over) return; clearTimeout(late);
      const go = Object.assign(document.createElement('button'), { textContent: '▶ 播放' });
      go.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);font:700 22px Chocolate Classical Sans,system-ui;padding:14px 30px;border-radius:999px;border:2px solid #fffc;background:#0008;color:#fff;z-index:46';
      go.onclick = () => { go.remove(); v.play().catch(end); };
      const old = end; end = () => { go.remove(); old(); };
      document.body.append(go);
    });
    unseal ? setTimeout(start, 500) : start();
  });
}
