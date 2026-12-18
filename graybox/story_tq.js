// 天衡島（第一章）的劇情事件，照 docs/劇情_天衡島_事件與觸發.md。座標是地圖像素（docs/地圖/天衡島.html）。
// 2026-12-14 第一段：T01～T11（上島、廣場、打聽、商人、侍女、寄放法杖、見衡羽夫人學旋風、拿回法杖、議事堂）。
// 第二段：野外的怪碰到開戰（法杖寄放時不開戰）、T12 旋風精靈、T13 西大風車、T14 東大風車、T15 投票、T16 雙頭鷹。
// 第三段：T17 天秤之塔（三道天秤機關）、T18 衡音、T19 戰後、T20 解封、T21 隔天早上、T22 星圖手冊。
// 2026-12-14：塔改成三層場景（一、二層吹砝碼，三層連動的小風車），見下面 FLOORS。
import { heroKind } from './save.js';
import { playVideo, pack } from './story.js';
import { showGlint } from './story_hj.js';   // 地上會閃的亮點（支線：叔叔的衣服）

const STONE = [450, 1045], PLAZA = [450, 830], GATE = [450, 762], SMITHY = [516, 809];
const me = (S, t) => S.line(S.g.stats.name, t, `hero_${heroKind()}`);
const drop = (S, ...fs) => { for (const f of fs) S.flags.delete(f); S.set(); };   // 清掉旗標（拿回法杖）
const kept = S => S.has('tq.staff_kept');
// 侍女檢查身上的東西：法袍、飾品（平衡耳環是一對，可以戴）
const robeOn = S => !!S.g.stats.eq?.robe, accOn = S => (S.g.stats.eq?.acc ?? []).some(a => a && a !== 'a_balance');
// 侍女照身上穿戴的東西說話（2026-12-14）：飾品說它自己的名字（老兵勳章不是護符）
const ACC = { a1: ['蟹殼護符', '個'], a2: ['火種耳墜', '邊'], a_twin: ['雙羽胸針', '個'], a3: ['老兵勳章', '枚'] };
function gearIssues(S) {   // 不對稱的地方：[誰說, 說什麼]
  const eq = S.g.stats.eq ?? {}, out = [];
  if (robeOn(S)) out.push(['侍女（左）', '袍子的扣子只有一排，偏右邊。']);
  (eq.acc ?? []).filter(a => a && a !== 'a_balance').map(a => ACC[a] ?? ['飾品', '個']).forEach(([n, u], i) => out.push(['侍女（右）', `${i ? '還有，' : eq.shoes ? '鞋子成對，但' : ''}${n}只有一${u}。`]));
  return out;
}
const gearOk = S => { const eq = S.g.stats.eq ?? {}; return `${robeOn(S) ? '披風的扣環在正中間……可以。' : ''}${eq.shoes ? '鞋子是一雙，可以。' : '光著腳，兩隻一樣，可以。'}${(eq.acc ?? []).includes('a_balance') ? '耳環一邊一個，可以。' : ''}`; };
const symmetric = S => kept(S) && !robeOn(S) && !accOn(S);
let gateIn = false, blades = [], bladeScan = 0;   // blades：風車的葉片（模型載完才找得到，每 2 秒找一次、找到 5 組為止）
const WHIRL = [190, 533], MILL_W = [190, 600], MILL_E = [710, 600], EAGLE = [450, 335];
// 野外的怪（照橫甲島 story_hj.js 的 fieldFight）：碰到就進戰鬥畫面，贏了 5 分鐘後、主角走開 80 公尺以上才回來
const MOBS = { slime_white: '白史萊姆', sheep: '雲綿羊', chime: '風鈴妖', goblin_green: '綠哥布林', feather: '羽毛精' };
let calmUntil = 0, saidNoStaff = 0;
const nearMob = S => S.g.room ? null : S.g.actors.find(a => MOBS[a.kind] && !a.name && a.h.visible && Math.hypot(a.h.position.x - S.g.player.position.x, a.h.position.z - S.g.player.position.z) < 6);
const knock = (a, ms = 300000) => { a.h.visible = false; a.back = performance.now() + ms; if (a.dot) a.dot.style.display = 'none'; };
function revive(S) {
  const P = S.g.player.position;
  for (const a of S.g.actors) if (a.back && performance.now() > a.back && Math.hypot(a.h.position.x - P.x, a.h.position.z - P.z) > 80) { a.back = 0; a.h.visible = true; if (a.dot) a.dot.style.display = ''; }
}
async function fieldFight(S, a) {
  const won = await S.fight(MOBS[a.kind], a.kind, { ...pack(a.kind, Object.keys(MOBS)).q, bg: 'sky' }, { noSkip: true });
  calmUntil = performance.now() + (won ? 800 : 4000);
  if (won) knock(a);
}
function give(S, what) {
  const st = S.g.stats;
  if (what.item) st.bag[what.item] = Math.min(9, (st.bag[what.item] ?? 0) + (what.n ?? 1));
  if (what.gear && !st.gear.includes(what.gear) && !(st.eq.acc ?? []).includes(what.gear)) st.gear.push(what.gear);
  if (what.take) { st.bag[what.take] = (st.bag[what.take] ?? 0) - 1; if (st.bag[what.take] <= 0) delete st.bag[what.take]; }
  S.g.saveStats();
}
// 第四段（2026-12-14）支線。tq1 叔叔的衣服：解封後東、西雲上庭各 2 件；tq2 風車少年：三座小風車各畫一次 ๑；tq3 東西派的和解：買成對的雲莓糕、兩派各送一盒
// 海羯島支線 kq2「工會長的睡眠」（2026-12-15，graybox/story_hk.js）：天衡島解封後，西雲上庭長出 3 株安眠草
const GRASS = [[105, 255], [152, 240], [200, 268]], hkFlag = f => { try { return JSON.parse(localStorage.getItem('story:海羯島') ?? '[]').includes(f); } catch { return false; } };
const grassOn = S => S.has('tq.sealed') && hkFlag('kq2.on') && !hkFlag('kq2.done');
const CLOTHES = [[138, 300, '上衣'], [176, 278, '左腳的襪子'], [762, 300, '褲子'], [724, 278, '右腳的襪子']];
const MILLS = [[300, 705], [600, 705], [450, 960]];
const count = (S, pre, n) => Array.from({ length: n }, (_, i) => S.has(`${pre}${i}`)).filter(Boolean).length;
// 打倒的中型怪不消失：退到不擋路的地方，可以說話
const TAMED = [
  { flag: 'tq.whirl', kind: 'whirl', at: [226, 528], gone: true },   // 2026-12-14：旋風精靈打倒後倒地、慢慢消失，不留在旁邊
  { flag: 'tq.eagle', kind: 'eagle', at: [428, 420], name: '雙頭鷹', talk: ['左邊的頭：「都是你說要先睡覺！」', '右邊的頭：「明明是你說要先趕走！」'] },
];
// T17 天秤之塔（2026-12-14 改成三層＋塔頂，一層一間：tq_tower_int、tq_tower_f2、tq_tower_f3、tq_tower_top）。
// 一、二層：大天秤的秤盤上真的放著砝碼（下面 dress 做的），對著一顆畫 ๑ 把它吹到對面，兩邊一樣重柵門才開。
//   砝碼 { w: 真正的重量, tag: 刻的數字, kind: 'broken' 缺一塊／'apple' 石蘋果 }。二層：刻 4 的缺了一半（實重 2）、右邊多一顆石蘋果（重 1），只說哪邊重、不報數字；
//   平衡之後從天秤後面出來兩波塔的專門怪（每波 3 隻），打完柵門才開。
// 三層：五座石台上的小風車排成一圈，對著一座畫 ๑ 會讓「它自己和左右兩座」一起換狀態（轉↔停）；一開始只有一座沒轉，要五座都轉（只有一組解：吹三座）。吹了 6 次還沒好就全部重來、跳出一波怪。
const FLOORS = {
  // 2026-12-14：以前左邊兩顆 1、右邊空的，吹哪一顆都一樣；改成左 5、3，右 1、1（只有把 3 吹過去才平：5＝1＋1＋3）
  tq_tower_int: { n: 1, flag: 'tq.f1', L: [{ w: 5, tag: '5' }, { w: 3, tag: '3' }], R: [{ w: 1, tag: '1' }, { w: 1, tag: '1' }], mob: ['守塔的怪', 'feather', 'tq_guard,feather'], exact: true,
    open: '第一層的大天秤歪向左邊：左邊的秤盤上有兩顆砝碼，刻著 5 和 3。右邊是兩顆小的，都刻著 1。' },
  tq_tower_f2: { n: 2, flag: 'tq.f2', L: [{ w: 1, tag: '1' }, { w: 2, tag: '2' }, { w: 2, tag: '4', kind: 'broken' }], R: [{ w: 1, tag: '', kind: 'apple' }],
    open: '第二層的大天秤是黃銅做的，歪向左邊。左邊三顆砝碼刻著 1、2、4，刻 4 的那顆缺了一大塊。右邊的秤盤上不是砝碼，是一顆石頭雕的蘋果。',
    look: ['（刻著 4 的砝碼缺了一大塊，剛好剩下一半。）', '（石蘋果的底下刻著一個很小的 1。）'] },
};
const RING = [1, 0, 2, 4, 3], PIN0 = [true, false, true, true, true];   // 三層：小風車繞一圈的順序（json peds 的編號）、一開始哪幾座在轉
const flip = (on, i) => { const k = RING.indexOf(i); for (const d of [-1, 0, 1]) { const j = RING[(k + d + 5) % 5]; on[j] = !on[j]; } };
console.assert((() => { const on = [...PIN0]; for (const i of [1, 2, 4]) flip(on, i); return on.every(Boolean); })(), '三層風車：吹 1、2、4 號要全部轉起來');
const wsum = a => a.reduce((x, y) => x + y.w, 0);
console.assert(Object.values(FLOORS).every(f => wsum(f.L.concat(f.R)) % 2 === 0), '天秤機關：總重要是偶數才平得了');
const nameOf = w => w.kind === 'apple' ? '石蘋果' : w.kind === 'broken' ? `缺一塊的 ${w.tag}` : `刻著 ${w.tag} 的砝碼`;
const WAVES = [['tq_guard', 'tq_bell,tq_guard'], ['tq_bell', 'tq_judge,tq_judge,tq_bell']];   // 2026-12-14：第一波 砝碼衛兵、秤鈴（中間）、砝碼衛兵；第二波 秤鈴、判羽、判羽（中間兩隻）、秤鈴。戰鬥頁照順序從左排到右
// 塔裡的怪從上面跳下來（一層）：模型放進這一層的場景，從 14 公尺高掉到天秤前面，落地站好。回傳「拿掉」的函式
async function dropIn(S, kinds) {
  const R = S.g.room, hs = await Promise.all(kinds.map(k => S.g.loadHero(k)));
  // 落點：主角和天秤（0, −1.5）之間排一排（中間那隻站前面一點；只有一隻的話站主角右前方，不會被主角擋住）；主角貼著天秤站的話，落在主角後面。都面向主角
  const P = S.g.player.position, dx = P.x, dz = P.z + 1.5, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, c = L >= 4.5 ? L - 3 : L + 3;
  hs.forEach((h, i) => { const k = kinds.length > 1 ? (i - (kinds.length - 1) / 2) * 3 : 2.4; h.scale.setScalar(S.g.CHAR); const d = k || L < 4.5 ? c : Math.max(1.9, L - 4.2); h.position.set(ux * d - uz * k, 14 + i * 3, -1.5 + uz * d + ux * k); h.rotation.y = Math.atan2(P.x - h.position.x, P.z - h.position.z); R.scene.add(h); (S.temp ??= []).push(h); h.userData.play?.('idle'); });
  for (let t = 0; t < 1.3 && !S.skipping; t += 0.03) { hs.forEach((h, i) => { h.position.y = Math.max(0, 14 + i * 3 - 22 * Math.max(0, t - i * 0.1) ** 2); }); await S.wait(30); }
  hs.forEach(h => h.position.y = 0);
  return () => hs.forEach(h => R.scene.remove(h));
}
const towerOut = async S => { await S.g.go(null); S.toast('退到塔門外，HP 回滿了'); };
// 把一層的天秤擺好：砝碼的模型掛在秤盤底下、橫桿照兩邊的重量歪；R.tw 記著這一層現在的狀態（重新整理就回到一開始，過關的照旗標擺平）
function dress(S, R) {
  const T = S.g.THREE, F = FLOORS[R.model], d = R.data, find = n => R.scene.getObjectByName(n);
  const tw = R.tw = { beam: find(d.beam), pans: d.pans.map(find), gate: find(d.gate), L: [], R: [], pins: [], on: [...PIN0], blows: 0 };
  if (F) {
    const done = S.has(F.flag) || S.has(`${F.flag}b`), all = [...F.L.map(w => [w, 'L']), ...F.R.map(w => [w, 'R'])];
    if (done) { all.forEach(x => x[1] = 'L'); let need = wsum(F.L.concat(F.R)) / 2; for (const x of all) if (x[0].w <= need && !(F.n === 2 && x[0].tag === '1')) { x[1] = 'R'; need -= x[0].w; } }   // 過關後：照平衡的樣子擺
    for (const [w, side] of all) {
      const big = 0.45 + 0.13 * (+w.tag || 1), g = new T.Group();
      const body = w.kind === 'apple' ? new T.Mesh(new T.SphereGeometry(0.6, 12, 8), new T.MeshLambertMaterial({ color: 0xb9aaa0 }))
        : new T.Mesh(new T.CylinderGeometry(big * 0.8, big, big * 1.3, 14, 1, false, 0, w.kind === 'broken' ? 3.6 : 6.2832), new T.MeshLambertMaterial({ color: 0xd9b660, side: T.DoubleSide }));
      body.position.y = w.kind === 'apple' ? 0.6 : big * 0.65; g.add(body);
      if (w.tag) {   // 刻的數字：浮在砝碼上面的小牌子
        const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), x = c.getContext('2d');
        x.fillStyle = '#3d3854'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(w.tag, 32, 35);
        const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c) })); sp.scale.setScalar(0.9); sp.position.y = big * 1.3 + 0.7; g.add(sp);
      }
      g.userData.w = w; tw[side].push(g);
    }
    place(tw, true);
  }
  for (let i = 0; i < 5; i++) { const o = find(`tq_pin_${i}`); if (o) tw.pins.push(o); }
  if (S.has('tq.f3')) tw.on.fill(true);
}
// 砝碼在秤盤上排開（秤盤的原點在吊點，盤面在下面 pan.beamY − pan.y − 0.25 公尺）；now＝直接放好，不然慢慢飛過去（each 裡走）
function place(tw, now) {
  for (const [side, pan] of [['L', tw.pans[0]], ['R', tw.pans[1]]]) tw[side].forEach((g, i, a) => {
    const t = a.length > 1 ? i / a.length * 6.2832 : 0, r = a.length > 1 ? 1.2 : 0;
    pan.attach(g);   // 換到這個秤盤底下（位置先不變）
    g.userData.to = [Math.cos(t) * r, -7.9, Math.sin(t) * r];
    if (now || !g.parent) { g.position.set(...g.userData.to); g.rotation.set(0, 0, 0); g.userData.t = 1; } else { g.userData.from = g.position.toArray(); g.userData.t = 0; }
  });
}
const tilt = tw => Math.max(-0.1, Math.min(0.1, (wsum(tw.L.map(g => g.userData.w)) - wsum(tw.R.map(g => g.userData.w))) * 0.05));   // 左邊重：左邊往下
function towerTick(S, R, dt) {
  if (!R.tw) dress(S, R);
  const tw = R.tw, F = FLOORS[R.model];
  if (tw.gate) tw.gate.visible = !S.has(R.data.up.needs);
  if (tw.beam && F) {
    const want = tilt(tw), z = tw.beam.rotation.z += (want - tw.beam.rotation.z) * Math.min(1, dt * 2.5);
    for (const p of tw.pans) p.rotation.z = -z;   // 秤盤一直垂直往下掛
    for (const g of [...tw.L, ...tw.R]) if (g.userData.t < 1) {
      const u = g.userData, t = u.t = Math.min(1, u.t + dt / 0.9);
      g.position.set(u.from[0] + (u.to[0] - u.from[0]) * t, u.from[1] + (u.to[1] - u.from[1]) * t + Math.sin(t * Math.PI) * 3.5, u.from[2] + (u.to[2] - u.from[2]) * t);
    }
  }
  tw.pins.forEach((o, i) => { if (tw.on[i]) o.rotation.y += dt * 7; });
}
// 主角自己走一小段（室內的平地）：跑步動作，走完站好
async function heroWalk(S, x, z, speed = 6) {
  const p = S.g.player, h = p.children.find(c => c.userData?.play), P = p.position;
  h?.userData.play('run'); p.rotation.y = Math.atan2(x - P.x, z - P.z);
  for (let d = Math.hypot(x - P.x, z - P.z); d > 0.05; d = Math.hypot(x - P.x, z - P.z)) { const st = Math.min(d, speed * 0.03); P.x += (x - P.x) / d * st; P.z += (z - P.z) / d * st; await S.wait(30); }
  h?.userData.play(null);
}
// 衡羽夫人的客廳（2026-12-14）：小天秤繞著立柱轉、圓窗兩扇窗扉往外推開（往合頁壓扁）、窗簾往同一邊擺。
// 平常照旗標：學會旋風之後天秤慢慢轉、窗戶開著；T09 演的時候照 MZ.live
const MZ = { live: null, v: 0, open: 0, sway: 0, t: 0 };
function mansionTick(S, R, dt) {
  R.mz ??= { scale: R.scene.getObjectByName('tq_mansion_scale'), wins: ['L', 'R'].map(k => R.scene.getObjectByName(`tq_mansion_win_${k}`)), curs: ['L', 'R'].map(k => R.scene.getObjectByName(`tq_mansion_curtain_${k}`)) };
  const want = MZ.live ?? (S.has('tq.spiral') ? { spin: 1.2, open: 1, sway: 0 } : { spin: 0, open: 0, sway: 0 }), k = Math.min(1, dt * 1.5);
  if (!MZ.live && !R.mz.set) { R.mz.set = true; MZ.v = want.spin; MZ.open = want.open; MZ.sway = 0; }   // 走進來：直接是該有的樣子
  MZ.v += (want.spin - MZ.v) * k; MZ.open += (want.open - MZ.open) * k; MZ.sway += (want.sway - MZ.sway) * k; MZ.t += dt;
  if (R.mz.scale) R.mz.scale.rotation.y += MZ.v * dt;
  for (const w of R.mz.wins) if (w) w.scale.x = 1 - 0.8 * MZ.open;
  for (const c of R.mz.curs) if (c) c.rotation.z = MZ.sway * (0.22 + 0.1 * Math.sin(MZ.t * 5));
}
// 大風車的葉片轉半圈就停（T13、T14：沒有風，光靠法術只轉得動半圈）：turn＝還要轉多少（弧度），each 裡慢慢轉完
const turn = { w: 0, e: 0 };
async function halfTurn(S, k, mill) {
  S.cam([mill[0], mill[1] - 62], 9, mill, 15);   // 從院子門口那邊抬頭看葉片
  turn[k] = Math.PI;
  await S.wait(3200);
}
// 東大風車的三隻綠哥布林從風車上跳下來（T14）：借草地上那三隻來演，打完放回去
const fly = (S, o, to, ms, arc) => new Promise(res => { const from = o.position.clone(), t0 = performance.now(); (function step() { const t = Math.min(1, (performance.now() - t0) / ms); o.position.lerpVectors(from, to, t); o.position.y += Math.sin(t * Math.PI) * arc; t < 1 ? requestAnimationFrame(step) : res(); })(); });
async function goblinsJump(S) {
  const { wx, wz, G, mx, my, THREE } = S.g, gobs = S.g.actors.filter(a => a.kind === 'goblin_green' && !a.name), P = S.g.player.position, top = new THREE.Vector3(wx(MILL_E[0]), 13, wz(MILL_E[1]) - 4);
  const d = new THREE.Vector3(top.x - P.x, 0, top.z - P.z).normalize(), side = new THREE.Vector3(-d.z, 0, d.x);
  S.cam([MILL_E[0], MILL_E[1] - 66], 10, MILL_E, 5);
  for (const a of gobs) { a.was = a.h.visible; a.talking = true; a.h.visible = true; a.h.position.copy(top); a.h.userData.play('run'); }
  await Promise.all(gobs.map(async (a, i) => {
    await S.wait(i * 280);
    const to = P.clone().addScaledVector(d, 5).addScaledVector(side, (i - 1) * 2.6); to.y = G(mx(to.x), my(to.z));
    a.h.rotation.y = Math.atan2(P.x - to.x, P.z - to.z);
    await fly(S, a.h, to, 900, 3);
    a.h.userData.play('alert');
  }));
  return won => { for (const a of gobs) { const h = a.home ?? a.p; a.h.position.set(h.x, G(mx(h.x), my(h.z)), h.z); a.talking = false; a.st = null; a.goal = null; a.h.visible = a.was; if (won) knock(a); } };
}
// 慢慢變透明、消失（旋風精靈倒地之後）。描邊的材質是全部模型共用的，不能改它，直接藏起來
async function fadeOut(S, h, ms = 1600) {
  const mats = [];
  h.traverse(o => { if (o.userData.isOutline) o.visible = false; else if (o.material) { o.material.transparent = true; mats.push(o.material); } });
  for (let k = 20; k >= 0; k--) { for (const m of mats) m.opacity = k / 20; await S.wait(ms / 20); }
  h.visible = false;
}
const inRoom = (S, m) => S.g.room?.model === m;
const pinNear = S => { const P = S.g.player.position; return S.g.room.data.peds.findIndex(([x, z]) => Math.hypot(P.x - x, P.z - z) < 3.2); };   // 站在哪一座石台旁邊（-1＝都不是）
const lose = async (S, at, text) => { await S.black(true); S.teleport(at); await S.black(false); S.toast(text); };   // 走到門口只檢查一次，走開再回來才再檢查

export const tianheng = {
  stages: ['A', 'B', 'C', 'G', 'D'],   // A 剛到、B 找夫人（tq.town）、C 學會旋風（tq.spiral）、G 議會表決通過（tq.gate，2026-12-14）、D 解封後（tq.sealed）
  stage: S => S.has('tq.sealed') ? 'D' : S.has('tq.gate') ? 'G' : S.has('tq.spiral') ? 'C' : S.has('tq.town') ? 'B' : 'A',
  talkers: ['hengyu', 'tq_maid', 'tq_hengjiang', 'tq_speaker', 'tq_towel'],
  waystone: S => !kept(S),   // 法杖寄放時不能離開這座島
  noStaff: S => kept(S),
  goal(S) {
    if (S.has('tq.done')) return '';
    if (S.has('tq.sealed')) return '到廣場看看';
    if (S.has('tq.f3')) return '走上塔頂';
    if (S.has('tq.eagle')) return `天秤之塔：解開每一層的機關（${['tq.f1', 'tq.f2', 'tq.f3'].filter(f => S.has(f)).length}／3）`;
    if (S.has('tq.gate')) return '過雲橋，前往天秤之塔';
    if (S.has('tq.mill_w') && S.has('tq.mill_e')) return '回議事堂，跟議長說話';
    if (S.has('tq.council')) return kept(S) ? '到衡匠工坊拿回法杖' : `去看東、西兩座大風車（${+S.has('tq.mill_w') + +S.has('tq.mill_e')}／2）`;
    if (S.has('tq.spiral')) return kept(S) ? '到衡匠工坊拿回法杖' : '去議事堂';
    if (kept(S)) return '通過侍女的檢查，去見衡羽夫人';
    if (S.has('tq.staff_hint')) return '把法杖交給信得過的人保管';
    if (S.has('tq.maid')) return '想辦法變成「完全對稱」，通過侍女的檢查';
    if (S.has('tq.town')) return '找星術師衡羽夫人';
    if (S.has('tq.arrived')) return '到衡庭鎮的廣場看看';
    return '';
  },
  setup(S) { S.g.wear(); },   // 讀檔回來還是空手
  each(S, dt) {
    if (S.dist(GATE) > 9) gateIn = false;
    // 風車的葉片真的轉（2026-12-14）：西、東大風車修好（tq.mill_w／mill_e）就轉；三座小風車等解封、風回來才轉。解封後全部轉快一點
    if (blades.length < 5 && (bladeScan -= dt) <= 0) { bladeScan = 2; blades = []; S.g.scene.traverse(o => { if (/_blades$/.test(o.name)) blades.push(o); }); }
    for (const b of blades) {
      const big = b.name === 'tq_windmill_blades', west = big && b.getWorldPosition(new S.g.THREE.Vector3()).x < 0;
      if (!big && b.userData.mill === undefined) { const p = b.getWorldPosition(new S.g.THREE.Vector3()); b.userData.mill = MILLS.findIndex(m => Math.hypot(S.g.wx(m[0]) - p.x, S.g.wz(m[1]) - p.z) < 6); }   // 這是哪一座小風車
      // 2026-12-14：大風車修好也不會自己轉（沒有風）：只在查看的時候轉半圈就停（turn），解封、風回來才一直轉
      const tk = west ? 'w' : 'e';
      if (big && !S.has('tq.sealed')) { if (turn[tk] > 0) { const d = Math.min(turn[tk], dt * 1.3); b.rotation.z += d; turn[tk] -= d; } continue; }
      if (S.has('tq.sealed') || S.has(`tq2.m${b.userData.mill}`)) b.rotation.z += dt * (S.has('tq.sealed') ? 1.1 : 0.6) * (big ? 1 : 1.8);
    }
    revive(S);
    for (const a of S.g.actors) if (a.kind === 'merchant') a.h.visible = !S.has('tq.sealed');   // 解封後流浪商人收攤走了（2026-12-14，跟橫甲島一樣）；推車在 天衡島.html 的 until
    if (!S.g.room) GRASS.forEach((c, i) => showGlint(S, `kq2g${i}`, c, grassOn(S) && !S.has(`kq2.g${i}`), 0xb8f0a0));
    if (!S.g.room) CLOTHES.forEach((c, i) => showGlint(S, `tqc${i}`, c, S.has('tq1.on') && !S.has('tq1.done') && !S.has(`tq1.c${i}`), 0xfff2c0));
    const R = S.g.room;
    if (R?.data.gate) towerTick(S, R, dt);
    if (R?.model === 'tq_mansion_int') mansionTick(S, R, dt);
    if (R?.model === 'tq_tower_top' && R.seen !== S.flags.size) {   // 塔頂：打倒前是魔王的樣子，打倒後變回一般的衡音
      R.seen = S.flags.size;
      for (const a of R.actors) if (a.kind === 'hengyin_boss') a.h.visible = !S.has('tq.boss'); else if (a.kind === 'hengyin') a.h.visible = S.has('tq.boss');
    }
    for (const d of TAMED) {
      const a = S.has(d.flag) && S.actor(d.kind);
      if (!a || a.tamed) continue;
      const { wx, wz, G } = S.g;
      a.tamed = true;
      if (d.gone) { a.h.visible = false; if (a.dot) a.dot.style.display = 'none'; a.p.set(wx(d.at[0]), 0, wz(d.at[1])); a.h.position.copy(a.p); continue; }
      a.name = d.name; a.talk = d.talk;
      a.p.set(wx(d.at[0]), 0, wz(d.at[1])); a.h.position.set(a.p.x, G(...d.at), a.p.z); a.h.userData.play('idle');
    }
    if (kept(S) && nearMob(S) && performance.now() > saidNoStaff) { saidNoStaff = performance.now() + 10000; S.toast('法杖不在手上……'); }   // 寄放時碰到怪不開戰，說一句（10 秒內不重複）
  },
  actions: [
    { label: '查看大天秤', when: S => FLOORS[S.g.room?.model] && !S.has(FLOORS[S.g.room.model].flag) && S.g.player.position.y < 1 && Math.hypot(S.g.player.position.x, S.g.player.position.z + 1.5) < 6, async run(S) {   // T17 一、二層
      const R = S.g.room, F = FLOORS[R.model], tw = R.tw;
      if (F.mob && !S.has(`${F.flag}m`)) {   // 一層：先清怪
        const land = await dropIn(S, ['tq_guard']);   // 真的從上面掉下來（2026-12-14，以前只有一行字）；只掉一隻當代表，實際戰鬥是三隻
        await S.line('', '（一個砝碼衛兵從天秤上面跳了下來！）');
        const won = await S.fight(F.mob[0], 'tq_guard', { mob: F.mob[1], with: F.mob[2], bg: 'tower' });
        land();
        if (!won) return towerOut(S);
        S.set(`${F.flag}m`);
      }
      if (!S.has(`${F.flag}b`)) {
        await S.line('', `（${F.open}）`);
        const W = side => wsum(tw[side].map(g => g.userData.w));
        while (W('L') !== W('R')) {
          const all = [...tw.L.map(g => ['L', g]), ...tw.R.map(g => ['R', g])];
          const state = F.exact ? `左邊 ${W('L')}：右邊 ${W('R')}。` : `${W('L') > W('R') ? '左' : '右'}邊比較重。`;
          const opts = [...all.map(([side, g]) => `${side === 'L' ? '左' : '右'}邊：${nameOf(g.userData.w)}`), ...(F.look ? ['仔細看看'] : []), '先不動'];
          const i = await S.ask('', `${state}要把哪一個吹到對面？`, opts);
          if (i === opts.length - 1) return;
          if (i === all.length) { for (const t of F.look) await S.line('', t); continue; }
          await S.trace('wind', { msg: '對著它畫 ๑' });
          const [side, g] = all[i], other = side === 'L' ? 'R' : 'L';
          tw[side].splice(tw[side].indexOf(g), 1); tw[other].push(g); place(tw);
          await S.wait(1300);
          await S.line('', `（一陣旋風把${nameOf(g.userData.w)}捲到${other === 'L' ? '左' : '右'}邊的秤盤上。）`);
        }
        await S.wait(900);   // 橫桿慢慢擺平
        await S.line('', '（大天秤晃了兩下，慢慢停在正中間。）');
        S.set(F.n === 1 ? F.flag : `${F.flag}b`);
      }
      if (F.n === 1) return S.line('', '（樓梯上面傳來柵門打開的聲音。）');
      for (let k = 0; k < WAVES.length; k++) if (!S.has(`${F.flag}w${k}`)) {   // 二層：兩波專門怪，輸了下次從這一波再打
        await S.line('', k ? '（還沒完。天秤後面又飄出來一群！）' : '（天秤一停，後面的影子動了起來。是守塔的怪！）');
        if (!await S.fight('守塔的怪', 'tq_guard', { mob: WAVES[k][0], with: WAVES[k][1], bg: 'tower' })) return towerOut(S);
        S.set(`${F.flag}w${k}`);
      }
      S.set(F.flag);
      await S.line('', '（樓梯上面傳來柵門打開的聲音。）');
    } },
    { label: '查看大天秤', when: S => inRoom(S, 'tq_tower_f3') && !S.has('tq.f3') && S.g.player.position.y < 1 && pinNear(S) < 0 && Math.hypot(S.g.player.position.x, S.g.player.position.z + 1.5) < 6, async run(S) {   // 三層：提示（站在石台旁邊時讓給小風車）
      await S.line('', '（這一層的天秤上沒有砝碼。底座刻著一行字。）');
      await S.line('', '「一陣風，吹動三座：它自己，和它左右的鄰居。五座一起轉，門才開。」');
      await S.line('', `（牆邊的五座石台上各有一座小風車。現在有 ${S.g.room.tw.on.filter(Boolean).length} 座在轉。）`);
    } },
    { label: '對小風車畫 ๑', when: S => inRoom(S, 'tq_tower_f3') && !S.has('tq.f3') && S.g.player.position.y < 1 && pinNear(S) >= 0, async run(S) {   // 三層：連動的小風車
      const tw = S.g.room.tw, i = pinNear(S);
      await S.trace('wind', { msg: '對著小風車畫 ๑' });
      flip(tw.on, i); tw.blows++;
      await S.wait(700);
      const n = tw.on.filter(Boolean).length;
      if (n === 5) { S.set('tq.f3'); await S.line('', '（五座小風車一起轉了起來。樓梯上面傳來柵門打開的聲音。）'); return; }
      await S.line('', `（這一座和它左右兩座都變了。現在有 ${n} 座在轉。）`);
      if (tw.blows >= 6) {   // 吹太多次：重來，跳出一波怪
        tw.blows = 0; tw.on.splice(0, 5, ...PIN0);
        await S.line('', '（風亂成一團，小風車全部彈回原本的樣子。天秤後面有東西被吵醒了！）');
        if (!await S.fight('守塔的怪', 'tq_guard', { mob: WAVES[0][0], with: WAVES[0][1], bg: 'tower' })) return towerOut(S);
      }
    } },
    { label: '採下來', when: S => !S.g.room && grassOn(S) && GRASS.some((c, i) => !S.has(`kq2.g${i}`) && S.dist(c) < 6), async run(S) {
      const i = GRASS.findIndex((c, i) => !S.has(`kq2.g${i}`) && S.dist(c) < 6);
      S.set(`kq2.g${i}`); give(S, { item: 'sleepgrass', n: 1 });
      await S.line('', '（雲縫裡長著一株軟軟的草，聞起來像曬過的棉被。{你/妳}打了一個呵欠。）');
      S.toast(`採到安眠草（${count(S, 'kq2.g', 3)}／3）`);
    } },
    { label: '撿起來', when: S => !S.g.room && S.has('tq1.on') && !S.has('tq1.done') && CLOTHES.some((c, i) => !S.has(`tq1.c${i}`) && S.dist(c) < 7), async run(S) {   // tq1（衣服掛在樹叢上，樹叢會擋路，範圍放大）
      const i = CLOTHES.findIndex((c, i) => !S.has(`tq1.c${i}`) && S.dist(c) < 7);
      S.set(`tq1.c${i}`);
      await S.line('', `（一件${CLOTHES[i][2]}掛在樹叢上。是叔叔的。）`);
      S.toast(`撿到叔叔的衣服（${count(S, 'tq1.c', 4)}／4）`);
    } },
    { label: '對小風車畫 ๑', when: S => !S.g.room && S.has('tq2.on') && !S.has('tq2.done') && !kept(S) && MILLS.some((m, i) => !S.has(`tq2.m${i}`) && S.dist(m) < 7), async run(S) {   // tq2
      const i = MILLS.findIndex((m, i) => !S.has(`tq2.m${i}`) && S.dist(m) < 7);
      await S.trace('wind', { msg: '對著小風車畫 ๑' });
      S.set(`tq2.m${i}`);
      await S.line('', '（卡住的葉片「喀」一聲鬆開，慢慢轉了起來。）');
      S.toast(`小風車轉起來了（${count(S, 'tq2.m', 3)}／3）`);
    } },
    { label: '查看風車', when: S => S.has('tq.whirl') && !S.has('tq.mill_w') && S.dist(MILL_W) < 14, async run(S) {   // T13 西大風車
      await S.line('', '（軸沒有壞，只是太久沒轉，卡住了。）');
      if (kept(S)) return me(S, '（先把杖拿回來吧。）');
      if (!S.has('tq.spiral')) return S.line('', '（推不動。要是有風就好了。）');
      await S.trace('wind', { msg: '對著風車畫 ๑' });
      await halfTurn(S, 'w', MILL_W);
      await S.line('', '（葉片慢慢轉了半圈，又停了下來。）');
      S.cam();
      await S.line('', '（轉得動。可是沒有風，光靠法術撐不了多久。）');
      S.set('tq.mill_w');
    } },
    { label: '查看風車', when: S => S.has('tq.council') && !S.has('tq.mill_e') && !kept(S) && S.dist(MILL_E) < 14, async run(S) {   // T14 東大風車：綠哥布林偷走齒輪
      await S.line('', '（軸上少了一個大齒輪。地上有小小的腳印，一路通到風車頂。）');
      const back = await goblinsJump(S);   // 三隻真的從風車上跳下來，再開打
      await S.line('', '（三隻綠哥布林抱著齒輪，從風車上跳了下來！）');
      S.cam();
      const won = await S.fight('綠哥布林', 'goblin_green', { mob: 'goblin_green', n: 3, bg: 'sky' });
      back(won);
      if (!won) return lose(S, [710, 530], '退回院子門口，HP 回滿了');
      await S.line('', '（齒輪掉在地上。{你/妳}把它裝回軸上。）');
      await S.line('', '（裝好了。推了一下，還是不動。試試看用風吹。）');
      await S.trace('wind', { msg: '對著風車畫 ๑' });
      await halfTurn(S, 'e', MILL_E);
      await S.line('', '（葉片慢慢轉了半圈，又停了下來。）');
      S.cam();
      await S.line('', '（轉得動。可是一樣，沒有風，光靠法術撐不了多久。）');
      S.set('tq.mill_e');
    } },
  ],
  hints: [
    { when: S => !S.has('tq.council') && S.dist(WHIRL) < 10, text: '一團小龍捲風堵在院子門口睡覺，叫不醒。' },
    { when: S => !S.has('tq.gate') && S.dist(EAGLE) < 12, text: '橋中間有一個大鳥窩。兩顆頭都在打呼。' },
    { when: S => !S.g.room && S.dist([450, 462]) < 2.4, text: '門被鎖住了，進不去...' },   // 議事堂的後門
    { when: S => kept(S) && S.dist(STONE) < 6, text: '法杖還在衡匠工坊。空著手不能離開這座島。' },
    { when: S => !S.has('tq.sym') && S.has('tq.maid') && S.dist([450, 700]) < 5, text: '宅邸的門關著。要先通過門口兩位侍女的檢查。' },
  ],
  events: [
    { id: 'T01', when: S => S.dist(STONE) < 30, async run(S) {
      await S.line('', '星光散開，腳下是一整片修剪得整整齊齊的草地。');
      await S.line('', '這裡很高，卻一點風都沒有。');
      S.cam([450, 1010], 14, [450, 420], 30);
      await S.line('', '兩座大風車停著不動。更遠的地方，天秤之塔歪歪地飄在另一塊浮空岩上。');
      await me(S, '……島好像在往下掉。');
      S.cam();
      S.set('tq.arrived');
    } },
    { id: 'T02', when: S => S.has('tq.arrived') && S.dist(PLAZA) < 20, async run(S) {   // 〔搞笑〕每個人都舉兩隻手
      await S.line('', '廣場上，居民分成左右兩排在開會。兩邊的人數剛好一樣多。');
      await S.line('西派的居民', '要不要修風車？', 'tq_folk_w');
      await S.line('東派的居民', '先投票決定要不要投票。', 'tq_folk_e');
      await S.line('西派的居民', '那要不要投票決定「要不要投票決定要不要投票」？', 'tq_folk_w');
      for (const a of S.g.actors) if (a.plaza) a.h.userData.play('hands');   // 真的舉兩隻手（2026-12-14，以前用 point 只伸一隻）
      await S.line('', '（每個人都舉了兩隻手。看不出來是贊成還是反對。）');
      for (const a of S.g.actors) if (a.plaza) a.h.userData.play('idle');
      S.set('tq.town');
    } },
    // ---- 支線 tq1 叔叔的衣服〔搞笑〕
    { id: 'TQ1a', talk: ['脫光的叔叔'], needs: S => S.has('tq.sealed') && !S.has('tq1.on'), async run(S) {
      await S.line('脫光的叔叔', '風回來了是很好……可是我放在門口的衣服全部被吹走了！', 'tq_towel');
      await S.line('脫光的叔叔', '往東邊、西邊的雲上庭飛過去了。一邊兩件，很對稱。……拜託你！', 'tq_towel');
      S.set('tq1.on'); S.toast('支線「叔叔的衣服」：到東、西雲上庭找 4 件衣服');
    } },
    { id: 'TQ1b', talk: ['脫光的叔叔'], needs: S => S.has('tq1.on') && count(S, 'tq1.c', 4) >= 4 && !S.has('tq1.done'), async run(S) {
      await S.line('脫光的叔叔', '我的衣服！四件都在！……等我一下，我左右一起穿。', 'tq_towel');
      await S.line('', '（他還是只圍著浴巾。「晾乾再穿。」他說。）');
      S.set('tq1.done'); give(S, { item: 'pot_def', n: 3 }); S.toast('拿到了守護藥 ×3');
    } },
    // ---- 支線 tq2 風車少年
    { id: 'TQ2a', talk: ['風車少年'], needs: S => S.has('tq.spiral') && !kept(S) && !S.has('tq2.on'), async run(S) {
      await S.line('風車少年', '你會畫那個轉轉的符號對不對？我看到了！', 'tq_windboy');
      await S.line('風車少年', '鎮上三座小風車都卡住了，我吹了好幾天都吹不動。你幫它們轉一下好不好？', 'tq_windboy');
      S.set('tq2.on'); S.toast('支線「風車少年」：對三座小風車各畫一次 ๑');
    } },
    { id: 'TQ2b', talk: ['風車少年'], needs: S => S.has('tq2.on') && count(S, 'tq2.m', 3) >= 3 && !S.has('tq2.done'), async run(S) {
      await S.line('風車少年', '三座都轉了！哇——！', 'tq_windboy');
      await S.line('風車少年', '這雙鞋子給你。我本來想穿著它跑去追風的，可是風自己回來了。', 'tq_windboy');
      S.set('tq2.done'); give(S, { gear: 's_wind' }); S.toast('拿到了鞋子「風之鞋」');
    } },
    // ---- 支線 tq3 東西派的和解：投票輸的那一派在鬧脾氣
    ...[['w', '東派議員', '東邊'], ['e', '西派議員', '西邊']].map(([side, who, where]) => ({ id: `TQ3a${side}`, talk: [who], needs: S => S.has(`tq.side_${side}`) && !S.has('tq3.on'), async run(S) {
      await S.line(who, `哼。四十七天都同票，憑什麼一隻手就算數！${where}才是對的！`);
      await S.line('', '（輸的那一派在鬧脾氣。送點什麼給兩邊，也許就和好了。要一模一樣的才行。）');
      S.set('tq3.on'); S.toast('支線「東西派的和解」：到對稱屋買成對的禮物');
    } })),
    { id: 'TQ3buy', once: false, shopAsk: '還要再看看其他商品嗎？', talk: ['對稱屋老闆'], needs: S => S.has('tq3.on') && !S.has('tq3.gift'), async run(S) {
      await S.line('對稱屋老闆', '要送兩派的禮物？那就是雲莓糕了。兩盒一模一樣，連莓果的數目都一樣。120 星砂。', 'tq_pairshop');
      if (await S.ask('對稱屋老闆', '要買嗎？', ['買（120 星砂）', '先不要'], 'tq_pairshop')) return;
      if (S.g.stats.money < 120) return S.line('對稱屋老闆', '星砂不夠。半盒不賣喔。', 'tq_pairshop');
      S.g.stats.money -= 120; give(S, { item: 'gift2', n: 2 }); S.set('tq3.gift'); S.toast('買了成對的雲莓糕（兩盒）');
    } },
    ...[['w', '西派議員'], ['e', '東派議員']].map(([side, who]) => ({ id: `TQ3g${side}`, talk: [who], needs: S => S.has('tq3.gift') && !S.has(`tq3.g${side}`), async run(S) {
      await S.line(who, '雲莓糕？……對面也有一盒一樣的？一樣大？');
      await S.line(who, '……那就沒什麼好吵的了。');
      give(S, { take: 'gift2' }); S.set(`tq3.g${side}`);
      if (!(S.has('tq3.gw') && S.has('tq3.ge'))) return S.toast('還有一盒，送給另一派');
      await S.line('議長（左）', '兩派和好，這是議事堂的謝禮——', 'tq_speaker');
      await S.line('議長（右）', '——一對耳環。一邊一個。', 'tq_speaker');
      S.set('tq3.done'); give(S, { gear: 'a_balance' }); S.toast('拿到了飾品「平衡耳環」');
    } })),
    { id: 'T03', after: true, talk: ['對稱屋老闆', '雲枕', '風車少年'], needs: S => S.has('tq.town') && !S.has('tq.heard'), async run(S) {
      await S.line('', '（星術師衡羽夫人住在鎮北邊的圓環中間。聽說她只見「完全對稱」的人。）');
      S.set('tq.heard');
    } },
    { id: 'T04', talk: ['流浪商人'], needs: S => !S.has('tq.sealed'), async run(S) {   // 〔伏筆〕
      await S.line('流浪商人', '客人，這座島很講究平衡呢。', 'merchant');
      await S.line('流浪商人', '可是你看，兩邊一樣重的時候，天秤是不會動的。', 'merchant');
      S.set('tq.merchant');
    } },
    { id: 'T05', when: S => S.has('tq.town') && S.dist(GATE) < 5, async run(S) {   // 宅邸門口：兩位侍女
      gateIn = true;
      await S.line('侍女（左）', '請留步。', 'tq_maid');
      await S.line('侍女（右）', '請留步。', 'tq_maid');
      await S.line('侍女（左）', '夫人只接見完全對稱的人。', 'tq_maid');
      await S.line('侍女（右）', '上次有人只戴一邊耳環，就被請出去了。', 'tq_maid');
      await S.line('', '（兩個人一起，從頭到腳把{你/妳}看了一遍。）');
      for (const [who, t] of gearIssues(S)) await S.line(who, t, 'tq_maid');
      if (!kept(S)) await S.line('侍女（左）', '而且，您只有一隻手拿著東西。', 'tq_maid');
      await S.line('侍女（右）', gearOk(S), 'tq_maid');
      await S.line('脫光的叔叔', '我脫到只剩鞋子才進得去，因為鞋子是一雙的啊！', 'tq_towel');
      S.set('tq.maid');   // 2026-12-14：不提示「卸下法袍和飾品」，讓玩家自己發現
    } },
    // T06、T08：之後每次走到門口，侍女照當時身上的東西檢查
    { id: 'T08', once: false, when: S => S.has('tq.maid') && !S.has('tq.sym') && !gateIn && S.dist(GATE) < 5, async run(S) {
      gateIn = true;
      const bad = gearIssues(S);   // 照現在身上的東西說（2026-12-14：以前不管戴什麼飾品都說「護符只有一個」）
      if (bad.length) { for (const [who, t] of bad) await S.line(who, t, 'tq_maid'); return; }
      if (!kept(S)) {
        await S.line('侍女（左）', '袍子，可以了。', 'tq_maid');
        await S.line('侍女（右）', '飾品，可以了。', 'tq_maid');
        await S.line('', '（兩個人一起指著{你/妳}的手。）「手上的杖。」');
        if (!S.has('tq.staff_hint')) {
          await me(S, '（法杖……收不起來。爺爺說過，守星人的杖不能離身。）');
          await S.line('侍女（左）', '那就請找個信得過的人保管。', 'tq_maid');
          await S.line('侍女（右）', '鎮上最在意「左右一樣重」的，是衡匠先生。交給他，一克都不會少。', 'tq_maid');
          S.set('tq.staff_hint');
        }
        return;
      }
      const right = S.g.actors.find(a => a.name === '侍女（右）');
      await S.line('侍女（左）', '完全對稱。請進。', 'tq_maid');
      right?.h.userData.play('cover');
      await S.line('侍女（右）', '請、請進……我什麼都沒看到！', 'tq_maid');
      right?.h.userData.play('idle');
      S.set('tq.sym');
    } },
    // T07 寄放法杖、T10 拿回法杖：跟衡匠說話
    { id: 'T07', once: false, talk: ['衡匠'], needs: S => S.has('tq.maid') && !S.has('tq.spiral') && !kept(S), async run(S) {
      if (await S.ask('衡匠', '要買東西？還是有別的事？', ['請你保管法杖', '沒事'], 'tq_hengjiang')) return;
      await S.line('', '（衡匠把{你/妳}的杖放上櫃台的大天秤，另一邊一顆一顆加砝碼，加到剛好平。）');
      await S.line('衡匠', '好，左右一樣重了。放在我這裡，回來拿的時候一克都不會少。', 'tq_hengjiang');
      await S.line('衡匠', '牌子一人一半。兩片對得起來，我才還你。', 'tq_hengjiang');
      await S.line('衡匠', '空著手就別往草地那邊去了。沒有杖，你什麼都打不了。', 'tq_hengjiang');
      S.g.stats.bag.q_tag = 1; S.g.saveStats();
      S.set('tq.staff_kept'); S.g.wear();
      S.toast('拿到了寄放牌。法杖寄放在衡匠工坊');
    } },
    { id: 'T10', once: false, talk: ['衡匠'], needs: S => kept(S), async run(S) {
      if (await S.ask('衡匠', S.has('tq.spiral') ? '來拿杖了？' : '怎麼，現在就要拿回去？', ['拿回法杖', '還沒有'], 'tq_hengjiang')) return;
      await S.line('', '（衡匠把兩片寄放牌對在一起。）');
      await S.line('衡匠', '對得起來。……一克都沒少。', 'tq_hengjiang');
      delete S.g.stats.bag.q_tag; S.g.saveStats();
      drop(S, 'tq.staff_kept', ...(S.has('tq.spiral') ? [] : ['tq.sym'])); S.g.wear();
      S.toast('拿回了法杖');
    } },
    { id: 'T09', once: false, when: S => S.g.room?.model === 'tq_mansion_int' && !S.has('tq.spiral'), async run(S) {   // 見衡羽夫人：用手指畫螺旋
      const lady = S.g.room.actors.find(a => a.kind === 'hengyu'), V = S.g.THREE.Vector3, I = window.graybox.I;
      if (!symmetric(S)) {   // 檢查過之後又穿回去、把杖拿回來：夫人請你出去
        await S.line('衡羽夫人', '哎呀……左邊跟右邊不一樣。請整理好再來。', 'hengyu');
        drop(S, 'tq.sym'); await S.g.go(null); return;
      }
      // 2026-12-14：小天秤真的轉（越轉越快）、主角往前走近、鏡頭靠近、最後窗戶被風推開、窗簾飄（MZ：mansionTick 照著動）
      MZ.live = { spin: 0, open: 0, sway: 0 };
      await S.line('衡羽夫人', '哎呀。左邊、右邊……一模一樣。很好。很久沒有見到這麼懂禮貌的孩子了。', 'hengyu');
      await S.line('衡羽夫人', '你想學風。可是這座島上，已經沒有風可以教你了。', 'hengyu');
      await heroWalk(S, 0, 1.5);
      I.cine = { pos: new V(5.5, 6.5, 8.5), look: new V(0, 2.2, -6.5) };
      await S.line('', '（茶桌上有一座小天秤。兩邊一樣重，一動也不動。）');
      await S.line('衡羽夫人', '大家都以為這樣叫做平衡。錯了。這叫做停。', 'hengyu');
      lady?.h.userData.play('teach');
      MZ.live.spin = 1.2;
      await S.line('', '（她用扇子輕輕畫了一圈。天秤慢慢轉了起來，兩個秤盤繞著中心轉，一樣平。）');
      await S.line('衡羽夫人', '真正的平衡不是不動，而是一直在轉。', 'hengyu');
      await S.line('', '（{你/妳}下意識舉起右手，才發現手上是空的。）');
      await S.line('衡羽夫人', '杖？呵呵。描星的力量在你自己身上，杖只是筆。沒有筆，就用手指。', 'hengyu');
      await S.trace('wind', { msg: '用手指畫 ๑：從中間往外繞兩圈（1／3）', guide: true });
      MZ.live.spin = 3;
      await S.line('', '（茶桌上的小天秤轉得快了一點。）');
      await heroWalk(S, 0, -2.2);   // 畫完第一次：再走近一點
      I.cine = { pos: new V(4.2, 5.2, 3.8), look: new V(0, 2.3, -7) };
      await S.trace('wind', { msg: '再畫一次 ๑（2／3）' });
      MZ.live.spin = 7;
      await S.line('', '（小天秤越轉越快。）');
      await S.trace('wind', { msg: '最後一次（3／3）' });
      MZ.live.spin = 14; MZ.live.open = 1; MZ.live.sway = 1;
      I.cine = { pos: new V(2.5, 5.6, 1.5), look: new V(0, 4.4, -11) };
      await S.wait(1600);
      await S.line('', '（一陣風從{你/妳}的指尖繞出去，推開了夫人背後的窗戶，窗簾都飄了起來。）');
      lady?.h.userData.play('idle');
      await S.line('衡羽夫人', '我只能教你一半。另一半，被關在塔裡那個孩子帶走了。', 'hengyu');
      await S.line('衡羽夫人', '我也想過自己把星座請回天上。畫了很多次，天上一點動靜都沒有。……它等的不是我。', 'hengyu');   // 伏筆：設計文件第 9 節「規則補強」1
      await S.line('衡羽夫人', '去吧。出門記得把衣服穿好，兩邊袖子都要穿。', 'hengyu');
      await S.line('衡羽夫人', '下次來，不用再脫了。會讓風轉起來的人，本來就沒有哪一邊是左邊。我會跟門口那兩個孩子說一聲。', 'hengyu');   // 之後穿著衣服、拿著杖也進得來
      MZ.live = null; I.cine = null;   // 風停了：窗簾回到原位，窗戶還開著，小天秤繼續慢慢轉（mansionTick 看 tq.spiral）
      S.set('tq.spiral');
      S.toast('學會了 ๑ 旋風（殘缺版）');
    } },
    { id: 'T11', when: S => S.g.room?.model === 'tq_council_int' && S.has('tq.town'), async run(S) {   // 議事堂：東西派
      await S.line('議長（左）', '本次會議的議題是——', 'tq_speaker');
      await S.line('議長（右）', '——先修哪一座風車。', 'tq_speaker');
      await S.line('西派議員', '當然是西邊！西邊的風車離雲上庭近！', 'tq_west');
      await S.line('東派議員', '當然是東邊！東邊的風車先曬到太陽！', 'tq_east');
      await S.line('議長（左）', '這個議題已經討論了——', 'tq_speaker');
      await S.line('議長（右）', '——四十七天。', 'tq_speaker');
      await S.line('', '（兩位議長一起看向{你/妳}。）');
      await S.line('議長（左）', '外面來的人不屬於任何一邊。請你兩座都去看過，再告訴我們。', 'tq_speaker');
      if (kept(S)) await S.line('議長（右）', '……不過，請先把你的杖拿回來。空著手的人走不到風車。', 'tq_speaker');
      S.set('tq.council');
    } },
    { id: 'T12', once: false, when: S => S.has('tq.council') && !S.has('tq.whirl') && !kept(S) && S.dist(WHIRL) < 7, async run(S) {   // 旋風精靈（中型怪 B）
      await S.line('', '一陣小龍捲風捲著葉子和小樹枝，中間有一張調皮的臉。');
      await S.line('', '（島上唯一還在轉的風，被牠一個人占走了。）');
      if (!await S.fight('旋風精靈', 'whirl', { mob: 'whirl', bg: 'sky' })) return lose(S, [190, 500], '退回路上，HP 回滿了');
      const wh = S.actor('whirl');
      if (wh) { wh.h.userData.play('down'); await S.wait(1800); await fadeOut(S, wh.h); }   // 先倒地，再慢慢消失
      S.set('tq.whirl'); give(S, { item: 'pot_spd', n: 3 });
      S.toast('旋風精靈散掉了，院子的門通了。拿到了疾風藥 ×3');
    } },
    { id: 'T15', talk: ['議長（左）', '議長（右）'], needs: S => S.has('tq.mill_w') && S.has('tq.mill_e') && !S.has('tq.gate'), async run(S) {   // 選邊、投票〔搞笑〕
      const R = S.g.room, side = k => R.actors.filter(a => a.kind === k);
      await S.line('議長（左）', '那麼——', 'tq_speaker');
      const w = await S.ask('議長（右）', '——先修哪一座？', ['西大風車（軸卡住，修起來快）', '東大風車（齒輪已經裝回去了）'], 'tq_speaker') === 0;
      for (const a of side(w ? 'tq_west' : 'tq_east')) a.h.userData.play('point');
      for (const a of side(w ? 'tq_east' : 'tq_west')) a.h.userData.play('sulk');
      await S.line('', w ? '（西派歡呼起來。東派抱著胸，嘟著嘴。）' : '（東派歡呼起來。西派抱著胸，嘟著嘴。）');
      await me(S, '可是不管先修哪一座，沒有風都不會轉。風被關在塔裡。');
      await S.line('議長（左）', '打開塔門需要議會表決。', 'tq_speaker');
      await S.line('議長（右）', '贊成的請舉手。', 'tq_speaker');
      for (const a of R.actors) if (a.kind !== 'tq_speaker') a.h.userData.play('hands');
      await S.line('', '（全場舉起了兩隻手。）');
      await S.line('議長（左）', '反對的請舉手。', 'tq_speaker');
      await S.line('', '（全場又舉起了兩隻手。）');
      await S.line('議長（右）', '……同票。跟過去四十七天一樣。', 'tq_speaker');
      await S.line('', '（因為每個人都舉兩隻手。）');
      await S.ask('', '要怎麼做？', ['舉起一隻手']);
      await S.line('', '（{你/妳}舉起了右手。全場倒抽一口氣。）「一、一隻手……！」');
      await S.line('議長（左）', '贊成，多一票。', 'tq_speaker');
      await S.line('議長（右）', '……通過。', 'tq_speaker');
      for (const a of R.actors) a.h.userData.play('idle');
      S.set(w ? 'tq.side_w' : 'tq.side_e', 'tq.gate');
      S.toast('塔門的封條掉下來了。雲橋上的雙頭鷹醒了');
    } },
    { id: 'T16', once: false, when: S => S.has('tq.gate') && !S.has('tq.eagle') && !kept(S) && S.dist(EAGLE) < 9, async run(S) {   // 雙頭鷹（中型怪 A）
      await S.line('', '（鳥窩裡的兩顆頭在吵架。）');
      await S.line('雙頭鷹', '左邊的頭：「趕走{他/她}！」　右邊的頭：「先睡覺！」', 'eagle');
      await S.line('雙頭鷹', '左邊的頭：「先趕走再睡！」　右邊的頭：「先睡再趕走！」', 'eagle');
      if (!await S.fight('雙頭鷹', 'eagle', { mob: 'eagle', bg: 'sky' })) return lose(S, [450, 425], '退回橋頭，HP 回滿了');
      S.actor('eagle')?.h.userData.play('down'); await S.wait(1000);
      S.set('tq.eagle'); give(S, { gear: 'a_twin' });
      S.toast('兩顆頭吵輸了，雙頭鷹飛到橋頭去生悶氣。拿到了雙羽胸針（裝備的飾品）');
    } },
    { id: 'T17', when: S => inRoom(S, 'tq_tower_int') && S.has('tq.eagle'), async run(S) {
      await S.line('', '塔裡面很安靜。正中間有一座大天秤，歪向一邊。');
      await S.line('', '（樓梯上面的拱門被柵門擋住了。要讓天秤兩邊一樣重。）');
    } },
    { id: 'T17b', when: S => inRoom(S, 'tq_tower_f2'), async run(S) { await S.line('', '第二層。這裡的大天秤是黃銅做的，橫桿上面多了一圈光環。秤盤上的東西看起來怪怪的。'); } },
    { id: 'T17c', when: S => inRoom(S, 'tq_tower_f3'), async run(S) { await S.line('', '第三層。天秤的秤盤是空的，牆邊五座石台上各插著一座小風車：四座在轉，一座沒有。'); } },
    { id: 'T18', once: false, tense: true, when: S => inRoom(S, 'tq_tower_top') && S.has('tq.f3') && !S.has('tq.boss'), async run(S) {   // 塔頂：衡音
      const R = S.g.room, boss = R.actors.find(a => a.kind === 'hengyin_boss');
      if (!S.has('ev.T18a')) {
        S.set('ev.T18a');
        await S.line('', '塔頂的風是停的。一位蒙著眼睛的女法官坐在那裡，頭頂著一座大天秤。');
        boss?.h.userData.play('guilty');
        await S.line('？？？', '有罪？');
        boss?.h.userData.play('innocent');
        await S.line('？？？', '無罪？');
        boss?.h.userData.play('guilty');
        await S.line('衡音', '有罪……啊，還是再想想。', 'hengyin_boss');
        boss?.h.userData.play('idle');
      }
      // 照橫甲島的規則：走上塔頂就開打，輸了回到塔門外，機關不用重解
      if (!await S.fight('衡音', '', 'hengyin')) { await S.g.go(null); S.toast('回到塔門外，HP、MP 回滿了'); return; }
      S.set('tq.boss');
      // T19 戰後
      const girl = R.actors.find(a => a.kind === 'hengyin');
      if (boss) boss.h.visible = false; if (girl) { girl.h.visible = true; girl.h.userData.play('weigh'); }
      await S.line('', '大天秤掉在地上，蒙眼的布鬆開了。她兩隻手各托著一頂帽子，兩頂幾乎一模一樣。');
      await S.line('衡音', '姊姊一定會說，我又猶豫太久了。', 'hengyin');
      await S.line('衡音', '我只是……還沒決定要不要相信那個人。', 'hengyin');
      // T20 解封
      await S.trace('wind', { msg: '畫出天衡座的符號，把星座描回來' });
      await S.black(true);
      await S.line('', '（畫完最後一筆的時候，眼前閃過一個畫面：一隻手，在星圖上畫著一個沒看過的符號。）');
      await me(S, '（……剛才那是，衡音的記憶嗎？）');
      S.g.sky.set('night');
      S.set('tq.sealed');
      await playVideo(S, '../models/art/unseal_tianheng.mp4');   // 解封動畫：共用的前半（光升空）＋天衡座亮起來、風回到島上（美術提示詞 23.3、23.6）
      await S.black(false);
      await S.line('', '天衡座在夜空裡亮了起來。');
      await S.line('', '風回來了。遠遠的，兩座大風車一座接著一座轉了起來，島慢慢浮回原本的高度。');
      S.toast('๑ 旋風升級成完整版！');
      // T21 隔天早上：在宿屋二樓醒來，記錄一次
      await S.black(true);
      await S.g.go(null);
      S.g.sky.set(S.g.clockSky());
      await S.g.wakeIn('宿屋'); S.g.busy(true);
      { const st = S.g.stats; st.hp = st.maxHp; st.mp = st.maxMp; S.g.saveStats(); }
      await S.black(false);
      await S.line('', '（隔天早上。窗簾在飄。）');
      await S.g.record();
    } },
    { id: 'T21', when: S => S.has('tq.sealed') && !S.has('tq.done') && S.dist(PLAZA) < 22, async run(S) {   // 廣場：第一次全票通過
      await S.line('', '廣場上，居民又在開會。');
      await S.line('議長（左）', '議題：要不要兩座風車一起修。', 'tq_speaker');
      await S.line('議長（右）', '贊成的請舉手。', 'tq_speaker');
      for (const a of S.g.actors) if (a.plaza) a.h.userData.play('hands');
      await S.line('', '（全場舉起了兩隻手。）');
      for (const a of S.g.actors) if (a.plaza) a.h.userData.play('idle');
      await S.line('議長（左）', '反對的請舉手。', 'tq_speaker');
      await S.line('', '（沒有人舉手。）');
      await S.line('', '（這座島第一次全票通過。）');
      if (!S.skipping) await S.g.openSheet('../docs/介面/星圖手冊.html#play=t22', { noClose: true });   // T22：手冊自己翻開，天衡座亮起來
      S.set('tq.done');
    } },
    { id: 'FIELD', once: false, when: S => !kept(S) && performance.now() > calmUntil && !!(S.foe = nearMob(S)), run: S => fieldFight(S, S.foe) },
  ],
};
tianheng.book = S => [
  S.has('tq1.on') && { name: '叔叔的衣服', isle: '天衡島', done: S.has('tq1.done'), hint: S.has('tq1.done') ? '已完成' : count(S, 'tq1.c', 4) >= 4 ? '把衣服拿回去給脫光的叔叔' : `到東、西雲上庭找衣服（${count(S, 'tq1.c', 4)}／4）` },
  S.has('tq2.on') && { name: '風車少年', isle: '天衡島', done: S.has('tq2.done'), hint: S.has('tq2.done') ? '已完成' : count(S, 'tq2.m', 3) >= 3 ? '回去找風車少年' : `對三座小風車各畫一次 ๑（${count(S, 'tq2.m', 3)}／3）` },
  S.has('tq3.on') && { name: '東西派的和解', isle: '天衡島', done: S.has('tq3.done'), hint: S.has('tq3.done') ? '已完成' : S.has('tq3.gift') ? '把雲莓糕送給東派、西派的議員' : '到對稱屋買成對的禮物' },
].filter(Boolean);
