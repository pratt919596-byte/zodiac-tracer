// 主角的正式 Q 版模型（Blender 做的 GLB，原始檔 models/src/build_hero.py）。
// 載入後換成卡通著色（3 階明暗）＋黑色描邊（反轉外殼，跟著骨架動），用法跟 hero.js 的示意模型一樣：
//   const hero = await loadHero('girl'); scene.add(hero);
//   hero.userData.play('cast'); 每格 hero.userData.update(dt, moving);
// 主角以外的角色（models/<kind>.glb，例如 slime、chidou、yanlao、goblin_red）也用這個載入：loadHero('slime')；沒有的動作 play() 不會動
import * as THREE from '../lib/three.module.js';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

export const ramp = new THREE.DataTexture(new Uint8Array([90, 175, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;

// 描邊：蒙皮之後沿法線往外推一點、只畫背面
export const outlineMat = new THREE.ShaderMaterial({
  uniforms: { thickness: { value: 0.009 }, color: { value: new THREE.Color(0x1a1410) } },
  vertexShader: `uniform float thickness;
    #include <common>
    #include <skinning_pars_vertex>
    void main() {
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      transformed += normalize(objectNormal) * thickness;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    }`,
  fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }',
  side: THREE.BackSide,
});
outlineMat.visible = false;   // 2026-12-09 使用者覺得不描邊比較好看：描邊網格照樣建，材質先關掉（建築的 propOutline 是 clone，一起關）；預覽頁的「描邊」按鈕可以打開比較


const ONCE = { dodge: 1, cast: 1, attack: 1, hurt: 1, alert: 1, roar: 1, nod: 1, wake: 1, rise: 1, claw: 1, slam: 1, guilty: 1, innocent: 1, bow: 1 };   // 做完回到待機或跑（赤鬥的 charge、stun 會一直循環，由遊戲決定什麼時候換）
const HOLD = { win: 1, down: 1, hide: 1, aim: 1, jet: 1, puff: 1 };                          // 做完停在最後一格；down_hold 會一直循環
Object.assign(ONCE, { dart: 1, ring: 1, bump: 1, flap: 1, spin: 1 });   // 天衡島怪物的招式：羽毛精射羽毛、風鈴妖搖鈴、雲綿羊彈開、雙頭鷹拍翅膀、旋風精靈轉圈
Object.assign(ONCE, { throw: 1, dig: 1, ram: 1, rush: 1, tail: 1 });   // 海羯島怪物的招式：石頭人仔丟石頭、礦坑鼴鼠鑽土、鐵頭山羊衝撞、礦車魔像沿軌道衝、晶石巨蜥甩尾巴
Object.assign(ONCE, { lift: 1 }); Object.assign(HOLD, { put: 1 });   // 岩伯搬石塊：lift 扛回肩上後回到待機；put 放在地上後停住（遊戲接著 play('idle_free')）
Object.assign(ONCE, { toss: 1 });   // 朔把星圖手冊丟給主角（序章）
Object.assign(ONCE, { offer: 1, sigh: 1, eat: 1, bite: 1, spit: 1, moo: 1, lunge: 1, wheel: 1, rally: 1, howl: 1 }); Object.assign(HOLD, { sit: 1 });   // 第二章居民、魔王、怪物：遞東西、嘆氣、吃、咬蘋果、田鼠噴麥粒、小牛叫、火鬃狼撲咬、日輪蜥火輪、喝采花加油、狼王長嚎；附身蹄金 sit 坐下停住（遊戲接著 play('snack')）
Object.assign(ONCE, { gulp: 1, block: 1, bugle: 1, tumble: 1, flat: 1, spout: 1, clang: 1, drip: 1, grab: 1, zap: 1, dizzy: 1, stuck: 1, flash: 1 });   // 地城專門怪：麻袋一口吞、餐蓋硬擋、號角兵吹號叫怪、地毯捲和齒輪往前滾、地毯攤平、獎盃噴彩帶和變硬、燭台滴毒、鎖咬住、燈泡放電、齒輪撞牆暈倒、鎬頭仔卡地上、燈帽強光（cheer、roll、blow 是村長、大海星、風車少年的循環動作，所以這裡用別的名字）
// 道具裡名字 on<動作>_ 開頭的物件只在播那個動作時看得到（朔施法時杖頭亮的彎月 oncast_、丟出去之前手上的星圖手冊 ontoss_）；
// RELEASE＝那個動作播到第幾秒就藏起來（手冊 0.55 秒放手，遊戲那時在同一個位置丟出一本 loadProp('../star_book')）
const RELEASE = { toss: 0.55 };
// Tripo 男主角的表情：臉上那片的貼圖是 2×4 格（tripo_face.py 的 FACES），換動作就換格；沒列的動作是第 0 格（原本的笑臉）。
// 第 6 格閉嘴（calm）、第 7 格眨眼（blink）：男女主角待機、跑步時平常閉嘴、時不時眨眼，偶爾笑一下（update 裡）
const FACE = { cast: 1, attack: 1, hurt: 2, dodge: 3, down: 4, down_hold: 5, talk: 3 };
const CALM = 6, BLINK = 7;
const loader = new GLTFLoader();
const HEROES = ['boy', 'girl', 'boy_v1', 'girl_v1'];   // 檔名是 hero_<kind>.glb；其他角色是 <kind>.glb
const BARE = ['boy', 'girl'];   // 有 hero_<kind>_bare.glb（沒穿法袍／鞋子的身體）的主角

// 附身衡音頭頂的大天秤（models/hengyin_scale.glb，build_hengyin_scale.py 做的另一個模型）：掛在 GLB 裡的骨頭 scale 上（頭頂正上方），
// 跟著她飄、轉身，但不跟著身體歪，一直是平的。傾斜跟動作分開：play('guilty') 倒向砝碼（有罪）、play('innocent') 倒向羽毛（無罪）、
// play('balanced') 回到平衡；之後換別的動作傾斜不變。只換天秤不換動作：hero.userData.verdict('guilty' | 'innocent' | 'balanced')。
const SCALE_TILT = { guilty: 0.35, innocent: -0.35, balanced: 0, stun: 0 };   // 橫桿傾斜（弧度，three.js 的 rotation.z）：正＝砝碼那頭（-x，她的右邊）往下；暈＝天秤被轉回平衡
async function hangScale(root) {
  const S = { to: 0, a: 0, v: 0, t: 0 };
  const s = await (await import('./prop_glb.js')).loadProp('../hengyin_scale');   // loadProp 讀 models/buildings/，天秤在 models/；動態 import：prop_glb.js 也 import 這個檔
  s.scale.setScalar(1.7); s.position.y = 0.39;   // 橫桿寬 2.7（她的頭髮寬約 2），秤盤垂在頭髮外面；圓環下面的小尖碰到頭頂
  root.getObjectByName('scale').add(s);
  S.parts = ['scale_beam', 'scale_pan_weight', 'scale_pan_feather'].map(n => s.getObjectByName(n));
  S.tick = dt => {   // 彈簧：倒過去會晃兩下再停；平衡時輕輕晃
    S.t += dt;
    const goal = S.to || 0.03 * Math.sin(S.t * 2.3);
    S.v += (60 * (goal - S.a) - 7 * S.v) * Math.min(dt, 0.05); S.a += S.v * Math.min(dt, 0.05);
    const [beam, w, f] = S.parts; beam.rotation.z = S.a; w.rotation.z = f.rotation.z = -S.a;   // 秤盤轉回來，鏈子一直垂直
  };
  return S;
}

// 角色身上掛的獨立道具（build_hk_props.py 做的 GLB；Blender 那邊 prop_socket.py 在骨頭上放空物件 socket_<檔名>，已經帶著位置、方向、大小）：
// 載入時接上 models/<檔名>.glb，跟著動作動。拿下來：socket.remove(道具)，或 scene.attach(道具) 留在原地（磐督結局摘帽子、岩伯把石塊放在地上）。
async function hangProps(root) {
  const socks = [];
  root.traverse(o => { if (o.name.startsWith('socket_')) socks.push(o); });
  if (!socks.length) return;
  const { loadProp } = await import('./prop_glb.js');
  await Promise.all(socks.map(async s => s.add(await loadProp('../' + s.name.slice(7)))));
}

// 路人換色：同一個模型把衣服、頭髮的顏色轉色相（hue 度），膚色和灰白色不動，看起來就像不同的人
function recolor(tex, hue) {
  const img = tex.image, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data, k = hue / 360;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255, max = Math.max(r, gg, b), min = Math.min(r, gg, b), l = (max + min) / 2, dd = max - min;
    if (dd < 0.08) continue;   // 灰、白、黑
    const s = dd / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((gg - b) / dd + 6) % 6 : max === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4;
    h /= 6;
    if (s < 0.25 || (h > 0.02 && h < 0.12 && l > 0.55)) continue;   // 太淡、膚色
    h = (h + k) % 1;
    const q = (1 - Math.abs(2 * l - 1)) * s, x = q * (1 - Math.abs((h * 6) % 2 - 1)), m = l - q / 2, j = Math.floor(h * 6);
    const [R, G, B] = [[q, x, 0], [x, q, 0], [0, q, x], [0, x, q], [x, 0, q], [q, 0, x]][j];
    p[i] = (R + m) * 255; p[i + 1] = (G + m) * 255; p[i + 2] = (B + m) * 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
  return t;
}

// ---------- 換裝備時主角外觀跟著變：法杖換模型、法袍和鞋子換顏色（飾品、披風不變；docs/系統設計.md 第 3 節） ----------
// 法杖：見習法杖 w_apprentice 在主角 GLB 裡（綁在 staff 骨頭上的那些面）；其他支在 models/staffs.glb（build_staffs.py），
// 杖底在原點、往 +y 長 1.24、正面 +z。換上時量原本那支的中心線，杖底對杖底、方向對方向，所以握的位置和每個動作的角度都一樣。
let staffsGLB = null;
const retry = url => loader.loadAsync(url).catch(() => loader.loadAsync(url)).catch(() => loader.loadAsync(url));   // 手機網路斷一下就再抓（最多 3 次）；不重抓的話主角會一直是膠囊
const loadStaffs = () => staffsGLB ||= retry(new URL('./staffs.glb', import.meta.url).href).then(g => g.scene);
// 法袍：[底色, 滾邊色]。r_traveler 是原本的米白＋藍滾邊（不換貼圖）。下襬的貝殼、浪花、魚鱗、水珠花紋還沒做
export const ROBES = { r_traveler: null, r_shell: ['f6dcd4', 'e48896'], r_damp: ['2a9d92', 'e2f6f0'], r_water: ['2f6ad2', 'a9c9f2'] };   // 照圖示 models/icons/r_*.png
const BARE_ROBE = ['eee8dc', 'd8cfbf'];   // 沒穿法袍（setRobe(null)）：上身剩下的那截換成米白短袖上衣，沒有藍滾邊；下襬、長袖藏起來，露出短褲和手腳（hero_<kind>_bare.glb）
const CREAM = [245, 200, 172], TRIM = [45, 60, 160];   // 貼圖上法袍的米白（Tripo 畫得偏桃色，跟膚色很像）和滾邊的藍（量 Tripo 貼圖）

// 法袍遮罩：把身體的三角形畫到貼圖座標上，屬於法袍的那些（不是頭、馬尾、法杖，藍色的也不能是披風）再照顏色挑米白和藍。
// 法袍的米白跟膚色只差一點點，所以手掌附近、髖關節以下（膝蓋）只換藍色，肩膀以上（脖子、披風領子）都不換。
// 每格存 0～255 的「是法袍的程度」和「米白(0)～藍(255)」，換色時照這兩個值混。載入後第一次換法袍才算（手機上約幾十毫秒）。
function robeMask(geo, skeleton, img) {
  const W = img.width, H = img.height, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  const P = geo.attributes.position, UV = geo.attributes.uv, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight, I = geo.index;
  const bones = skeleton.bones, B = n => bones.findIndex(b => b.name === n.replace('.', ''));   // GLTFLoader 會把骨頭名字的點拿掉
  const rest = n => new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[B(n)].clone().invert());   // 骨頭在綁定姿勢的位置
  const shoulderY = rest('arm.R').y - 0.03, kneeY = rest('leg.R').y + 0.01, tips = [];
  for (const side of ['arm.L', 'arm.R']) {   // 手：綁在手臂上、顏色是膚色（藍色版比米白少）的頂點，取每個軸的中位數
    const a = B(side), q = [[], [], []];
    for (let i = 0; i < P.count; i++) {
      if (SI.getX(i) !== a || SW.getX(i) < 0.9) continue;
      const k = (Math.min(H - 1, Math.floor(UV.getY(i) * H)) * W + Math.min(W - 1, Math.floor(UV.getX(i) * W))) * 4;
      if (px[k] > 230 && px[k + 1] > 170 && px[k + 2] < 165) { q[0].push(P.getX(i)); q[1].push(P.getY(i)); q[2].push(P.getZ(i)); }
    }
    if (q[0].length) tips.push(new THREE.Vector3(...q.map(l => l.sort((x, y) => x - y)[l.length >> 1])));
  }
  const NO = [B('head'), B('ponytail'), B('staff')], CAPE = [B('cape'), B('cape.001')], ARM = [B('arm.L'), B('arm.R')];
  const wOf = (v, set) => { let s = 0; for (let k = 0; k < 4; k++) if (set.includes(SI.getComponent(v, k))) s += SW.getComponent(v, k); return s; };
  const lab = new Uint8Array(W * H);   // 0 沒有面、1 法袍候選、2 法袍候選但藍色算披風、3 其他、4 手（只換藍色的袖口）
  for (let t = 0; t < I.count; t += 3) {
    const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)];
    let no = 0, cape = 0, arm = 0, x = 0, y = 0, z = 0;
    for (const i of v) { no += wOf(i, NO); cape += wOf(i, CAPE); arm += wOf(i, ARM); x += P.getX(i) / 3; y += P.getY(i) / 3; z += P.getZ(i) / 3; }
    const hand = y < kneeY || tips.some(p => p.distanceTo(new THREE.Vector3(x, y, z)) < 0.09);
    // 披風幾乎都綁在披風骨頭上；只有領口那圈（肩膀附近）權重給了身體，用 tripo_hero.py 的規則認：在背後、或在肩膀外側（不是袖子）。
    // 反過來，法袍下襬往外撐開，tripo_hero.py 把正面下襬那圈藍邊也當成披風綁了：腰以下、正面、不太外側的不算披風
    const hem = y < 0.5 && z > 0.04 && Math.abs(x) < 0.33;
    // 袖口：Tripo 綁的時候混到一點披風權重，拿著法杖那隻手又舉到肩膀高，不能被上面兩條規則當成披風、領口。
    // 袖口和旁邊披風的權重分不開（男生左袖口上緣手臂 64%、貼著它的披風邊 61%），所以每格照三個頂點「手臂 ÷（手臂＋披風）」內插，過半才算袖子
    const label = sleeve => {
      const capeLike = (cape > 0.05 && !hem && !sleeve) || (y > shoulderY - 0.1 && !sleeve && (z < -0.06 || Math.abs(x) > 0.2));
      return no > 1.5 || (y > shoulderY && !sleeve) || (hand && capeLike) ? 3 : hand ? 4 : capeLike ? 2 : 1;
    };
    const Lc = label(false), Ls = arm > 1.5 ? label(true) : Lc;
    const sv = v.map(i => { const a = wOf(i, ARM), c = wOf(i, CAPE); return a + c > 0 ? a / (a + c) : 1; });
    const [a, b, d] = v.map(i => [UV.getX(i) * W - 0.5, UV.getY(i) * H - 0.5]);
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], d[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], d[1])));
    const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (!area) continue;
    for (let py = y0; py <= y1; py++) for (let qx = x0; qx <= x1; qx++) {
      const w0 = ((b[0] - qx) * (d[1] - py) - (d[0] - qx) * (b[1] - py)) / area, w1 = ((d[0] - qx) * (a[1] - py) - (a[0] - qx) * (d[1] - py)) / area;
      if (w0 < -0.02 || w1 < -0.02 || 1 - w0 - w1 < -0.02) continue;
      const k = py * W + qx, L = Ls === Lc || w0 * sv[0] + w1 * sv[1] + (1 - w0 - w1) * sv[2] > 0.5 ? Ls : Lc;
      if (L >= 3 || !lab[k]) lab[k] = L;   // 頭、法杖、手的面蓋過法袍
    }
  }
  // 往外長 2 格到沒有面的空白（縮小貼圖時會取到旁邊的格子）
  for (let it = 0; it < 2; it++) {
    const src = lab.slice();
    for (let k = 0; k < W * H; k++) if (!src[k]) {
      const q = k % W, nb = [q > 0 && src[k - 1], q < W - 1 && src[k + 1], k >= W && src[k - W], k < W * H - W && src[k + W]];
      const f = nb.find(n => n === 1 || n === 2); if (f) lab[k] = f;
    }
  }
  // 顏色：每格看成「米白和藍之間的某個顏色 × 明暗」，離這條線太遠（膚色、皮革、頭髮、金色）就不是法袍
  const m = new Uint8Array(W * H * 2);
  for (let k = 0; k < W * H; k++) {
    if (lab[k] === 0 || lab[k] === 3) continue;
    const r = px[k * 4], gg = px[k * 4 + 1], bb = px[k * 4 + 2];
    let best = 1e9, bt = 0;
    for (let s = 0; s <= 10; s++) {
      const t = s / 10, ref = [0, 1, 2].map(j => CREAM[j] + (TRIM[j] - CREAM[j]) * t);
      const sc = (r * ref[0] + gg * ref[1] + bb * ref[2]) / (ref[0] ** 2 + ref[1] ** 2 + ref[2] ** 2);
      const e = Math.hypot(r - sc * ref[0], gg - sc * ref[1], bb - sc * ref[2]) / (Math.hypot(r, gg, bb) + 1);
      if (e < best) { best = e; bt = t; }
    }
    if (lab[k] === 2 && bt > 0.35) continue;   // 披風的藍不換
    if (lab[k] === 4 && bt < 0.65) continue;   // 手、膝蓋：膚色不換（袖口、下襬的藍照換）
    m[k * 2] = 255 * Math.min(1, Math.max(0, (0.24 - best) / 0.08));   // 誤差 0.16 以下全換、0.24 以上不換（皮革、金扣、頭髮約 0.38 以上）
    m[k * 2 + 1] = 255 * bt * bt * (3 - 2 * bt);   // 米白和藍分得乾脆一點：陰影偏紫的米白不會被換成滾邊色
  }
  return { W, H, px, m };
}

// 鞋子：s_straw 草編鞋、s_wave 踏浪鞋（照圖示 models/icons/s_*.png）；null＝沒穿鞋子（皮靴藏起來，換成光腳）；沒列的（例如 'boots'）＝原本的皮靴。
// 皮靴的形狀（短靴＋翻邊）跟兩個圖示一樣，所以不換網格：只把皮靴那幾格貼圖換色畫花紋，貼圖跟著蒙皮變形，走路、跑步都不會破。
// 踏浪鞋另外在靴子外側加一片藍色的魚鰭（綁在腳的骨頭上，多 1 次繪製）
export const SHOES = { s_straw: 1, s_wave: 1 };
const hex = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
// 皮靴遮罩：綁在腿上、綁定姿勢 y < 0.235（翻邊的頂）的三角形畫到貼圖上，每格記綁定姿勢的高度、繞腳踝的角度；顏色是褐色（藍比紅少很多）的才算皮靴
function shoeMask(geo, skeleton, px, W, H) {
  const P = geo.attributes.position, UV = geo.attributes.uv, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight, I = geo.index;
  const bones = skeleton.bones, LEG = ['leg.L', 'shin.L', 'foot.L', 'leg.R', 'shin.R', 'foot.R'].map(n => bones.findIndex(b => b.name === n.replace('.', '')));
  const legW = i => { let s = 0; for (let k = 0; k < 4; k++) if (LEG.includes(SI.getComponent(i, k))) s += SW.getComponent(i, k); return s; };
  const isBoot = i => legW(i) > 0.8 && P.getY(i) < 0.235;
  const ctr = [0, 1].map(() => [0, 0, 0]);   // 兩隻腳踝的中心（x、z 平均），左腳 x > 0
  for (let i = 0; i < P.count; i++) if (isBoot(i) && P.getY(i) > 0.05) { const c = ctr[P.getX(i) > 0 ? 0 : 1]; c[0] += P.getX(i); c[1] += P.getZ(i); c[2]++; }
  const m = new Float32Array(W * H * 3).fill(-1);   // 每格 [高度, 角度, 是皮靴的程度]，-1＝不是
  for (let t = 0; t < I.count; t += 3) {
    const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)];
    if (!v.every(isBoot)) continue;
    const c = ctr[P.getX(v[0]) > 0 ? 0 : 1], cx = c[0] / c[2], cz = c[1] / c[2];
    const at = v.map(i => [P.getY(i), Math.atan2(P.getZ(i) - cz, Math.abs(P.getX(i) - cx) * Math.sign(P.getX(i)))]);   // 角度：左右腳鏡像，外側＝0、正前＝π/2
    if (Math.max(...at.map(a => a[1])) - Math.min(...at.map(a => a[1])) > Math.PI) for (const a of at) if (a[1] < 0) a[1] += 2 * Math.PI;   // 跨過 ±π 的三角形
    raster(UV, v, W, H, (k, w) => {
      const r = px[k * 4], b = px[k * 4 + 2];
      m[k * 3] = w[0] * at[0][0] + w[1] * at[1][0] + w[2] * at[2][0];
      m[k * 3 + 1] = w[0] * at[0][1] + w[1] * at[1][1] + w[2] * at[2][1];
      m[k * 3 + 2] = Math.min(1, Math.max(0, (0.62 - b / (r + 1)) / 0.12));   // 褐色全換，偏粉的（膚色）不換
    });
  }
  for (let it = 0; it < 2; it++) {   // 往外長 2 格（縮小貼圖時會取到旁邊的格子，不長的話接縫會露出一條褐色）
    const src = m.slice();
    for (let k = 0; k < W * H; k++) if (src[k * 3 + 2] < 0) {
      const q = k % W, nb = [q > 0 && k - 1, q < W - 1 && k + 1, k >= W && k - W, k < W * H - W && k + W].find(n => n !== false && src[n * 3 + 2] > 0);
      if (nb !== undefined) m.set(src.subarray(nb * 3, nb * 3 + 3), k * 3);
    }
  }
  return m;
}
// 三角形畫到貼圖格子上：cb(格子編號, 三個頂點的權重)
function raster(UV, v, W, H, cb) {
  const [a, b, d] = v.map(i => [UV.getX(i) * W - 0.5, UV.getY(i) * H - 0.5]);
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], d[0])));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], d[1])));
  const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
  if (!area) return;
  for (let py = y0; py <= y1; py++) for (let qx = x0; qx <= x1; qx++) {
    const w0 = ((b[0] - qx) * (d[1] - py) - (d[0] - qx) * (b[1] - py)) / area, w1 = ((d[0] - qx) * (a[1] - py) - (a[0] - qx) * (d[1] - py)) / area;
    if (w0 < -0.02 || w1 < -0.02 || 1 - w0 - w1 < -0.02) continue;
    cb(py * W + qx, [w0, w1, 1 - w0 - w1]);
  }
}
// 鞋子的顏色：(高度, 角度) → [r, g, b]，乘上原本皮靴的明暗
const SHOE_PAINT = {
  s_straw(y, a) {   // 金黃草編：鞋身編織格紋，翻邊（y > 0.125，男女都一樣）是直的草莖，鞋底深一點
    if (y < 0.02) return hex('b88a2a');
    const u = a * 0.08 / 0.03, v = y / 0.03;
    let f;
    if (y > 0.125) f = 0.8 + 0.3 * Math.sin(Math.PI * ((a * 0.08 / 0.012) % 1 + 1) % 1);
    else { const across = (Math.floor(u) + Math.floor(v)) % 2 === 0; f = 0.68 + 0.42 * Math.sin(Math.PI * (((across ? v : u) % 1) + 1) % 1); }   // 一格橫一格直：籃子的編法
    return hex('f2c33c').map(c => c * f);
  },
  s_wave(y, a) {   // 白靴子、藍翻邊、藍鞋底，鞋底上面一圈藍色浪花
    if (y > 0.125) return hex(y > 0.215 ? '9fd6f6' : '3f9be0');
    if (y < 0.022) return hex('2f7fd0');
    const crest = 0.05 + 0.013 * Math.sin(a * 7);
    if (y < crest) return hex(y > crest - 0.008 ? '7cc4f2' : '2f7fd0');
    return hex('f4f8fc');
  },
};
function paintShoes(o, px, m, id, W, H) {
  for (let k = 0; k < W * H; k++) {
    const w = m[k * 3 + 2];
    if (w <= 0) continue;
    const to = SHOE_PAINT[id](m[k * 3], m[k * 3 + 1]);
    const lum = Math.sqrt(Math.min(1.5, Math.max(0.3, (px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2]) / 300)));   // 皮靴的明暗（中間的褐色約 300），開根號：皮革的斑點淡一點，花紋才看得清楚
    for (let j = 0; j < 3; j++) o[k * 4 + j] += (Math.min(255, to[j] * lum) - o[k * 4 + j]) * w;
  }
}
// 踏浪鞋的魚鰭：靴子外側、腳踝高度往後上翹的三尖鰭，形狀在綁定姿勢的座標裡做好，綁在最近的那根腿骨上
function finGeometry(geo) {
  const P = geo.attributes.position, SI = geo.attributes.skinIndex, parts = [];
  for (const side of [1, -1]) {
    let best = null, ox = 0;   // 外側：腳踝高度（0.09～0.14）x 最外面的點
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i);
      if (y > 0.09 && y < 0.14 && x * side > 0.04 && x * side > ox && Math.abs(P.getZ(i)) < 0.08) { ox = x * side; best = i; }
    }
    if (best == null) continue;
    const s = new THREE.Shape([[0, -0.03], [0.02, -0.04], [-0.055, -0.03], [-0.03, -0.005], [-0.075, 0.01], [-0.04, 0.025], [-0.07, 0.055], [0, 0.035]].map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006);
    g.rotateY(-Math.PI / 2);   // 形狀的 x → z（尖端是負的，往後），厚度朝左右
    g.translate(ox * side + 0.006 * side, P.getY(best), P.getZ(best) - 0.01);
    const n = g.attributes.position.count, sIdx = new Uint16Array(n * 4), sW = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { sIdx[i * 4] = SI.getX(best); sW[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
    parts.push(g.toNonIndexed());
  }
  return parts;
}

// 身體貼圖＝原本的貼圖換上法袍顏色（colors 是 null 就不換）、再畫鞋子（shoe 是 null 就不畫）
function robeTexture(mask, colors, base, shoeM, shoe) {
  const { W, H, px, m } = mask, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), d = g.createImageData(W, H), o = d.data;
  o.set(px);
  const [nb, nt] = (colors ?? ['000000', '000000']).map(hex);
  for (let k = 0; k < W * H && colors; k++) {
    const a = m[k * 2] / 255, t = m[k * 2 + 1] / 255;
    for (let j = 0; j < 3; j++) {
      const src = px[k * 4 + j], to = nb[j] + (nt[j] - nb[j]) * t;
      // 明暗用整體亮度比（不用每個色版各自比，深色換淺色時才不會偏色）
      const lum = (px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2]) / (CREAM[0] + CREAM[1] + CREAM[2] + (TRIM[0] + TRIM[1] + TRIM[2] - CREAM[0] - CREAM[1] - CREAM[2]) * t);
      o[k * 4 + j] = src + (Math.min(255, to * lum) - src) * a;
    }
    o[k * 4 + 3] = 255;
  }
  if (shoe) paintShoes(o, px, shoeM, shoe, W, H);
  g.putImageData(d, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = base.flipY; tex.colorSpace = base.colorSpace; tex.wrapS = base.wrapS; tex.wrapT = base.wrapT;
  return tex;
}

// 臉上一塊一塊的修正（2026-12-14）：面數少、明暗只有三階，分界線會沿著三角形走。把跟著 head 骨頭的頂點法線改成「球面」（從頭的中心往外），分界線就變成平順的弧線。
// 頭的中心用頂點最多的那片網格（身體）算，其他片（貼在臉上的眼睛嘴巴）共用，不然小片網格的中心會落在臉皮上、法線全歪。幾何是共用的，所以只做一次。
function roundHead(meshes) {
  const P3 = () => new THREE.Vector3(), head = m => m.skeleton?.bones.findIndex(b => b.name === 'head') ?? -1;
  const weight = (g, hi, i) => { let w = 0; for (let j = 0; j < 4; j++) if (g.attributes.skinIndex.getComponent(i, j) === hi) w += g.attributes.skinWeight.getComponent(i, j); return w; };
  const ms = meshes.filter(m => m.isSkinnedMesh && head(m) >= 0 && m.geometry.attributes.normal && m.geometry.attributes.skinIndex).sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count);
  if (!ms.length || ms[0].geometry.userData.roundHead) return;
  const lo = P3().setScalar(1e9), hi3 = P3().setScalar(-1e9), p = P3(), n = P3();
  { const g = ms[0].geometry, hi = head(ms[0]), P = g.attributes.position; for (let i = 0; i < P.count; i++) if (weight(g, hi, i) > 0.5) { p.fromBufferAttribute(P, i); lo.min(p); hi3.max(p); } }
  const c = lo.clone().add(hi3).multiplyScalar(0.5); c.y = lo.y;   // 球心放在下巴的高度：臉的法線微微朝上，整張臉落在亮面，暗面的分界在下巴底下
  for (const m of ms) { const g = m.geometry, hi = head(m), P = g.attributes.position, N = g.attributes.normal; if (g.userData.roundHead) continue; g.userData.roundHead = true;
    for (let i = 0; i < P.count; i++) { const w = weight(g, hi, i); if (!w) continue; p.fromBufferAttribute(P, i).sub(c).normalize(); n.fromBufferAttribute(N, i).lerp(p, w).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
    N.needsUpdate = true; }
}

export async function loadHero(kind = 'boy', { hue } = {}) {
  // ?v=3：手機快取裡還留著舊的 2×3 表情 GLB，換網址逼它重抓；之後伺服器（serve.py）每次都會確認新版
  const gltf = await retry(new URL(HEROES.includes(kind) ? `./hero_${kind}.glb?v=4` : `./${kind}.glb${kind === 'statue' ? '?v=2' : ''}`, import.meta.url).href);
  const root = gltf.scene;
  const parts = [];
  const blinky = kind === 'boy' || kind === 'girl';   // 舊版 boy_v1、girl_v1 沒有這兩格
  let faceMap = null, faces = FACE, grid = blinky ? [2, 4] : [2, 3], body = null;
  root.traverse(o => { if (o.isSkinnedMesh) parts.push(o); });
  if (!/[?&]flathead/.test(location.search)) roundHead(parts);   // ?flathead：關掉，對照用
  for (const o of parts) {
    const map = hue && o.material.map && o.material.name !== 'M_HeroFace' ? recolor(o.material.map, hue) : o.material.map;
    o.frustumCulled = false;   // 翻滾、倒下時骨頭會把模型帶出原本的範圍
    if (o.material.name === 'M_HeroToon') body = o;
    if (o.material.name === 'M_HeroFace') {
      faceMap = map;
      // 其他角色在 Blender 物件上設自訂屬性 faces（動作 → 第幾格）、face_grid（[欄, 列]），匯出時開 export_extras
      if (o.userData.faces) { faces = o.userData.faces; grid = o.userData.face_grid || grid; }
    }
    if (/Lid$/.test(o.material.name)) { o.visible = false; continue; }   // 熔岩龜、蜥蜴的眼皮片不畫了，眨眼改成臉換「閉眼」那格（2026-12-16：眼皮片是另一塊面，邊上一塊一塊的方塊很明顯）
    if (o.material.name === 'M_HeroFlat') { o.material = new THREE.MeshBasicMaterial({ map }); continue; } // 眼睛、眉毛、嘴：不打光、不描邊
    if (o.material.name === 'M_Glass') { o.material = new THREE.MeshToonMaterial({ map, gradientMap: ramp, transparent: true, opacity: 0.72 }); o.renderOrder = 1; continue; } // 風鈴妖的玻璃鈴身：半透明、不描邊
    const jelly = o.material.name === 'M_Jelly';   // 褐史萊姆的琥珀果凍：半透明（看得到裡面的小石子），照樣描邊
    o.material = new THREE.MeshToonMaterial({ map, color: o.material.color, gradientMap: ramp, side: o.material.side });   // 披風、裙甲是單面的，GLB 設了雙面要保留；沒貼圖的小配件（綠哥布林的護目鏡）用材質顏色
    if (jelly) Object.assign(o.material, { transparent: true, opacity: 0.7, side: THREE.FrontSide });   // 只畫正面：雙面的話前後兩層疊起來就不透了
    const ol = new THREE.SkinnedMesh(o.geometry, outlineMat);
    ol.bind(o.skeleton, o.bindMatrix); ol.position.copy(o.position); ol.quaternion.copy(o.quaternion);
    ol.frustumCulled = false; ol.userData.isOutline = true; ol.raycast = () => {};
    o.parent.add(ol);
  }

  const baseMap = body && body.material.map;
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map(c => [c.name, mixer.clipAction(c)]));
  for (const n in ONCE) if (clips[n]) { clips[n].setLoop(THREE.LoopOnce); clips[n].clampWhenFinished = true; }
  for (const n in HOLD) if (clips[n]) { clips[n].setLoop(THREE.LoopOnce); clips[n].clampWhenFinished = true; }
  let current = null, action = null, actionT = 0, shut = false;
  const lid = root.getObjectByName('lid')?.isBone ? root.getObjectByName('lid') : null;
  const mood = { t: 1 + Math.random() * 3, smile: 0 };   // t：離下次眨眼幾秒；smile：還要笑幾秒
  const setFace = i => { if (faceMap) { const [c, r] = grid; faceMap.offset.set((i % c) / c, Math.floor(i / c) / r); } };
  const to = (name, fade = 0.12) => {
    const next = clips[name] || (name === 'run' && clips.walk) || clips.idle;   // 炎老沒有 run：改走路
    if (!next || current === next) return;
    setFace(faces[name] || 0);
    next.reset().play();
    if (current) current.crossFadeTo(next, fade, false);
    current = next;
  };
  mixer.addEventListener('finished', e => { if (ONCE[e.action.getClip().name]) action = null; });

  // 施法時畫在空中的 △（朔、北辰有自己的符號：杖頭的彎月、星星畫的 ✕，不畫 △）
  const OWN_SIGN = ['shuo', 'merchant_star'];
  const glyph = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[0, 0.16], [0.14, -0.08], [-0.14, -0.08]].map(([x, y]) => new THREE.Vector3(x, y, 0))),
    new THREE.LineBasicMaterial({ color: 0xffe066 }));
  glyph.position.set(-0.1, 0.95, 0.55); glyph.visible = false; root.add(glyph);

  // 換法杖：量原本那支（staff 骨頭權重 1 的頂點）的中心線，算出把 staffs.glb 的杖擺上去的矩陣
  let si = body && HEROES.includes(kind) ? body.skeleton.bones.findIndex(b => b.name === 'staff') : -1;
  let fullIndex = null, triFlag = null, fit = null, extra = [], robeM = null, bare = null, bareLoading = null, staffOn = true;
  const robeMaps = {}, look = {};   // robeMaps：「法袍|鞋子」→ 貼圖。undefined＝原本的貼圖（還沒換過）、null＝沒穿
  let shoeM = null, fins = null;
  const paintBody = () => {
    if (!body) return;
    const colors = look.robe === null ? BARE_ROBE : ROBES[look.robe] ?? null, shoe = look.shoes;
    const key = `${look.robe}|${look.shoes}`;
    if (!colors && !shoe) { body.material.map = baseMap; return; }
    robeM ||= robeMask(body.geometry, body.skeleton, baseMap.image);
    if (shoe) shoeM ||= shoeMask(body.geometry, body.skeleton, robeM.px, robeM.W, robeM.H);
    body.material.map = robeMaps[key] ||= robeTexture(robeM, colors, baseMap, shoeM, shoe);
  };
  const pts = [];
  if (si >= 0) {
    const g = body.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, P = g.attributes.position;
    const isStaff = i => SI.getX(i) === si && SW.getX(i) > 0.99;
    for (let i = 0; i < P.count; i++) if (isStaff(i)) pts.push(new THREE.Vector3().fromBufferAttribute(P, i));
    if (pts.length < 50) si = -1;   // 舊版手做的主角：法杖沒有單獨綁在骨頭上，不換
    triFlag = new Uint8Array(g.index.count / 3);
    for (let t = 0; t < g.index.count; t += 3) if ([0, 1, 2].every(k => isStaff(g.index.getX(t + k)))) triFlag[t / 3] = 1;
    fullIndex = g.index;
  }
  // 藏三角形：triFlag 每個三角形 1＝見習法杖、2＝法袍下襬和長袖（沒穿法袍時藏）、4＝皮靴（沒穿鞋子時藏）
  const idxCache = {};
  const applyIndex = () => {
    if (si < 0) return;
    const r = !!bare && look.robe === null, s = !!bare && look.shoes === null, hide = (staffOn ? 0 : 1) | (r ? 2 : 0) | (s ? 4 : 0);
    body.geometry.setIndex(idxCache[hide] ||= hide ? (() => {
      const keep = [], I = fullIndex;
      for (let t = 0; t < I.count; t += 3) if (!(triFlag[t / 3] & hide)) keep.push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
      return new THREE.BufferAttribute(new (I.array.constructor)(keep), 1);
    })() : fullIndex);
    if (!bare) return;
    // 合起來的網格依序是 短褲＋前臂｜腿｜光腳：沒穿法袍畫前兩段、沒穿鞋子畫後兩段，都沒穿全畫
    const [a, b, c] = bare.n, from = r ? 0 : a, to = s ? a + b + c : a + b;
    bare.mesh.geometry.setDrawRange(from, to - from);
    bare.mesh.visible = bare.ol.visible = r || s;   // 描邊的開關是共用的 outlineMat.visible（預覽頁），不用另外管
  };
  // 沒穿法袍／鞋子露出來的身體：hero_<kind>_bare.glb（models/src/build_hero_bare.py）的三塊綁到主角骨架上，合成一個網格（本體＋描邊，多 2 次繪製）；
  // 主角身上要藏的三角形照 GLB 裡記的切口（bare_cut）認：腰帶以下的下襬和原本露出來的那截腿（皮包、背帶留著）、短袖以外的袖子（手留著）、皮靴
  const loadBare = () => bareLoading ||= retry(new URL(`./hero_${kind}_bare.glb?v=1`, import.meta.url).href).then(gl => {
    const cut = gl.scene.getObjectByName('HeroRig').userData.bare_cut, bones = body.skeleton.bones;
    gl.scene.updateMatrixWorld(true);
    const geos = ['bare_top', 'bare_legs', 'bare_feet'].map(n => {
      const m = gl.scene.getObjectByName(n), g = m.geometry.clone().applyMatrix4(m.matrixWorld), SI = g.attributes.skinIndex;
      const map = m.skeleton.bones.map(b => bones.findIndex(x => x.name === b.name));
      for (let i = 0; i < SI.array.length; i++) SI.array[i] = map[SI.array[i]];
      return g;
    });
    const g = mergeGeometries(geos), mesh = new THREE.SkinnedMesh(g, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp })), ol = new THREE.SkinnedMesh(g, outlineMat);
    ol.userData.isOutline = true; ol.raycast = () => {};
    for (const x of [mesh, ol]) { x.bind(body.skeleton, body.bindMatrix); x.position.copy(body.position); x.quaternion.copy(body.quaternion); x.frustumCulled = false; body.parent.add(x); }
    // 主角身上的三角形分類（座標是綁定姿勢；正面 +z）
    robeM ||= robeMask(body.geometry, body.skeleton, baseMap.image);
    const { px, W, H } = robeM, b0 = body.geometry, P = b0.attributes.position, UV = b0.attributes.uv, BI = b0.attributes.skinIndex, BW = b0.attributes.skinWeight;
    const B = n => bones.findIndex(x => x.name === n.replace('.', ''));
    const wOf = (v, set) => { let s = 0; for (let k = 0; k < 4; k++) if (set.includes(BI.getComponent(v, k))) s += BW.getComponent(v, k); return s; };
    const LEG = ['leg.L', 'shin.L', 'foot.L', 'leg.R', 'shin.R', 'foot.R'].map(B), CAPE = [B('cape'), B('cape.001')], STAFF = [si], ARM = { L: [B('arm.L')], R: [B('arm.R')] };
    const c = new THREE.Vector3(), q = new THREE.Vector3();
    for (let t = 0; t < fullIndex.count; t += 3) {
      const v = [0, 1, 2].map(k => fullIndex.getX(t + k)), avg = set => v.reduce((s, i) => s + wOf(i, set), 0) / 3;
      c.set(0, 0, 0); let u = 0, w = 0;
      for (const i of v) { c.x += P.getX(i) / 3; c.y += P.getY(i) / 3; c.z += P.getZ(i) / 3; u += UV.getX(i) / 3; w += UV.getY(i) / 3; }
      const k = (Math.min(H - 1, Math.floor(w * H)) * W + Math.min(W - 1, Math.floor(u * W))) * 4, R = px[k], G = px[k + 1], Bl = px[k + 2];
      const leather = Bl / (R + 1) < 0.45 && c.y > 0.38;   // 皮包和背帶的褐色（低處的褐色是腿的陰影）
      const boot = v.every(i => wOf(i, LEG) > 0.8) && (v.every(i => P.getY(i) < 0.235) || c.y < 0.26 && Bl / (R + 1) < 0.5);   // 同 shoeMask，再加翻邊上緣褐色的那幾片
      const hem = c.y < 0.5 && c.z > 0.04 && Math.abs(c.x) < 0.33;   // 正面下襬綁到披風骨頭的那圈（同 robeMask）
      const notCape = Bl < R;   // 披風裡外都是藍的；綁到披風骨頭上、但不是藍的是法袍（下襬側邊、左袖外側）
      const skirt = c.y < cut.skirt && !boot && avg(STAFF) < 0.5 && avg(ARM.L) + avg(ARM.R) < 0.5 && (avg(CAPE) < 0.5 || hem || notCape) && !leather;
      const sleeve = ['L', 'R'].some(sd => {
        const sv = cut.sleeve[sd], d = c.clone().sub(q.set(...sv.shoulder)).dot(new THREE.Vector3(...sv.axis)), a = avg(ARM[sd]);   // d：沿著手臂離肩膀多遠
        return (a > 0.25 && a > avg(CAPE) || a > 0.08 && notCape) && d > sv.t && !(d > sv.wrist - 0.03 && notCape && v.every(i => wOf(i, ARM[sd]) > 0.9));   // 手（手腕以外、整個綁在手臂上、不是藍的袖口）留著；左袖混了不少披風權重
      });
      triFlag[t / 3] |= (skirt || sleeve ? 2 : 0) | (boot ? 4 : 0);
    }
    bare = { mesh, ol, n: geos.map(x => x.index.count) };
    applyIndex();
  }, e => console.warn('沒穿法袍／鞋子的身體載不到', e));
  if (si >= 0) {
    const mean = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];   // 共變異矩陣，冪次法求主軸
    for (const p of pts) { const d = p.clone().sub(mean).toArray(); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += d[a] * d[b]; }
    let ax = new THREE.Vector3(0, 1, 0);
    for (let it = 0; it < 30; it++) ax = new THREE.Vector3().fromArray([0, 1, 2].map(a => C[a * 3] * ax.x + C[a * 3 + 1] * ax.y + C[a * 3 + 2] * ax.z)).normalize();
    if (ax.y < 0) ax.negate();
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { const t = p.clone().sub(mean).dot(ax); lo = Math.min(lo, t); hi = Math.max(hi, t); }
    fit = new THREE.Matrix4().compose(mean.clone().addScaledVector(ax, lo),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax), new THREE.Vector3().setScalar((hi - lo) / 1.24));
  }

  const wearBare = () => { if (si >= 0 && BARE.includes(kind) && (look.robe === null || look.shoes === null)) loadBare(); applyIndex(); };
  const gated = [];   // [物件, 動作]：見 RELEASE
  let emptyHand = false;
  // 模型原本的姿勢右手就舉著握杖：把右手臂轉到「左手臂鏡射過來」的方向，再跟著左手的擺動（鏡射）動
  const lower = (() => {
    const sk = body?.skeleton, bi = n => sk?.bones.findIndex(b => b.name === n) ?? -1, iL = bi('armL'), iR = bi('armR');
    if (iL < 0 || iR < 0 || sk.bones[iR].parent !== sk.bones[iL].parent) return null;
    const Q = THREE.Quaternion, rest = i => new Q().setFromRotationMatrix(sk.boneInverses[i].clone().invert()), mir = q => new Q(q.x, -q.y, -q.z, q.w);
    const L = sk.bones[iL], R = sk.bones[iR], ip = sk.bones.indexOf(L.parent), P0 = ip < 0 ? new Q() : rest(ip), P0i = P0.clone().invert(), RL = rest(iL), RR = rest(iR);
    // 手臂只有一根骨頭（手肘是模型本來彎的）：量「肩膀 → 手」的方向（手＝整個綁在這根骨頭上、離肩膀最遠的點），右邊轉成左邊的鏡射
    const pos = body.geometry.attributes.position, si4 = body.geometry.attributes.skinIndex, sw4 = body.geometry.attributes.skinWeight, v = new THREE.Vector3();
    const reach = i => { const head = new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()), far = new THREE.Vector3(); let best = 0;
      for (let k = 0; k < pos.count; k++) for (let c = 0; c < 4; c++) if (si4.getComponent(k, c) === i && sw4.getComponent(k, c) > 0.9) { const d = v.fromBufferAttribute(pos, k).distanceTo(head); if (d > best) { best = d; far.copy(v); } }
      return far.sub(head).normalize(); };
    const dL = reach(iL), fix = new Q().setFromUnitVectors(reach(iR), new THREE.Vector3(-dL.x - 0.3, dL.y, dL.z - 0.4).normalize());   // 手肘是彎的，照鏡射擺拳頭會橫在肚子前面：往外、往後挪一點，拳頭落在腰旁邊
    const qL0i = P0i.clone().multiply(RL).invert(), qR0 = P0i.clone().multiply(fix).multiply(RR), t = new Q();
    return () => { t.copy(L.quaternion).multiply(qL0i); t.copy(P0i.clone().multiply(mir(P0.clone().multiply(t).multiply(P0i))).multiply(P0)); R.quaternion.copy(t.multiply(qR0)); };
  })();
  root.userData = {
    kind, clips: Object.keys(clips),
    // 換法杖：w_apprentice（原本的）、w_ember、w_coral、w_tide、null（空手）。新的法杖多 2 次繪製（本體＋描邊）
    async setStaff(id) {
      if (si < 0) return;
      const src = id && id !== 'w_apprentice' ? (await loadStaffs()).getObjectByName(id) : null;
      staffOn = id === 'w_apprentice'; applyIndex();
      emptyHand = id == null;   // null（沒拿法杖）：兩支都不顯示
      for (const x of extra) x.removeFromParent();
      extra = [];
      if (!src) return;
      const g = src.geometry.clone().applyMatrix4(fit), n = g.attributes.position.count;
      const sIdx = new Uint16Array(n * 4), sW = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { sIdx[i * 4] = si; sW[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
      const mesh = new THREE.SkinnedMesh(g, new THREE.MeshToonMaterial({ map: src.material.map, vertexColors: !!g.attributes.color, gradientMap: ramp }));
      const ol = new THREE.SkinnedMesh(g, outlineMat);
      ol.userData.isOutline = true; ol.raycast = () => {};
      const outlineOn = body.parent.children.find(x => x.userData.isOutline)?.visible ?? true;
      for (const x of [mesh, ol]) {
        x.bind(body.skeleton, body.bindMatrix); x.position.copy(body.position); x.quaternion.copy(body.quaternion);
        x.frustumCulled = false; x.userData.staff = id; body.parent.add(x); extra.push(x);
      }
      ol.visible = outlineOn;
    },
    // 換法袍：ROBES 的 id；換鞋子：SHOES 的 id。只換身體貼圖（同一個材質），不加繪製次數。沒列的 id＝原本的貼圖。
    // null＝沒穿：短袖上衣＋短褲、光腳（第一次要載 hero_<kind>_bare.glb，載好之前先只換上衣顏色）
    setRobe(id) { look.robe = id == null ? null : id in ROBES ? id : undefined; paintBody(); wearBare(); },
    setShoes(id) {
      if (si < 0) return;   // 不是主角（沒有皮靴可以換）
      look.shoes = id == null ? null : SHOES[id] ? id : undefined; paintBody(); wearBare();
      if (!fins && look.shoes === 's_wave') {
        const mat = new THREE.MeshToonMaterial({ color: 0x6cc0f0, gradientMap: ramp });
        fins = finGeometry(body.geometry).map(g => new THREE.SkinnedMesh(g, mat));
        for (const x of fins) { x.bind(body.skeleton, body.bindMatrix); x.position.copy(body.position); x.quaternion.copy(body.quaternion); x.frustumCulled = false; body.parent.add(x); }
      }
      for (const x of fins ?? []) x.visible = look.shoes === 's_wave';
    },
    play(name) { if (name === null) { action = null; return; }   // null：放掉指定的動作，回到待機／跑步（劇情讓主角自己走完之後）
      if (!clips[name]) return; action = name; actionT = 0; if (current === clips[name]) clips[name].reset(); to(name, 0.08); },
    update(dt, moving = false) {
      actionT += dt;
      if (!action) to(moving ? 'run' : 'idle');
      if (action === 'talk' && faces.talk) setFace(Math.floor(actionT / 0.16) % 3 ? faces.talk : blinky ? CALM : 0);   // 說話時嘴一開一合（原本的臉和說話那格輪流；主角閉嘴是 calm）
      if (blinky && !action) {   // 待機、跑步：每 2.5～5 秒眨一次眼（0.12 秒），眨完 1/4 機率笑 1～2 秒
        mood.t -= dt; mood.smile -= dt;
        if (mood.t <= 0) { mood.t = 2.5 + Math.random() * 2.5; if (Math.random() < 0.25) mood.smile = 1 + Math.random(); }
        setFace(mood.smile > 0 ? 0 : mood.t < 0.12 ? BLINK : CALM);
      }
      glyph.visible = action === 'cast' && actionT > 0.2 && actionT < 1.1 && !OWN_SIGN.includes(kind) && !root.userData.plain;   // plain：法杖的蓄力星爆也用 cast 的動作，但不是法術，不畫 △（戰鬥介面.html，2026-12-14）
      for (const [o, n] of gated) o.visible = action === n && actionT < (RELEASE[n] ?? Infinity);
      mixer.update(dt);
      if (lid) { const s = lid.scale.x > 10; if (s !== shut) { shut = s; setFace(s ? faces.hide ?? 4 : faces[current?.getClip().name] || 0); } }   // 眼皮骨頭放大＝眨眼中（動作裡烤好的）
      // 空手（法杖寄放在別人那裡，2026-12-14）：待機、跑步時右手本來是舉著握杖的，改成照左手鏡射、自然垂下
      if (emptyHand && lower && (!action || action === 'idle' || action === 'run' || action === 'talk')) lower();
    },
  };
  await hangProps(root);
  root.traverse(o => { const m = o.name.match(/^on([a-z]+)_/); if (m) { gated.push([o, m[1]]); o.visible = false; } });
  const scale = kind === 'hengyin_boss' ? await hangScale(root) : null;   // 等天秤載好再回傳：預覽頁用整個模型的高度擺鏡頭
  if (scale) {
    const { play, update } = root.userData;
    root.userData.verdict = v => { scale.to = SCALE_TILT[v] ?? 0; };
    root.userData.play = name => { if (name in SCALE_TILT) scale.to = SCALE_TILT[name]; play(name); };
    root.userData.update = (dt, moving) => { scale.tick(dt); update(dt, moving); };
  }
  to('idle', 0);
  return root;
}

// 不含描邊的三角形數（描邊共用同一份形狀，畫的時候三角形數會變兩倍）
export function countTriangles(obj) {
  let n = 0;
  obj.traverse(o => { if (o.isMesh && !o.userData.isOutline) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return Math.round(n);
}
