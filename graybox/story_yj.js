// 焰角島（序章）的劇情事件，照 docs/劇情_焰角島_事件與觸發.md（Y01～Y18）。座標是地圖像素（docs/地圖/焰角島.html）。
// 朔用正式模型 models/shuo.glb（杖、星圖手冊是接在手上的道具）。
import { freshStart, revived, introDone, heroKind } from './save.js';
import { playVideo, playClip, pack } from './story.js';
import { sfx } from './sfx.js';
const BEACH = [596, 1024], PLAZA = [450, 935], TRAIN = [250, 898], WAY = [450, 1050];
const DOOR = [450, 500], INSIDE = [450, 452], CHIDOU = [450, 417], ARENA = [450, 430], OUTSIDE = [450, 535], CLIFF = [700, 330];
const TURTLE = [223, 500], STATUE = [644, 401];   // 石像一開始就站在東烽火台的樓梯口（= GUARD）
const BEACONS = [   // 火盆在模型中心，頂上平台高 10.25（yj_beacon.json）；沿著外面的螺旋樓梯爬到頂上才能點火
  { flag: 'yj.b_south', name: '南烽火台', at: [411, 741] },   // 三座排成正三角形（邊長 402）
  { flag: 'yj.b_west', name: '西烽火台', at: [226, 384], guard: 'yj.turtle' },
  { flag: 'yj.b_east', name: '東烽火台', at: [628, 402], guard: 'yj.statue' },
];
const onTop = (S, b) => S.dist(b.at) < 3.4 && S.g.player.position.y > S.g.G(...b.at) + 8;   // 站在頂上平台（火盆四周）
const BRAZIER = [450, 930];   // 廣場正中間的大火盆（焰角島.html 的 blocks 有一塊擋路）；解封那一刻才燒起來
const VILLAGE_FIRES = [[450, 917], [439, 937], [461, 937]];
const FESTIVAL = [422, 922];   // 小焰的祭典火堆：廣場西北角自己一個火坑（支線完成才點；以前火飄在路人身上、底下沒有火坑）   // 大火盆四周排成 △ 的三個小火坑：也是支線完成才點
const GUARD = [644, 401], STATUE_REST = [690, 392];   // 石像擋在東烽火台的樓梯口（樓梯從門口右邊開始往上繞）；打完退到旁邊
const lit = S => BEACONS.filter(b => S.has(b.flag)).length;

let flames = [], fires = {}, flameTex = null;
// 劇情裡讓角色沿著幾個點走過去（地圖像素座標），speed 公尺／秒；高度交給灰盒每格貼地。跳過劇情時一下就到
// 動畫用的計時（走路、小火球）：可以跟對話同時跑。S.wait 會把對話的「點一下繼續」蓋掉，對話就再也點不掉
const nap = (S, ms) => new Promise(r => setTimeout(r, S.skipping ? 0 : ms));
// 劇情裡走直線的角色繞開廣場的水井、大火盆（2026-12-12：村長從不同方向走過來會穿過水井）：[x, y, 半徑]（地圖像素）
const OBSTACLES = [[472, 914, 9], [450, 930, 13]];
// extra：路上站著的人（地圖座標＋半徑）。每個圓外面放一圈點，找不碰到任何圓的最短路（2026-12-20：以前一個一個繞，繞開這個又撞到旁邊那個）
function around(from, to, extra = []) {
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), obs = [...OBSTACLES, ...extra].map(o => [o[0], o[1], Math.min(o[2], D(o, from) - 0.5, D(o, to) - 0.5)]);   // 起點、終點就在圓裡：圓縮小，走得出來
  const clear = (a, b) => obs.every(o => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((o[0] - a[0]) * dx + (o[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return D([a[0] + dx * t, a[1] + dy * t], o) >= o[2]; });
  const todo = [from, to, ...obs.flatMap(o => Array.from({ length: 12 }, (_, i) => [o[0] + Math.cos(i * Math.PI / 6) * (o[2] * 1.04 + 0.3), o[1] + Math.sin(i * Math.PI / 6) * (o[2] * 1.04 + 0.3)])).filter(p => clear(p, p))].map(at => ({ at, d: at === from ? 0 : Infinity }));
  while (todo.length) {
    const n = todo.splice(todo.reduce((b, x, i) => x.d < todo[b].d ? i : b, 0), 1)[0];
    if (n.d === Infinity) break;
    if (n.at === to) { const out = []; for (let k = n; k.from; k = k.from) out.unshift(k.at); return out; }
    for (const m of todo) { const d = n.d + D(n.at, m.at); if (d < m.d && clear(n.at, m.at)) { m.d = d; m.from = n; } }
  }
  return [to];   // 整個被圍住：照直線走
}
console.assert(around([505, 951], [440, 880]).length > 1 && around([400, 960], [380, 980]).length === 1 && around([0, 0], [100, 0], [[50, 1, 5]]).length > 1, 'around');
// 地圖上站著（或走來走去）的居民，當成要繞開的圓（半徑 5 格＝2 公尺，村長很寬）
const people = (S, skip) => S.g.actors.filter(a => a.h !== skip && a.h.visible && !MOBS[a.kind]).map(a => [S.g.mx(a.h.position.x), S.g.my(a.h.position.z), 5]);
// 主角面前 3.2 公尺、朝 to 那一側站得下的位置；那邊有火盆、水井、房子或村民就往兩邊偏一點再找
function inFront(S, me, to, extra) {
  const a0 = Math.atan2(to[1] - me[1], to[0] - me[0]), at = (a, r) => [me[0] + Math.cos(a) * r, me[1] + Math.sin(a) * r];
  for (let k = 0; k <= 10; k++) for (const s of k ? [1, -1] : [1]) {
    const a = a0 + s * k * 0.3;
    if ([4, 8].every(r => { const p = at(a, r); return S.g.ok(S.g.wx(p[0]), S.g.wz(p[1])) && [...OBSTACLES, ...extra].every(([x, y, R]) => Math.hypot(p[0] - x, p[1] - y) > R); })) return at(a, 8);
  }
  return at(a0, 8);
}
async function turnTo(S, a, rate = 1) {   // 原地慢慢轉向主角（rate：每秒幾弧度），一邊轉一邊踏步（2026-12-15：地圖上碰到熔岩龜）
  const p = S.g.player.position, h = a.h;
  a.h.userData.play('walk');
  for (let t = performance.now(), now; ; t = now) { await S.wait(16); now = performance.now();
    const d = ((Math.atan2(p.x - h.position.x, p.z - h.position.z) - h.rotation.y) % 6.283 + 9.425) % 6.283 - 3.1416;
    if (Math.abs(d) < 0.03 || S.skipping) { if (S.skipping) h.rotation.y += d; break; } h.rotation.y += Math.sign(d) * Math.min(Math.abs(d), rate * (now - t) / 1000); }   // 照真的過了多久轉：手機慢、快都一樣
  a.h.userData.play('idle');
}
async function walk(S, a, pts, speed) {   // a.now＝true：走到一半直接到終點（畫面暗掉的時候用）；a.step：每走一格叫一次（鏡頭跟著走）
  const { wx, wz } = S.g, h = a.h.position, movers = S.g.actors.filter(x => x.q && !MOBS[x.kind]);
  for (const x of movers) x.hold = true;   // 跑來跑去的居民（小焰）停下來等：繞路是照出發時大家站的位置算的
  a.h.userData.play('walk');
  for (const [px, py] of pts) {
    const tx = wx(px), tz = wz(py);
    const ry = Math.atan2(tx - h.x, tz - h.z);
    for (let d = Math.hypot(tx - h.x, tz - h.z); d > 0.05 && !S.skipping && !a.now; d = Math.hypot(tx - h.x, tz - h.z)) {
      const dt = await S.frame(), st = Math.min(d, speed * dt), turn = ((ry - a.h.rotation.y) % 6.2832 + 9.4248) % 6.2832 - 3.1416;
      a.h.rotation.y += Math.sign(turn) * Math.min(Math.abs(turn), 6 * dt);   // 轉彎轉過去，不是一下子換方向
      h.x += (tx - h.x) / d * st; h.z += (tz - h.z) / d * st;
      h.y = S.g.deckAt(h.x, h.z, h.y) ?? S.g.G(S.g.mx(h.x), S.g.my(h.z));   // 跟著地面高低走（上坡不會浮在半空）；在橋上、樓梯上照橋面
      a.step?.();
    }
    if (S.skipping || a.now) { a.h.rotation.y = ry; h.x = tx; h.z = tz; h.y = S.g.deckAt(tx, tz, h.y) ?? S.g.G(px, py); }   // 跳過：直接到（2026-12-16：以前一步步走完，跳過像沒反應）
  }
  for (const x of movers) x.hold = false;
  a.h.userData.play('idle');
}
// 打贏的中型怪留在島上（設計文件「打倒的中型怪」）：at 是退到哪裡（沒寫＝原地），之後走過去可以說話；有名字就不會畫成小地圖上的怪物點
const TAMED = [
  { flag: 'yj.turtle', kind: 'turtle', name: '熔岩龜', at: [282, 465], face: [235, 480],   // 從石橋上爬到北岸的空地（路東邊，殼邊離路還有 8 公尺），橋讓出來了
    talk: { B: ['……', '（熔岩龜打了個呵欠，又把頭縮回殼裡。）'], D: ['……呼嚕。', '（殼上的裂縫亮了一下，好像在跟{你/妳}打招呼。）'] } },
  { flag: 'yj.statue', kind: 'statue', name: '烽火石像', at: STATUE_REST, face: [628, 402],   // 退到樓梯口旁邊站著，不擋東烽火台
    talk: { B: ['……', '（石像的眼睛暗暗的，一動也不動。）'], C: ['……', '（石像轉頭看著燒起來的烽火台。）'], D: ['……', '（石像對{你/妳}點了點頭。）'] } },
];
// 一團火：一叢往上竄、越飄越小越紅、最後淡掉的火焰（加亮的面片，永遠面向鏡頭），底下一團光暈，再加幾顆往上飄的火星。
// 每顆粒子照自己的相位循環，不產生新物件；動畫在 each() 的 burn()。
function flameTexture(THREE) {   // 水滴形的火焰：中間白黃、外面橘紅、邊緣透明
  const c = document.createElement('canvas'); c.width = 64; c.height = 96;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 62, 2, 32, 58, 34);
  g.addColorStop(0, '#fffbe0'); g.addColorStop(0.25, '#ffd54a'); g.addColorStop(0.55, '#ff7a1a'); g.addColorStop(1, 'rgba(255,60,0,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(32, 4); x.bezierCurveTo(46, 34, 62, 52, 60, 68); x.arc(32, 68, 28, 0, Math.PI); x.bezierCurveTo(2, 52, 18, 34, 32, 4); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function flame(S, at, y, size = 1) {
  const { THREE, scene, wx, wz, G } = S.g, grp = new THREE.Group();
  flameTex ??= flameTexture(THREE);
  // 火舌用一般混色（白天的背景很亮，加亮會白成一片看不出形狀），光暈、火星才用加亮
  const sprite = (color, opacity, add) => new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color, opacity, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }));
  const parts = [];
  const glow = sprite(0xff8a2a, 0.5, true); glow.scale.set(3.6, 2.8, 1); glow.position.y = 1.4; grp.add(glow);
  for (let k = 0; k < 9; k++) { const p = sprite(0xffffff, 1); p.userData = { ph: k / 9, sp: 1.1 + (k % 3) * 0.25, dx: ((k * 37) % 11 - 5) / 10 }; grp.add(p); parts.push(p); }
  for (let k = 0; k < 6; k++) { const p = sprite(0xffb040, 1, true); p.userData = { ph: k / 6, sp: 0.45 + (k % 2) * 0.15, dx: ((k * 53) % 13 - 6) / 6, spark: true }; grp.add(p); parts.push(p); }
  grp.userData = { parts, glow };
  grp.scale.setScalar(size); grp.position.set(wx(at[0]), G(...at) + y, wz(at[1]));
  scene.add(grp); flames.push(grp);
  return grp;
}
const hot = [new Float32Array([1, 0.9, 0.45]), new Float32Array([0.95, 0.22, 0.04])];   // 剛冒出來偏黃，往上變橘紅
function burn(f, t, i) {
  for (const p of f.userData.parts) {
    const u = p.userData, life = (t * u.sp + u.ph) % 1;
    if (u.spark) {   // 火星：小小一點，往上飄得比火高，左右晃
      p.position.set(u.dx * 0.6 + 0.25 * Math.sin(t * 3 + u.ph * 9), 1.6 + life * 4.2, 0.2 * Math.cos(t * 2 + u.ph * 7));
      p.scale.setScalar(0.18 * (1 - life)); p.material.opacity = 1 - life;
      continue;
    }
    const k = 1 - life;   // 越往上越小
    p.position.set(u.dx * 0.5 * k + 0.12 * Math.sin(t * 7 + u.ph * 13), 0.9 + life * 2.4, 0);   // 從火盆口往上竄
    p.scale.set(1.15 * (0.3 + 0.7 * k), 2.3 * (0.35 + 0.65 * k), 1);
    p.material.opacity = Math.min(1, life * 6) * k;
    p.material.color.setRGB(...hot[0].map((a, j) => a + (hot[1][j] - a) * life));
  }
  const g = f.userData.glow; g.material.opacity = 0.45 + 0.12 * Math.sin(t * 11 + i) + 0.08 * Math.sin(t * 23 + i * 3);
}
function firePits(S) {   // 廣場的三個小火坑：一圈石頭圍著炭，小焰的火種支線完成才點（跟祭典火坑一起）
  const { THREE, scene, wx, wz, G } = S.g;
  const stone = new THREE.MeshToonMaterial({ color: 0x8a5a4a }), coal = new THREE.MeshToonMaterial({ color: 0x2a2420 });
  const rock = new THREE.DodecahedronGeometry(0.22), bed = new THREE.CylinderGeometry(0.42, 0.48, 0.12, 10);
  for (const at of [...VILLAGE_FIRES, FESTIVAL]) {
    const g = new THREE.Group();
    for (let k = 0; k < 8; k++) { const r = new THREE.Mesh(rock, stone), a = k / 8 * Math.PI * 2; r.position.set(Math.cos(a) * 0.55, 0.12, Math.sin(a) * 0.55); r.rotation.set(k, k * 2, 0); g.add(r); }
    const c = new THREE.Mesh(bed, coal); c.position.y = 0.06; g.add(c);
    g.position.set(wx(at[0]), G(...at), wz(at[1])); scene.add(g);
  }
}
let brazier = null;
function bigBrazier(S) {   // 廣場的大火盆：石頭底座、短柱、鐵盆，盆裡一層炭
  const { THREE, scene, wx, wz, G } = S.g;
  const stone = new THREE.MeshToonMaterial({ color: 0x9a6a55 }), iron = new THREE.MeshToonMaterial({ color: 0x3a302c }), coal = new THREE.MeshToonMaterial({ color: 0x1e1a18 });
  const g = new THREE.Group(), add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(1.5, 1.7, 0.45, 10), stone, 0.22);
  add(new THREE.CylinderGeometry(0.55, 0.75, 0.9, 8), stone, 0.9);
  add(new THREE.CylinderGeometry(1.45, 0.8, 0.65, 12, 1, true), iron, 1.6).material.side = THREE.DoubleSide;
  add(new THREE.CylinderGeometry(1.3, 1.3, 0.12, 12), coal, 1.72);
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; const l = add(new THREE.BoxGeometry(0.18, 0.5, 0.18), iron, 1.75); l.position.set(Math.cos(a) * 1.4, 1.95, Math.sin(a) * 1.4); }   // 盆邊三個角
  g.position.set(wx(BRAZIER[0]), G(...BRAZIER), wz(BRAZIER[1])); scene.add(g);
  return g;
}
function lightBrazier(S) { fires.brazier ??= flame(S, BRAZIER, 1.6, 1.4); }
// 描完 △：法杖噴出一顆火球，拖著尾巴劃一道弧線飛進火盆
async function fireball(S, to, toY) {
  const { THREE, scene, wx, wz, G, player, CHAR } = S.g;
  flameTex ??= flameTexture(THREE);
  S.g.hero?.userData.play('cast');
  await S.wait(250);
  if (!S.skipping) sfx('fire_cast');
  const a = player.position.clone().add(new THREE.Vector3(Math.sin(player.rotation.y) * 0.5, CHAR * 0.85, Math.cos(player.rotation.y) * 0.5));
  const b = new THREE.Vector3(wx(to[0]), G(...to) + toY, wz(to[1]));
  const balls = [0, 1, 2, 3, 4, 5].map(k => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: k ? 0xff7a2a : 0xffe08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.scale.setScalar(k ? 1.3 - k * 0.18 : 1.6); scene.add(sp); return sp; });
  const D = a.distanceTo(b), T = Math.min(900, 350 + 80 * D), arc = Math.min(3, 0.5 + D * 0.3);   // 站在火盆旁邊：短短一小段弧線
  const t0 = performance.now(), at = u => a.clone().lerp(b, u).setY(a.y + (b.y - a.y) * u + arc * Math.sin(Math.PI * u));
  for (let u = 0; u < 1 && !S.skipping; u = (performance.now() - t0) / T) { balls.forEach((sp, k) => sp.position.copy(at(Math.max(0, u - k * 0.035)))); await S.wait(16); }
  balls.forEach(sp => scene.remove(sp));
}
// 附身的赤鬥（角鬥場裡、打倒前）：跟戰鬥畫面一樣，身體暗一點透著紅、身上一團紅光、兩隻角上燒著火；打倒後拿掉
function possess(S, cd, on) {
  const { THREE, CHAR } = S.g;
  if (on && !cd.fx) {
    cd.h.traverse(o => { if ((o.isMesh || o.isSkinnedMesh) && o.material?.color && !o.userData.mat0) { o.userData.mat0 = o.material; o.material = o.material.clone(); o.material.color.multiplyScalar(0.16); o.material.emissive?.set(0x3a0503); } });   // 0.16 是線性色彩，看起來大約暗到四成
    const light = new THREE.PointLight(0xff3010, 2.5, 8); light.position.set(0, 3 / CHAR, 0); cd.h.add(light);
    const horns = [-1, 1].map(side => { const f = flame(S, [0, 0], 0, 1); cd.h.add(f); f.position.set(side * 0.31, 1.5, 0.04); f.scale.setScalar(0.5 / (CHAR * 1.4)); return f; });   // 2026-12-13：火從角的弧頂（模型座標 x 0.31、頂 y 1.65）燒起來，以前飄在角上面   // 角的位置照戰鬥畫面（模型座標）；2026-12-13 火大一點，遠遠就看得到
    flameTex ??= flameTexture(THREE);
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xb01808, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    aura.position.set(0, 2.2 / CHAR, -0.6 / CHAR); aura.scale.set(4.5 / (CHAR * 1.4), 6 / (CHAR * 1.4), 1); cd.h.add(aura);   // 身後一團暗紅的火光
    const eyes = [-1, 1].map(side => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xff2a10, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); e.position.set(side * 0.075, 1.32, 0.31); e.scale.setScalar(0.13); cd.h.add(e); return e; });   // 眼睛發紅光（臉的模型 y 1.10～1.37、前緣 z 0.27）
    cd.fx = [light, aura, ...horns, ...eyes];
    // 2026-12-14：眼睛的紅光、角上的火跟著頭動（以前固定在身體上，暈眩、跪下時頭低下去，光還留在半空中）。記下它們在頭骨頭座標裡的位置，每格照頭的位置擺（each）
    const head = cd.h.getObjectByName('head'); cd.h.updateWorldMatrix(true, true);
    cd.follow = head ? { head, list: [...horns, ...eyes].map(o => [o, head.worldToLocal(cd.h.localToWorld(o.position.clone()))]) } : null;
  } else if (!on && cd.fx) {
    cd.h.traverse(o => { if (o.userData.mat0) { o.material.dispose(); o.material = o.userData.mat0; delete o.userData.mat0; } });
    for (const f of cd.fx) { f.removeFromParent(); const i = flames.indexOf(f); if (i >= 0) flames.splice(i, 1); }
    cd.fx = cd.follow = null;
  }
}
// 石像倒在斜坡上（2026-12-14）：身體是硬的，倒下去有 10 公尺長，腳和頭的地面高度差很多，不跟著坡度傾斜的話頭那一邊會懸在半空中
function slope(S, h) {
  const { G, mx, my } = S.g, L = 4.2 * h.scale.x, fx = Math.sin(h.rotation.y), fz = Math.cos(h.rotation.y);
  h.rotation.order = 'YXZ';   // 先轉面向、再前後傾
  return Math.atan2(G(mx(h.position.x), my(h.position.z)) - G(mx(h.position.x + fx * L), my(h.position.z + fz * L)), L);
}
async function tilt(S, h, to, ms) {
  const from = h.rotation.x;
  for (const t0 = performance.now(); !S.skipping;) { const k = Math.min(1, (performance.now() - t0) / ms); h.rotation.x = from + (to - from) * k; if (k >= 1) break; await S.wait(16); }
  h.rotation.x = to;
}
// 烽火石像醒來：眼睛發出紅光（2026-12-14：貼圖上的眼睛本來就是橘色的，字說「眼睛亮了」卻看不出來）。打贏、打輸都關掉
function statueEyes(S, a, on) {
  const { THREE } = S.g;
  if (!a || !!a.eyes === on) return;
  if (!on) { for (const e of a.eyes) e.removeFromParent(); a.eyes = null; return; }
  flameTex ??= flameTexture(THREE);
  const head = a.h.getObjectByName('head') ?? a.h, s = [EYE.get('x'), EYE.get('y'), EYE.get('z'), EYE.get('r')];
  a.eyes = [-1, 1].map(side => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xff3a10, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); e.position.set(side * s[0], s[1], s[2] + 0.1); e.scale.setScalar(s[3]); head.add(e); return e; });   // 2026-12-16：要做深度測試（以前不做，石像背對鏡頭時紅光還是畫在頭的前面，看起來像沒跟著轉），往前移一點才不會被臉擋住一半
  const light = new THREE.PointLight(0xff4010, 3, 10); light.position.set(0, s[1], s[2] + 0.5); head.add(light); a.eyes.push(light);
}
const EYE = new Map([['x', 0.16], ['y', 0.5], ['z', 0.6], ['r', 0.24]]);   // 眼睛在 head 骨頭座標裡的位置和光點大小

async function fizzle(S) {   // 殘缺的火球（Y06）：法杖前面噗地冒出一小團火，晃一晃、往上飄一點就縮小散掉
  if (S.skipping) return;
  const { THREE, scene, player, CHAR } = S.g;
  flameTex ??= flameTexture(THREE);
  S.g.hero?.userData.play('cast');
  const at = player.position.clone().add(new THREE.Vector3(Math.sin(player.rotation.y) * 0.9 * CHAR, CHAR * 0.55, Math.cos(player.rotation.y) * 0.9 * CHAR));
  const mk = (color, add) => new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }));
  const core = mk(0xffffff), glow = mk(0xff8a2a, true); scene.add(core, glow);
  for (const o of [core, glow]) { o.material.depthTest = false; o.renderOrder = 1000; }   // 主角站在木樁前面，火球常常冒在木樁裡：永遠畫在最上面
  sfx('fire_cast');
  const T = 2400, t0 = performance.now();
  for (let u = 0; u < 1 && !S.skipping; u = (performance.now() - t0) / T) {
    const s = u < 0.1 ? u / 0.1 : u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5 * 0.8, fl = 1 + 0.15 * Math.sin(performance.now() / 28);   // 噗地冒出來，燒一下，再縮小
    core.scale.set(0.8 * CHAR * s * fl, 1.1 * CHAR * s * fl, 1); glow.scale.setScalar(2 * CHAR * s);   // 照主角的大小（CHAR）
    core.position.copy(at).setY(at.y + u * 0.8); glow.position.copy(core.position);
    core.material.opacity = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4; glow.material.opacity = 0.8 * core.material.opacity;
    await nap(S, 16);
  }
  scene.remove(core, glow);
}
function farFog(S, on) {   // 從高空看整座島：霧推遠（只改數值，不用重新編譯材質）
  const f = S.g.scene.fog;
  if (!f) return;
  if (on) { S.fog0 = f.isFogExp2 ? f.density : [f.near, f.far]; if (f.isFogExp2) f.density = 0.0006; else { f.near = 400; f.far = 900; } }
  else if (S.fog0 != null) { if (f.isFogExp2) f.density = S.fog0; else [f.near, f.far] = S.fog0; S.fog0 = null; }
}
// 角鬥場大門上的三盞燈：嵌在門上石板 △ 的三個角（石板正面 z≈-26.65、y 8～10，用 raycast 量的），點一座烽火台亮一盞
const LAMPS = [[0, 9.5], [-0.62, 8.68], [0.62, 8.68]], LAMP_Z = -26.5;   // 石牌上刻的 △ 的三個角（build_yj_arena.py：邊長 1.2、中心高 8.1，遊戲裡整個模型高 0.85）
let lamps = null;
function gateLamps(S) {
  const { THREE, scene } = S.g;
  flameTex ??= flameTexture(THREE);
  lamps = LAMPS.map(([x, y]) => {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.2, 12).rotateX(Math.PI / 2), new THREE.MeshToonMaterial({ color: 0x2b2420 }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0x3a3028 }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xff9a30, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.scale.set(1.0, 1.1, 1); glow.position.z = 0.25; glow.visible = false;
    const g = new THREE.Group(); g.add(cup, bulb, glow); bulb.position.z = 0.1;
    g.position.set(x, y, LAMP_Z); scene.add(g);
    return { bulb, glow };
  });
}
function showLamps(S) {   // 亮的：燈泡變亮黃、外面一團光；暗的：黑黑的
  lamps?.forEach((l, k) => { const on = k < lit(S); l.bulb.material.color.set(on ? 0xffe27a : 0x3a3028); l.glow.visible = on; });
}
function lightBeacon(S, b, i) {
  fires[b.flag] ??= flame(S, b.at, 10.25, 1.8);   // 2026-12-15：廣場的三個小火坑不跟著點，要等小焰的火種支線（each 裡看 sq1.done）
}
function triangle(S, grow = false) {   // 三座烽火台之間的火線，在地圖上畫出 △；grow：一條一條燒過去（Y12 的演出，約 3.6 秒），不然直接畫好（讀檔）
  if (fires.tri) return Promise.resolve();
  const { THREE, scene, wx, wz, G } = S.g;
  const pts = BEACONS.map(b => new THREE.Vector3(wx(b.at[0]), G(...b.at) + 11, wz(b.at[1])));
  fires.tri = new THREE.Group();   // 粗的火線（細線從高空看不到）：外層一圈橘光、裡面亮黃
  const edges = [];
  for (let k = 0; k < 3; k++) {
    const p = pts[k], q = pts[(k + 1) % 3], len = p.distanceTo(q), e = { p, q, ms: [] };
    for (const [r, c, o] of [[1.6, 0xff5a1a, 0.55], [0.6, 0xffd27a, 1]]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8, 1, true).translate(0, len / 2, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));   // 圓柱的底在 p，往 q 伸長
      m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()); fires.tri.add(m); e.ms.push(m);
    }
    edges.push(e);
  }
  scene.add(fires.tri);
  if (!grow) return Promise.resolve();
  // 火頭：一團亮光從南烽火台出發，拖著火線依序燒到西、東，再回到南
  const head = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  fires.tri.add(head);
  for (const e of edges) for (const m of e.ms) m.scale.y = 0.001;
  const EDGE = 0.6;   // 一條 0.6 秒，三條 1.8 秒（2026-12-13）
  return new Promise(done => {
    const t0 = performance.now();
    (function tick() {
      const t = (performance.now() - t0) / 1000 / EDGE;
      edges.forEach((e, k) => { const f = Math.min(1, Math.max(0.001, t - k)); for (const m of e.ms) m.scale.y = f; });
      const k = Math.min(2, Math.floor(t)), f = Math.min(1, t - k), e = edges[k];
      head.position.copy(e.p).lerp(e.q, f); head.scale.setScalar(1 + 0.25 * Math.sin(t * 20));
      if (t < 3) return requestAnimationFrame(tick);
      fires.tri.remove(head); head.geometry.dispose(); head.material.dispose(); done();
    })();
  });
}
function dream(S) {   // Y01 的夢：全螢幕插畫（models/art/y01_dream.webp，美術提示詞 23.1），上面再加幾顆往下掉的流星
  if (!document.getElementById('dreamCss')) document.head.append(Object.assign(document.createElement('style'), { id: 'dreamCss', textContent:
    '#dream{position:fixed;inset:0;background:#0d0f3a 50% 30%/cover no-repeat;overflow:hidden;pointer-events:none;animation:dreamIn 1.2s ease-out}'
    + '#dream i{position:absolute;top:-10%;width:3px;height:90px;border-radius:3px;background:linear-gradient(#fff0,#fff6c8);box-shadow:0 0 8px #ffe9a0;transform:rotate(18deg);animation:fall linear infinite}'
    + '@keyframes fall{to{transform:translate(-40vh,125vh) rotate(18deg)}}@keyframes dreamIn{from{opacity:0}}' }));
  const d = document.createElement('div'); d.id = 'dream';
  d.style.backgroundImage = 'url(../models/art/y01_dream.webp)';
  for (let k = 0; k < 3; k++) { const s = document.createElement('i'); s.style.cssText = `left:${10 + Math.random() * 100}%;animation-duration:${4 + Math.random() * 3}s;animation-delay:${-Math.random() * 6}s;opacity:${0.3 + Math.random() * 0.3}`; d.append(s); }   // 只有幾顆、慢、淡（太多像法術招式）
  S.g.dlg.before(d);   // 對話框在它上面
  return d;
}
// 全螢幕播一段影片，不能跳過（2026-12-13；按了劇情的「跳過」也照播）：開頭動畫（models/art/opening.mp4，美術提示詞 23.2；剛選完「新的冒險」才播，取代 Y01 的夢）、解封動畫（23.3、23.4）
const opening = S => playVideo(S, '../models/art/opening.mp4');
const CLIP_Y13 = '../models/art/clip_y13.mp4';   // 走進角鬥場看到赤鬥的卡通短片（美術提示詞 23.7.3）
const CLIP_Y06 = '../models/art/clip_y06.mp4';   // 炎老教 △ 的卡通短片（美術提示詞 23.7；還沒有檔案時不播）
function brighter(S) { if (!S.sunUp) { S.g.sun.intensity *= 1.15; S.sunUp = true; } if (S.g.sky.disc) S.g.sky.disc.material.opacity = 1; }   // 解封後太陽亮一點
async function tossBook(S, shuo) {   // 朔做 toss 動作，0.55 秒手放開（hero_glb.js 的 RELEASE），同一個位置飛出一本手冊，畫一道弧落到主角胸前
  const { THREE, mx, my } = S.g, from = new THREE.Vector3(), to = new THREE.Vector3(), P = S.g.player.position;
  const cx = (P.x + shuo.position.x) / 2, cz = (P.z + shuo.position.z) / 2, dx = shuo.position.x - P.x, dz = shuo.position.z - P.z, n = Math.hypot(dx, dz) || 1;
  const side = [-1, 1].map(k => [mx(cx - k * dz / n * 17), my(cz + k * dx / n * 17)])   // 側面看兩個人：選離村子遠的那一邊（另一邊可能撞進房子）
    .sort((u, v) => Math.hypot(v[0] - PLAZA[0], v[1] - PLAZA[1]) - Math.hypot(u[0] - PLAZA[0], u[1] - PLAZA[1]))[0];
  S.cam(side, 4, [mx(cx), my(cz)], 2.2);
  shuo.userData.play('toss');
  const [book] = await Promise.all([import('../models/prop_glb.js').then(m => m.loadProp('../star_book')), new Promise(r => setTimeout(r, 550))]);
  let hand; shuo.traverse(o => { if (o.name.startsWith('ontoss_')) hand = o; });
  (hand ?? shuo).getWorldPosition(from); if (!hand) from.y += S.g.CHAR;
  book.scale.setScalar(1.6 * S.g.CHAR); S.g.scene.add(book);   // 放大一點，側面遠景才看得出是一本書
  const t0 = performance.now(), T = 800; let caught = false;
  await new Promise(done => (function fly() {
    const k = Math.min(1, (performance.now() - t0) / T);
    if (k > 0.6 && !caught) { caught = true; S.g.hero?.userData.play('alert'); }   // 2026-12-12：主角要有接的動作（嚇一跳、手伸出來）；shortcut: 沒有專門的「接住」動作，之後做主角動作時補
    to.copy(S.g.player.position).y += 0.9 * S.g.CHAR;
    book.position.lerpVectors(from, to, k).y += Math.sin(k * Math.PI) * 1.5;
    book.rotation.set(k * 6, k * 3, 0);
    if (k < 1) requestAnimationFrame(fly); else done();
  })());
  book.rotation.set(0.3, 0, 0); await new Promise(r => setTimeout(r, 900));   // 接住了：書在胸前停一下再收起來
  S.g.scene.remove(book);   // 鏡頭留在側面，等下一句看完再由劇情收回
}
// 朔要躲的大石頭：離他 15～60 公尺內最近的大石頭（焰角島.html 的 terrain.boulders），躲到「主角看過去的另一側」；路上繞開草堆、石頭
function hideSpot(S, h) {
  const { mx, my, ground, player } = S.g, from = [mx(h.position.x), my(h.position.z)], me = [mx(player.position.x), my(player.position.z)];
  const rock = (ground?.boulders ?? []).map(r => ({ at: [mx(r.X), my(r.Z)], rad: r.s * 0.9 / 0.4 })).map(r => ({ ...r, d: Math.hypot(r.at[0] - from[0], r.at[1] - from[1]) }))
    .filter(r => r.d > 37 && r.d < 150).sort((a, b) => a.d - b.d)[0];
  if (!rock) return { path: [[from[0] + 10, from[1] - 40]], cam: [me[0] - 30, me[1] + 20], look: from };   // 沒有大石頭：照舊往山坡上走
  const d = Math.hypot(rock.at[0] - me[0], rock.at[1] - me[1]) || 1, u = [(rock.at[0] - me[0]) / d, (rock.at[1] - me[1]) / d];
  const spot = [rock.at[0] + u[0] * (rock.rad + 5), rock.at[1] + u[1] * (rock.rad + 5)];
  const obs = (ground?.obstacles ?? []).map(o => [mx(o.x), my(o.z), o.r / 0.4 + 2]).filter(([x, y]) => Math.hypot(x - from[0], y - from[1]) + Math.hypot(x - spot[0], y - spot[1]) < Math.hypot(spot[0] - from[0], spot[1] - from[1]) + 40);
  return { path: around(from, spot, obs), cam: [me[0] - u[0] * 30 - u[1] * 12, me[1] - u[1] * 30 + u[0] * 12], look: rock.at };
}
async function fadeAway(S, h, ms = 800) {   // 整個人慢慢變透明（材質複製一份，不動快取裡的）
  const mats = [];
  h.traverse(o => { if (o.material) { o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); for (const m of [].concat(o.material)) { m.transparent = true; mats.push(m); } } });
  for (const t0 = performance.now(); ;) { const k = Math.min(1, (performance.now() - t0) / ms); for (const m of mats) m.opacity = 1 - k; if (k >= 1 || S.skipping) break; await nap(S, 16); }
  h.visible = false;
}
function dimSun(S) { S.g.sun.intensity *= 0.85; if (S.g.sky.disc) S.g.sky.disc.material.opacity = 0.45; }   // 解封前：太陽淡淡的（曦翁失蹤以後一天比一天暗）

export const yanjiao = {
  stages: ['A', 'B', 'C', 'D'],
  stage: S => S.has('yj.sealed') ? 'D' : S.has('yj.gate') ? 'C' : S.has('yj.fire') ? 'B' : 'A',
  talkers: ['yanlao', 'chief', '朔'],   // 有 talk 動作的（說話時播）
  waystone: S => S.has('yj.done'),   // Y18 之後傳送石才能用
  goal(S) {
    if (S.has('yj.done')) return '前往下一座島嶼';
    if (S.has('yj.sealed')) return '到廣場看看大家';   // 解封後在宿屋醒來 → Y17
    if (S.has('yj.boss')) return '解開焰角座的封印';
    if (S.has('yj.gate')) return '進入角鬥場';
    if (S.has('yj.fire')) return `點燃三座烽火台：${lit(S)}／3`;
    if (S.has('yj.heard')) return '去村子西邊的訓練場找炎老';
    if (S.has('yj.village')) return '打聽星術師的消息';
    if (S.has('yj.woke')) return '到村子裡看看';
    return '';
  },
  setup(S) {   // 讀檔後把畫面補回來
    firePits(S); gateLamps(S); showLamps(S); brazier = bigBrazier(S);
    BEACONS.forEach((b, i) => S.has(b.flag) && lightBeacon(S, b, i));
    if (S.has('yj.gate')) triangle(S);
    if (S.has('yj.sealed')) { brighter(S); lightBrazier(S); } else dimSun(S);
  },
  portrait: (S, kind) => kind === 'chidou' && !S.has('yj.boss') ? 'chidou_dark' : kind,   // 打倒前是附身的赤鬥
  each(S, dt) {
    const t = performance.now() / 1000;
    flames.forEach((f, i) => burn(f, t, i));
    lamps?.forEach((l, k) => { l.glow.material.opacity = 0.75 + 0.2 * Math.sin(t * 8 + k * 2); });
    const cd = S.actor('chidou'), big = !S.has('yj.boss');   // 附身的赤鬥大一號（跟戰鬥畫面的 BOSS.size 一樣 2.2 倍），解封後變回原本大小
    if (cd && cd.big !== big) { if (cd.big !== undefined || big) cd.h.scale.multiplyScalar(big ? 2.2 : 1 / 2.2); cd.big = big; possess(S, cd, big); }
    if (cd?.follow) { cd.h.updateWorldMatrix(true, true); for (const [o, at] of cd.follow.list) cd.h.worldToLocal(cd.follow.head.localToWorld(o.position.copy(at))); }
    if (cd && S.has('yj.sealed') && !cd.talking && !S.g.room) {   // 解封後赤鬥在角鬥場裡走來走去：跑一段、停一下（2026-12-14；他沒有走路的動作，用跑的）
      const R = cd.roam ??= { t: 1, to: null }, { wx, wz, G } = S.g, P = cd.h.position;
      if (R.to) {
        const dx = R.to[0] - P.x, dz = R.to[1] - P.z, l = Math.hypot(dx, dz), v = 3.2 * dt, hero = S.g.player.position;
        if (l < v || Math.hypot(P.x + dx / l * v - hero.x, P.z + dz / l * v - hero.z) < 2.2) { R.to = null; R.t = 1.5 + Math.random() * 2.5; cd.h.userData.play('idle'); }   // 到了，或主角擋在前面：停下來
        else { P.x += dx / l * v; P.z += dz / l * v; cd.h.rotation.y = Math.atan2(dx, dz); }
      } else if ((R.t -= dt) <= 0) { const a = Math.random() * 6.283, r = 3 + Math.random() * 6; R.to = [wx(450) + Math.cos(a) * r, wz(426) + Math.sin(a) * r]; cd.h.userData.play('run'); }   // 場地中間半徑 9 公尺內（柱子在外圈）
      const k = wx(1) - wx(0); P.y = G((P.x - wx(0)) / k, (P.z - wz(0)) / k); cd.p.set(P.x, 0, P.z);
    }
    for (const d of TAMED) {   // 打倒的中型怪不消失：退到不擋路的地方，變成可以說話的（模型載完才找得到）
      const a = S.has(d.flag) && S.actor(d.kind);
      if (!a || a.tamed) continue;
      const { wx, wz, G } = S.g;
      a.tamed = true; a.name = d.name; a.talk = d.talk; a.q = null;
      if (d.at) { a.p.set(wx(d.at[0]), 0, wz(d.at[1])); a.h.position.set(a.p.x, G(...d.at), a.p.z); }
      a.h.rotation.y = Math.atan2(wx(d.face[0]) - a.h.position.x, wz(d.face[1]) - a.h.position.z);
      a.h.userData.play('idle');
    }
  },

  events: [
    { id: 'Y01', when: S => !S.has('yj.woke') && !S.has('yj.beach'), async run(S) {
      await S.black(true);
      S.teleport(BEACH, PLAZA);
      if (revived) S.toast('體力耗盡，回到了海邊……');   // 沒有記錄就體力耗盡：直接在海邊醒來
      else if (freshStart && !introDone) await opening(S);   // 剛選完「新的冒險」：播開頭動畫（裡面已經有這個夢），不再重複
      else if (!freshStart) {   // introDone：標題畫面按確定時已經播過開頭動畫
        const d = dream(S);   // 2D 插畫：發光的星圖上一個看不清是誰的人影，遠處幾顆星往下掉
        await S.lines('', '', '……星星一顆一顆往下掉。', '發光的星圖中央，站著一個人影。看不清是誰。');
        d.remove();
      }
      await S.black(false);
      S.set('yj.beach');
      S.toast('用左下的搖桿走路（電腦：WASD）');
    } },
    { id: 'Y02', when: S => S.has('yj.beach') && !S.has('yj.woke') && S.dist(BEACH) > 5, async run(S) {
      const p = S.g.player.position, at = [S.g.mx(p.x) - 20, S.g.my(p.z) - 10];
      S.tune('bgm_story_shuo');
      const shuo = await S.spawn('shuo', at, [S.g.mx(p.x), S.g.my(p.z)], { name: '朔' });   // 對話照小說第一章開頭（docs/小說/試寫_第一章.md）；主角不說話，心裡的反應用旁白
      await S.line('朔', '醒了？');
      await S.line('', '（一個比{你/妳}高一個頭的少年，不知道什麼時候站在那裡，拄著一根比他還高的長杖。）');
      await S.line('朔', '我還以為{你/妳}打算睡到漲潮。');
      await S.line('', '（{你/妳}想問他是誰。話到嘴邊才發現——{你/妳}連自己是誰都想不起來。）');
      await S.line('朔', '……看{你/妳}的臉，大概連自己是誰都答不出來。');
      S.tune('bgm_story_grandpa');
      await S.line('朔', '我是{你/妳}師兄，朔。{你/妳}是曦翁爺爺的徒弟。最小的那一個，也是最會闖禍的那一個。');
      await S.line('', '（曦翁。爺爺。這兩個詞在心裡輕輕響了一聲，像石子掉進很深的井。）');
      await S.line('朔', '三天前的晚上，天上的十二個星座全掉下來了。一個不剩。');
      await S.line('朔', '那天晚上之後，就沒有人見過爺爺了。');
      await S.line('', '（{你/妳}一下子往前跨了一步。要去找爺爺——）');
      await S.line('朔', '{你/妳}看。連自己叫什麼都不知道，已經想好要去哪裡了。');
      await S.line('朔', '……三天了，一點都沒變。');
      tossBook(S, shuo);
      await S.line('', '（他從披風底下掏出一本破舊的冊子，看都不看就丟過來。{你/妳}手忙腳亂地接住。）');
      await S.askName('（扉頁角落有一行又圓又慢的小字，是老人家寫的：「給＿＿＿。別弄丟了。」……上面寫的是什麼名字？）');   // 新的冒險只選男女，名字在這裡取
      await S.line(S.g.stats.name, '{name}……這是我的名字？', `hero_${heroKind()}`);   // 2026-12-13：主角問朔（以前是旁白，「{你/妳}」看不出是誰說的）
      S.cam(); S.tune('bgm_story_shuo');
      await S.line('朔', '不然是我的嗎？');
      await S.line('朔', '{name}，這座島叫焰角島。往上走有個村子，那裡的人會給{你/妳}飯吃。');
      await S.line('朔', '吃飽以後，找個地方住下來。等{你/妳}想起自己是誰。');
      await S.line('', '（……那星座呢？爺爺呢？）');
      delete S.cast['朔']; shuo.rotation.y += Math.PI;   // 轉身背對主角說最後一句（不在 cast 裡，line 就不會把他轉回來）
      await S.line('朔', '……{name}。別去追那些星星。');
      // 2026-12-13：繞開草堆，走到附近的大石頭後面（從主角這邊看過去的另一側），再淡淡地消失；以前直直走上山坡，穿過草堆
      const hide = hideSpot(S, shuo);
      S.cam(hide.cam, 6, hide.look, 1.5);
      const away = walk(S, { h: shuo }, hide.path, 3.2).then(() => fadeAway(S, shuo));
      await Promise.race([away, nap(S, 9000)]);
      away.then(() => S.remove(shuo));
      await S.line('', '（他繞到一塊大石頭後面，就不見了。）');
      S.set('yj.woke');
      S.toast('拿到了星圖手冊（右下「背包」裡的「手冊」）。畫面左上是現在的目標');
    } },
    { id: 'Y03', when: S => S.has('yj.woke') && !S.has('yj.village') && S.dist(PLAZA) < 20, async run(S) {
      S.cam([450, 965], 9, BRAZIER, 1.5);
      await S.line('', '廣場中間的大火盆冷冰冰的。村民圍在旁邊縮著肩膀，誰也不說話。');
      S.cam();
      const p = S.g.player.position, me = [S.g.mx(p.x), S.g.my(p.z)];
      // 村長平常在家裡：這一幕從家門口一邊講第一句一邊走過來，站到主角面前再講下一句，說完慢慢走回家（以前是突然冒出來、說完突然不見）
      // 離村長家超過 16 公尺：鏡頭跟著他走，點掉第一句就畫面暗一下，亮起來已經站在面前；近的就讓他走到面前（2026-12-19 使用者定的）
      const home = [505, 951], d = Math.hypot(home[0] - me[0], home[1] - me[1]) || 1, far = d > 40, u = [(home[0] - me[0]) / d, (home[1] - me[1]) / d];
      const chief = await S.spawn('chief', home, me), a = { h: chief }, folk = people(S, chief);   // 先不給名字：講第一句的時候在走路，不要停下來做說話的動作
      S.g.player.rotation.y = Math.atan2(chief.position.x - p.x, chief.position.z - p.z);   // 主角轉過去看他
      const follow = () => { const x = S.g.mx(chief.position.x), y = S.g.my(chief.position.z); S.cam([x - u[0] * 14 - u[1] * 5, y - u[1] * 14 + u[0] * 5], 3.5, [x, y], 1.6); };
      if (far) { follow(); a.step = follow; } else S.cam([me[0] - u[0] * 16 - u[1] * 8, me[1] - u[1] * 16 + u[0] * 8], 5, [(me[0] + home[0]) / 2, (me[1] + home[1]) / 2], 1.2);   // 近：從主角背後看村長走過來
      const come = walk(S, a, around(home, inFront(S, me, home, folk), [...folk, [...me, 5]]), 2.4);
      await S.line('烈村長', '喔喔，是客人啊！……哈啾！', 'chief');
      if (far) { await S.black(true); a.step = null; a.now = true; await nap(S, 400); }
      await come; S.cam();
      S.cast['烈村長'] = chief;
      const next = S.line('烈村長', '抱歉，這裡現在冷得很。火熄了，大家連吵架的力氣都沒有。', 'chief');   // 先把對話和鏡頭擺好，畫面才亮
      if (far) await S.black(false);
      await next;
      walk(S, { h: chief }, [...around([S.g.mx(chief.position.x), S.g.my(chief.position.z)], home, people(S, chief)), [home[0], home[1] + 6]], 2).then(() => S.remove(chief));   // 不等他：玩家可以先走，村長自己走回家關門
      S.set('yj.village');
    } },
    { id: 'Y04', after: true, talk: ['碎嘴大嬸', '烈村長', '鐵鬚'], needs: S => S.has('yj.village') && !S.has('yj.heard') && !S.has('yj.trial'), async run(S) {
      S.set('yj.heard');
      S.toast('炎老在村子西邊的訓練場');
    } },
    { id: 'Y05', when: S => S.has('yj.village') && !S.has('yj.trial') && S.dist(TRAIN) < 15, async run(S) {
      await S.lines('炎老', 'yanlao', '{你/妳}就是那個——', '好！不用說了！我最討厭等！', '訓練場裡有 5 隻史萊姆，60 秒內給我全部打倒！開始！');
      const slimes = await Promise.all([0, 1, 2, 3, 4].map(i => S.spawn('slime', [TRAIN[0] - 16 + i * 8, TRAIN[1] + (i % 2 ? 6 : -4)], TRAIN)));
      S.cam();
      while (!await S.fight('5 隻史萊姆（60 秒內全部打倒）', 'yanlao', { mob: 'slime', n: 5, time: 60, bg: 'train', trial: 1 })) await S.line('炎老', '太慢了！再來！', 'yanlao');
      slimes.forEach(h => S.remove(h));
      await S.line('炎老', '哈！不錯嘛，{小子/丫頭}！', 'yanlao');
      S.set('yj.trial');
      fetch(CLIP_Y06).catch(() => {});   // 先把 Y06 的短片載進快取
    } },
    { id: 'Y06', noSkip: true, when: S => S.has('yj.trial') && !S.has('yj.fire'), async run(S) {
      await S.line('', '（炎老抓起{你/妳}拿法杖的手，在空中畫了一個大大的 △。）');
      await playClip(S, CLIP_Y06);
      await S.trace('fire', { msg: '照著虛線畫 △（1／3）', guide: true });
      await S.line('炎老', '對！再來！這次自己畫！', 'yanlao');
      await S.trace('fire', { msg: '自己畫 △（2／3）' });
      await S.trace('fire', { msg: '再一次（3／3）' });
      { // 鏡頭在主角的側前方、高一點，主角和法杖前面冒出來的小火球都在畫面裡（從背後拍，火球會被主角的頭擋住）
        const P = S.g.player.position, r = S.g.player.rotation.y, me = [S.g.mx(P.x), S.g.my(P.z)], f = [Math.sin(r), Math.cos(r)];
        S.cam([me[0] + f[1] * 16 + f[0] * 6, me[1] - f[0] * 16 + f[1] * 6], 4, [me[0] + f[0] * 3, me[1] + f[1] * 3], 1.2);
      }
      await S.wait(400);
      const pop = fizzle(S); await S.wait(1000);   // 先讓玩家看到火球冒出來，字再出來
      await S.line('', '（火球噗地冒出來……燒了一下就散掉了。）');
      await pop; S.cam();
      await S.line('炎老', '哼，殘缺的。星座被封著，法術也只能用到這樣。', 'yanlao');
      await S.line('炎老', '我也想把它描回天上！從那天晚上畫到現在，它不認我的手！', 'yanlao');   // 伏筆：設計文件第 9 節「規則補強」1（這個檔案會公開，理由不寫在這裡）
      await S.line('炎老', '……奇怪。{你/妳}畫的線條，好像本來就會一樣。', 'yanlao');
      await S.line('炎老', '島上有三座烽火台，用那個 △ 一座一座點起來！三座都亮了，角鬥場的門就會開！去吧！快去！', 'yanlao');
      S.set('yj.fire');
      S.toast('學會了 △ 火球（殘缺版）');
    } },
    { id: 'Y08', once: false, when: S => S.has('yj.fire') && !S.has('yj.turtle') && S.dist(TURTLE) < 12, async run(S) {
      const a = S.actor('turtle');
      if (a) await turnTo(S, a);   // 慢慢轉過來看主角，再打呵欠
      a?.h.userData.play('attack');
      await S.line('', '熔岩龜打了個大呵欠，殼上的裂縫亮了起來。');
      S.toast('中型怪：比一般的怪硬，注意牠的動作');
      if (await S.fight('熔岩龜', 'turtle', { mob: 'turtle', bg: 'rock' })) {
        a?.h.userData.play('down'); await S.wait(1200);
        S.cam([205, 535], 26, [250, 482], 2);   // 從西南邊高處看熔岩龜慢慢爬過石橋、走到對岸的空地（南岸低處有樹擋著）
        if (a) await walk(S, a, [[238, 476], TAMED[0].at], 5);
        S.cam();
        S.set('yj.turtle');
        S.toast('熔岩龜慢吞吞地爬到對岸的空地，石橋通了');
      } else { await S.black(true); S.teleport([436, 760]); a?.h.userData.play('idle'); S.toast('回到南烽火台，HP 回滿了'); }
    } },
    { id: 'Y10', once: false, when: S => S.has('yj.fire') && !S.has('yj.statue') && S.dist(BEACONS[2].at) < 14, async run(S) {
      const a = S.actor('statue');
      S.cam([668, 450], 9, [640, 395], 4);   // 從南邊看：石像、烽火台的門都在畫面裡
      a?.h.userData.play('wake'); statueEyes(S, a, true);
      await S.line('', '擋在樓梯口的石像，眼睛亮了起來！');
      if (a) { await walk(S, a, [GUARD], 4); const p = S.g.player.position; a.h.rotation.y = Math.atan2(p.x - a.h.position.x, p.z - a.h.position.z); a.h.userData.play('idle'); }
      await S.line('', '石像擋在烽火台的樓梯口，一步也不讓。');
      S.cam();
      if (await S.fight('烽火石像', 'statue', { mob: 'statue', bg: 'rock' })) {
        // 2026-12-14：以前倒地之後下一個畫面就在走路，不連貫。現在：倒下 → 眼睛暗掉 → 撐著地站起來 → 才慢慢走到旁邊
        S.cam([668, 450], 9, [650, 398], 4);
        if (a) { const { wx, wz } = S.g; a.h.rotation.y = Math.atan2(wx(STATUE_REST[0]) - a.h.position.x, wz(STATUE_REST[1]) - a.h.position.z); }   // 朝要退開的方向倒（以前朝主角倒，10 公尺長的身體會壓在主角身上）
        a?.h.userData.play('down'); await S.wait(400);
        if (a) await tilt(S, a.h, slope(S, a.h), 900);   // 倒在斜坡上：順著坡度趴下去
        await S.wait(1000);
        statueEyes(S, a, false);
        await S.line('', '（石像眼睛裡的紅光熄了。過了一會兒，它撐著地，一隻膝蓋跪著，慢慢站了起來。）');
        a?.h.userData.play('rise'); if (a) tilt(S, a.h, 0, 1000); await S.wait(3400);   // rise（build_statue.py）：兩手撐起上身 → 右膝跪地、左手扶膝、右手撐地 → 站起來（wake 是從站姿開始的，接在倒地後面會瞬間彈起來）
        if (a) await walk(S, a, [STATUE_REST], 3);   // 慢慢走到旁邊，把樓梯口讓出來
        a?.h.userData.play('idle');
        S.cam();
        S.set('yj.statue');
        S.toast('石像讓出了樓梯口。東烽火台可以點了');
      } else { await S.black(true); S.teleport([560, 560]); statueEyes(S, a, false); a?.h.userData.play('idle'); S.toast('退回山腳，HP 回滿了'); }
    } },
    { id: 'Y12', when: S => lit(S) === 3 && !S.has('yj.gate'), async run(S) {
      farFog(S, true);
      S.cam([444, 300], 400, [444, 520]);   // 從北邊高空往南看：南烽火台在上面，△ 的尖朝上
      await S.wait(800);
      await triangle(S, true);   // 火線從南烽火台一條一條燒過去（2026-12-13：以前三條線一起亮）
      await S.wait(400);
      await S.line('', '三座烽火台的火柱連成三道火線，在島上畫出一個 △。');
      farFog(S, false);
      S.set('yj.gate'); fetch(CLIP_Y13).catch(() => {});   // 角鬥場大門打開（焰角島.html 的 opensAt）；順便把赤鬥的短片載進快取
      S.cam([450, 560], 14, CHIDOU, 4);
      const c = S.actor('chidou'); c?.h.userData.play('roar');
      await S.wait(1500);
      await S.line('？？？', '……太慢了。', 'chidou');
      c?.h.userData.play('idle');
    } },
    // 2026-12-13：走進大門（離角鬥場中心 21 公尺內）才問；選「再準備一下」就回到大門外，再走進去會再問（以前在門口問，選了之後可以走進去、什麼都沒發生）
    { id: 'Y13', once: false, tense: true, when: S => S.has('yj.gate') && !S.has('yj.boss') && S.dist(ARENA) < 21, async run(S) {
      if (await S.ask('', '裡面有很強的氣息。現在進去嗎？', ['進去', '再準備一下'])) { await S.black(true); S.teleport(OUTSIDE, [450, 600]); await S.black(false); return; }
      const c = S.actor('chidou');
      let won;
      for (let first = true; ; first = false) {   // 輸了：回到大門外，問「再試一次？」，再試就直接進去（不重播開場）
        await S.black(true); S.teleport(INSIDE, CHIDOU); await S.black(false);
        if (first) {
          await playClip(S, CLIP_Y13);
          S.cam([INSIDE[0] + 18, INSIDE[1] + 22], 8, [450, 430], 2);
          await S.lines('赤鬥', 'chidou', '終於來了？太慢了！太慢了！', '我守著這顆星，誰都別想拿走！');
          S.cam();
        }
        c?.h.userData.play('charge');
        if (won = await S.fight('赤鬥', 'chidou', 'chidou')) break;   // 戰鬥畫面（戰鬥介面.html）：閃開衝鋒 → 撞柱暈眩 → 用 △ 打，最後描星封印
        await S.black(true); S.teleport(OUTSIDE, DOOR); c?.h.userData.play('idle'); await S.black(false);
        S.toast('回到角鬥場大門外，HP、MP 回滿了');
        if (await S.ask('', '再試一次？', ['再試一次', '先回去準備'])) return;   // 已經在大門外
      }
      c?.h.userData.play('stun');
      if (won !== 2) await S.line('', '赤鬥跪了下來。角上的火，變成一個發光的 △。');   // 真的打贏的話，戰鬥畫面裡已經描過了
      await S.unsealed(won, 'fire', '最後一擊：畫出焰角座的符號，把星座描回來', 'yj.boss', 'yj.sealed');   // 解封動畫 → 勝利 → 寫冒險筆記
      c?.h.userData.play('down');
      S.set('yj.boss');
      await S.wait(1000);
      // Y15 戰後
      await S.lines('赤鬥', 'chidou', '哈……輸了。我那個陰沉的弟弟，要是知道我輸給小鬼，一定會笑死。');
      await S.line('', '（{你/妳}往前一步：那個人是誰？）');
      S.tune('bgm_story_sad');
      await S.lines('赤鬥', 'chidou', '……那個人說，只要守住星座到最後，就能把我失去的東西還給我。', '那天晚上它掉下來，我只想接住它。……結果是它接住了我。', '……累死了。讓我睡一下。');   // 「接住」：規則補強 3
      // Y16 解封
      S.tune(); await S.black(true);
      S.g.sky.set('night');   // 星座回到夜空（sky.js 的深夜：有星星、月亮）。解封動畫改在最後一擊之後播（2026-12-19）
      S.cam([450, 700], 120, [450, 430], 30);
      await S.black(false);
      lightBrazier(S); if (!S.skipping) sfx('fire_hit');
      await S.line('', '烽火台、廣場的大火盆、宿屋的灶……全島的火一個接一個亮了起來。');
      S.toast('△ 火球升級成完整版！');
      await S.wait(1500);
      S.set('yj.sealed');
      // Y17 隔天早上：在宿屋二樓的客房醒來（冒險筆記在勝利之後就寫過了）
      await S.black(true);
      S.g.sky.set(S.g.clockSky()); S.sunUp = false; brighter(S);   // 隔天早上：白天的藍天（2026-12-14：清晨那組顏色偏橘，看起來像傍晚），太陽亮一點
      await S.g.wakeIn('宿屋', !S.skipping); S.g.busy(true);
      { const st = S.g.stats; st.hp = st.maxHp; st.mp = st.maxMp; S.g.saveStats(); }   // 睡了一晚：HP、MP 回滿（2026-12-13）
      await S.black(false);
      await S.line('', '（隔天早上。窗外吵吵鬧鬧的。）');
    } },
    { id: 'Y17', when: S => S.has('yj.sealed') && !S.has('yj.done') && S.dist(PLAZA) < 24, async run(S) {   // 走出宿屋：廣場上大家在吵架，崖上的朔
      S.cam([450, 965], 9, BRAZIER, 2);
      await S.line('', '大火盆燒得劈啪響。大家圍在旁邊吵架，吵得很有精神。');
      await S.line('', '太陽……好像亮了一點。');
      S.tune('bgm_story_shuo');
      const shuo = await S.spawn('shuo', CLIFF, PLAZA, { name: '朔' });
      { // 朔站在東角峰的岩頂上（地面高度不含岩塊，以前朔整個埋在岩石裡）；鏡頭在他前面 14 格的半空、跟頭差不多高
        const { THREE, wx, wz } = S.g, meshes = [];
        S.g.scene.traverse(o => { if (o.isMesh && o.visible && !shuo.getObjectById(o.id)) meshes.push(o); });   // 只看實心的模型（火星、光暈是 Sprite，不算）
        const top = new THREE.Raycaster(new THREE.Vector3(wx(CLIFF[0]), 300, wz(CLIFF[1])), new THREE.Vector3(0, -1, 0)).intersectObjects(meshes, false)[0]?.point.y ?? S.g.G(...CLIFF);
        shuo.position.y = top;
        const d = Math.hypot(PLAZA[0] - CLIFF[0], PLAZA[1] - CLIFF[1]), from = [CLIFF[0] + (PLAZA[0] - CLIFF[0]) / d * 14, CLIFF[1] + (PLAZA[1] - CLIFF[1]) / d * 14];
        S.cam(from, top + 2.6 - S.g.G(...from), CLIFF, top + 1.9 - S.g.G(...CLIFF));
      }
      await S.line('朔', '{你/妳}真的要繼續下去？');
      S.remove(shuo);
      await S.line('', '一陣風吹過，朔就不見了。');
      S.tune();
      // Y18 星圖手冊：手冊自己翻開，焰角座亮起來，下一頁第一章的三座島一起亮（docs/介面/星圖手冊.html#play=y18）
      S.cam();
      if (!S.skipping) await S.g.openSheet('../docs/介面/星圖手冊.html#play=y18', { noClose: true });
      S.set('yj.done');
      S.toast('傳送石可以帶你去亮起來的島');   // 2026-12-17：橫甲島、天衡島、海羯島都開了
    } },
  ],

  // 靠近時的按鈕：烽火台頂上「查看」火盆（2026-12-13）：還沒學會火球只說一句；學會了再問要不要用火球，選「是」才描星點火
  actions: BEACONS.map((b, i) => ({
    label: '查看',
    when: S => !S.has(b.flag) && onTop(S, b),
    async run(S) {   // 爬到頂上 → 面向火盆描星 → 法杖噴出火球進火盆 → 火燒起來
      await S.line('', '火盆是冷的，沒有動靜。');
      if (!S.has('yj.fire') || (b.guard && !S.has(b.guard))) return;
      if (await S.ask('', '使用火球？', ['是', '否'])) return;
      const p = S.g.player.position, me = [S.g.mx(p.x), S.g.my(p.z)], d = Math.hypot(me[0] - b.at[0], me[1] - b.at[1]) || 1;
      S.g.player.rotation.y = Math.atan2(S.g.wx(b.at[0]) - p.x, S.g.wz(b.at[1]) - p.z);
      const ang = Math.atan2(me[1] - b.at[1], me[0] - b.at[0]) + 0.6;   // 從主角斜後方、離平台外面 12 公尺高一點看：主角、火盆都在畫面裡，主角不擋住火盆
      S.cam([b.at[0] + Math.cos(ang) * 32, b.at[1] + Math.sin(ang) * 32], 16, b.at, 10.5);
      await S.trace('fire', { msg: `對著${b.name}的火盆畫 △` });
      await fireball(S, b.at, 10.8);
      lightBeacon(S, b, i); if (!S.skipping) sfx('fire_hit');
      const west = b.flag === 'yj.b_west';
      if (!west) S.set(b.flag);   // 演出中不檢查事件，三座都亮的 Y12 等這段演完才觸發
      S.cam([b.at[0] + 25, b.at[1] + 30], 18, b.at, 10);
      await S.wait(2000);   // 讓玩家看清楚火燒起來
      if (west) { S.cam([383, 360], 25, [383, 325]); await S.wait(500); S.set(b.flag); await S.wait(3000); }   // 鏡頭到了才放吊橋（放下要 2.5 秒），旗標一設 openGates 就開始放
      S.cam([450, 545], 9, [450, 500], 8.8);   // 角鬥場大門上的 △：這座烽火台的燈亮起來
      await S.wait(700); showLamps(S); await S.wait(600);
      await S.line('', `角鬥場大門上的燈，亮了第 ${lit(S)} 個。`);
    },
  })),

  hints: [
    { when: S => !S.g.room && S.g.ground?.lavaD(S.g.mx(S.g.player.position.x), S.g.my(S.g.player.position.z)) < 14, once: 'yj.lavaSeen', text: '這是熔岩河，又燙又深，不能走進去。要到對岸得走橋。' },   // 第一次走到熔岩河邊說一次（2026-12-13）
    { when: S => !S.has('yj.fire') && S.dist(TURTLE) < 12, text: '熔岩龜睡得好熟……整座橋都被堵住了。' },
    { when: S => !S.has('yj.b_west') && S.dist([383, 325]) < 14, text: '吊橋收在對岸。點亮西烽火台，吊橋就會放下來。' },   // 打贏熔岩龜之後，玩家會以為吊橋也該放下（2026-12-12）
    { when: S => !S.has('yj.fire') && S.dist(STATUE) < 12, text: '石像擋住了樓梯。腳邊刻著字：「火回來的時候，我就醒來。」' },
    ...BEACONS.map(b => ({ when: S => S.has('yj.fire') && !S.has(b.flag) && (!b.guard || S.has(b.guard)) && S.dist(b.at) < 12 && !onTop(S, b), text: '火盆在烽火台頂上。沿著外面的樓梯爬上去。' })),
    { when: S => !S.has('yj.gate') && S.dist(DOOR) < 10, text: S => `門上有三個燈……還暗著 ${3 - lit(S)} 個。` },
  ],
};

// ---------- 支線（docs/劇情_焰角島_事件與觸發.md 第 6 節）----------
// NPC 頭上的符號（系統設計 §13）：金「？」可以接、灰「…」進行中、金「！」完成了可以回報
// 野外的小型怪：訓練場考驗之後碰到就進戰鬥畫面（fieldFight）；支3 限時挑戰時改成按「打倒」直接算
const MOBS = { goblin_red: '赤哥布林', slime: '史萊姆', lizard: '火蜥蜴', beetle: '燼甲蟲', bat: '炭火蝙蝠' };
const MEDAL = [238, 478];   // 老兵的勳章：熔岩河石橋的北端，過了橋就在路邊（熔岩龜擋著的時候過不去）
const seeds = S => [1, 2, 3, 4, 5].filter(i => S.has(`sq1.seed${i}`)).length;
const QUESTS = [
  { id: 'sq1', who: '小焰', avail: S => S.has('yj.fire'), ready: S => seeds(S) >= 5 },   // who：照名字找（同一個模型換色的路人也是 xiaoyan，不能照 kind 找）
  { id: 'sq2', who: '看烽火的老兵', avail: () => true, ready: S => S.has('sq2.got') },
  { id: 'sq3', who: '炎老', avail: S => S.has('yj.sealed'), ready: S => S.has('sq3.won') },
  // 男女各一個專屬支線（系統設計 §10，2026-12-12）：都是小焰，長度和獎勵一樣（問 3 個人、星砂 60＋小回復藥 ×2）
  { id: 'sq4', who: '小焰', avail: S => S.has('yj.fire') && !GIRL(), ready: S => S.has('sq4.tie') },    // 男：衝鋒特訓
  { id: 'sq5', who: '小焰', avail: S => S.has('yj.fire') && GIRL(), ready: S => memo(S) >= 3 },        // 女：小焰幫妳記（小說第一冊「我幫妳記」）
];
const GIRL = () => heroKind() === 'girl', memo = S => [1, 2, 3].filter(i => S.has(`sq5.m${i}`)).length;
const markOf = (S, q) => S.has(`${q.id}.done`) ? '' : !S.has(`${q.id}.on`) && !(q.id === 'sq2' && S.has('sq2.got')) ? (q.avail(S) ? '？' : '') : q.ready(S) ? '！' : '…';   // 2026-12-12 照玩家意見對調：先「？」再「！」
function markSprite(S, text) {
  const { THREE } = S.g, c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); x.font = '900 54px Chocolate Classical Sans,system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 8; x.strokeStyle = '#3a2410'; x.strokeText(text, 32, 34); x.fillStyle = text === '…' ? '#d0d0d0' : '#ffd23c'; x.fillText(text, 32, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, fog: false }));
  sp.scale.setScalar(0.9); sp.renderOrder = 20; return sp;   // 2026-12-12：小小的冒在頭上（以前 2.2 太大）
}
const marks = {};
function showMarks(S) {   // 一個人身上有好幾個支線（小焰）：只冒一個符號，「！」優先，再來「？」、「…」
  for (const who of new Set(QUESTS.map(q => q.who))) {
    const a = S.g.actors.find(x => x.name === who), all = a ? QUESTS.filter(q => q.who === who).map(q => markOf(S, q)) : [];
    if (!a) continue;
    const m = ['！', '？', '…'].find(t => all.includes(t)) ?? '';
    if (marks[who]?.text !== m) { if (marks[who]) S.g.scene.remove(marks[who].sp); marks[who] = m ? { text: m, sp: markSprite(S, m) } : null; if (m) S.g.scene.add(marks[who].sp); }
    marks[who]?.sp.position.copy(a.h.position).setY(a.h.position.y + 3.1 * S.g.CHAR / 2.4 + 0.12 * Math.sin(performance.now() / 300));
  }
}
function give(S, what) {   // 獎勵放進存檔（save.js 的主角狀態；背包頁看得到）
  const st = S.g.stats;
  if (!st) return;
  if (what.item) st.bag[what.item] = Math.min(9, (st.bag[what.item] ?? 0) + what.n);
  if (what.take) delete st.bag[what.take];   // 交出去的劇情道具
  if (what.gear) st.gear.push(what.gear);
  if (what.money) st.money = (st.money ?? 0) + what.money;
  S.g.saveStats();
}
let medal = null, festival = null;
function medalGlint(S) {   // 橋頭的勳章：地上一顆會轉的金色徽章，上面一閃一閃的光；撿走就沒了
  const want = !S.has('sq2.got') && !S.has('sq2.done');
  if (want && !medal) {
    const { THREE, scene, wx, wz, G } = S.g;
    flameTex ??= flameTexture(THREE);
    medal = new THREE.Group();
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23c, fog: false })); coin.position.y = 0.6;
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xfff2a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); glint.position.y = 0.7;
    medal.add(coin, glint); medal.userData = { coin, glint };
    medal.position.set(wx(MEDAL[0]), G(...MEDAL), wz(MEDAL[1])); scene.add(medal);
  } else if (!want && medal) { S.g.scene.remove(medal); medal = null; }
  if (medal) {
    const { coin, glint } = medal.userData, t = performance.now();
    coin.rotation.y += 0.05; glint.scale.setScalar(0.6 + 1.6 * Math.max(0, Math.sin(t / 260)));
  }
}
// 打倒的怪：藏起來，15 秒後回來（小地圖的點也藏）
function knock(S, a, ms = 15000, far = false) { a.h.visible = false; a.back = performance.now() + ms; a.far = far; if (a.dot) a.dot.style.display = 'none'; }   // far：主角離開 80 公尺以上才回來
function revive(S) {
  const P = S.g.player.position;
  for (const a of S.g.actors) if (a.back && performance.now() > a.back && (!a.far || Math.hypot(a.h.position.x - P.x, a.h.position.z - P.z) > 80)) { a.back = 0; a.h.visible = true; if (a.dot) a.dot.style.display = ''; }
  for (const a of challenge.pack) if (a.back && performance.now() > a.back) { a.back = 0; const at = packSpot(S); a.h.position.set(S.g.wx(at[0]), S.g.G(...at), S.g.wz(at[1])); a.h.visible = true; }
}
const challenge = { t0: 0, n: 0, pack: [] };   // 支3：6 分鐘內打倒 20 隻（2026-12-14：12 分鐘太久；玩家試過 6 分鐘 20 隻綽綽有餘），每隻都進戰鬥畫面打（2026-12-13：以前按「打倒」就算，3 分鐘）；不存檔，重新整理就要重來
const CH_TIME = 360, CH_N = 20;
const nearMob = (S, kinds, r = 7) => S.g.room ? null : [...S.g.actors, ...challenge.pack].find(a => MOBS[a.kind] && !a.name && a.h.visible && (!kinds || kinds.includes(a.kind))
  && Math.hypot(a.h.position.x - S.g.player.position.x, a.h.position.z - S.g.player.position.z) < r);
// 野外的怪（2026-12-12）：訓練場考驗之後，碰到就進戰鬥畫面（不能跳過）。贏了牠 5 分鐘後、主角走開 80 公尺以上才回來（系統設計 §5）；輸了被扶回村子
// shortcut: 重生只做「打倒 5 分鐘＋離開 80 公尺」；宿屋住一晚、每小時整點補滿還沒做
const FIELD_BG = { beetle: 'ash', lizard: 'rock', bat: 'rock' };
let calmUntil = 0;
async function fieldFight(S, a) {
  const P = pack(a.kind, Object.keys(MOBS));   // 隨機 1～3 隻，可以混這座島別種小怪
  const won = await S.fight(MOBS[a.kind], a.kind, { ...P.q, bg: FIELD_BG[a.kind] ?? 'grass' }, { noSkip: true });
  calmUntil = performance.now() + 4000;   // 打完先讓主角走開，旁邊的怪不會馬上又撞上來
  if (!won) { knock(S, a); await S.black(true); S.teleport(PLAZA); await S.black(false); S.toast('你倒下了……被村民扶回村子。HP、MP 回滿了'); return; }
  if (challenge.t0 && left()) {   // 支3：算打倒幾隻（史萊姆、蝙蝠一次 2 隻）；炎老放出來的怪 3 秒後在別的地方冒出來
    challenge.n += P.n; knock(S, a, challenge.pack.includes(a) ? 3000 : 300000, !challenge.pack.includes(a));
    if (challenge.n >= CH_N) { challenge.t0 = 0; endPack(S); S.set('sq3.won'); S.toast(`${CH_N} 隻！回去跟炎老說吧`); }
    else S.toast(`炎老的再挑戰：${challenge.n}／${CH_N}`);
    S.goal(); return;
  }
  const quest = a.kind === 'beetle' && S.has('sq1.on') && !S.has('sq1.done') && seeds(S) < 5;
  knock(S, a, quest ? 20000 : 300000, !quest);   // 支1 要的燼甲蟲 20 秒就回來（炭木林只有 6 隻，照 5 分鐘＋走開 80 公尺要繞好幾圈才湊得到火種）
  if (quest) {   // 支1：燼甲蟲 70% 掉火種，最多連續兩隻沒掉
    if ((S.missed || 0) >= 2 || Math.random() < 0.7) { S.missed = 0; const n = seeds(S) + 1; S.set(`sq1.seed${n}`); give(S, { item: 'ember', n: 1 }); S.toast(`拿到了火種（${n}／5）`); }
    else { S.missed = (S.missed || 0) + 1; S.toast('燼甲蟲背上的火熄掉了……沒拿到火種'); }
  }
}
// 支3 開始時，炎老把怪放到訓練場外面的野地（島上原本的怪太少、太散）：一直保持 6 隻，打倒一隻 3 秒後在別的地方冒出來
// 2026-12-14：一定離主角 25 公尺以上（以前會冒在主角旁邊，跟炎老說完話馬上就進戰鬥），要自己走去找
function packSpot(S) {
  const P = S.g.player.position, px = S.g.mx(P.x), py = S.g.my(P.z);
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * Math.PI * 2, r = 50 + Math.random() * 60, at = [TRAIN[0] + 15 + Math.cos(a) * r, TRAIN[1] - 10 + Math.sin(a) * r * 0.8];
    if (Math.hypot(at[0] - px, at[1] - py) > 62 && S.g.ok(S.g.wx(at[0]), S.g.wz(at[1]))) return at;
  }
  return [TRAIN[0] + 40, TRAIN[1]];
}
async function releasePack(S) {
  for (let k = 0; k < 6; k++) { const kind = k % 2 ? 'goblin_red' : 'slime', h = await S.spawn(kind, packSpot(S), TRAIN); challenge.pack.push({ kind, h }); }
}
function endPack(S) { challenge.pack.forEach(a => S.remove(a.h)); challenge.pack = []; }
const left = () => Math.max(0, CH_TIME - (performance.now() - challenge.t0) / 1000);

yanjiao.events.push(
  { id: 'SQ1a', talk: ['小焰'], needs: S => S.has('yj.fire') && !S.has('sq1.on'), async run(S) {
    // 解封後才接（2026-12-13）：村子的火都回來了，改成「祭典的火坑要用燼甲蟲的火種點才算數」，任務才有意義
    if (S.has('yj.sealed')) await S.lines('小焰', 'xiaoyan', '{哥哥/姊姊}！火都回來了！我想辦一個慶祝的祭典！', '可是廣場角落那個祭典的火坑，一定要用燼甲蟲背上的火種點才算數喔，這是傳統！', '炭木林的燼甲蟲背上會帶著火種！要 5 個！');
    else await S.lines('小焰', 'xiaoyan', '{哥哥/姊姊}會用火對不對！那……可以幫我找火種嗎？', '我想辦一個小小的祭典！可是村子裡的火都熄了……', '炭木林的燼甲蟲背上會帶著火種喔！要 5 個！');
    S.set('sq1.on'); S.toast('支線「祭典的火種」：到炭木林打燼甲蟲，拿 5 個火種');
  } },
  { id: 'SQ1b', talk: ['小焰'], needs: S => S.has('sq1.on') && seeds(S) >= 5 && !S.has('sq1.done'), async run(S) {
    await S.lines('小焰', 'xiaoyan', '哇！{哥哥/姊姊}拿到火種了！', ...S.has('yj.sealed') ? ['大家的火是回來了，可是祭典的火坑還是冷的。', '一定要用火種點才算數！看我的……'] : ['看我的……']);   // 解封後才交：說明祭典的火坑跟大家的火不一樣
    S.set('sq1.done');   // each() 看到旗標就把祭典火堆點起來；鏡頭轉過去看
    S.cam([FESTIVAL[0] + 12, FESTIVAL[1] + 16], 4, FESTIVAL, 0.8); await S.wait(900);
    await S.line('小焰', '祭典的火！……點起來了！', 'xiaoyan');
    S.cam();
    await S.line('小焰', '這個給{你/妳}！我存的回復藥，打仗的時候喝！', 'xiaoyan');
    give(S, { item: 'hp_s', n: 3, take: 'ember' }); S.toast('拿到了小回復藥 ×3');
  } },
  { id: 'SQ2a', talk: ['看烽火的老兵'], needs: S => !S.has('sq2.on') && !S.has('sq2.got'), async run(S) {   // 先撿到勳章再來說話的，直接跳到 SQ2b
    await S.lines('看烽火的老兵', 'veteran', '年輕人，拜託{你/妳}一件事。', '我年輕時拿到的勳章，掉在熔岩河石橋的另一頭了。', S.has('yj.turtle') ? '熔岩龜讓開了……可是我這把老骨頭，走不到那麼遠。' : '可是那隻熔岩龜一直趴在橋上，我過不去。');
    S.set('sq2.on'); S.toast('支線「老兵的勳章」：熔岩河石橋的北端，路邊有東西在閃');
  } },
  { id: 'SQ2b', talk: ['看烽火的老兵'], needs: S => S.has('sq2.got') && !S.has('sq2.done'), async run(S) {
    await S.lines('看烽火的老兵', 'veteran', '{你/妳}找到我的勳章了！？太好了！', '不過我已經老了……守烽火台用不到了，{你/妳}帶著它吧，它會保護{你/妳}的。');
    give(S, { gear: 'a3', take: 'medal' }); S.set('sq2.on'); S.set('sq2.done'); S.toast('拿到了飾品「老兵勳章」');   // 2026-12-13：不說去哪裡換，玩家自己會去背包看
  } },
  // 男主角專屬「小焰的衝鋒特訓」：小焰 → 炎老 → 鐵鬚 → 小焰
  { id: 'SQ4a', talk: ['小焰'], needs: S => QUESTS.find(q => q.id === 'sq4').avail(S) && !S.has('sq4.on'), async run(S) {
    await S.lines('小焰', 'xiaoyan', '哥哥！你在訓練場打贏史萊姆了對不對！我都看到了！', '教我衝鋒！……我每次衝，都會撞到牆。', '你幫我去問炎老將軍，衝鋒的祕訣是什麼！');
    S.set('sq4.on'); S.toast('支線「小焰的衝鋒特訓」：到訓練場問炎老，衝鋒的祕訣是什麼');
  } },
  { id: 'SQ4b', talk: ['炎老'], needs: S => S.has('sq4.on') && !S.has('sq4.yan'), async run(S) {
    await S.lines('炎老', 'yanlao', '衝鋒的祕訣？簡單！衝！', '……然後不要撞到東西。這個我不太會。', '去問鐵鬚！他以前在我底下，衝鋒從來沒撞過牆！');
    S.set('sq4.yan'); S.toast('到鐵鬚工坊問鐵鬚');
  } },
  { id: 'SQ4c', talk: ['鐵鬚'], needs: S => S.has('sq4.yan') && !S.has('sq4.tie'), async run(S) {
    await S.lines('鐵鬚', 'tiexu', '……衝鋒的祕訣？', '看前面。', '……就這樣。');
    S.set('sq4.tie');
  } },
  { id: 'SQ4d', talk: ['小焰'], needs: S => S.has('sq4.tie') && !S.has('sq4.done'), async run(S) {
    await S.lines('小焰', 'xiaoyan', '看……前面？', '我知道了！看我的——');
    await S.line('', '（小焰盯著前面衝了出去，漂亮地繞過了牆——然後撞上水井。）');
    await S.lines('小焰', 'xiaoyan', '……有進步！對不對，哥哥！', '這個給你！我存的零用錢，還有回復藥！');
    give(S, { item: 'hp_s', n: 2, money: 60 }); S.set('sq4.done'); S.toast('拿到了星砂 60、小回復藥 ×2');
  } },
  // 女主角專屬「小焰幫妳記」：小焰 → 烈村長、鐵鬚、曬太陽的老爺爺（順序隨便）→ 小焰
  { id: 'SQ5a', talk: ['小焰'], needs: S => QUESTS.find(q => q.id === 'sq5').avail(S) && !S.has('sq5.on'), async run(S) {
    await S.lines('小焰', 'xiaoyan', '姊姊，妳什麼都不記得對不對？', '那我幫妳記！我記性超好的，上個月每天晚餐吃什麼我都記得！', '可是曦翁大人的事，我只記得他鬍子很長……', '妳去問大人們記得什麼，回來告訴我，我全部幫妳背起來！');
    S.set('sq5.on'); S.toast('支線「小焰幫妳記」：問烈村長、鐵鬚、曬太陽的老爺爺，他們記得曦翁的什麼');
  } },
  ...[['烈村長', 'chief', ['曦翁大人？每年火祭都會來，喝到一半就開始講星座的故事。', '一講就講到天亮，誰都停不下來。哈哈！']],
    ['鐵鬚', 'tiexu', ['……曦翁大人？', '……他來店裡修過杖。修好了也不走，坐在爐子邊喝湯。', '吃得很慢。一碗湯可以喝一整個下午，邊喝邊看天上。']],
    ['曬太陽的老爺爺', 'oldman', ['曦翁大人啊……', '他說，太陽不是越來越暗，是我們越來越少抬頭看。']]].map(([who, kind, ts], i) => (
    { id: `SQ5m${i + 1}`, tune: 'bgm_story_grandpa', talk: [who], needs: S => S.has('sq5.on') && !S.has(`sq5.m${i + 1}`), async run(S) {
      await S.lines(who, kind, ...ts);
      S.set(`sq5.m${i + 1}`); S.toast(`問到了（${memo(S)}／3）`);   // 2026-12-13：問完也不提示回去找小焰，玩家自己知道
    } })),
  { id: 'SQ5e', talk: ['小焰'], needs: S => memo(S) >= 3 && !S.has('sq5.done'), async run(S) {
    await S.lines('小焰', 'xiaoyan', '愛講星座、喝湯很慢、叫大家抬頭看……', '好！我全部記住了！以後妳忘記什麼，就來問我！');
    await S.line('', '（小焰把頭上的鍋子拿下來，裡面藏著一個小布袋。）');
    await S.line('小焰', '這個給妳！是我的寶藏！', 'xiaoyan');
    give(S, { item: 'hp_s', n: 2, money: 60 }); S.set('sq5.done'); S.toast('拿到了星砂 60、小回復藥 ×2');
  } },
  { id: 'SQ3a', once: false, talk: ['炎老'], needs: S => S.has('yj.sealed') && !S.has('sq3.won') && !challenge.t0, async run(S) {
    const first = !S.has('sq3.on');
    if (first) await S.lines('炎老', 'yanlao', '{你/妳}！解封了焰角座的{你/妳}！', '再打一場！我把怪放到訓練場外面的野地，6 分鐘內打倒 20 隻！自己去找！');
    if (await S.ask('炎老', '準備好了？', ['開始', '下次再說'], 'yanlao')) return;
    S.set('sq3.on'); challenge.n = 0; await releasePack(S); challenge.t0 = performance.now();
    calmUntil = performance.now() + 3000; S.toast('開始！怪在訓練場外面的野地，去找出來打倒！');
  } },
  { id: 'SQ3b', talk: ['炎老'], needs: S => S.has('sq3.won') && !S.has('sq3.done'), async run(S) {
    await S.lines('炎老', 'yanlao', '哈！快！夠快！', '這支杖給{你/妳}！我年輕時用的，火出得比誰都快！');
    give(S, { gear: 'w3' }); S.set('sq3.done'); S.toast('拿到了「急火杖」');
  } },
  // 任務進行中跟小焰說話：說這個任務的事，不說平常那幾句（2026-12-13）。放在最後：先接新任務、先交差
  { id: 'SQ5w', once: false, talk: ['小焰'], needs: S => S.has('sq5.on') && memo(S) < 3, run: S => {
    const got = ['愛講星座的故事', '喝湯很慢', '叫大家抬頭看'].filter((_, i) => S.has(`sq5.m${i + 1}`));
    return got.length
      ? S.lines('小焰', 'xiaoyan', `我先背起來：曦翁大人${got.join('、')}……`, `還差 ${3 - got.length} 個！烈村長、鐵鬚大叔、曬太陽的爺爺，妳問了誰了？`)
      : S.lines('小焰', 'xiaoyan', '姊姊，問到了嗎？曦翁大人的事！', '我現在只記得他鬍子很長……這個不算啦。', '烈村長、鐵鬚大叔、曬太陽的爺爺，他們一定記得！');
  } },
  { id: 'SQ4w', once: false, talk: ['小焰'], needs: S => S.has('sq4.on') && !S.has('sq4.tie'), run: S => S.has('sq4.yan')
    ? S.lines('小焰', 'xiaoyan', '炎老將軍叫你去問鐵鬚大叔？', '鐵鬚大叔好可怕……哥哥你去問！我在這裡練習！')
    : S.lines('小焰', 'xiaoyan', '哥哥，問到了嗎？衝鋒的祕訣！', '炎老將軍在西邊的訓練場！我在這裡先練習……碰！……又撞到了。') },
  { id: 'SQ1w', once: false, talk: ['小焰'], needs: S => S.has('sq1.on') && seeds(S) < 5, run: S => S.lines('小焰', 'xiaoyan', `火種現在 ${seeds(S)} 個，還要 ${5 - seeds(S)} 個！`, '炭木林的燼甲蟲背上會帶著火種喔！') },
);
yanjiao.actions.push(
  { label: '撿起勳章', when: S => !S.has('sq2.got') && S.has('yj.turtle') && S.dist(MEDAL) < 5, async run(S) {
    S.set('sq2.got'); give(S, { item: 'medal', n: 1 }); await S.line('', '（路邊的石縫裡卡著一枚舊勳章，上面刻著一個 △。）');
    S.toast(S.has('sq2.on') ? '撿到了老兵的勳章。拿去給他吧' : '撿到了一枚舊勳章。好像是看烽火的老兵掉的');
  } },
);
yanjiao.events.push({ id: 'FIELD', once: false, when: S => S.has('yj.trial') && performance.now() > calmUntil && !!(S.foe = nearMob(S, null, 6)), run: S => fieldFight(S, S.foe) });   // 6 公尺就開打（2026-12-13 從 3.2 放遠，以前要貼到怪身上）
yanjiao.book = S => [   // 星圖手冊「任務」頁：接過的支線、現在該做什麼
  S.has('sq1.on') && { name: '祭典的火種', isle: '焰角島', done: S.has('sq1.done'), hint: S.has('sq1.done') ? '已完成' : seeds(S) < 5 ? `到炭木林打燼甲蟲，拿火種：${seeds(S)}／5` : '火種湊齊了，拿去給廣場的小焰' },
  (S.has('sq2.on') || S.has('sq2.got')) && { name: '老兵的勳章', isle: '焰角島', done: S.has('sq2.done'), hint: S.has('sq2.done') ? '已完成' : S.has('sq2.got') ? '把勳章拿給南烽火台的老兵' : S.has('yj.turtle') ? '熔岩河石橋的北端，過了橋路邊有東西在閃' : '熔岩河石橋的北端。熔岩龜趴在橋上，要先讓牠讓開' },
  S.has('sq4.on') && { name: '小焰的衝鋒特訓', isle: '焰角島', done: S.has('sq4.done'), hint: S.has('sq4.done') ? '已完成' : S.has('sq4.tie') ? '回廣場告訴小焰' : S.has('sq4.yan') ? '到鐵鬚工坊問鐵鬚' : '到訓練場問炎老，衝鋒的祕訣是什麼' },
  S.has('sq5.on') && { name: '小焰幫妳記', isle: '焰角島', done: S.has('sq5.done'), hint: S.has('sq5.done') ? '已完成' : memo(S) >= 3 ? '回廣場告訴小焰' : `問烈村長、鐵鬚、曬太陽的老爺爺記得曦翁的什麼：${memo(S)}／3` },
  S.has('sq3.on') && { name: '炎老的再挑戰', isle: '焰角島', done: S.has('sq3.done'), hint: S.has('sq3.done') ? '已完成' : S.has('sq3.won') ? '回訓練場跟炎老說' : '跟訓練場的炎老說話，6 分鐘內打倒 20 隻怪' },
].filter(Boolean);
const baseGoal = yanjiao.goal, baseEach = yanjiao.each;
yanjiao.goal = S => challenge.t0 ? `炎老的再挑戰：${challenge.n}／${CH_N}・剩 ${Math.floor(left() / 60)}:${String(Math.floor(left() % 60)).padStart(2, '0')}` : baseGoal(S);
// 炎老的考驗之前還不會戰鬥：怪物不理主角，一靠近就退開（2026-12-13：以前站在怪旁邊不會開打，看起來像壞掉），第一次說一聲
function shy(S, dt) {
  const P = S.g.player.position;
  for (const a of S.g.actors) {
    if (!MOBS[a.kind] || a.name || !a.h.visible || !a.q) continue;
    const dx = a.h.position.x - P.x, dz = a.h.position.z - P.z, d = Math.hypot(dx, dz);
    if (d > 7 || d < 0.01) continue;
    const k = Math.min(1, dt * 4) * (7 - d) / d, ox = dx * k, oz = dz * k;
    if (a.sneak) { if (a.st !== 'flee' && S.g.ok(a.h.position.x + dx / d * 8, a.h.position.z + dz / d * 8)) { a.st = 'flee'; a.stT = 1.5; a.hidden = false; a.goal = a.h.position.clone().addScaledVector(new S.g.THREE.Vector3(dx / d, 0, dz / d), 8); a.anim = 'run'; a.h.userData.play('run'); } }   // 哥布林：跑開
    else if (S.g.ok(a.p.x + ox, a.p.z + oz) && S.g.ok(a.q.x + ox, a.q.z + oz)) { a.p.x += ox; a.p.z += oz; a.q.x += ox; a.q.z += oz; }   // 巡邏的兩端一起挪開
    if (!S.shyTold) { S.shyTold = true; S.toast(S.has('yj.heard') ? '怪物一看到{你/妳}就退開了。先去訓練場找炎老學戰鬥吧' : '怪物一看到{你/妳}就退開了。手上只有一根法杖，還不會戰鬥……'); }
  }
}
yanjiao.each = (S, dt) => {
  baseEach(S, dt);
  if (!S.has('yj.trial') && !S.g.room) shy(S, dt);
  showMarks(S); medalGlint(S); revive(S);
  if (S.has('sq1.done') && !festival) festival = [FESTIVAL, ...VILLAGE_FIRES].map(at => flame(S, at, 0.2, 0.6));   // 祭典火坑和大火盆四周的三個小火坑一起點（2026-12-15：以前三個小火坑跟著烽火台點、解封就全亮）
  if (challenge.t0) {
    if ((S.tick = (S.tick ?? 0) + dt) > 0.5) { S.tick = 0; S.goal(); }
    if (!left()) { challenge.t0 = 0; endPack(S); S.toast(`時間到！${challenge.n}／${CH_N}。再跟炎老說話可以重來`); S.goal(); }
  }
};
