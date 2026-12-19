// 橫甲島（第一章第 1 座島）的劇情事件，照 docs/劇情_橫甲島_事件與觸發.md（H01～H18、支線 hq1～hq3）。座標是地圖像素（docs/地圖/橫甲島.html）。
// 月潮洞窟是室內（models/buildings/hj_moon_cave.glb／.json）：三道噴水口的水柱在這裡畫、擋路的長方形在這裡加減（json 的 jets）。
import { heroKind } from './save.js';
import { pack } from './story.js';

const STONE = [450, 1050], PLAZA = [450, 865], CASTLE = [450, 332];
const KEPO = [640, 960], STAR = [235, 580], FALL = [172, 432], REEF = [707, 240], BOTTLE = [772, 430];
// 殼婆要的「真正的家」：6 個貝殼，只有螺旋紋的才行；被拒絕 2 次之後，螺旋紋的才會出現在潮灘上（所以至少要撿 3 個，你 2026-12-14 決定）
const SHELLS = [
  { id: 'scallop', name: '大扇貝', at: [205, 990], no: '太大了。風一吹就呼呼叫，晚上睡不著。' },
  { id: 'cowrie', name: '粉紅寶螺', at: [150, 972], no: '太亮了。月光一照，像住在燈籠裡。' },
  { id: 'oyster', name: '厚殼牡蠣', at: [372, 660], no: '門太緊了，打開要一整個早上。' },
  { id: 'horn', name: '白角螺', at: [612, 1040], no: '太尖了，翻個身就被扎醒。' },
  { id: 'clam', name: '小蛤蜊', at: [430, 625], no: '太小了……我的腳都伸不進去。' },
  { id: 'spiral', name: '螺旋紋的貝殼', at: [480, 600], spiral: true },
];
const got = (S, s) => S.has(`hj.s_${s.id}`), shown = (S, s) => S.has(`hj.no_${s.id}`);
const rejected = S => SHELLS.filter(s => !s.spiral && shown(S, s)).length;
const spiralOut = S => rejected(S) >= 2;
const me = (S, t) => S.line(S.g.stats.name, t, `hero_${heroKind()}`);
const nap = (S, ms) => new Promise(r => setTimeout(r, S.skipping ? 0 : ms));

// 野外的怪（照焰角島 story_yj.js 的 fieldFight）：碰到就進戰鬥畫面，贏了 5 分鐘後、主角走開 80 公尺以上才回來
const MOBS = { slime_blue: '藍史萊姆', goblin_blue: '海盜藍哥布林', hermit: '寄居蟹兵', jelly: '泡泡水母', puffer: '刺河豚', hj_guard: '貝盾衛兵', hj_seahorse: '搖鈴海馬', hj_clam: '珍珠蚌' };
const SHELL_MOBS = ['hj_guard', 'hj_seahorse', 'hj_clam'], FIELD_MOBS = ['slime_blue', 'goblin_blue', 'hermit', 'jelly', 'puffer'];   // 殼堡怪只跟殼堡怪一起出現
const FIELD_BG = { goblin_blue: 'beach', hermit: 'tide', jelly: 'tide', puffer: 'beach' };
let calmUntil = 0;
const nearMob = (S, r = 6) => S.g.room ? (S.g.room === cave.room ? cave.mobs.find(a => a.h.visible && Math.hypot(a.h.position.x - S.g.player.position.x, a.h.position.z - S.g.player.position.z) < 2.6) : null) : S.g.actors.find(a => MOBS[a.kind] && !a.name && a.h.visible && Math.hypot(a.h.position.x - S.g.player.position.x, a.h.position.z - S.g.player.position.z) < r);
const knock = (a, ms = 300000) => { a.h.visible = false; a.back = performance.now() + ms; if (a.dot) a.dot.style.display = 'none'; };
function revive(S) {
  const P = S.g.player.position;
  for (const a of S.g.actors) if (a.back && performance.now() > a.back && Math.hypot(a.h.position.x - P.x, a.h.position.z - P.z) > 80) { a.back = 0; a.h.visible = true; if (a.dot) a.dot.style.display = ''; }
}
function give(S, what) {   // 跟 story_yj.js 的 give 一樣：獎勵放進存檔
  const st = S.g.stats;
  if (!st) return;
  if (what.item) st.bag[what.item] = Math.min(9, (st.bag[what.item] ?? 0) + (what.n ?? 1));
  if (what.take) delete st.bag[what.take];
  if (what.money) st.money = (st.money ?? 0) + what.money;
  S.g.saveStats();
}
const bubbles = S => Array.from({ length: 10 }, (_, i) => S.has(`hq1.b${i + 1}`)).filter(Boolean).length;
async function fieldFight(S, a) {
  const won = await S.fight(MOBS[a.kind], a.as ?? a.kind, { ...pack(a.as ?? a.kind, SHELL_MOBS.includes(a.as ?? a.kind) ? SHELL_MOBS : FIELD_MOBS).q, bg: a.castle ? 'shell' : a.cave ? 'cave' : a.beach ? 'beach' : FIELD_BG[a.kind] ?? 'grass' }, { noSkip: true });   // as：殼堡專門怪還沒有模型，先借別隻
  calmUntil = performance.now() + (won ? 800 : 4000);   // 2026-12-14：打贏後只安靜 0.8 秒。以前不管輸贏都 4 秒，洞窟裡的怪排得很近，打完一隻可以直接穿過後面好幾隻
  if (!won) return;   // 輸了：戰鬥頁會回到記錄點（體力耗盡）
  knock(a);
  if (a.kind === 'jelly' && S.has('hq1.on') && !S.has('hq1.done') && bubbles(S) < 10 && Math.random() < 0.6) {   // 支線：泡泡水母 6 成掉一個泡泡
    const n = bubbles(S) + 1; S.set(`hq1.b${n}`); S.toast(`拿到了泡泡（${n}／10）`);
  }
}

// 地上會閃的小東西（貝殼、漂流瓶、殼堡裡的寶物）：一顆會轉的小圓片＋一閃一閃的光
let glowTex = null;
function glowMap(THREE) {   // 一顆中間亮、邊緣淡掉的圓點（閃光、水花共用）
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#fff8'); gr.addColorStop(1, '#fff0'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  return glowTex;
}
function glint(S, at, color = 0xfff2d0, sc = S.g.scene, y = null) {
  const { THREE } = S.g;
  glowMap(THREE);
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.5, 7).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color, fog: false })); disc.position.y = 0.45;
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff6c0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); spark.position.y = 0.6;
  g.add(disc, spark); g.userData = { disc, spark };
  g.position.set(y === null ? S.g.wx(at[0]) : at[0], y === null ? S.g.G(...at) : y, y === null ? S.g.wz(at[1]) : at[1]); sc.add(g);
  return g;
}
function spin(g, k = 0) { const { disc, spark } = g.userData, t = performance.now(); disc.rotation.y += 0.05; spark.scale.setScalar(0.6 + 1.6 * Math.max(0, Math.sin(t / 260 + k))); }
const glints = {};
export function showGlint(S, key, at, want, color) {   // want：要不要出現；出現了就每格轉一下
  if (want && !glints[key]) glints[key] = glint(S, at, color);
  else if (!want && glints[key]) { glints[key].parent?.remove(glints[key]); delete glints[key]; }
  if (glints[key]) spin(glints[key], at[0]);
}

// ---------- 月潮洞窟 → 殼堡：五間迷宮（2026-12-14，models/src/buildings/build_hj_moon_cave.py；json 的 maze: true） ----------
// 地下一層（純迷宮、噴水口 ①）→ 二層（刺河豚、噴水口 ②）→ 三層（小怪、寶箱、長水道 ③、鐵鉗巨蟹）→ 地底隧道（小迷宮、寶箱）→ 殼堡迷宮（殼堡專門怪、寶箱）→ 殼堡內部
// 換樓層是 json 的 links（graybox.js 的 stairLinks）。每一間的水柱、小怪、寶箱、巨蟹記在那一間自己身上（R.fx），走回來不會重做。
const SHIELD_T = 6;   // 護盾撐幾秒（長水道 10 公尺，走過去約 2 秒，留給玩家慢慢走）
const cave = { room: null, jets: [], shieldT: 0, from: 1, bubble: null, spray: null, mobs: [], chests: [], crab: null };
const MOB_SPEED = { jelly: 0.4, hermit: 0.3, puffer: 0.8, hj_guard: 0.3, hj_seahorse: 0.4, hj_clam: 0.25 };   // 公尺／秒（再乘 CHAR），跟野外一樣
const CHEST_ITEM = { mp_s: '小星露', hp_s: '小回復藥', pot_atk: '力量藥' };
const box = j => { const xs = j.poly.map(p => p[0]), zs = j.poly.map(p => p[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; };
function caveSetup(S, R) {
  const { THREE } = S.g;
  if (!R.fx) {
    const fx = R.fx = { room: R, jets: [], mobs: [], chests: [], crab: null, bubble: null, spray: null };
    (R.data.jets ?? []).forEach((j, i) => {
      const n = j.n ?? i + 1, [x0, x1, z0, z1] = box(j), on = true;   // 2026-12-14：水一直噴、一直擋路（以前走過一次就關掉），來回都要用護盾
      const water = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, j.h * 1.2, z1 - z0), new THREE.MeshLambertMaterial({ color: 0x6ec6ff, emissive: 0x2a7ab8, emissiveIntensity: 0.4, transparent: true, opacity: 0.72 }));
      water.position.set((x0 + x1) / 2, j.h * 0.6, (z0 + z1) / 2); water.visible = on; R.scene.add(water);
      const block = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.4, z1 - z0];   // ok() 會再多留 0.5
      if (on) R.data.blocks.push(block);
      fx.jets.push({ i, n, j, water, block, on, open: false, x0, x1, z0, z1 });   // open：護盾撐著、暫時走得過去（水照樣噴）
    });
    fx.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.9, 24, 16), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.32, depthWrite: false }));
    fx.bubble.visible = false; R.scene.add(fx.bubble);
    // 水花（2026-12-14）：護盾泡在水柱裡的時候，水打在泡泡上往外濺。48 顆白點輪流用
    fx.spray = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(48 * 3).fill(-99), 3)),
      new THREE.PointsMaterial({ color: 0xeaf8ff, map: glowMap(THREE), size: 0.7, transparent: true, depthWrite: false }));
    fx.spray.frustumCulled = false; fx.spray.userData = { v: new Float32Array(48 * 3), k: 0 }; R.scene.add(fx.spray);
    // 小怪（json 的 mobs）：在兩格之間來回走（直線不會穿牆），碰到就開打；打倒 5 分鐘後、主角不在旁邊才回來
    for (const m of R.data.mobs ?? []) {
      S.g.loadHero(m.kind).then(h => {   // 殼堡的貝盾衛兵、搖鈴海馬、珍珠蚌有自己的模型了（2026-12-14，以前借別的怪換色）
        h.scale.setScalar(S.g.CHAR); h.position.set(m.a[0], 0, m.a[1]); h.userData.play('walk'); R.scene.add(h);
        fx.mobs.push({ kind: m.kind, h, a: m.a, b: m.b, t: Math.random() * 2, cave: true, castle: R.model === 'hj_castle_maze' });
      });
    }
    // 寶箱（模型做在房間裡，關著的 chest_shut、打開的 chest_open 兩個物件）。2026-12-14：拿掉上面的黃色箭頭（太顯眼），開過的就一直開著
    for (const c of R.data.chests ?? []) fx.chests.push({ ...c, shut: R.scene.getObjectByName('chest_shut'), open: R.scene.getObjectByName('chest_open') });
    // 鐵鉗巨蟹（地下三層的盡頭）：還沒打倒時一道看不見的牆擋住整個洞（走近就開打，H10）；打倒後退到旁邊，可以說話
    if (R.data.spots.crab) {
      const c = fx.crab = { h: null, block: [0, R.data.spots.crab.at[1], 30, 1.5], blocked: !S.has('hj.crab') };
      if (c.blocked) R.data.blocks.push(c.block);
      S.g.loadHero('crab').then(h => { c.h = h; h.scale.setScalar(S.g.CHAR); R.scene.add(h); crabPlace(S, R); });
    }
  }
  Object.assign(cave, R.fx);
}
function crabPlace(S, R) {   // 巨蟹站哪裡：沒打倒＝石拱前面；打倒了＝旁邊，拿掉擋路、變成可以說話的角色
  const c = R.fx.crab, done = S.has('hj.crab'), sp = R.data.spots[done ? 'crab_rest' : 'crab'];
  if (!c?.h) return;
  c.h.position.set(sp.at[0], 0, sp.at[1]); c.h.rotation.y = sp.face * Math.PI / 180; c.h.userData.play('idle');
  if (done && c.blocked) { c.blocked = false; const k = R.data.blocks.indexOf(c.block); if (k >= 0) R.data.blocks.splice(k, 1); }
  if (done && !c.actor) R.actors.push(c.actor = { kind: 'crab', h: c.h, name: '鐵鉗巨蟹', talk: ['（鐵鉗巨蟹喀喀地敲了兩下鉗子，往旁邊讓了一步。）'], fixed: true, rest: 'idle', wait: 0, r: 2.6 });
}
function mobTick(S, dt) {
  const P = S.g.player.position;
  for (const a of cave.mobs) {
    if (a.back && performance.now() > a.back && Math.hypot(a.h.position.x - P.x, a.h.position.z - P.z) > 10) { a.back = 0; a.h.visible = true; }
    if (!a.h.visible) continue;
    a.h.userData.update(dt);
    const len = Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]) || 1;
    a.t += dt * (MOB_SPEED[a.kind] ?? 0.5) * S.g.CHAR / len;
    const k = a.t % 2, f = k < 1 ? k : 2 - k;
    a.h.position.set(a.a[0] + (a.b[0] - a.a[0]) * f, 0, a.a[1] + (a.b[1] - a.a[1]) * f);
    a.h.rotation.y = Math.atan2(a.b[0] - a.a[0], a.b[1] - a.a[1]) + (k < 1 ? 0 : Math.PI);
  }
  for (const c of cave.chests) if (c.shut && c.open) { c.open.visible = S.has(`hj.chest.${c.id}`); c.shut.visible = !c.open.visible; }   // 按下「打開寶箱」那一格就換成打開的
  if (cave.crab?.h && !cave.crab.actor) cave.crab.h.userData.update(dt);
}
const nearJet = S => { const P = S.g.player.position; return cave.room && S.g.room === cave.room && cave.jets.find(c => P.x > c.x0 - 3 && P.x < c.x1 + 3 && ((P.z > c.z1 - 0.5 && P.z < c.z1 + 6) || (P.z < c.z0 + 0.5 && P.z > c.z0 - 6))); };   // 南北兩邊都算（回頭也要用護盾）
const nearChest = S => S.g.room?.data.maze && S.g.room === cave.room && cave.chests.find(c => !S.has(`hj.chest.${c.id}`) && Math.hypot(S.g.player.position.x - c.at[0], S.g.player.position.z - c.at[1]) < 3.2);
const nearCrab = S => S.g.room?.data.spots?.crab && Math.hypot(S.g.player.position.x - S.g.room.data.spots.crab.at[0], S.g.player.position.z - S.g.room.data.spots.crab.at[1]) < 7;
let lastRoom = null;
function caveTick(S, dt) {
  const R = S.g.room;
  if (R !== lastRoom) { lastRoom = R; if (R?.data.maze) S.toast(R.name); }   // 換樓層：說一聲現在在哪一層
  if (!R?.data.maze) return;
  if (cave.room !== R) caveSetup(S, R);
  mobTick(S, dt);
  const t = performance.now() / 1000, P = S.g.player.position;
  for (const c of cave.jets) if (c.water.visible) { c.water.scale.y = 1 + 0.08 * Math.sin(t * 13 + c.i); c.water.material.opacity = 0.62 + 0.1 * Math.sin(t * 7 + c.i); }
  if (cave.shieldT > 0) {
    cave.shieldT -= dt;
    cave.bubble.visible = true; cave.bubble.position.set(P.x, 1.6, P.z); cave.bubble.material.opacity = cave.shieldT < 1.5 ? 0.12 + 0.2 * Math.abs(Math.sin(t * 10)) : 0.32;
    if (cave.shieldT <= 0) {
      cave.bubble.visible = false;
      for (const c of cave.jets) if (c.open) {
        c.open = false; R.data.blocks.push(c.block);
        const mid = (c.z0 + c.z1) / 2;
        if (P.x > c.x0 - 0.6 && P.x < c.x1 + 0.6 && P.z > c.z0 - 0.6 && P.z < c.z1 + 0.6) { P.z = cave.from > 0 ? c.z1 + 2 : c.z0 - 2; S.toast('護盾破了……被水沖回來了。再畫一次 ○'); }   // 還泡在水裡：沖回出發的那一邊
        else if ((P.z - mid) * cave.from < 0 && !S.has(`hj.jet${c.n}`)) { S.set(`hj.jet${c.n}`); S.toast(c.j.long ? '衝過長長的水道了！前面有什麼東西在喀喀響' : '過來了！護盾一收，水又從石嘴裡噴出來'); }   // 第一次走到對面：記下來（目標往下一步）
      }
    }
  } else if (cave.bubble) cave.bubble.visible = false;
  sprayTick(dt, P, cave.shieldT > 0 && cave.jets.some(c => c.open && P.x > c.x0 - 1.9 && P.x < c.x1 + 1.9 && P.z > c.z0 - 1.9 && P.z < c.z1 + 1.9));
  if (S.has('hj.jet3') && !S.has('hj.tunnel')) S.set('hj.tunnel');
}
function sprayTick(dt, P, wet) {   // wet：護盾泡泡正泡在水柱裡 → 每格從泡泡上半冒 3 顆水珠，往外、往上濺再掉下來
  const a = cave.spray.geometry.attributes.position, { v } = cave.spray.userData, N = a.count;
  if (wet) for (let n = 0; n < 3; n++) {
    const i = cave.spray.userData.k = (cave.spray.userData.k + 1) % N, th = Math.random() * 6.283, up = 0.2 + Math.random() * 0.8, r = 1.9 * Math.sqrt(1 - up * up);
    a.setXYZ(i, P.x + Math.cos(th) * r, 1.6 + 1.9 * up, P.z + Math.sin(th) * r);
    v.set([Math.cos(th) * (1.5 + Math.random() * 2.5), 1.5 + Math.random() * 3, Math.sin(th) * (1.5 + Math.random() * 2.5)], i * 3);
  }
  for (let i = 0; i < N; i++) if (a.getY(i) > -50) {
    v[i * 3 + 1] -= 14 * dt;
    a.setXYZ(i, a.getX(i) + v[i * 3] * dt, a.getY(i) + v[i * 3 + 1] * dt, a.getZ(i) + v[i * 3 + 2] * dt);
    if (a.getY(i) < 0.05) a.setY(i, -99);   // 掉到地上就收起來
  }
  a.needsUpdate = true;
}
function raiseShield(S, c) {   // 用護盾頂住一道噴水口：水照樣噴（2026-12-14，以前水柱會整個消失），只是拿掉擋路，撐 SHIELD_T 秒
  cave.shieldT = SHIELD_T; cave.from = Math.sign(S.g.player.position.z - (c.z0 + c.z1) / 2) || 1;   // from：從哪一邊出發（南 +1、北 -1）
  for (const x of cave.jets) if (x.on && (x === c || Math.abs(x.z1 - c.z1) < 1)) { x.open = true; const k = cave.room.data.blocks.indexOf(x.block); if (k >= 0) cave.room.data.blocks.splice(k, 1); }
}

// ---------- 大瀑布（2026-12-14）：洞窟模型照概念圖做成乾掉的石槽，可是劇情要用 ○ 撐開水簾才進得去 → 洞口前面加一片往下流的水簾＋底下的水花 ----------
// 位置：灰盒的瀑布方塊 [150, 355, 44, 75] 的正面（地圖 y 430，洞口朝南）、洞口正上方；只是畫面，進不進得去照舊看 hj.fall（I.rooms 的 needs）
let fall = null;
function waterfall(S) {
  const { THREE, scene, wx, wz, G } = S.g;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(190,230,255,0.55)'; x.fillRect(0, 0, 64, 256);   // 底色：半透明的水，看得到後面的洞口
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.55})`; x.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 2.5, 14 + Math.random() * 60); }   // 一條條往下的水紋
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 1.4);
  // 2026-12-14：以前是一片 14 公尺高的直板子，上半截懸在岩壁前面 3 公尺（像從天上掉下來）→ 水從洞口上方的岩壁流出來，漫過洞口那條橫石再往下掉
  const W = 7.5, y0 = G(...FALL) - 0.3, z0 = wz(430) + 0.6;
  const PROF = [[9.7, -3.3], [9.4, -1.6], [9.1, -0.1], [8.3, 0.45], [5, 0.65], [0, 0.85]];   // 側面的形狀，從岩壁到地面：[離地幾公尺, 比洞口石塊正面往前幾公尺]
  const geo = new THREE.PlaneGeometry(W, 1, 1, PROF.length - 1), pos = geo.attributes.position, uv = geo.attributes.uv;
  let len = 0; const run = PROF.map((p, i) => i ? (len += Math.hypot(p[0] - PROF[i - 1][0], p[1] - PROF[i - 1][1])) : 0);
  for (let i = 0; i < pos.count; i++) { const r = i >> 1; pos.setY(i, PROF[r][0]); pos.setZ(i, PROF[r][1]); uv.setY(i, 1 - run[r] / len); }   // 一排兩個點；水紋照水流過的長度貼
  const sheet = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xa8e0ff, emissive: 0x3a8ac8, emissiveIntensity: 0.45, map: tex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  sheet.position.set(wx(FALL[0]), y0, z0); scene.add(sheet);
  const foam = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
  foam.scale.set(W * 0.62, 1, 1.6); foam.position.set(wx(FALL[0]), y0 + 0.45, z0 + 1.1); scene.add(foam);   // 水打在地上的白色水花
  return { tex, sheet, foam };
}
function fallTick(dt) {
  if (!fall) return;
  const t = performance.now() / 1000;
  fall.tex.offset.y += dt * 1.9;   // 水紋往下流
  fall.foam.material.opacity = 0.45 + 0.15 * Math.sin(t * 9); fall.foam.scale.z = 1.6 + 0.2 * Math.sin(t * 6);
}

// 野外的護盾（殼婆教學擋水球時）：罩在主角身上的半透明圓球，each() 裡跟著主角、一閃一閃
let shieldFx = null;
function bubble(S, on) {
  const { THREE, scene } = S.g;
  shieldFx ??= scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.9, 24, 16), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.32, depthWrite: false }))).children.at(-1);
  shieldFx.visible = on; shieldFx.position.copy(S.g.player.position).y += 1.6;
}

// ---------- 解封後：潮灘中間的窪地漲成橫甲湖（2026-12-14；以前整片潮灘蓋一片平的水，邊緣浮在半空中） ----------
// 湖底是地形挖出來的窪地（橫甲島.html 的 zones dip: 0），水面一片平的放在 LAKE_Y：岸邊由地形自己切出來，不會浮著；擋路照同一個高度（blocks 的 below）
const LAKE = [450, 560, 185, 151], MOAT = [450, 345, 135, 120], LAKE_Y = 1.0;   // MOAT：包住殼堡的那一圈水（跟橫甲島.html 的 blocks 一樣）
const BOAT = [356, 640], ANCHOR = [304, 649];
let tide = null, boat = null, rope = null;
function tideUp(S, rise) {   // rise：解封那一刻，水從湖底慢慢漲上來（6 秒；tide.userData.go 設 true 才開始）
  const { THREE, scene, wx, wz } = S.g, k = wx(1) - wx(0);
  // 水面是橫甲湖和殼堡四周兩個橢圓合起來的形狀（一片，疊兩片透明的會有一塊比較深）：從兩個橢圓重疊處的一點往外放射，取比較遠的那個交點
  const O = [450, 435], far = ([cx, cy, rx, ry], a) => { const dx = Math.cos(a), dy = Math.sin(a), ox = O[0] - cx, oy = O[1] - cy, A = dx * dx / rx / rx + dy * dy / ry / ry, B = 2 * (ox * dx / rx / rx + oy * dy / ry / ry), C = ox * ox / rx / rx + oy * oy / ry / ry - 1; return (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A); };
  const N = 144, pos = [wx(O[0]), 0, wz(O[1])], idx = [];
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, r = Math.max(far(LAKE, a), far(MOAT, a)); pos.push(wx(O[0] + Math.cos(a) * r), 0, wz(O[1] + Math.sin(a) * r)); idx.push(0, 1 + (i + 1) % N, 1 + i); }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  tide = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x3f86ad, emissive: 0x1d4f7a, emissiveIntensity: 0.35, transparent: true, opacity: 0.86 }));
  tide.position.y = rise ? -0.15 : LAKE_Y; tide.userData = { k: rise ? 0 : 1, go: !rise }; scene.add(tide);
}
function tideTick(S, dt) {   // 每格：水面漲上來、輕輕起伏；老鹹的船浮起來晃、繩子連著錨
  const { THREE, scene, wx, wz, G } = S.g, t = performance.now() / 1000;
  if (tide) { const u = tide.userData; if (u.go && u.k < 1) u.k = Math.min(1, u.k + dt / 6); tide.position.y = -0.15 + (LAKE_Y + 0.15) * u.k * u.k * (3 - 2 * u.k) + 0.03 * Math.sin(t * 1.3); }
  if (!boat) {   // 船的模型載好了才找得到（地圖上有兩艘小船，挑老鹹那艘）
    const x = wx(BOAT[0]), z = wz(BOAT[1]); let m = null;
    scene.traverse(o => { if (o.name === 'rowboat' && o.parent && Math.hypot(o.parent.position.x - x, o.parent.position.z - z) < 2) m = o.parent; });
    if (!m) return;
    boat = { m, x, y: m.position.y, z };
    rope = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12 * 3), 3)), new THREE.LineBasicMaterial({ color: 0x6b5a3a }));
    rope.frustumCulled = false; scene.add(rope);
  }
  const afloat = !!tide && tide.position.y - 0.3 > boat.y, m = boat.m;   // 水漲過船底才浮起來；浮著的時候慢慢漂、左右晃，繩子拉著漂不遠
  m.position.set(boat.x + (afloat ? 0.9 * Math.sin(t * 0.31) : 0), afloat ? tide.position.y - 0.3 + 0.05 * Math.sin(t * 1.7) : boat.y, boat.z + (afloat ? 0.7 * Math.sin(t * 0.23 + 1) : 0));
  m.rotation.z = afloat ? 0.05 * Math.sin(t * 1.1) : 0; m.rotation.x = afloat ? 0.03 * Math.sin(t * 0.9 + 2) : 0;
  const ax = wx(ANCHOR[0]), az = wz(ANCHOR[1]), ay = G(...ANCHOR) + 2.9, by = m.position.y + 0.9, pos = rope.geometry.attributes.position, px0 = wx(0), pz0 = wz(0), k = wx(1) - px0;
  for (let i = 0; i < 12; i++) {   // 繩子：從錨的環垂到船邊，中間垂下去；不會鑽進地裡、也不會沉到水面下
    const u = i / 11, x = ax + (m.position.x - ax) * u, z = az + (m.position.z - az) * u, y = ay + (by - ay) * u - 2.2 * 4 * u * (1 - u);
    pos.setXYZ(i, x, Math.max(y, G((x - px0) / k, (z - pz0) / k) + 0.08, tide ? tide.position.y + 0.05 : -9), z);
  }
  pos.needsUpdate = true;
}

export const hengjia = {
  stages: ['A', 'B', 'C', 'D'],   // A 剛到、B 找貝殼（hj.kepo）、C 學會護盾（hj.shield）、D 孩子回來了（hj.sealed）
  stage: S => S.has('hj.sealed') ? 'D' : S.has('hj.shield') ? 'C' : S.has('hj.kepo') ? 'B' : 'A',
  talkers: ['kepo', 'chaobo', 'shishou', '朔'],
  waystone: () => true,   // 從傳送石過來的，隨時回得去
  goal(S) {
    if (S.has('hj.done')) return '前往下一座島嶼';
    if (S.has('hj.sealed')) return '到廣場看看大家';
    if (S.has('ev.H13a')) return S.test ? '打倒汐守（測試用：瀑布前可以抄近路到殼堡）' : '穿過月潮洞窟，打倒殼堡裡的汐守';
    if (S.has('hj.crab')) return '穿過地底隧道和殼堡迷宮，進入殼堡';
    if (S.has('hj.jet2')) return '月潮洞窟地下三層：打倒最深處的鐵鉗巨蟹';
    if (S.has('hj.jet1')) return '月潮洞窟地下二層：找到往下的路';
    if (S.has('hj.fall')) return '月潮洞窟地下一層：走出迷宮，用 ○ 擋住噴水口';
    if (S.has('hj.shield')) return S.has('hj.star') ? '用 ○ 護盾穿過瀑布' : '上西崖，找到瀑布後面的洞窟';
    if (S.has('hj.kepo')) return spiralOut(S) ? '找螺旋紋的貝殼，拿給殼婆' : `幫殼婆找一個「真正的家」：拿貝殼給她看（${rejected(S)}／2）`;
    if (S.has('hj.heard')) return '去鎮子東邊找殼婆';
    if (S.has('hj.chief')) return '打聽這座島的星術師';
    if (S.has('hj.town')) return '到鎮長家問問孩子們的事';
    if (S.has('hj.arrived')) return '到月汐鎮看看';
    return '';
  },
  setup(S) {
    if (S.has('hj.sealed')) tideUp(S);
    fall = waterfall(S);
  },
  each(S, dt) {
    for (const s of SHELLS) showGlint(S, s.id, s.at, S.has('hj.kepo') && !S.has('hj.shield') && !got(S, s) && (!s.spiral || spiralOut(S)), s.spiral ? 0xf4c27a : 0xf6e7d8);
    showGlint(S, 'bottle', BOTTLE, S.has('hq2.on') && !S.has('hq2.got') && !S.has('hq2.done'), 0x9fd8c8);
    caveTick(S, dt); revive(S); fallTick(dt); if (!S.g.room) tideTick(S, dt);
    if (shieldFx?.visible) { const P = S.g.player.position; shieldFx.position.set(P.x, P.y + 1.6, P.z); shieldFx.material.opacity = 0.3 + 0.1 * Math.sin(performance.now() / 120); }
    for (const a of S.g.actors) {
      if (a.kind === 'merchant') a.h.visible = !S.has('hj.sealed');   // 解封後流浪商人收攤走了
      if (a.name === '殼堡的孩子') a.h.visible = S.has('hj.sealed');   // 孩子們回到鎮上
      if (S.has('hj.sealed') && ['hermit', 'jelly'].includes(a.kind) && !a.beach && a.h.visible) { a.h.visible = false; a.back = 0; if (a.dot) a.dot.style.display = 'none'; }   // 潮灘淹掉了：潮灘上的怪不見了
    }
    for (const d of TAMED) {   // 打倒的中型怪不消失：退到不擋路的地方，可以說話
      const a = S.has(d.flag) && S.actor(d.kind);
      if (!a || a.tamed) continue;
      const { wx, wz, G } = S.g;
      a.tamed = true; a.name = d.name; a.talk = d.talk; a.q = null;
      a.p.set(wx(d.at[0]), 0, wz(d.at[1])); a.h.position.set(a.p.x, G(...d.at), a.p.z); a.h.userData.play('idle');
    }
    for (const d of TAMED) {   // 解封後大海星躺到湖邊
      const a = d.lie && S.has('hj.sealed') && S.has(d.flag) && S.actor(d.kind);
      if (!a || a.lying || !a.tamed) continue;
      const { wx, wz, G } = S.g;
      a.lying = true; a.fixed = true; a.p.set(wx(d.lie[0]), 0, wz(d.lie[1])); a.h.position.set(a.p.x, G(...d.lie) + 0.9, a.p.z); a.h.rotation.set(-Math.PI / 2, 0, 0);
    }
    const R = S.g.room;
    if (R?.model === 'hj_castle_int') {
      for (const a of R.actors) if (a.kind === 'shishou' || a.kind.startsWith('hj_kid')) a.h.visible = !S.has('hj.sealed');   // 解封後大家都回家了，殼堡裡空空的
      treasureTick(S, R);
    }
  },
  hints: [
    { when: S => !S.has('hj.star') && !S.has('hj.shield') && S.dist(STAR) < 14, text: '大海星卡在坡道上，整條路都被堵住了。' },
    { when: S => !S.has('hj.sealed') && S.dist([450, 392]) < 20, text: '殼堡的門緊緊閉著。敲了也沒有回應。' },   // 2026-12-14：以前離殼堡中心 30 公尺內都說（站在東北邊也跳出來）→ 走到南邊大門前 8 公尺才說
  ],
  events: [
    { id: 'H01', when: S => S.dist(STONE) < 30, async run(S) {   // 上島：聽不到浪、遠方緊閉的殼堡
      await S.line('', '星光散開，腳底下踩到的是軟軟的沙。');
      await S.line('', '空氣裡有海的味道……可是聽不到浪的聲音。');
      S.cam([450, 1010], 9, CASTLE, 10);
      await me(S, '潮水……退得好遠。');
      await S.line('', '乾掉的潮灘正中間，一座巨大的貝殼城堡緊緊閉著。');
      S.cam();
      S.set('hj.arrived');
    } },
    { id: 'H02', when: S => S.has('hj.arrived') && S.dist(PLAZA) < 24, async run(S) {   // 月汐鎮：一個孩子都沒有
      await S.line('', '月汐鎮的廣場很安靜。');
      await S.line('', '晒著漁網、擺著小椅子……可是一個孩子都沒有。');
      S.set('hj.town');
    } },
    { id: 'H03', talk: ['潮伯'], async run(S) {   // 鎮長家：孩子們不見了
      await S.lines('潮伯', 'chaobo', '孩子們……全鎮的孩子，一個晚上就全都不見了。', '一定是海上那座殼堡的主人！那座殼，也是那天晚上關得死死的。', '旅人，拜託你，把孩子們帶回來。');
      await me(S, '這座島的星術師在哪裡？');
      await S.line('潮伯', '星術師？……你去問問鎮上的人吧。我現在……什麼都想不了。', 'chaobo');
      S.set('hj.chief');
    } },
    // 海羯島支線 kq1「寄往橫甲的信」（2026-12-15，graybox/story_hk.js）：背包裡有信，月娘收下、寫回信。回信寫什麼看這時候潮水回來了沒（kq1.warm）
    { id: 'KQ1', once: false, talk: ['月娘'], needs: S => (S.g.stats?.bag?.letter ?? 0) > 0, async run(S) {
      await S.line('月娘', '信？……這個字，是我家那孩子的。', 'yueniang');
      await S.line('', '（她把信貼在胸口，過了一會兒才拆開。看完，摺好，收進圍裙的口袋。）');
      await S.line('月娘', '他說他很好，只是很忙。……每天晚上我看月亮，其實是在看海的那一邊。', 'yueniang');
      const warm = S.has('hj.sealed'); if (warm) S.set('kq1.warm');
      await S.line('月娘', warm ? '幫我帶一句話回去：潮水回來了，回來吃飯。' : '幫我帶一句話回去：潮水沒回來，你先別回來。……就說媽媽很好。', 'yueniang');
      give(S, { item: 'reply', n: 1, take: 'letter' }); S.sting('jingle_keyitem'); S.toast('拿到了月娘的回信');
    } },
    { id: 'H04', after: true, talk: ['拾貝少女', '漁夫老鹹', '月娘'], needs: S => S.has('hj.chief') && !S.has('hj.heard') && !S.has('hj.kepo'), async run(S) {
      await S.line('', '（星術師？鎮上的人都說：去問住在海螺屋的殼婆。）');
      S.set('hj.heard');
      S.toast('殼婆住在鎮子東邊的海螺屋');
    } },
    { id: 'H05', talk: ['流浪商人'], needs: S => !S.has('hj.sealed'), async run(S) {   // 第一次登場〔伏筆〕
      await S.line('流浪商人', '客人，你的眼神……跟上次來的時候不太一樣呢。', 'merchant');
      await me(S, '我是第一次來。');
      await S.line('流浪商人', '呵呵，是嗎。那就當作第一次吧。', 'merchant');
      S.set('hj.merchant');
    } },
    { id: 'H06', when: S => S.has('hj.town') && !S.has('hj.kepo') && S.dist(KEPO) < 12, async run(S) {   // 殼婆：這個家還不夠好
      S.cam([620, 1000], 6, KEPO, 1.5);
      await S.line('', '海螺屋前面堆著鍋子、棉被、一盆小花。一位老婆婆抱著枕頭走出來，看了看旁邊的扇貝屋，又走回去。');
      await S.lines('殼婆', 'kepo', '這個家還不夠好……明天再搬吧。', '……哎呀，有客人。你問星術？');
      await me(S, '鎮上的孩子們不見了。我想學星術，去殼堡看看。');
      await S.lines('殼婆', 'kepo', '教你也可以……可是我得先找到一個真正的家。', '海灘上、潮灘上，有好多貝殼。你幫我找找看？找到了拿來給我看。');
      S.cam();
      S.set('hj.kepo');
      S.toast('海灘和潮灘上有東西在發亮。撿起來拿給殼婆看');
    } },
    { id: 'H08', noSkip: true, talk: ['殼婆'], needs: S => got(S, SHELLS[5]) && !S.has('hj.shield'), async run(S) {   // 螺旋紋的貝殼 → 傳授 ○ 護盾
      await S.line('', '（{你/妳}把螺旋紋的貝殼遞過去。）');
      await S.line('', '殼婆把貝殼貼在耳邊，很久都沒有說話。');
      await S.lines('殼婆', 'kepo', '……聽得到海的聲音。', '家啊，不是用來關住誰的。是讓人想回來的地方。');
      await S.lines('殼婆', 'kepo', '好，我教你。', '看好——圓圓的，一筆畫完，不要有缺口。');
      await S.line('', '（殼婆在沙上畫了一個大大的圓。）');
      await S.trace('shield', { msg: '照著虛線畫 ○（1／3）', guide: true });
      await S.line('殼婆', '對對。再來，自己畫。', 'kepo');
      await S.trace('shield', { msg: '自己畫 ○（2／3）' });
      await S.line('殼婆', '我要丟水球囉——擋住！', 'kepo');
      for (let k = 1; k <= 3; k++) {
        await S.trace('shield', { msg: `畫 ○ 擋住水球（${k}／3）` });
        bubble(S, true);   // 畫對了：主角身上罩著圓圓的護盾（2026-12-14）
        await S.line('', ['（啪！水球撞在圓圓的光上，碎成水花。）', '（第二顆也擋住了！）', '（三顆都擋住了。光圈晃了一下就散掉了。）'][k - 1]);
        bubble(S, false);
      }
      await S.lines('殼婆', 'kepo', '殘缺的……星座被封著，只能撐一下下。', '我也畫過喔，對著天上畫了好多個圓。……它不回我的圓裡來。', '不過，擋得住瀑布了。老鹹說瀑布後面有洞窟對吧？就是那裡。');   // 第二句是伏筆：設計文件第 9 節「規則補強」1
      S.set('hj.shield', 'hj.s_spiral_ok'); for (const s of SHELLS) give(S, { take: `shell_${s.id}` });   // 螺旋紋的貝殼交給殼婆，沒給她看的也一起留下
      S.toast('學會了 ○ 護盾（殘缺版）');
    } },
    { id: 'SHELL', once: false, talk: ['殼婆'], needs: S => S.has('hj.kepo') && !S.has('hj.shield') && SHELLS.some(s => !s.spiral && got(S, s) && !shown(S, s)), async run(S) {   // 拿貝殼給殼婆看：一個一個嫌棄
      for (const s of SHELLS) if (!s.spiral && got(S, s) && !shown(S, s)) {
        await S.line('', `（{你/妳}把${s.name}拿給殼婆看。）`);
        await S.line('殼婆', `嗯……${s.no}`, 'kepo');
        S.set(`hj.no_${s.id}`); give(S, { take: `shell_${s.id}` });   // 給她看過的貝殼從背包拿掉
        if (rejected(S) === 2) {
          await S.lines('殼婆', 'kepo', '……唉。', '以前啊，有一種殼，貼在耳朵上，聽得到海的聲音。現在的海那麼安靜……');
          S.toast('乾掉的潮灘上，有什麼東西在發亮');
        }
      }
      if (!spiralOut(S)) await S.line('殼婆', '還有別的貝殼嗎？', 'kepo');
    } },
    { id: 'H09', once: false, when: S => S.has('hj.shield') && !S.has('hj.star') && S.dist(STAR) < 12, async run(S) {   // 大海星（中型怪）
      const a = S.actor('starfish');
      a?.h.userData.play('attack');
      await S.line('', '大海星把整條坡道堵住了。它轉了個身，朝{你/妳}噴出一團墨！');
      if (await S.fight('大海星', 'starfish', { mob: 'starfish', bg: 'tide' })) {
        a?.h.userData.play('down'); await S.wait(1000);
        S.set('hj.star');
        S.toast('大海星滾到坡道旁邊，路通了');
      } else { await S.black(true); S.teleport([300, 700]); await S.black(false); S.toast('退回坡道下面，HP 回滿了'); }
    } },
    { id: 'H10', once: false, when: S => !S.has('hj.crab') && !!cave.crab?.h && S.g.room === cave.room && nearCrab(S), async run(S) {   // 鐵鉗巨蟹（中型怪）：2026-12-14 從瀑布外面搬到月潮洞窟地下三層的盡頭
      const c = cave.crab, R = S.g.room;
      c.h.userData.play('attack');
      await S.line('', '洞窟的最深處，鐵鉗巨蟹舉起兩隻大鉗子，擋在石拱前面，一步也不讓。');
      if (await S.fight('鐵鉗巨蟹', 'crab', { mob: 'crab', bg: 'cave' })) {
        c.h.userData.play('down'); await S.wait(1000);
        S.set('hj.crab');
        crabPlace(S, R);
        if (!S.g.stats.gear?.includes('a1')) { (S.g.stats.gear ??= []).push('a1'); S.g.saveStats(); }
        S.toast('鐵鉗巨蟹退到岩壁邊，石拱後面的路通了。拿到了蟹殼護符（裝備的飾品）');
      } else { await S.black(true); const e = R.data.spots.entry.at; S.g.player.position.set(e[0], 0, e[1]); c.h.userData.play('idle'); await S.black(false); S.toast('退回這一層的入口，HP 回滿了'); }
    } },
    { id: 'H13', once: false, tense: true, when: S => S.g.room?.model === 'hj_castle_int' && !S.has('hj.boss'), async run(S) {   // 殼堡內部：汐守
      if (!S.has('ev.H13a')) {
        S.set('ev.H13a');
        await S.line('', '殼堡裡面暖暖的。育兒台上，孩子們圍成一圈在吃點心，一個都沒有受傷。');
        await S.line('？？？', '一、二、三、四……都在，都在。', 'shishou');
        await S.lines('汐守', 'shishou', '你是誰？……你是來帶走他們的嗎？', '外面太危險了！誰都不准走！');
      }
      // 正式版：走進殼堡就開打，沒有「再準備一下」，輸了從瀑布外面重走五間迷宮（你的決定，2026-12-14）；下面三個 S.test 是測試用的方便功能
      if (S.test && await S.ask('', '汐守擋在孩子們前面。要戰鬥嗎？', ['戰鬥', '再準備一下（測試用）'])) { await S.g.go(null); S.toast('回到瀑布外面。準備好了，在瀑布前按「抄近路到殼堡」'); return; }
      let won;   // 跟焰角島的赤鬥一樣：輸了回到瀑布外面，問要不要再試一次
      while (!(won = await S.fight('汐守', 'shishou', 'shishou'))) {   // 戰鬥畫面：用 ○ 擋她的水，最後描星封印
        await S.g.go(null); S.toast('回到瀑布外面，HP、MP 回滿了');
        if (!S.test || await S.ask('', '再試一次？', ['再試一次（測試用）', '先回去準備'])) return;
        await S.g.go(S.g.rooms.find(r => r.model === 'hj_castle_int'));
      }
      await S.unsealed(won, 'shield', '最後一擊：畫出橫甲座的符號，把星座描回來', 'hj.boss', 'hj.sealed');   // 解封動畫（潮水回到月汐鎮）→ 勝利 → 寫冒險筆記
      S.set('hj.boss');
      // H15 戰後
      const mom = S.g.room.actors.find(a => a.kind === 'shishou');
      mom?.h.userData.play('cry');
      S.tune('bgm_story_sad');
      await S.line('', '巨大的蟹殼鎧甲裂開，掉了下來。裡面是一位母親。');
      await S.line('汐守', '孩子們……不要離開我……', 'shishou');
      for (const a of S.g.room.actors) if (a.kind.startsWith('hj_kid')) a.h.userData.play('walk');
      mom?.h.userData.play('hug');
      await S.line('', '孩子們跑過去抱住她。她終於哭了出來。');
      await S.lines('汐守', 'shishou', '如果你見到一個只會工作的笨蛋……告訴他，晚飯還熱著。', '……那天晚上，有人跟我說，星圖重排之後，他就會回家。');
      // H16 解封：潮水漲回來
      S.tune(); await S.black(true);
      await S.g.go(null);
      S.g.sky.set('night');
      S.set('hj.sealed');
      if (!tide) tideUp(S, true);
      S.teleport([620, 330], CASTLE);
      await S.black(false);
      S.cam([560, 520], 60, CASTLE, 5);
      await S.line('', '橫甲座在夜空裡亮了起來。');
      tide.userData.go = true;   // 漲潮：水從湖底漲上來，老鹹的船跟著浮起來（tideTick）
      await S.wait(2500);
      await S.line('', '潮水嘩啦啦地漲回來，淹過乾裂的潮灘。窪地變回了橫甲湖，月光照在湖面上，一閃一閃的。');
      S.toast('○ 護盾升級成完整版！');
      S.tune('bgm_story_shuo');
      const shuo = await S.spawn('shuo', REEF, CASTLE, { name: '朔' });
      S.cam([665, 300], 6, REEF, 2.4);
      S.g.sun.intensity *= 1.06;   // 朔一出現，月光就亮了一點（不強調）
      await S.line('朔', '她只是怕失去而已。');
      await S.line('朔', '……{你/妳}也一樣，不是嗎？');
      await S.line('', '（{你/妳}朝礁石喊回去：你也是爺爺的徒弟！怎麼不自己描？）');
      await S.line('朔', '……我描不了。');   // 伏筆：規則補強 1
      S.remove(shuo);
      await S.line('', '一陣海風吹過，朔就不見了。');
      S.tune();
      S.cam();
      // 隔天早上：在宿屋二樓醒來
      await S.black(true);
      S.g.sky.set(S.g.clockSky());   // 隔天早上用白天的藍天（2026-12-14：清晨那組顏色偏橘，看起來像傍晚）
      await S.g.wakeIn('宿屋', !S.skipping); S.g.busy(true);
      { const st = S.g.stats; st.hp = st.maxHp; st.mp = st.maxMp; S.g.saveStats(); }
      await S.black(false);
      await S.line('', '（隔天早上。窗外有孩子們的笑聲。）');
    } },
    { id: 'H17', when: S => S.has('hj.sealed') && !S.has('hj.done') && S.dist(PLAZA) < 24, async run(S) {   // 隔天早上：父子團圓
      S.cam([470, 900], 6, [470, 860], 1.5);
      await S.line('', '廣場上，孩子們跑來跑去。焦急的爸爸緊緊抱著自己的孩子。');
      await S.line('焦急的爸爸', '……謝謝{你/妳}，真的謝謝{你/妳}。', 'dad');
      await S.line('潮伯', '孩子們都回來了！今晚整個鎮都不睡了！', 'chaobo');
      S.cam();
      if (!S.skipping) await S.g.openSheet('../docs/介面/星圖手冊.html#play=h18', { noClose: true });   // H18：手冊自己翻開，橫甲座亮起來
      S.set('hj.done');
      S.toast('橫甲座回到了天上');
    } },
    // 支線
    { id: 'HQ1a', talk: ['貝貝'], needs: S => !S.has('hq1.on'), async run(S) {
      await S.lines('貝貝', 'beibei', '啊！你來得正好！', '我的包裝紙用完了……泡泡水母的泡泡，捏起來 QQ 的、透明的，拿來包東西最可愛了！', '幫我收集 10 個好不好？我送你一張會員卡！');
      S.set('hq1.on'); S.toast('支線「貝貝的包裝紙」：打泡泡水母，收集 10 個泡泡');
    } },
    { id: 'HQ1b', talk: ['貝貝'], needs: S => S.has('hq1.on') && !S.has('hq1.done') && bubbles(S) >= 10, async run(S) {
      await S.lines('貝貝', 'beibei', '哇——十個泡泡！亮晶晶的！', '這是貝貝的會員卡！帶著它來買東西，全部打 9 折喔！');
      S.set('hq1.done'); give(S, { item: 'member', n: 1 }); S.toast('拿到了貝貝的會員卡：橫甲島的道具店打 9 折');
    } },
    { id: 'HQ2a', talk: ['等孩子回來的母親'], needs: S => !S.has('hq2.on'), async run(S) {
      await S.lines('等孩子回來的母親', 'mom', '……回來了？', '啊，對不起。我還以為是我家那孩子回來了。');
      await S.lines('等孩子回來的母親', 'mom', '那孩子出海以前說，要是回不來，就把話放進瓶子裡。', '海盜灣那邊……常常有東西漂上岸。可是那裡的哥布林好兇，我一直不敢去。');
      S.set('hq2.on'); S.toast('支線「出海的孩子」：去海盜灣找漂流瓶');
    } },
    { id: 'HQ2b', tune: 'bgm_story_sad', talk: ['等孩子回來的母親'], needs: S => S.has('hq2.got') && !S.has('hq2.done'), async run(S) {
      const girl = heroKind() === 'girl';
      await S.line('', '（{你/妳}把漂流瓶交給她。她打開紙條，看了很久。）');
      await S.lines('等孩子回來的母親', 'mom', ...(girl
        ? ['「媽，我在很遠的地方，過得很好。不要再站在門口等了。」', '……妳啊，背影跟我女兒好像。', '謝謝妳，讓那孩子的話回到我身邊。']
        : ['「媽，我在很遠的地方，過得很好。不要再站在門口等了。」', '……你啊，笑起來跟我兒子好像。', '謝謝你，讓那孩子的話回到我身邊。']));
      await S.line('等孩子回來的母親', '這個便當帶著吧。我每天都多做一個……今天，終於有人吃了。', 'mom');
      S.set('hq2.done'); give(S, { item: 'mp_m', n: 2, take: 'bottle' }); give(S, { item: 'bento', n: 1 });
      S.toast('拿到了中星露 ×2、母親做的便當');
    } },
    { id: 'HQ3a', talk: ['殼堡的孩子'], needs: S => S.has('hj.sealed') && !S.has('hq3.on'), async run(S) {
      await S.lines('殼堡的孩子', 'hj_kid1', '大哥哥大姊姊！', '我們在殼堡裡藏了寶物，走的時候忘記拿了！', '一共 4 個，藏在殼堡裡面！可以從瀑布後面的洞窟走進去喔。');
      S.set('hq3.on'); S.toast('支線「孩子們的寶物」：去殼堡裡找 4 個寶物');
    } },
    { id: 'HQ3b', talk: ['殼堡的孩子'], needs: S => S.has('hq3.on') && !S.has('hq3.done') && treasures(S) >= 4, async run(S) {
      await S.lines('殼堡的孩子', 'hj_kid1', '找到了！全部都找到了！', '這個給你，是我們存的星砂！還有這個！');
      S.set('hq3.done'); give(S, { money: 300 }); give(S, { item: 'mp_m', n: 2 });
      S.toast('拿到了星砂 300、中星露 ×2');
    } },
  ],
  actions: [
    ...SHELLS.map(s => ({ label: '撿起來', when: S => S.has('hj.kepo') && !S.has('hj.shield') && !got(S, s) && (!s.spiral || spiralOut(S)) && S.dist(s.at) < 4, async run(S) {
      S.set(`hj.s_${s.id}`); give(S, { item: `shell_${s.id}` });   // 撿到的貝殼放進背包（2026-12-14）
      await S.line('', s.spiral ? '（沙裡露出一個小小的貝殼，上面一圈一圈的螺旋紋。貼在耳邊——好像聽得到海。）' : `（撿到了${s.name}。）`);
      S.toast(s.spiral ? '撿到了螺旋紋的貝殼。拿去給殼婆' : `撿到了${s.name}。拿去給殼婆看`);
    } })),
    { label: '查看', when: S => !S.has('hj.fall') && S.dist(FALL) < 9, async run(S) {   // 瀑布：用護盾擋住水流穿過去
      if (!S.has('hj.shield')) { await S.line('', '水太強了，一靠近就被沖回來。'); return; }
      if (await S.ask('', '瀑布後面好像有洞窟。使用護盾？', ['使用', '先不要'])) return;
      await S.trace('shield', { msg: '畫 ○，撐開瀑布' });
      await S.line('', '圓圓的光撐開了水簾。{你/妳}從瀑布底下鑽了過去——');
      S.set('hj.fall');
      await S.g.go(S.g.rooms.find(r => r.model === 'hj_moon_cave'));
    } },
    { label: '抄近路到殼堡（測試用）', when: S => S.test && S.has('ev.H13a') && !S.has('hj.sealed') && S.dist(FALL) < 9, async run(S) {   // 走到過殼堡之後：不用再走一次五間迷宮（想再走，直接走進瀑布）
      await S.line('', '（走過一次的路，腳還記得。{你/妳}穿過洞窟，直接往殼堡走去。）');
      await S.g.go(S.g.rooms.find(r => r.model === 'hj_castle_int'));
    } },
    { label: '打開寶箱', when: S => !!nearChest(S), async run(S) {
      const c = nearChest(S);
      S.set(`hj.chest.${c.id}`); give(S, { item: c.item, n: c.n });
      await S.line('', `（寶箱裡放著${CHEST_ITEM[c.item] ?? c.item} ${c.n} 個。）`);
      S.toast(`拿到了${CHEST_ITEM[c.item] ?? c.item} ×${c.n}`);
    } },
    { label: '使用護盾', when: S => !!nearJet(S) && cave.shieldT <= 0, async run(S) {
      const c = nearJet(S);
      await S.trace('shield', { msg: c.j.long ? '畫 ○，邊擋邊走過水道' : '畫 ○，擋住噴水口' });
      raiseShield(S, c);
      S.toast(`護盾撐住了！${SHIELD_T} 秒內走過去`);
    } },
    { label: '撿起漂流瓶', when: S => S.has('hq2.on') && !S.has('hq2.got') && S.dist(BOTTLE) < 4, async run(S) {
      S.set('hq2.got'); give(S, { item: 'bottle', n: 1 });
      await S.line('', '（岩縫裡卡著一個玻璃瓶，裡面捲著一張紙條。）');
      S.toast('撿到了漂流瓶。拿去給等孩子回來的母親');
    } },
  ],
};
// 打倒的中型怪：退到不擋路的地方，之後走過去可以說話
const TAMED = [
  { flag: 'hj.star', kind: 'starfish', at: [262, 600], lie: [247, 588],   // lie：解封後躺在湖邊（整隻放平，動作照樣搖）
    name: '大海星', talk: { C: ['（大海星懶洋洋地趴在坡道旁邊曬太陽。）'], D: ['（大海星躺在湖邊，五隻腳攤得開開的，讓湖水一下一下地拍著。看起來很舒服。）'] } },
];
// 孩子們的寶物（支線 hq3）：殼堡內部的 4 個角落（房間座標）
const TREASURES = [1, 2, 3, 4].map(i => `treasure_${i}`);   // hj_castle_int.json 的 spots
const treasures = S => TREASURES.filter((_, i) => S.has(`hq3.t${i + 1}`)).length;
const roomGlints = [];
const nearTreasure = S => { const P = S.g.player.position, sp = S.g.room.data.spots; return 1 + TREASURES.findIndex((k, i) => !S.has(`hq3.t${i + 1}`) && Math.hypot(P.x - sp[k].at[0], P.z - sp[k].at[1]) < 2.5); };   // 0＝附近沒有
function treasureTick(S, R) {
  TREASURES.forEach((k, i) => {
    const [x, z] = R.data.spots[k].at;
    const want = S.has('hq3.on') && !S.has(`hq3.t${i + 1}`);
    if (want && !roomGlints[i]) roomGlints[i] = glint(S, [x, z], 0xffd23c, R.scene, 0);
    if (!want && roomGlints[i]) { R.scene.remove(roomGlints[i]); roomGlints[i] = null; }
    if (roomGlints[i]) spin(roomGlints[i], i);
  });
}
hengjia.actions.push({ label: '撿起寶物', when: S => S.g.room?.model === 'hj_castle_int' && S.has('hq3.on') && !!nearTreasure(S), async run(S) {
  const i = nearTreasure(S) - 1;
  S.set(`hq3.t${i + 1}`);
  await S.line('', ['（一顆亮晶晶的彈珠。）', '（一隻用貝殼拼的小烏龜。）', '（一張畫：五個小朋友手牽手，旁邊一個好大的媽媽。）', '（一顆形狀很奇怪的月餅……硬硬的。）'][i]);
  S.toast(`找到了孩子們的寶物（${treasures(S)}／4）`);
} });
hengjia.events.push({ id: 'FIELD', once: false, when: S => performance.now() > calmUntil && !!(S.foe = nearMob(S)), run: S => fieldFight(S, S.foe) });
hengjia.book = S => [
  S.has('hq1.on') && { name: '貝貝的包裝紙', isle: '橫甲島', done: S.has('hq1.done'), hint: S.has('hq1.done') ? '已完成' : bubbles(S) >= 10 ? '泡泡湊齊了，拿去給道具店的貝貝' : `打潮灘上的泡泡水母，收集泡泡：${bubbles(S)}／10` },
  S.has('hq2.on') && { name: '出海的孩子', isle: '橫甲島', done: S.has('hq2.done'), hint: S.has('hq2.done') ? '已完成' : S.has('hq2.got') ? '把漂流瓶拿給等孩子回來的母親' : '去海盜灣找漂流瓶' },
  S.has('hq3.on') && { name: '孩子們的寶物', isle: '橫甲島', done: S.has('hq3.done'), hint: S.has('hq3.done') ? '已完成' : treasures(S) >= 4 ? '回廣場告訴孩子們' : `從瀑布後面的洞窟走進殼堡，找寶物：${treasures(S)}／4` },
].filter(Boolean);
