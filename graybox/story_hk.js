// 海羯島（第一章）的劇情事件，照 docs/劇情_海羯島_事件與觸發.md（v2）。座標是地圖像素（docs/地圖/海羯島.html）；室內是公尺。
// 2026-12-14 第一段：主線 K01～K20 整條走得通。野外的小怪、兩隻中型怪真的能打。
// 2026-12-15 第二段：磐督接上戰鬥畫面（照時間表出招、岩牆彈滾石、準時休息 3 秒）。
// 2026-12-15 第三段：兩間店、提神飲料、三條支線（kq1 寄信、kq2 安眠草、kq3 礦坑深處）、鐘停後居民躺著睡。
// 解封動畫 2026-12-15 接上了（unseal_haijie.mp4）；礦坑城專門的怪、岩伯和磐督的劇情動作 2026-12-17 接上了。
import { heroKind } from './save.js';
import { pack } from './story.js';
import { shakeOn } from './settings.js';
import { sfx } from './sfx.js';

const STONE = [450, 1035], PLAZA = [450, 815], BOARD = [470, 797], QUARRY = [700, 855], LIZARD = [313, 712], TOWER = [450, 548], CART = [450, 440], LOOKOUT = [270, 235], PIER = [450, 1066];
const me = (S, t) => S.line(S.g.stats.name, t, `hero_${heroKind()}`);
const play = (h, n) => { try { h?.userData.play(n); } catch { /* 這個模型沒有這個動作 */ } };
const inRoom = (S, m) => S.g.room?.model === m;
const otherIsle = (isle, flag) => { try { return JSON.parse(localStorage.getItem(`story:${isle}`) ?? '[]').includes(flag); } catch { return false; } };
const lose = async (S, at, text) => { await S.black(true); S.teleport(at); await S.black(false); S.toast(text); };
const asleep = S => S.has('hk.bell') && !S.has('hk.done');   // C 階段：鐘停了，全島的人倒頭就睡（到隔天早上）
const AWAKE = ['小鎬', '夜燈', '鐵砧', '流浪商人', '岩伯', '磐督'];   // 這幾位不睡：喝太多提神飲料、等客人、趴著還在敲、不是島上的人、聽不到鐘
const bag = (S, k) => S.g.stats?.bag?.[k] ?? 0;
const night = S => S.has('hk.night') && !S.has('hk.star');
function give(S, what) {
  const st = S.g.stats;
  if (what.item) st.bag[what.item] = Math.min(9, (st.bag[what.item] ?? 0) + (what.n ?? 1));
  if (what.gear && !st.gear.includes(what.gear) && !(st.eq.acc ?? []).includes(what.gear)) st.gear.push(what.gear);
  if (what.take) delete st.bag[what.take];
  if (what.money) st.money = (st.money ?? 0) + what.money;
  S.g.saveStats();
}

// 野外的怪（照天衡島 story_tq.js 的 fieldFight）：碰到就進戰鬥畫面，贏了 5 分鐘後、主角走開 80 公尺以上才回來
const MOBS = { slime_brown: '褐史萊姆', hk_rockimp: '石頭人仔', hk_mole: '礦坑鼴鼠', hk_goat: '鐵頭山羊', goblin_brown: '褐哥布林' };
let calmUntil = 0;
const nearMob = S => S.g.room || carry !== null ? null : S.g.actors.find(a => MOBS[a.kind] && !a.name && a.h.visible && Math.hypot(a.h.position.x - S.g.player.position.x, a.h.position.z - S.g.player.position.z) < 6);
const knock = (a, ms = 300000) => { a.h.visible = false; a.back = performance.now() + ms; if (a.dot) a.dot.style.display = 'none'; };
function revive(S) {
  const P = S.g.player.position;
  for (const a of S.g.actors) if (a.back && performance.now() > a.back && Math.hypot(a.h.position.x - P.x, a.h.position.z - P.z) > 80) { a.back = 0; a.h.visible = true; if (a.dot) a.dot.style.display = ''; }
}
async function fieldFight(S, a) {
  const won = await S.fight(MOBS[a.kind], a.kind, { ...pack(a.kind, Object.keys(MOBS)).q, bg: 'quarry' }, { noSkip: true });
  calmUntil = performance.now() + (won ? 800 : 4000);
  if (won) knock(a);
}
// 打倒的中型怪不消失：退到不擋路的地方，可以說話
const TAMED = [
  { flag: 'hk.lizard', kind: 'hk_crystal', at: [352, 742], name: '晶石巨蜥', talk: ['（晶石巨蜥瞇著眼睛曬太陽，尾巴慢慢地左右擺。）'] },
  { flag: 'hk.cart', kind: 'hk_minecart', at: [421, 470], name: '礦車魔像', talk: ['（礦車魔像翻倒在軌道旁邊，輪子空轉，礦燈一閃一閃。）'] },
];

// ---- K07 搬石頭：採石場坑底（比地面低 6 公尺）散著 9 塊方石，搬到黑板旁的木台，下大上小排成 3×3。
// 位置是採石場模型（hk_quarry，放在 QUARRY）自己的公尺座標：x 往東、z 往南。
const PIT = -6, SIZES = [1.3, 1.0, 0.75], ROWS = ['最下面一排', '中間一排', '最上面一排'], SNAME = ['大的方石', '中的方石', '小的方石'];
const LOOSE = [[-11, 2], [-4, -0.5], [9, 0.5], [-14, 8], [-1, 5.5], [12.8, 4.5], [-10.5, 8.5], [0.5, 0.8], [-5.5, 7.5]];   // 0～2 大、3～5 中、6～8 小
const STACK = [5, 9.6], YANBO = [-2.2, 8], BOARDQ = [1, 8];
const sizeOf = i => Math.floor(i / 3);
console.assert(LOOSE.length === 9 && [0, 3, 6].every(i => sizeOf(i) === i / 3), '方石：三種大小各 3 塊');
let stones = null, carry = null, wrong = 0, yanbo = null, yanboBusy = false;
const qx = (S, x) => S.g.wx(QUARRY[0]) + x, qz = (S, z) => S.g.wz(QUARRY[1]) + z;
const qdist = (S, [x, z]) => S.g.room ? Infinity : Math.hypot(S.g.player.position.x - qx(S, x), S.g.player.position.z - qz(S, z));
const slot = i => { const s = sizeOf(i), y = PIT + [0, 1.3, 2.3][s] + SIZES[s] / 2; return [STACK[0] + (i % 3 - 1) * 1.45, y, STACK[1]]; };   // 排好之後的位置
function placeStone(S, i) {
  const m = stones[i], done = S.has(`hk.stone${i}`), [x, y, z] = done ? slot(i) : [LOOSE[i][0], PIT + SIZES[sizeOf(i)] / 2, LOOSE[i][1]];
  m.position.set(qx(S, x), y, qz(S, z)); m.rotation.y = done ? 0 : i * 0.7;
}
// 放錯：岩伯頭也不回地走過來，把那塊方石扛回原位，再走回去繼續鑿（2026-12-17：以前只有文字）。
// 他肩上本來就扛著自己的石塊（yanbo_block），拿它當搬的那塊：木台前播 lift（放錯的那塊先藏起來）、走到原位播 put，那塊才出現在原位
async function yanboFix(S, i) {
  const h = yanbo, m = stones[i], k = SIZES[sizeOf(i)];
  if (!h || S.skipping) return placeStone(S, i);
  yanboBusy = true;
  const go = async (x, z) => {
    const tx = qx(S, x), tz = qz(S, z); play(h, 'walk'); h.rotation.y = Math.atan2(tx - h.position.x, tz - h.position.z);
    for (let d; (d = Math.hypot(tx - h.position.x, tz - h.position.z)) > 0.05 && !S.skipping;) { const st = Math.min(d, 0.1); h.position.x += (tx - h.position.x) / d * st; h.position.z += (tz - h.position.z) / d * st; await S.wait(30); }
    h.position.x = tx; h.position.z = tz;
  };
  const [sx, , sz] = slot(i), [lx, lz] = LOOSE[i], at = [sx, sz - 1.8];
  m.position.set(qx(S, at[0]), PIT + k / 2, qz(S, at[1]));   // 先留在木台前面的地上
  await go(at[0], at[1] - 1.2); h.rotation.y = 0;
  m.visible = false; play(h, 'lift'); await S.wait(2000);
  await go(lx, lz - 1.2); h.rotation.y = 0;
  play(h, 'put'); await S.wait(2000); m.visible = true; placeStone(S, i);
  await go(...YANBO); h.rotation.y = Math.PI; play(h, 'idle');
  m.visible = true; placeStone(S, i); yanboBusy = false;
}
function quarrySetup(S) {
  const T = S.g.THREE;
  stones = LOOSE.map((_, i) => { const k = SIZES[sizeOf(i)], m = new T.Mesh(new T.BoxGeometry(k, k, k), new T.MeshLambertMaterial({ color: [0xb9ad98, 0xc4b8a3, 0xd0c5b1][sizeOf(i)] })); S.g.scene.add(m); return m; });
  stones.forEach((_, i) => placeStone(S, i));
  S.spawn('yanbo', [QUARRY[0] + YANBO[0] / 0.4, QUARRY[1] + YANBO[1] / 0.4], null, { name: '岩伯' }).then(h => { yanbo = h; h.position.y = PIT; h.rotation.y = Math.PI; });   // 背對著人鑿石頭
}
const stoneCount = S => stones ? stones.filter((_, i) => S.has(`hk.stone${i}`)).length : 0;
const looseNear = S => carry === null && S.has('hk.quarry') && !S.has('hk.wall') ? LOOSE.findIndex((p, i) => !S.has(`hk.stone${i}`) && qdist(S, p) < 3) : -1;

// ---- 鐘聲：解封前每 20 秒一聲，畫面輕輕震一下（設定裡關掉震動就不震）
let bellT = 12;
function bell(S, dt) {
  if (S.has('hk.bell') || (bellT -= dt) > 0) return;
  bellT = 20;
  if (shakeOn()) document.querySelector('canvas')?.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(0,-4px)' }, { transform: 'translate(0,3px)' }, { transform: 'translate(0,-1px)' }, { transform: 'none' }], { duration: 320 });
}

// ---- K11 鐘塔的擺錘：左右盪（json 的 pendulum：amp 度、period 秒）；卡住之後停在最旁邊，旁邊立著一道岩牆
let swing = 0;
const phase = () => Math.sin(swing);   // −1～1：現在盪到哪裡（±1＝最旁邊，速度最慢）
function towerTick(S, R, dt) {
  const d = R.data.pendulum, T = S.g.THREE;
  R.pend ??= R.scene.getObjectByName(d.name);
  if (!R.pend) return;
  if (S.has('hk.bell')) {
    R.pend.rotation.z = d.amp * 0.95 * Math.PI / 180;
    if (!R.wall) { R.wall = new T.Mesh(new T.BoxGeometry(1.2, 5, 4), new T.MeshLambertMaterial({ color: 0xa8926c })); R.wall.position.set(-3.6, 22.2, 0.4); R.scene.add(R.wall); }
    return;
  }
  swing += dt * 6.2832 / d.period;
  R.pend.rotation.z = d.amp * phase() * Math.PI / 180;
}
const atPendulum = S => { const P = S.g.player.position; return inRoom(S, 'hk_clocktower_int') && P.y > 19 && P.y < 22 && P.x > -7 && Math.abs(P.z) < 3.2; };

// ---- K14 礦坑城（hk_mine_int）：斷橋的缺口（x ±1.3、z 7～9）沒搭橋走不過去；滾石每 6 秒從坡道頂滾下來一顆；魔王廳的門要先打卡
const RAMP = { x: 2.2, z0: -9.6, z1: -18.6, top: 7 }, CLOCK = [0, -20.6];
const WAVES = [['早班', 'hk_pick', 'hk_rockimp,hk_pick'], ['中班', 'hk_helm', 'hk_pick,hk_helm'], ['夜班', 'hk_punch', 'hk_helm,hk_helm,hk_punch']];   // 2026-12-17 換成礦坑城的專門怪（事件表 K14：甲＝鎬頭仔、乙＝燈帽、丙＝卡鐘兵）
console.assert(WAVES.length === 3, '打卡鐘：早班、中班、夜班三波');
let roll = 0, bossIntro = false, bossDown = false;   // bossDown：打倒後附身的樣子先倒下   // bossIntro：K15 開場磐督還沒變身
function mineTick(S, R, dt) {
  const P = S.g.player.position, T = S.g.THREE;
  R.data.up.needs = 'hk.punch'; R.data.up.locked = '門上寫著「上工請打卡」。旁邊有一座打卡鐘。';
  // 缺口：還沒搭橋就擋住（從哪一邊來就推回哪一邊）
  if (!S.has('hk.gap')) { if (Math.abs(P.x) < 1.25 && P.z > 6.8 && P.z < 9.2 && P.y < 1) P.x = (P.x < 0 ? -1 : 1) * 1.3; }
  else if (!R.bridge) { R.bridge = new T.Mesh(new T.BoxGeometry(2.8, 0.35, 2), new T.MeshLambertMaterial({ color: 0xa8926c })); R.bridge.position.set(0, -0.18, 8); R.scene.add(R.bridge); }
  // 滾石
  R.rock ??= R.scene.getObjectByName(R.data.boulder.name);
  if (!R.rock) return;
  R.rock0 ??= R.rock.position.clone();
  if (S.has('hk.boulder')) { R.rock.visible = false; return; }
  roll = (roll + dt) % 6;
  const u = Math.min(1, roll / 2.6), z = -23.6 + u * 19.6, y = z < RAMP.z1 ? 9.1 : z < RAMP.z0 ? 2.1 + RAMP.top * (RAMP.z0 - z) / (RAMP.z0 - RAMP.z1) : 2.1;   // 坡道頂 → 坡道底 → 往前滾到裂谷邊掉下去
  R.rock.visible = roll < 2.6; R.rock.position.set(0, y, z); R.rock.rotation.x += dt * 5;
  if (R.rock.visible && Math.abs(P.x) < RAMP.x + 0.6 && P.z < RAMP.z0 + 0.5 && P.z > RAMP.z1 - 1 && Math.abs(P.z - z) < 2.4 && !S.g.talking) { P.x = 4.2; P.z = -9.3; S.toast('被滾石撞回坡道底下！要先擋住它。'); }
}
// ---- 支線 kq3 礦坑深處（2026-12-15，models/buildings/hk_deep_mine）：裡面全黑，六盞礦燈要照順序用 △ 點亮，點到哪裡才走得到哪裡；兩道裂縫用 □ 搭橋；最裡面採大晶石
const LAMPS = 6, lit = S => { let n = 0; while (n < LAMPS && S.has(`kq3.l${n}`)) n++; return n; };   // 已經點亮幾盞（從門口往裡面算）
function deepTick(S, R) {
  const P = S.g.player.position, T = S.g.THREE, D = R.data, n = lit(S);
  if (!R.dark) {   // 第一次進來：把房間原本的燈關到幾乎全黑，主角身上帶一點點光（不然連自己都看不到）
    R.dark = { lights: [], bridges: [] }; R.scene.background = new T.Color(0x050406);
    for (const c of R.scene.children) if (c.isLight) c.intensity *= 0.04;
    R.dark.me = new T.PointLight(0xffe2b0, 3, 9, 1.5); R.scene.add(R.dark.me);
    R.dark.crystal = R.scene.getObjectByName(D.crystal.name);
  }
  R.dark.me.position.set(P.x, P.y + 2.4, P.z);
  for (let i = R.dark.lights.length; i < n; i++) {   // 新點亮的燈：一盞暖色的光，加一顆發亮的燈芯
    const [x, z, y] = D.lamps[i], l = new T.PointLight(0xffb45a, 28, 30, 1.6), s = new T.Mesh(new T.SphereGeometry(0.28, 10, 8), new T.MeshBasicMaterial({ color: 0xffd58a }));
    l.position.set(x, y, z); s.position.set(x, y - 0.3, z); R.scene.add(l, s); R.dark.lights.push(l);
  }
  if (R.dark.crystal) R.dark.crystal.visible = !S.has('kq3.got');
  if (n < LAMPS && P.z < D.lamps[n][1] - 6) { P.z = D.lamps[n][1] - 5.8; if (!(R.dark.told > Date.now())) { R.dark.told = Date.now() + 4000; S.toast('前面太黑了，看不到路。先點亮礦燈。'); } }   // 還沒點的那盞燈再往裡面 6 公尺就走不過去
  D.gaps.forEach(([z0, z1], k) => {
    if (!S.has(`kq3.g${k}`)) { if (P.z > z0 - 0.4 && P.z < z1 + 0.4) P.z = P.z > (z0 + z1) / 2 ? z1 + 0.45 : z0 - 0.45; }   // 沒搭橋：從哪一邊來就推回哪一邊
    else if (!R.dark.bridges[k]) { const b = R.dark.bridges[k] = new T.Mesh(new T.BoxGeometry(4.2, 0.4, z1 - z0 + 0.6), new T.MeshLambertMaterial({ color: 0xa8926c })); b.position.set(0, -0.2, (z0 + z1) / 2); R.scene.add(b); }
    if (S.has(`kq3.g${k}`) && P.z > z0 - 0.4 && P.z < z1 + 0.4 && Math.abs(P.x) > 1.7) P.x = Math.sign(P.x) * 1.7;   // 橋只有 4 公尺寬
  });
}
const inDeep = S => inRoom(S, 'hk_deep_mine');
const nearLamp = S => { const n = lit(S), L = S.g.room?.data.lamps?.[n], P = S.g.player.position; return inDeep(S) && L && Math.hypot(P.x - L[0], P.z - L[1]) < 6.5 ? n : -1; };
const nearDeepGap = S => { const P = S.g.player.position; return inDeep(S) ? (S.g.room.data.gaps ?? []).findIndex(([z0, z1], k) => !S.has(`kq3.g${k}`) && P.z > z1 && P.z < z1 + 3.5) : -1; };
const nearCrystal = S => { const P = S.g.player.position, c = S.g.room?.data.crystal?.at; return inDeep(S) && c && lit(S) >= LAMPS && !S.has('kq3.got') && Math.hypot(P.x - c[0], P.z - c[1]) < 5; };
const mineOut = async S => { await S.g.go(null); S.toast('退到礦坑城大門外，HP 回滿了'); };
const nearRamp = S => { const P = S.g.player.position; return inRoom(S, 'hk_mine_int') && P.y < 1 && Math.hypot(P.x, P.z + 9.3) < 5.5; };
const nearGap = S => { const P = S.g.player.position; return inRoom(S, 'hk_mine_int') && P.y < 1 && Math.abs(P.x) < 4.2 && P.z > 6.5 && P.z < 9.5; };
const nearClock = S => { const P = S.g.player.position; return inRoom(S, 'hk_mine_int') && P.y > 6 && Math.hypot(P.x - CLOCK[0], P.z - CLOCK[1]) < 4.5; };

// 岩伯平常說的話（他是劇情叫出來的角色，不在島的居民名單裡）
const YANBO_TALK = { A: ['（鏘。）'], B: ['（鏘。）……牆要立在對的地方。'], C: ['（鏘。）鐘停了？我沒注意。'], D: ['那小子來找我了。戴著安全帽，站了一個下午，一句話都沒說。', '……跟我年輕時一樣。'] };

export const haijie = {
  stages: ['A', 'B', 'C', 'D'],   // A 剛到、B 學會岩牆（hk.wall）、C 鐘停了（hk.bell，大家在睡）、D 解封後的隔天（hk.done）
  stage: S => S.has('hk.done') ? 'D' : S.has('hk.bell') ? 'C' : S.has('hk.wall') ? 'B' : 'A',
  talkers: ['yanbo', 'pandu', 'hk_guild', 'hk_miner', 'hk_oldpal', 'hk_young', 'merchant'],
  goal(S) {
    if (S.has('hk.done')) return '';
    if (S.has('hk.star')) return '到石錘鎮的廣場看看';
    if (S.has('hk.sealed')) return '到山頂瞭望台看看';
    if (S.has('hk.cart')) return `礦坑城：走到最裡面${S.has('hk.boulder') ? '，在門前打卡' : ''}`;
    if (S.has('hk.bell')) return '沿著礦車軌道去礦坑城';
    if (S.has('hk.plaza')) return '爬上鐘塔，讓鐘停下來';
    if (S.has('hk.lizard')) return '去鐘塔';
    if (S.has('hk.wall')) return '走之字坡，上去鐘塔廣場';
    if (S.has('hk.quarry')) return stoneCount(S) >= 9 ? '跟岩伯說話' : `幫岩伯做完今天的工作：搬方石（${stoneCount(S)}／9）`;
    if (S.has('hk.chief')) return '到採石場找星術師岩伯';
    if (S.has('hk.town')) return '找人問問這座島怎麼了';
    if (S.has('hk.arrived')) return '到石錘鎮的廣場看看';
    return '';
  },
  setup(S) { quarrySetup(S); if (night(S)) S.g.sky.set('night'); },
  each(S, dt) {
    revive(S); bell(S, dt);
    // 居民睡著（2026-12-15）：C 階段躺在地上。shortcut: 模型沒有「坐著睡」的動作，先把整個人放平；要坐著睡得回 Blender 加動作
    for (const a of [...S.g.actors, ...(S.g.room?.actors ?? [])]) if (a.talk?.C && !AWAKE.includes(a.name)) { const z = asleep(S) ? -Math.PI / 2 : 0; if (a.h.rotation.x !== z) { a.h.rotation.x = z; a.h.children.forEach(c => c.position.z = z ? 0.35 : 0); } }   // 放平之後，模型自己的 z 是世界的上面：墊高一點才不會陷進地裡
    const R = S.g.room, P = S.g.player.position, k = S.g.CHAR / 2.4;
    if (carry !== null) stones[carry].position.set(P.x, P.y + 3.3 * k, P.z);
    if (R?.model === 'hk_clocktower_int') towerTick(S, R, dt);
    if (R?.model === 'hk_mine_int') mineTick(S, R, dt);
    if (R?.model === 'hk_deep_mine') deepTick(S, R);
    if (R?.model === 'hk_mine_boss' && R.seen !== S.flags.size + (bossIntro ? 0.5 : 0)) {   // 魔王廳：打倒前是附身的樣子，打倒後變回一般的磐督；隔天早上他已經不在這裡
      R.seen = S.flags.size + (bossIntro ? 0.5 : 0);
      for (const a of R.actors) if (a.kind === 'pandu_boss') a.h.visible = bossDown || (!S.has('hk.boss') && !bossIntro); else if (a.kind === 'pandu') a.h.visible = bossIntro || (!bossDown && S.has('hk.boss') && !S.has('hk.done'));
    }
    for (const a of S.g.actors) if (a.kind === 'merchant') {   // 流浪商人：解封那天晚上坐在山頂瞭望台，隔天收攤走了
      a.h.visible = !S.has('hk.done') && (!S.has('hk.sealed') || night(S));
      if (night(S) && !a.up) { a.up = true; a.p.set(S.g.wx(LOOKOUT[0] - 12), 0, S.g.wz(LOOKOUT[1] + 6)); a.h.position.set(a.p.x, S.g.G(LOOKOUT[0] - 12, LOOKOUT[1] + 6), a.p.z); }
    }
    for (const d of TAMED) {
      const a = S.has(d.flag) && S.actor(d.kind);
      if (!a || a.tamed) continue;
      const { wx, wz, G } = S.g;
      a.tamed = true; a.name = d.name; a.talk = d.talk; a.to = null; a.q = null;
      a.p.set(wx(d.at[0]), 0, wz(d.at[1])); a.h.position.set(a.p.x, G(...d.at), a.p.z); play(a.h, 'idle');
    }
    const cart = S.actor('hk_minecart');   // 鐘停了：礦車魔像不再來回衝，停在大門前
    if (cart && S.has('hk.bell') && !cart.tamed && !cart.halt) { cart.halt = true; cart.q = null; cart.rest = 'idle'; play(cart.h, 'idle'); }
  },
  actions: [
    // ---- K07 搬石頭
    { label: '放下', when: S => carry !== null && qdist(S, STACK) < 4.5, async run(S) {
      const i = carry, s = sizeOf(i);
      const row = await S.ask('', `要把這塊${SNAME[s]}放在哪一排？${wrong >= 3 ? `（黑板上畫著：${SNAME[s]}放${ROWS[s]}。）` : ''}`, ROWS);
      carry = null;
      if (row !== s) {   // 放錯：岩伯頭也不回地搬回原位〔搞笑〕
        wrong++; await yanboFix(S, i);
        await S.line('', `（岩伯頭也不回地走過來，把那塊${SNAME[s]}搬回原位，又走回去繼續鑿。）`);
        return wrong === 3 ? S.line('', '（黑板上畫著三排方格：最下面的格子最大，越上面越小。）') : undefined;
      }
      S.set(`hk.stone${i}`); placeStone(S, i);
      if (stoneCount(S) < 9) return S.toast(`放好了（${stoneCount(S)}／9）`);
      await S.line('', '（第九塊放好了。九塊方石疊在一起，從正面看是一個方方正正的 □。）');
      await S.line('', '（鑿子的聲音停了。）');
    } },
    { label: '搬起來', when: S => looseNear(S) >= 0, async run(S) { carry = looseNear(S); S.toast(`搬起一塊${SNAME[sizeOf(carry)]}。搬到黑板旁邊的木台`); } },
    { label: '查看黑板', when: S => S.has('hk.quarry') && !S.has('hk.wall') && carry === null && looseNear(S) < 0 && qdist(S, BOARDQ) < 3.5, async run(S) {
      await S.line('', `（黑板上用粉筆寫著：「今日：方石 9　已完成 ${stoneCount(S)}」。）`);
      await S.line('', '（下面畫著三排方格：最下面的格子最大，越上面越小。）');
    } },
    // ---- K06 岩伯、K08 傳授岩牆
    { label: '跟岩伯說話', when: S => carry === null && !yanboBusy && qdist(S, YANBO) < 4.5 && looseNear(S) < 0, async run(S) {
      if (!S.has('hk.quarry')) {   // K06
        await S.line('岩伯', '（鏘。）', 'yanbo');
        await S.line('岩伯', '（鏘。）', 'yanbo');
        await S.line('岩伯', '（鏘。）', 'yanbo');
        await S.line('', S.has('hk.heard') ? '（他沒有回頭。……礦工說過：幫他做完工作，說不定還比較快。）' : '（他沒有回頭，好像完全沒聽到。）');
        S.cam([QUARRY[0] + 2, QUARRY[1] + 36], -1, [QUARRY[0] + 3, QUARRY[1] + 22], -4);
        await S.line('', '（旁邊的黑板上用粉筆寫著：「今日：方石 9　已完成 0」。坑底散著九塊切好的方石。）');
        S.cam();
        S.set('hk.quarry');
        return S.toast('走到方石旁邊可以搬起來');
      }
      if (!S.has('hk.wall') && stoneCount(S) >= 9) return teach(S);
      if (!S.has('hk.wall')) return S.line('岩伯', '（鏘。）', 'yanbo');
      for (const t of YANBO_TALK[haijie.stage(S)]) await S.line('岩伯', t, 'yanbo');
    } },
    // ---- K11 卡住擺錘
    { label: '對擺錘畫 □', when: S => atPendulum(S) && !S.has('hk.bell') && S.has('hk.wall'), async run(S) {
      const I = window.graybox.I, V = S.g.THREE.Vector3;
      await S.trace('wall', { msg: '畫 □，準備好一道岩牆' });
      I.cine = { pos: new V(4, 24, 12), look: new V(-1, 21.5, 0) };
      for (let miss = 0; ; miss++) {
        await S.ask('', miss >= 3 ? '擺錘盪到最左邊或最右邊、快要停住的那一下，就是時候。' : '看準擺錘，把岩牆立起來。', ['立牆！']);
        if (Math.abs(phase()) > (miss >= 3 ? 0.6 : 0.8) || S.skipping || window.__autoTrace) break;
        await S.line('', '（擺錘正盪得最快，一下就把岩牆撞碎了。石塊掉到樓下。）');
        await S.line('鐘塔看守', '太早了！等它盪到最旁邊！', 'hk_bellkeeper');
      }
      swing = Math.PI / 2;
      S.set('hk.bell');
      // K12 鐘停了〔搞笑〕
      await S.line('', '（擺錘撞上岩牆，抖了兩下，不動了。）');
      await S.line('', '（頭頂的大鐘「……噹」了半聲，停了。）');
      await S.line('', '（樓下，看守手裡的繩子不動了。他看著自己的手，慢慢鬆開，直接往後倒在地上睡著。）');
      await S.black(true); await S.g.go(null);
      S.cam([450, 600], 26, [450, 420], 12);
      await S.black(false);
      await S.line('', '廣場上的工人放下十字鎬，坐下來，睡著了。整座島一下子安靜下來。');
      await S.line('', '（只有採石場那邊，還傳來一下一下的鑿子聲。）');
      await S.line('', '最上面，斷崖裡的大門轟隆隆地往兩邊打開。');
      await S.line('？？？', '……誰把鐘停了？現在是工作時間！');
      S.cam();
      S.toast('鐘停了。礦坑城的大門打開了');
    } },
    // ---- K14 礦坑城
    // ---- 支線 kq3 礦坑深處
    { label: '用 △ 點亮礦燈', when: S => nearLamp(S) >= 0, async run(S) {
      const i = nearLamp(S);
      await S.trace('fire', { msg: '對著礦燈畫 △' }); sfx('fire_cast'); sfx('fire_hit');
      S.set(`kq3.l${i}`); S.toast(i + 1 < LAMPS ? `礦燈亮了（${i + 1}／${LAMPS}）` : '最後一盞也亮了。最裡面有東西在發光。');
    } },
    { label: '對裂縫畫 □', when: S => nearDeepGap(S) >= 0, async run(S) {
      const k = nearDeepGap(S);
      await S.line('', '（地面裂開一道縫，下面很深，隱約看得到水晶的光。）');
      await S.trace('wall', { msg: '對著裂縫畫 □' });
      S.set(`kq3.g${k}`);
      await S.line('', '（一道岩牆立起來，往前一倒，搭在裂縫上。）');
    } },
    { label: '採晶石', when: S => nearCrystal(S), async run(S) {
      await S.line('', '（一大叢琥珀色的晶石，在黑暗裡自己發著光。{你/妳}敲下最大的一顆。）');
      S.set('kq3.got'); give(S, { item: 'bigcrystal', n: 1 }); S.toast('拿到了大晶石。帶回去給疲憊礦工');
    } },
    { label: '對缺口畫 □', when: S => nearGap(S) && !S.has('hk.gap'), async run(S) {
      await S.line('', '（吊橋中間斷了一截，下面是看不到底的裂谷。）');
      await S.trace('wall', { msg: '對著缺口畫 □' });
      S.set('hk.gap');
      await S.line('', '（一道岩牆從橋頭立起來，往前一倒，剛好搭在缺口上。）');
      if (S.has('hk.gapm')) return;
      await S.line('', '（橋的另一頭，石堆後面有東西動了起來！）');
      if (!await S.fight('礦坑城的怪', 'hk_pick', { mob: 'hk_pick', with: 'hk_rockimp,hk_pick', bg: 'cave' })) return mineOut(S);
      S.set('hk.gapm');
    } },
    { label: '立岩牆擋住滾石', when: S => nearRamp(S) && S.has('hk.gap') && !S.has('hk.boulder'), async run(S) {
      if (!S.has('hk.boulderm')) {
        await S.line('', '（坡道兩邊的凹洞裡，有幾雙眼睛在發亮。）');
        if (!await S.fight('礦坑城的怪', 'hk_helm', { mob: 'hk_helm', with: 'hk_goat,hk_helm', bg: 'cave' })) return mineOut(S);
        S.set('hk.boulderm');
      }
      await S.line('', '（坡道頂上的坑道口，大石頭一顆接一顆滾下來。）');
      await S.trace('wall', { msg: '在坡道上畫 □' });
      S.set('hk.boulder');
      await S.line('', '（岩牆立在坡道中間。滾石撞上去，「轟」一聲碎成小石塊，坑道口也被碎石堵住了。）');
      await S.line('', '（坡道安靜下來。可以上去了。）');
    } },
    { label: '打卡', when: S => nearClock(S) && S.has('hk.boulder') && !S.has('hk.punch'), async run(S) {
      if (!S.has('hk.punchw0')) {
        await S.line('', '（門上寫著「上工請打卡」。旁邊有一座打卡鐘，卡架上只剩一張空白的卡。）');
        await S.line('', '（「喀。」）');
        await S.line('', '（卡片上印出兩個字：「早班」。坑道裡傳來一大群腳步聲。）');
      }
      for (let k = 0; k < WAVES.length; k++) if (!S.has(`hk.punchw${k}`)) {   // 三波值班的怪；輸了下次從這一波再打
        const [shift, mob, more] = WAVES[k];
        if (k) await S.line('', `（打卡鐘「喀」一聲，換班了：「${shift}」。）`);
        if (!await S.fight(`${shift}的怪`, mob, { mob, with: more, bg: 'cave' })) return mineOut(S);
        S.set(`hk.punchw${k}`);
      }
      S.set('hk.punch');
      await S.line('', '（打卡鐘「叮」了一聲。卡片上多了一行小字：「辛苦了」。）');
      await S.line('', '（魔王廳的門慢慢打開。）');
    } },
    // ---- K18 山頂的望遠鏡（之後隨時可以看）
    { label: '看望遠鏡', when: S => S.has('hk.star') && S.dist(LOOKOUT) < 5, async run(S) {
      await S.line('', '（北邊的天空，還是少了一顆星。）');
    } },
  ],
  hints: [
    { when: S => !S.has('hk.wall') && S.dist(LIZARD) < 16 && S.dist(LIZARD) >= 9, text: '一隻背上長滿水晶的大蜥蜴趴在坡道中間。' },
    { when: S => !S.has('hk.bell') && S.dist(CART) < 22 && S.dist(CART) >= 11, text: '峽谷口的牌子寫著：「上工時間　閒人勿進」。' },
    { when: S => S.has('hk.plaza') && !S.has('hk.bell') && !S.has('hk.wall') && S.dist(TOWER) < 10, text: '鐘塔的門開著。' },
    { when: S => atPendulum(S) && !S.has('hk.bell') && !S.has('hk.wall'), text: '巨大的擺錘就在眼前盪來盪去。要是有東西能卡住它……' },
  ],
  events: [
    { id: 'K01', when: S => S.dist(STONE) < 30, async run(S) {
      await S.line('', '星光散開，腳下是一座石頭砌的港口。空氣裡都是石粉的味道。');
      S.cam([450, 1080], 16, [450, 480], 34);
      await S.line('', '（噹——）');
      await S.line('', '山腰的鐘塔在響。最上面的斷崖裡，有一扇黑黑的大門。');
      S.cam();
      await S.line('', '（一個工人扛著十字鎬從{你/妳}面前走過去。他的眼睛是閉著的。）');
      await me(S, '鐘在響。……可是沒有人抬頭看。');
      S.set('hk.arrived');
    } },
    { id: 'K02', when: S => S.has('hk.arrived') && S.dist(PLAZA) < 20, async run(S) {   // 〔搞笑〕
      const chief = await S.spawn('hk_guild', BOARD, [BOARD[0], BOARD[1] - 10], { name: '工會長' });
      S.cam([BOARD[0] + 4, BOARD[1] + 30], 5, [BOARD[0], BOARD[1] - 8], 3);
      await S.line('', '廣場的公告欄上貼著一張「工作時間表」。從早上六點到隔天早上六點，每一格都寫著「上工」。');
      await S.line('', '最下面有一行小字：「休息時間：燈塔蓋好之後。——工頭」');
      await S.line('', '（公告欄前面站著一位戴安全帽的老人。他站著睡著了，鼻子冒出一個泡泡。）');
      await S.line('', '（噹——）');
      await S.line('工會長', '我沒睡！', 'hk_guild');
      await S.line('', '（泡泡破了。他眨了兩下眼睛，又睡著了，搖搖晃晃地往廣場南邊的屋子走回去。）');
      S.cam(); S.remove(chief);
      await S.line('', '（這座鎮上，每個人都有黑眼圈。）');
      S.set('hk.town');
    } },
    { id: 'K03', talk: ['工會長'], needs: S => S.has('hk.town') && !S.has('hk.chief'), async run(S) {
      await S.line('工會長', '……呼……唔？我沒睡。', 'hk_guild');
      await S.line('工會長', '守星人啊……你來得正好……我們這座島……（打呼）', 'hk_guild');
      await S.line('工會長', '啊，說到哪裡。鐘。山上那口鐘，從那天晚上開始就沒停過。', 'hk_guild');
      await S.line('工會長', '鐘在響，就是上工時間。老大說，燈塔蓋好之前，誰都不准休息……', 'hk_guild');
      for (let asked = 0; asked < 3;) {
        const i = await S.ask('工會長', '……呼……', ['老大是誰？', '燈塔在哪裡？', ...(asked ? ['要找誰幫忙？'] : [])], 'hk_guild');
        if (i === 0) await S.line('工會長', '工頭磐督。他在最上面的礦坑城裡，一步都沒出來過。', 'hk_guild');
        else if (i === 1) await S.line('工會長', '不知道。我們只負責挖石頭、切石頭、往上送。蓋在哪裡，只有老大知道。', 'hk_guild');   // 〔伏筆〕燈塔是要蓋在橫甲島的
        else break;
        asked |= i + 1;
      }
      await S.line('工會長', '要找人幫忙的話……採石場的岩伯。他是這座島的星術師。不過他……（打呼）', 'hk_guild');
      S.set('hk.chief');
    } },
    { id: 'K04', after: true, talk: ['疲憊礦工'], needs: S => !S.has('hk.heard') && !S.has('hk.wall'), async run(S) { S.set('hk.heard'); } },
    { id: 'K05', talk: ['流浪商人'], needs: S => !S.has('hk.sealed'), async run(S) {   // 〔伏筆〕
      await S.line('流浪商人', '客人，又見面了。', 'merchant');
      await S.line('流浪商人', '這裡的人說要蓋燈塔。燈塔是好東西，船在海上迷路了，看它一眼就知道家在哪裡。', 'merchant');
      await S.line('流浪商人', '……那天上的人迷路了，要看什麼呢？', 'merchant');
      await S.line('', '（攤位上還是那顆標著「非賣品」的石頭。這次旁邊多了一支小小的黃銅望遠鏡，也標著「非賣品」。）');
      S.set('hk.merchant');
    } },
    // K09 晶石巨蜥（中型怪 B）：沒有岩牆會被尾巴掃回坡底
    { id: 'K09a', once: false, when: S => !S.has('hk.wall') && S.dist(LIZARD) < 9, async run(S) {
      await S.line('', '（大蜥蜴頭也沒抬，尾巴一掃——）');
      await lose(S, [313, 752], '被尾巴掃回坡底。擋不住，得先有一面牆。');
    } },
    { id: 'K09', once: false, when: S => S.has('hk.wall') && !S.has('hk.lizard') && S.dist(LIZARD) < 9, async run(S) {
      if (!S.has('ev.K09s')) { S.set('ev.K09s'); await S.line('', '大蜥蜴抬起頭。背上一叢叢淡紫和冰藍的水晶，一顆一顆亮了起來。'); }
      if (!await S.fight('晶石巨蜥', 'hk_crystal', { mob: 'hk_crystal', bg: 'quarry' })) return lose(S, [313, 752], '退回坡底，HP 回滿了');
      S.set('hk.lizard'); give(S, { item: 'pot_def', n: 3 });
      S.toast('晶石巨蜥爬到坡下的岩壁邊去了，之字坡通了。拿到了守護藥 ×3');
    } },
    { id: 'K10', when: S => S.has('hk.lizard') && S.dist(TOWER) < 24, async run(S) {
      S.cam([450, 600], 4, [450, 540], 22);
      await S.line('', '（噹——）');
      await S.line('', '在這裡聽，鐘聲大得像打在胸口上。廣場上的吊車都跟著晃。');
      S.cam();
      S.set('hk.plaza');
    } },
    { id: 'K11', when: S => inRoom(S, 'hk_clocktower_int') && S.has('hk.plaza') && !S.has('hk.bell'), async run(S) {
      await S.line('', '塔裡面是空的。一條木樓梯沿著牆往上繞，正中間吊著一根巨大的擺錘，左、右、左、右。');
      await S.line('', '（一樓，看守抓著拉鐘繩一上一下，手停不下來。）');
    } },
    // K13 礦車魔像（中型怪 A）：鐘停之前在軌道上衝，進不去
    { id: 'K13a', once: false, when: S => !S.has('hk.bell') && S.dist(CART) < 11, async run(S) {
      await S.line('', '（一台長著鐵軌手臂的礦車沿著軌道衝過來——）');
      await lose(S, [450, 478], '被撞回峽谷口。上工時間，牠不會停下來。');
    } },
    { id: 'K13', once: false, when: S => S.has('hk.bell') && !S.has('hk.cart') && S.dist(CART) < 11, async run(S) {
      if (!S.has('ev.K13s')) { S.set('ev.K13s'); await S.line('', '礦車魔像停在大門前的軌道上。獨眼的礦燈慢慢轉過來，照在{你/妳}身上。'); }
      if (!await S.fight('礦車魔像', 'hk_minecart', { mob: 'hk_minecart', bg: 'quarry' })) return lose(S, [450, 478], '退回峽谷口，HP 回滿了');
      S.set('hk.cart'); give(S, { gear: 'a_lamp' });
      S.toast('礦車魔像翻到軌道旁邊，路通了。拿到了礦燈墜飾（裝備的飾品）');
    } },
    { id: 'K14', when: S => inRoom(S, 'hk_mine_int') && S.has('hk.cart'), async run(S) {
      await S.line('', '大門裡面是一個挖空的大岩洞。中間一道很深的裂谷，上面的吊橋斷了一截。');
      await S.line('', '（裂谷對面的最裡面，有一條往上的石坡道。坡道頂上有東西在滾。）');
    } },
    // K15 魔王戰：磐督 → K16 戰後 → K17 解封
    { id: 'K15', once: false, tense: true, when: S => inRoom(S, 'hk_mine_boss') && S.has('hk.punch') && !S.has('hk.boss'), async run(S) {
      const R = S.g.room, boss = R.actors.find(a => a.kind === 'pandu_boss'), man = R.actors.find(a => a.kind === 'pandu'), V = S.g.THREE.Vector3;
      const cine = () => { window.graybox.I.cine = { pos: new V(8, 6, 13), look: new V(0, 3.6, -2) }; };   // 從門口斜斜看向鐘下面的磐督
      cine();
      if (!S.has('ev.K15a')) {
        S.set('ev.K15a');
        bossIntro = true; if (boss && man) { boss.h.visible = false; man.h.visible = true; }   // 開場是一般的樣子，說完「現在是工作時間！」才變身
        play(man?.h, 'check');   // 2026-12-17：看懷錶（以前模型有這個動作但沒播）
        await S.line('', '最裡面的牆上掛著一面大鐘。一個矮壯的背影站在鐘下面，拿著懷錶在對時間。');
        await S.line('磐督', '遲到三十七分鐘。', 'pandu'); play(man?.h, 'talk');
        await S.line('磐督', '鐘是你停的？……沒關係。我這裡還有一面。', 'pandu');
        await S.line('', '（牆上的大鐘「喀」一聲，開始走了。）');
        await S.line('磐督', '現在是工作時間！', 'pandu');
        await S.black(true); bossIntro = false; if (boss && man) { man.h.visible = false; boss.h.visible = true; } cine(); play(boss?.h, 'roar'); await S.black(false);
        await S.line('', '（岩石一層一層爬上他的身體。懷錶嵌進胸口，變成一面大鐘面。）');
      }
      bossIntro = false;
      const won = await S.fight('磐督', 'pandu_boss', 'pandu');   // 2026-12-15 接上戰鬥畫面（戰鬥介面.html 的 panduTick）
      if (!won) return mineOut(S);
      await S.unsealed(won, 'wall', '畫出海羯座的符號，把星座描回來', 'hk.boss', 'hk.sealed', 'hk.night');   // 解封動畫（鐘停了全島睡著）→ 勝利 → 寫冒險筆記
      S.set('hk.boss');
      if (boss && !S.skipping) { bossDown = true; play(boss.h, 'down'); await S.wait(1600); await S.black(true); bossDown = false; }   // 2026-12-17：先倒下，再暗轉變回原本的樣子
      if (boss) boss.h.visible = false; if (man) { man.h.visible = true; play(man.h, 'idle'); }
      if (boss && !S.skipping) await S.black(false);
      window.graybox.I.cine = { pos: new V(4, 3.6, 5), look: new V(0, 1.8, -2) };
      // K16 戰後〔伏筆〕
      S.tune('bgm_story_sad');
      await S.line('', '岩石一塊一塊剝落。他變回原本矮壯的樣子，坐在地上。牆上的大鐘停了。');
      play(man?.h, 'check');
      await S.line('', '（他看了看懷錶。第一次，沒有說現在幾點。）');
      play(man?.h, 'idle');
      await S.line('磐督', '我只是想……把燈塔蓋好，再回家。', 'pandu');
      await S.line('磐督', '最堅固的燈塔。不管多大的浪，她和孩子們抬頭就看得到。……每次都還差一點。永遠都還差一點。', 'pandu');
      if (otherIsle('橫甲島', 'hj.sealed')) {
        await me(S, '有人要我告訴你：晚飯還熱著。');
        await S.line('', '（他很久沒有說話。）');
        await S.line('', '（磐督慢慢摘下了安全帽。）');
      } else {
        await S.line('磐督', '她……還好嗎？', 'pandu');
        await S.line('磐督', '……算了。我這種人，沒臉回去。', 'pandu');
      }
      await S.line('磐督', '那天晚上，站在星圖中央的那個人……在哭。', 'pandu');
      await S.line('磐督', '有人答應過我們：星圖重排之後，什麼都來得及。', 'pandu');
      // K17 解封
      S.tune(); await S.black(true);
      S.g.sky.set('night');
      S.set('hk.sealed', 'hk.night');
      await S.g.go(null);
      await S.black(false);
      await S.line('', '海羯座在夜空裡亮了起來。');
      await S.line('', '鐘塔安安靜靜地立在那裡。全島的人還在睡，有人翻了個身。');
      S.toast('□ 岩牆升級成完整版！');
      await S.line('', '（天黑了。整座島只有西邊的山頂上，還有一點燈光。）');
    } },
    // K18 當天晚上：主角自己走上山頂才觸發〔伏筆〕
    { id: 'K18', when: S => night(S) && S.dist(LOOKOUT) < 9, async run(S) {
      await S.line('', '瞭望台的小望遠鏡旁邊，已經坐著一個人。是流浪商人。攤位沒帶，只帶著那支黃銅望遠鏡。');
      await S.ask('', '要怎麼做？', ['看望遠鏡']);
      await S.black(true);
      await S.line('', '（圓圓的鏡頭裡是滿天的星星。今天亮起來的海羯座，在南邊。）');
      await S.line('', '（鏡頭慢慢往北移，停在一塊空空的地方。）');
      await S.black(false);
      await S.line('流浪商人', '北邊少了一顆，你也發現了？', 'merchant');
      await S.line('流浪商人', '以前啊，所有的星星都繞著它轉。迷路的人抬頭看它一眼，就知道哪邊是北。', 'merchant');
      await S.line('流浪商人', '……大家都只看太陽。', 'merchant');
      await S.black(true);
      S.set('hk.star');   // each 會把商人藏起來
      await S.wait(300);
      await S.black(false);
      await S.line('', '（{你/妳}回過頭。石頭上沒有人，只剩三腳架在地上留下的三個小洞。）');
      await S.line('', '（下山回到石錘鎮。只有宿屋的燈還亮著。）');
      await S.line('夜燈', '你是這個月第一位客人。這一晚不收錢。', 'hk_yedeng');
      // K19 前半：回宿屋睡一晚（這一晚不收錢）
      await S.black(true);
      S.g.sky.set(S.g.clockSky());
      await S.g.wakeIn('宿屋', !S.skipping); S.g.busy(true);
      { const st = S.g.stats; st.hp = st.maxHp; st.mp = st.maxMp; S.g.saveStats(); }
      await S.black(false);
      await S.line('', '（隔天早上。沒有鐘聲。）');
      await S.g.record();
    } },
    { id: 'K19', when: S => S.has('hk.star') && !S.has('hk.done') && S.dist(PLAZA) < 22, async run(S) {
      const home = otherIsle('橫甲島', 'hj.sealed');
      await S.line('', '廣場上，工人們伸著懶腰、打著呵欠。有人在問：「現在幾點？」沒有人知道。');
      S.cam([BOARD[0] + 4, BOARD[1] + 30], 5, [BOARD[0], BOARD[1] - 8], 3);
      await S.line('', '公告欄的時間表被撕掉了，換成一張新的，只寫著一行：');
      await S.line('', '「日出上工，日落下班。——工頭」');
      const man = await S.spawn('pandu', PIER, [PIER[0], PIER[1] + 40], { name: '磐督' });
      S.cam([PIER[0] + 14, PIER[1] - 26], 6, PIER, 3);
      await S.line('', '港口那邊，磐督背著一個小包袱，站在木棧橋前面看海。');
      if (home) await S.line('磐督', '我回去一趟。……晚飯要趁熱吃。', 'pandu');
      else {
        await S.line('', '（他看了很久，又把包袱放下。）');
        await S.line('磐督', '……等燈塔蓋好。這次是真的只差一點。', 'pandu');
      }
      S.remove(man);
      S.cam([450, 620], 10, [450, 545], 26);
      await S.line('', '（鐘塔頂上站著一個人，看著停住的擺錘。{你/妳}抬起頭的時候，他已經不在了。）');
      S.cam();
      if (!S.skipping) await S.g.openSheet('../docs/介面/星圖手冊.html#play=k20', { noClose: true });   // K20：手冊自己翻開，海羯座亮起來
      S.set('hk.done');
    } },
    // ---- 支線 kq1 寄往橫甲的信〔跨島〕：信交給橫甲島宿屋的月娘（story_hj.js 的 KQ1），回信帶回來
    { id: 'KQ1a', talk: ['想回家的工人'], needs: S => !asleep(S) && !S.has('kq1.on'), async run(S) {
      await S.line('想回家的工人', '你是坐船來的？……那你也可以坐船去橫甲島吧。', 'hk_young');
      await S.line('想回家的工人', '我寫了一封信，寫了三個月，一直沒有時間寄。船每天都開，可是我每天都在上工。', 'hk_young');
      if (await S.ask('想回家的工人', '可以幫我帶給我媽媽嗎？她在橫甲島開宿屋，叫月娘。', ['好，我幫你帶', '現在沒辦法'], 'hk_young')) return;
      await S.line('', '（信封被汗水和石粉弄得皺皺的，上面的字寫得很用力。）');
      S.set('kq1.on'); give(S, { item: 'letter', n: 1 }); S.toast('支線「寄往橫甲的信」：把信交給橫甲島宿屋的月娘');
    } },
    { id: 'KQ1b', talk: ['想回家的工人'], needs: S => !asleep(S) && S.has('kq1.on') && !S.has('kq1.done') && bag(S, 'reply') > 0, async run(S) {
      const warm = otherIsle('橫甲島', 'kq1.warm');
      await S.line('', '（他接過回信，手在抖。看了很久。）');
      await S.line('', warm ? '（信上只有一行字：「潮水回來了，回來吃飯。」）' : '（信上只有一行字：「潮水沒回來，你先別回來。媽媽很好。」）');
      await S.line('想回家的工人', warm ? '……她還是只寫一行。……我這個月做完就回去。' : '……她每次都說很好。……等潮水回來，我一定回去。', 'hk_young');
      await S.line('想回家的工人', '謝謝你。這些是我存的，本來要當船費。你拿去。', 'hk_young');
      S.set('kq1.done'); give(S, { take: 'reply', money: 200 }); give(S, { item: 'mp_m', n: 1 }); S.toast('拿到了星砂 200、中星露 ×1');
    } },
    // ---- 支線 kq3 礦坑深處：學會岩牆之後才能接
    { id: 'KQ3a', talk: ['疲憊礦工'], needs: S => S.has('hk.wall') && !asleep(S) && !S.has('kq3.on'), async run(S) {
      await S.line('疲憊礦工', '你會立牆？……那你說不定進得去。', 'hk_miner');
      await S.line('疲憊礦工', '中層西邊有個礦坑深處。裡面的燈全熄了，地上還裂了兩道縫，沒人敢進去。', 'hk_miner');
      await S.line('疲憊礦工', '最裡面有一種會自己發光的晶石。我挖了二十年，就想親手摸一次。……可是我的腰不行了。', 'hk_miner');
      if (await S.ask('疲憊礦工', '可以幫我採一顆回來嗎？燈用火點得亮，裂縫就靠你的牆。', ['好，我去看看', '現在沒辦法'], 'hk_miner')) return;
      S.set('kq3.on'); S.toast('支線「礦坑深處」：到中層西邊的礦坑深處採一顆大晶石');
    } },
    { id: 'KQ3b', talk: ['疲憊礦工'], needs: S => !asleep(S) && S.has('kq3.on') && !S.has('kq3.done') && bag(S, 'bigcrystal') > 0, async run(S) {
      await S.line('', '（他用兩隻手捧著晶石，看了很久。晶石的光照在他臉上。）');
      await S.line('疲憊礦工', '……比我想的還暖。二十年，值了。', 'hk_miner');
      await S.line('疲憊礦工', '這支杖給你。杖頭那塊是我年輕時挖到的第一顆晶石，一直捨不得賣。', 'hk_miner');
      S.set('kq3.done'); give(S, { take: 'bigcrystal' }); give(S, { gear: 'w_crystal' }); S.toast('拿到了杖「晶石杖」');
    } },
    // ---- 支線 kq2 工會長的睡眠〔跨島〕：隔天早上之後才能接；安眠草長在天衡島的西雲上庭（story_tq.js 的 KQ2，天衡島要先解封）
    { id: 'KQ2a', talk: ['工會長'], needs: S => S.has('hk.done') && !S.has('kq2.on'), async run(S) {
      await S.line('工會長', '鐘停了。大家都睡得很好。……只有我睡不著。', 'hk_guild');
      await S.line('工會長', '站著睡了這麼多年，躺下來反而不會睡了。一閉眼就在等鐘響。', 'hk_guild');
      await S.line('工會長', '聽說天衡島的西雲上庭長著一種安眠草。風回來之後才長得出來。可以幫我採 3 株嗎？', 'hk_guild');
      S.set('kq2.on'); S.toast('支線「工會長的睡眠」：到天衡島的西雲上庭採 3 株安眠草');
    } },
    { id: 'KQ2b', talk: ['工會長'], needs: S => S.has('kq2.on') && !S.has('kq2.done') && bag(S, 'sleepgrass') >= 3, async run(S) {
      await S.line('工會長', '這就是安眠草？聞起來像……曬過的棉被……', 'hk_guild');
      await S.line('', '（他話還沒說完，就站著睡著了。這次鼻子沒有冒泡泡。）');
      await S.line('', '（桌上放著三瓶中星露，壓著一張字條：「給幫忙的人。我睡醒再道謝。」）');
      S.set('kq2.done'); give(S, { take: 'sleepgrass' }); give(S, { item: 'mp_m', n: 3 }); S.toast('拿到了中星露 ×3');
    } },
    { id: 'FIELD', once: false, when: S => performance.now() > calmUntil && !!(S.foe = nearMob(S)), run: S => fieldFight(S, S.foe) },
  ],
};

// K08 收工的晚上：傳授 □ 岩牆（操作教學，不能跳過的是描星那一步）
async function teach(S) {
  const T = S.g.THREE, P = S.g.player.position;
  yanboBusy = true;
  if (yanbo) yanbo.rotation.y = Math.atan2(P.x - yanbo.position.x, P.z - yanbo.position.z);
  await S.line('', '（岩伯放下鑿子，第一次回過頭。他看了木台很久。）');
  await S.line('岩伯', '……歪了一指寬。', 'yanbo');
  await S.line('', '（他走過去，把最上面那一塊推正。）');
  await S.line('岩伯', '好了。收工。', 'yanbo');
  await S.black(true);
  S.g.sky.set('night');
  await S.black(false);
  await S.line('', '晚上。採石場點著一盞燈。岩伯坐在排好的方石旁邊，拿下眼鏡擦。鐘還在響，他好像聽不到。');
  await S.line('岩伯', '手上有工作的時候，我聽不到別人說話。這是老毛病。', 'yanbo');
  await S.ask('岩伯', '你要學牆。先回答我：牆是做什麼用的？', ['擋住敵人', '保護裡面的人', '不知道'], 'yanbo');
  await S.line('', '（他只點了一下頭。）');
  await S.line('岩伯', '牆是用來擋風雨的。', 'yanbo');
  await S.line('岩伯', '擋住家人的，就不叫牆了，叫藉口。', 'yanbo');
  await S.line('岩伯', '山上那小子，牆砌得比我好。……可是他把自己也砌在裡面了。', 'yanbo');
  await S.line('', '（他用鑿子在石板上刻了一個 □。）');
  await S.line('岩伯', '四筆。一筆都不能歪。', 'yanbo');
  await S.trace('wall', { msg: '畫 □：四筆，從左上角開始', guide: true });
  const wall = new T.Mesh(new T.BoxGeometry(3.4, 3.2, 0.7), new T.MeshLambertMaterial({ color: 0xa8926c }));
  wall.position.set(P.x + Math.sin(S.g.player.rotation.y) * 2.4, P.y + 1.6, P.z + Math.cos(S.g.player.rotation.y) * 2.4); wall.rotation.y = S.g.player.rotation.y; S.g.scene.add(wall);
  await S.line('', '（{你/妳}面前的地上，立起了一道方方正正的岩牆。）');
  await S.line('', '（岩伯走過來，用手推了推。）');
  await S.line('岩伯', '……站得住。但撐不久。等你把星座描回來再說。', 'yanbo');
  S.g.scene.remove(wall);
  S.set('hk.wall');
  await S.black(true);
  S.g.sky.set(S.g.clockSky());
  if (yanbo) yanbo.rotation.y = Math.PI;
  await S.black(false);
  await S.line('', '（天亮了。岩伯已經又在鑿石頭。）');
  yanboBusy = false;
  S.toast('學會了 □ 岩牆（殘缺版）');
}
haijie.book = S => [
  S.has('kq3.on') && { name: '礦坑深處', isle: '海羯島', done: S.has('kq3.done'), hint: S.has('kq3.done') ? '已完成' : S.has('kq3.got') ? '把大晶石帶回去給疲憊礦工' : `到中層西邊的礦坑深處：用 △ 點亮礦燈（${lit(S)}／${LAMPS}）、用 □ 搭橋，採最裡面的大晶石` },
  S.has('kq1.on') && { name: '寄往橫甲的信', isle: '海羯島', done: S.has('kq1.done'), hint: S.has('kq1.done') ? '已完成' : bag(S, 'reply') ? '把回信帶回港口，交給想回家的工人' : '把信交給橫甲島宿屋的月娘' },
  S.has('kq2.on') && { name: '工會長的睡眠', isle: '海羯島', done: S.has('kq2.done'), hint: S.has('kq2.done') ? '已完成' : bag(S, 'sleepgrass') >= 3 ? '把安眠草拿回去給工會長' : `到天衡島的西雲上庭採安眠草（${bag(S, 'sleepgrass')}／3）` },
].filter(Boolean);
