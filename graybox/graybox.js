// 灰盒試走：把平面草圖（SVG 座標）搭成可以走的 3D 方塊島，量走路時間。
// 每座島只要提供一份資料（見 焰角島.html），座標直接抄地圖上的數字。
import * as THREE from '../lib/three.module.js';
import { loadHero as loadHero0 } from '../models/hero_glb.js?v=15';   // ?v=15：主角側臉重新塑形（2026-12-19）。?v=14：熔岩龜、蜥蜴眨眼改換臉上的閉眼格（2026-12-16）。?v=11：頭部法線往球面靠，臉上不再一塊一塊（2026-12-14）。?v=9：側臉加鼻子、顴骨（2026-12-14）。?v=8：沒穿法袍／鞋子換成短袖短褲光腳。?v=7：主角眨眼、閉嘴（表情圖集 2×4），避開手機快取裡的舊版
import { makeTerrain } from './terrain.js';
import { wobR, wobD } from './wobble.js';   // 熔岩池不規則的邊（畫的形狀和擋路一樣）
import { loadProp as loadProp0 } from '../models/prop_glb.js';
import { openWaystone, ISLES } from './waystone.js';
import { starMap, warpFx, incoming, setIncoming, islandTitle, sleep, smooth } from './warp.js';
import { makeSky, clockSky } from './sky.js';
import { makeLook } from './look.js';
import * as save from './save.js';
import { pickSlot } from './slots.js';
import { phrases, typeIn, skipTyping } from './text.js';
import { textCps, applyStick, VERSION } from './settings.js';
import { onLost, bindStick, fastTap } from './touch.js';
import { sfx, prepare } from './sfx.js';   // 島上開一套聲音，戰鬥頁、背包頁（iframe）借用（見 sfx.js）
import * as bgm from './bgm.js';   // 背景音樂（2026-12-18）
import { playVideo } from './story.js';

// 開場要等的東西：每個模型都記下來，全部載完「開始走」才按得下去（不然會看到主角還是橘色膠囊）
const pending = [], track = p => (pending.push(p), p);
const loadHero = (...a) => track(loadHero0(...a)), loadProp = (...a) => track(loadProp0(...a));
// 網路斷一下就再抓（最多 3 次）：手機走臨時網址常常掉一兩個
const get = url => { const once = () => fetch(url).then(r => r.ok ? r : Promise.reject(new Error(`${r.status} ${url}`))); return once().catch(once).catch(once); };

const S = 0.4, CX = 450, CY = 560;            // 地圖 1px = 0.4 公尺；地圖中心當原點
const wx = px => (px - CX) * S, wz = py => (py - CY) * S;
const mx = x => x / S + CX, my = z => z / S + CY;
const CHAR = 2.4;                            // 3D 角色放大幾倍（2026-12-08 定 3；12-09 建築換成模型後改 2.4，角色約門高的 2/3）
const SPEED = Number(new URLSearchParams(location.search).get('speed')) || 9; // 公尺／秒，定案
const circled = n => String.fromCharCode(0x2460 + n - 1);

// ---------- 幾何小工具（地圖像素座標） ----------
const svgNS = 'http://www.w3.org/2000/svg';
const host = document.createElementNS(svgNS, 'svg');
host.style.cssText = 'position:absolute;width:0;height:0';
document.body.append(host);
function sample(d, step = 4) { // 用瀏覽器自己的 SVG 引擎把路徑取樣成點
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('d', d); host.append(p);
  const len = p.getTotalLength(), pts = [];
  for (let l = 0; l < len; l += step) { const q = p.getPointAtLength(l); pts.push([q.x, q.y]); }
  const q = p.getPointAtLength(len); pts.push([q.x, q.y]);
  p.remove();
  return pts;
}
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function lineDist(x, y, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
const inEllipse = (x, y, [cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
const inRect = (x, y, [rx, ry, w, h]) => x >= rx && x <= rx + w && y >= ry && y <= ry + h;

export function startGraybox(I) {
  // 進度條上的哥布林最先抓（在所有模型之前、高優先），不然要等到載了一半才出現
  const gob = Object.assign(new Image(), { fetchPriority: 'high', src: new URL(`../models/icons/${I.loadGoblin ?? 'loading_goblin_run_red'}.png?v=2`, import.meta.url).href });
  // ---------- 碰撞資料 ----------
  const outline = sample(I.outline);
  const noModels = new URLSearchParams(location.search).has('nomodels');
  const blocks = I.blocks.map(b => ({ ...b, poly: b.path && sample(b.path) }));
  const bridges = (I.bridges ?? []).map(b => Array.isArray(b) ? { rect: b } : b);   // [x, y, w, h] 或 { rect, model, turn }
  const walls = (I.walls ?? []).map(w => ({ ...w, pts: sample(w.d, 3) }));
  const roads = I.roads.map(d => sample(d, 5));
  const hitBlock = (x, y, story) => blocks.some(b => (!story || (b.after || b.until) && b.below === undefined) && (!b.after || I.flags?.has(b.after)) && !(b.until && I.flags?.has(b.until)) && (b.below === undefined || G(x, y) < b.below) &&   // after：劇情旗標成立之後才擋；until：成立之後就不擋（大海星讓路、瀑布撐開）；below：地面比這個高度低的地方才擋（橫甲湖：只擋泡在水裡的地方，岸邊照地形走）。這三種都不畫方塊
    (b.ellipse ? (b.wobble !== undefined ? wobD(b.ellipse, b.wobble, x, y) < 1.05 : inEllipse(x, y, b.ellipse)) : b.rect ? inRect(x, y, b.rect) : inPoly(x, y, b.poly) || (b.pad && lineDist(x, y, b.poly) < b.pad)));   // pad：外圍多擋幾像素（只看主角中心點，尖端比身體細的話身體會穿過去）
  const gates = (I.gates ?? []).map(g => ({ ...g, open: false })); // 吊橋：走到指定標記後才放下
  // deck：[寬, 長]（地圖像素），橋面照 turn 轉過去的長方形；斜放的橋用它，才不會連旁邊的熔岩都算橋
  const onDeck = (x, y, b) => { const t = (b.turn ?? 0) * Math.PI / 180, dx = x - b.rect[0] - b.rect[2] / 2, dy = y - b.rect[1] - b.rect[3] / 2;
    return Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) < b.deck[0] / 2 && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) < b.deck[1] / 2; };
  const onBridge = (x, y) => bridges.some(b => b.deck ? onDeck(x, y, b) : inRect(x, y, b.rect)) || gates.some(g => g.open && (g.deck ? onDeck(x, y, g) : g.rect && inRect(x, y, g.rect)));   // 吊橋也只有木板上能走（2026-12-20：以前整個方框都算橋，踩得到木板旁邊的熔岩）
  const hitWall = (x, y) => !onBridge(x, y) && walls.some(w => lineDist(x, y, w.pts) < w.width / 2);
  const lands = (I.lands ?? []).map(l => ({ ...l, poly: l.path && sample(l.path) })); // 主島以外的陸地：ellipse、rect 或 path
  const inLand = (x, y, l) => l.ellipse ? inEllipse(x, y, l.ellipse) : l.rect ? inRect(x, y, l.rect) : inPoly(x, y, l.poly);
  const walkways = (I.walkways ?? []).map(w => ({ ...w, pts: sample(w.d, 3) })); // 走得過去的窄路（雲橋）
  const onLand = (x, y) => inPoly(x, y, outline) || lands.some(l => inLand(x, y, l)) ||
    walkways.some(w => lineDist(x, y, w.pts) < w.width / 2);
  const walkable = (x, y) => onLand(x, y) && !hitBlock(x, y) && !hitWall(x, y);

  // ---------- 場景 ----------
  // 3D 效果（設定頁，star:settings.gfx）：省電＝不畫影子、霧、光點（look.js），解析度 1 倍、不反鋸齒；換了之後關設定頁時重新載入
  const GFX = (() => { try { return JSON.parse(localStorage.getItem('star:settings'))?.gfx ?? 'high'; } catch { return 'high'; } })();
  const renderer = new THREE.WebGLRenderer({ antialias: GFX !== 'low', stencil: true });
  renderer.setPixelRatio(GFX === 'low' ? 1 : Math.min(devicePixelRatio, 2));
  const viewH = () => document.body.clientHeight;   // 不用 innerHeight：iPhone 從主畫面打開時會短一截（graybox.css）
  renderer.setSize(innerWidth, viewH());
  document.body.prepend(renderer.domElement);
  // 換島（傳送、上一頁）時把這一頁的 3D 記憶體還給手機：Safari 會把離開的頁面整頁留著，連跳幾座島就可能被系統關掉
  addEventListener('pagehide', () => { renderer.dispose(); renderer.forceContextLoss(); });
  addEventListener('pageshow', e => { if (e.persisted) reload(); });
  // 手機記憶體不夠時會把 3D 畫面收走，畫面停住、看起來像按什麼都沒反應（2026-12-19）：等 3 秒沒自己恢復，就帶著目前的位置重新整理。1 分鐘內只做一次
  let lost3d = false;
  const revive = () => { if (document.hidden || Date.now() - +(sessionStorage.getItem('star:revive') ?? 0) < 60000) return; sessionStorage.setItem('star:revive', Date.now()); reload(); };
  const check3d = () => setTimeout(() => { if (lost3d && !sheet.classList.contains('on')) revive(); }, 3000);   // 背包、戰鬥開著的時候不動，關掉再看（closeSheet）
  renderer.domElement.addEventListener('webglcontextlost', () => { lost3d = true; check3d(); });
  renderer.domElement.addEventListener('webglcontextrestored', () => { lost3d = false; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && lost3d) check3d(); });
  // 試玩用：程式出錯直接顯示在畫面上方（手機上看不到主控台），點一下關掉
  const oops = msg => { const d = Object.assign(document.createElement('div'), { textContent: '出錯了：' + msg }); d.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:99;padding:8px 12px;border-radius:8px;background:#b00020e6;color:#fff;font:14px Chocolate Classical Sans,system-ui;white-space:pre-wrap'; d.onclick = () => d.remove(); document.body.append(d); };
  addEventListener('error', e => { if (e.filename) oops(`${e.message}\n${e.filename.split('/').pop()}:${e.lineno}`); });   // 沒有檔名的「Script error.」是別人的腳本（iPhone 按分享鈕時 Safari 自己跑的、瀏覽器外掛），不是遊戲的錯，不顯示（2026-12-14）
  addEventListener('unhandledrejection', e => oops(String(e.reason?.stack || e.reason).slice(0, 300)));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd3ff);
  scene.fog = new THREE.Fog(0x9fd3ff, 80, 260);
  const camera = new THREE.PerspectiveCamera(60, innerWidth / viewH(), 0.1, 600);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x556644, 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.4);
  sun.position.set(80, 150, 60);
  scene.add(sun);
  // 天空（sky.js）：網址 ?sky= ＞ 島自己指定的 I.sky ＞ 手機的時間
  const sky = makeSky(THREE, { scene, camera, sun, hemi });
  sky.set(new URLSearchParams(location.search).get('sky') || I.sky || clockSky());
  const lookV2 = location.search.includes('noshadow') || GFX === 'low' ? null : makeLook({ renderer, scene, sun, sky }, new URLSearchParams(location.search).get('look') !== 'old');   // 影子和升級的畫面（2026-12-11 起預設；?look=old 看舊版比較）（look.js）
  new ResizeObserver(() => {   // 看 body 的大小，不等 resize 事件：iPhone 有時候不送
    camera.aspect = innerWidth / viewH(); camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, viewH());
  }).observe(document.body);
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('click', e => { if (e.target.closest?.('button')) sfx('ui_tap'); }, true);   // 點按鈕的聲音（2026-12-18）

  const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const flat = (geo, color, y, extra) => { const m = new THREE.Mesh(geo, mat(color, extra)); m.position.y = y; scene.add(m); return m; };
  const shapeOf = pts => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(wx(x), -wz(y))));
  // 熔岩的貼圖：暗紅的硬殼一塊一塊，殼和殼之間是發亮的黃橘色裂縫（可以無縫重複的 Voronoi，canvas 畫一次）。
  // 同一張貼圖給熔岩河、熔岩池，terrain.js 的 update 讓它慢慢流（offset）。以前是一整片平平的橘色，看不出是岩漿。
  let lavaTex = null;
  function lavaMap() {
    if (lavaTex) return lavaTex;
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), img = x.createImageData(N, N), seeds = [];
    let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 18; k++) seeds.push([rnd() * N, rnd() * N, rnd()]);
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      let d1 = 1e9, d2 = 1e9, sh = 0;
      for (const [sx, sy, v] of seeds) {
        let dx = Math.abs(px - sx), dy = Math.abs(py - sy); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy);   // 繞回來量，左右上下接得起來
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; sh = v; } else if (d < d2) d2 = d;
      }
      const crack = Math.max(0, 1 - (d2 - d1) / 4.5), hot = crack * crack, i = (py * N + px) * 4;   // 離兩塊殼一樣近＝裂縫
      img.data[i] = 70 + 40 * sh + (255 - 70 - 40 * sh) * hot; img.data[i + 1] = 18 + 14 * sh + (200 - 18) * hot * hot; img.data[i + 2] = 10 + (40 - 10) * hot * hot; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    lavaTex = new THREE.CanvasTexture(c); lavaTex.wrapS = lavaTex.wrapT = THREE.RepeatWrapping; lavaTex.colorSpace = THREE.SRGBColorSpace;
    return lavaTex;
  }
  const LAVA_TILE = 7;   // 一張熔岩貼圖蓋幾公尺
  // 2026-12-16：岩殼（map）和發亮的裂縫（emissiveMap）各用一份貼圖、在 terrain.js 用不同速度移動，看起來像底下的岩漿在流（以前同一張一起滑，幾乎看不出在動）
  const lavaLook = () => { const [a, b] = [lavaMap().clone(), lavaMap().clone()]; a.needsUpdate = b.needsUpdate = true; return { color: 0xffffff, map: a, emissive: 0xffffff, emissiveMap: b, emissiveIntensity: 0.4 }; };
  // hug（2026-12-14）：兩邊各自貼著地面（道路、小河：以前整條照中線的高度平平地鋪，路邊在斜坡上會插進地裡、切成鋸齒）
  function ribbon(pts, width, color, y, extra, wob, hug) { // 沿折線鋪一條帶子（道路、熔岩河），有地形時貼著地面；wob(公尺) → [左, 右] 寬度倍數（熔岩的黑邊粗細不一）
    const v = [], uv = [], w = width * S / 2, K = hug ? 4 : 1;   // hug：橫向切 4 段、沿路每 2.5 像素一排，每個點都貼地
    if (hug) pts = pts.flatMap((p, i) => { const q = pts[i + 1]; if (!q) return [p]; const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2.5)); return Array.from({ length: n }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[Math.max(i - 1, 0)], [bx, by] = pts[Math.min(i + 1, pts.length - 1)];
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      const X = wx(pts[i][0]), Z = wz(pts[i][1]);
      const yy = y + G(pts[i][0], pts[i][1]);
      if (i) along += Math.hypot(X - wx(pts[i - 1][0]), Z - wz(pts[i - 1][1]));
      const [kl, kr] = wob ? wob(along) : [1, 1];
      for (let k = 0; k <= K; k++) {
        const f = 1 - 2 * k / K, x = X + nx * w * (f > 0 ? kl : kr) * f, z = Z + ny * w * (f > 0 ? kl : kr) * f;
        v.push(x, hug ? y + G(mx(x), my(z)) : yy, z);
        uv.push((1 - f) * w / LAVA_TILE, along / LAVA_TILE);   // 貼圖照真的公尺數鋪（熔岩河用得到）
      }
    }
    const idx = [];
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = a + K + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat(color, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, ...extra }));
    scene.add(m); return m;
  }

  // 海（2026-12-14 重新設計；以前是一整片同一個藍色）：外海深藍、靠岸變淺變綠，外海有慢慢飄的浪紋，岸邊一圈白邊、外面兩三道白浪一道一道往岸上推。
  // 做法：先算一張「離岸多遠」的小圖（160 格見方，一格 3.75 公尺），海面的材質照它調顏色。天衡島的雲海（I.seaColor）照舊
  const seaTime = { value: 0 };
  function seaShader(sh) {
    const N = 160, SPAN = 1500, x0 = CX - SPAN / 2, y0 = CY - SPAN / 2, REACH = 75;   // 地圖像素：涵蓋 1500 px（600 公尺）見方；離岸 75 px（30 公尺）以內算靠岸
    const polys = [outline, ...lands.map(l => l.poly).filter(Boolean)].map(P => P.filter((_, i) => i % 2 === 0));   // shortcut: 橢圓、長方形的小島（lands 沒有 path 的）沒算進去，現在有海的島都沒有這種；有了再補
    const box = polys.map(P => [Math.min(...P.map(p => p[0])) - REACH, Math.max(...P.map(p => p[0])) + REACH, Math.min(...P.map(p => p[1])) - REACH, Math.max(...P.map(p => p[1])) + REACH]);
    const px = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = x0 + (i + 0.5) * SPAN / N, y = y0 + (j + 0.5) * SPAN / N; let d2 = REACH * REACH, land = false;
      polys.forEach((P, k) => {
        if (land || x < box[k][0] || x > box[k][1] || y < box[k][2] || y > box[k][3]) return;
        if (inPoly(x, y, P)) { land = true; return; }
        for (let a = P.length - 1, b = 0; b < P.length; a = b++) {
          const ex = P[b][0] - P[a][0], ey = P[b][1] - P[a][1], t = Math.min(1, Math.max(0, ((x - P[a][0]) * ex + (y - P[a][1]) * ey) / (ex * ex + ey * ey || 1)));
          d2 = Math.min(d2, (x - P[a][0] - ex * t) ** 2 + (y - P[a][1] - ey * t) ** 2);
        }
      });
      px[(j * N + i) * 4] = land ? 255 : Math.round(255 * (1 - Math.sqrt(d2) / REACH));
    }
    const near = new THREE.DataTexture(px, N, N); near.magFilter = near.minFilter = THREE.LinearFilter; near.needsUpdate = true;
    Object.assign(sh.uniforms, { seaNear: { value: near }, seaTime, seaBox: { value: new THREE.Vector3(wx(x0), wz(y0), SPAN * S) } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vSea;\nvoid main() {\n  vSea = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec2 vSea; uniform sampler2D seaNear; uniform float seaTime; uniform vec3 seaBox;\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 uv = (vSea - seaBox.xy) / seaBox.z;
        float n = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? texture2D(seaNear, uv).r : 0.0;   // 0＝外海，1＝岸邊
        float t = seaTime;
        float wob = sin(vSea.x * 0.31 + t * 0.4) * sin(vSea.y * 0.27 - t * 0.3);
        vec3 c = mix(diffuseColor.rgb, vec3(0.16, 0.56, 0.78), smoothstep(0.0, 0.55, n));   // 深藍 → 中藍
        c = mix(c, vec3(0.42, 0.84, 0.82), smoothstep(0.5, 0.95, n));                       // → 岸邊的淺綠
        float swell = sin(vSea.x * 0.22 + sin(vSea.y * 0.13 + t * 0.35) * 2.2 + t * 0.55) * sin(vSea.y * 0.19 - t * 0.4 + sin(vSea.x * 0.11) * 1.8);
        c += smoothstep(0.80, 0.93, swell) * 0.09 * (1.0 - n);                               // 外海的浪紋：一條一條淺色的亮帶慢慢飄
        float roll = fract(n * 2.6 - t * 0.11 + wob * 0.06);                                 // 往岸上推的白浪（n 越大越靠岸，所以相位往 n 大的方向跑）
        float foam = smoothstep(0.80, 0.90, roll) * (1.0 - smoothstep(0.90, 1.0, roll)) * smoothstep(0.30, 0.55, n) * (0.55 + 0.45 * sin(vSea.x * 0.9 + vSea.y * 0.7 + t));
        float edge = smoothstep(0.935 + wob * 0.015 + sin(t * 0.9) * 0.012, 0.97, n) * (1.0 - smoothstep(0.975, 1.0, n) * 0.8);   // 貼著岸的白邊，一進一退；島的外框以內（沙灘比海面低的地方）是淺水，不要整片白
        diffuseColor.rgb = mix(c, vec3(1.0), clamp(max(foam * 0.6, edge * 0.9), 0.0, 1.0));
      }`);
  }
  // I.pits（2026-12-14，海羯島採石場）：往下挖的坑，[x, y, 寬, 高]（地圖座標）。海面、平地和蓋在上面的長方形色塊都要開洞，不然坑被地面蓋住、站在坑底看不到人
  const pitHoles = sh => { for (const [x, y, w, h] of I.pits ?? []) sh.holes.push(new THREE.Path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => new THREE.Vector2(wx(a), -wz(b))))); return sh; };
  const overPit = r => (I.pits ?? []).some(([x, y, w, h]) => x >= r[0] && y >= r[1] && x + w <= r[0] + r[2] && y + h <= r[1] + r[3]);
  flat((I.pits ? new THREE.ShapeGeometry(pitHoles(new THREE.Shape([[-1000, -1000], [1000, -1000], [1000, 1000], [-1000, 1000]].map(p => new THREE.Vector2(...p))))) : new THREE.PlaneGeometry(2000, 2000)).rotateX(-Math.PI / 2), I.seaColor ?? 0x1f6fb4, I.seaColor ? -30 : -0.3, I.seaColor ? undefined : { onBeforeCompile: seaShader });
  // 有 I.terrain 的島：地面起伏、地表混色、撒樹石草（terrain.js）；沒有的島維持平的色塊
  const ground = I.terrain ? makeTerrain(I, { S, wx, wz, mx, my, outline, roads, walls, inPoly, sample, scene }) : null;
  function G(px, py) { return ground ? ground.heightAt(px, py) : 0; }   // 地圖像素座標的地面高度（公尺）
  // 陸地在模板緩衝區寫 1，地面色塊只畫在 1 的地方：海岸線不規則時色塊不會跑到海上
  const LAND = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp };
  const ZONE = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc };
  for (const l of ground ? [] : lands) {   // 有地形的島：lands 的顏色、岩壁都在地形裡
    if (l.ellipse) {
      const [cx, cy, rx, ry] = l.ellipse;
      flat(new THREE.CylinderGeometry(1, 0.6, 3, 40).scale(rx * S, 1, ry * S).translate(wx(cx), -1.5, wz(cy)), l.color, 0, LAND);
    } else if (l.rect) {
      const [x, y, w, h] = l.rect;
      flat(new THREE.BoxGeometry(w * S, 3, h * S).translate(wx(x + w / 2), -1.5, wz(y + h / 2)), l.color, 0, LAND);
    } else flat(new THREE.ShapeGeometry(shapeOf(l.poly)).rotateX(-Math.PI / 2), l.color, 0.005, LAND);
  }
  if (!ground) flat(new THREE.ShapeGeometry(pitHoles(shapeOf(outline))).rotateX(-Math.PI / 2), 0xe7cf95, 0, LAND);
  I.zones.forEach((z, i) => {
    if (ground && !z.checker) return;   // 有地形的島：區域顏色在地形裡，只有方格地板另外鋪（2026-12-17，天衡島廣場；那一區要給 dip 壓平）
    const y = ground ? G(...(z.ellipse ?? [z.rect[0] + z.rect[2] / 2, z.rect[1] + z.rect[3] / 2])) + 0.04 : 0.01 * (i + 1), ZN = ground ? undefined : ZONE;
    const m = z.path ? flat(new THREE.ShapeGeometry(shapeOf(sample(z.path))).rotateX(-Math.PI / 2), z.color, y, ZN)
      : z.ellipse ? flat(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(z.ellipse[2] * S, 1, z.ellipse[3] * S).translate(wx(z.ellipse[0]), 0, wz(z.ellipse[1])), z.color, y, ZN)
      : overPit(z.rect) ? flat(new THREE.ShapeGeometry(pitHoles(shapeOf([[z.rect[0], z.rect[1]], [z.rect[0] + z.rect[2], z.rect[1]], [z.rect[0] + z.rect[2], z.rect[1] + z.rect[3]], [z.rect[0], z.rect[1] + z.rect[3]]]))).rotateX(-Math.PI / 2), z.color, y, ZN)
      : flat(new THREE.PlaneGeometry(z.rect[2] * S, z.rect[3] * S).rotateX(-Math.PI / 2).translate(wx(z.rect[0] + z.rect[2] / 2), 0, wz(z.rect[1] + z.rect[3] / 2)), z.color, y, ZN);
    m.renderOrder = 1; // 陸地先畫
    if (z.checker) {   // 方格地板（2026-12-14）：checker＝[另一個顏色, 一格幾公尺]，只給橢圓、長方形用（UV 是 0～1）
      const c = document.createElement('canvas'), g = c.getContext('2d'), [w, h] = z.ellipse ? [z.ellipse[2] * 2, z.ellipse[3] * 2] : [z.rect[2], z.rect[3]];
      c.width = c.height = 2; g.fillStyle = '#' + new THREE.Color(z.color).getHexString(); g.fillRect(0, 0, 2, 2); g.fillStyle = '#' + new THREE.Color(z.checker[0]).getHexString(); g.fillRect(0, 0, 1, 1); g.fillRect(1, 1, 1, 1);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.magFilter = map.minFilter = THREE.NearestFilter; map.generateMipmaps = false; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(w * S / z.checker[1] / 2, h * S / z.checker[1] / 2);
      m.material.map = map; m.material.color.set(0xffffff); m.material.needsUpdate = true;
    }
  });
  roads.forEach(pts => ribbon(pts, I.roadWidth ?? 11, 0xf1e2bd, 0.1, undefined, undefined, true));
  walkways.forEach(w => ribbon(w.pts, w.width, w.color ?? 0xffffff, 0.12, undefined, undefined, true));
  // 熔岩的黑邊（2026-12-13）：熔岩河兩岸、熔岩池一圈冷掉的黑色硬殼，寬度忽粗忽細，看起來才像一條流動的河，不是貼在地上的一片
  const crust = (pts, width, seed) => ribbon(pts, width, 0x2a1a14, 0.06, { polygonOffsetFactor: -1 }, a => [1.2 + 0.22 * Math.sin(a * 0.55 + seed) + 0.12 * Math.sin(a * 1.7 + seed * 3), 1.2 + 0.22 * Math.sin(a * 0.43 + seed * 2) + 0.12 * Math.sin(a * 1.9 + seed)]);
  walls.forEach((w, i) => { if (w.lava) crust(w.pts, w.width, i * 1.7); });
  blocks.forEach((b, i) => { if (b.lava && b.ellipse && b.y === undefined) { const [cx, cy, rx, ry] = b.ellipse, r = a => b.wobble !== undefined ? wobR(b.wobble, a) : 1, ring = Array.from({ length: 73 }, (_, k) => { const a = k / 72 * 6.2832; return [cx + Math.cos(a) * rx * r(a), cy + Math.sin(a) * ry * r(a)]; }); crust(ring, 9, i + 0.3); } });   // 一圈，一半壓在熔岩下面
  // 有 h 的牆（橫甲島西崖的斷崖、瀑布前的岩壁，2026-12-14）：堆成一道矮石牆。以前只是地上一條深色的帶子，看起來像路卻走不過去。橋、坡道經過的地方留缺口
  for (const w of walls) if (w.h) {
    const v = [], idx = [], hw = w.width * S / 2, P = w.pts, cut = P.map(([x, y]) => bridges.some(b => inRect(x, y, b.rect ?? b)) || gates.some(g => g.rect && inRect(x, y, g.rect)));
    P.forEach(([px, py], i) => {
      const [ax, ay] = P[Math.max(i - 1, 0)], [bx, by] = P[Math.min(i + 1, P.length - 1)], l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l;
      const X = wx(px), Z = wz(py), top = G(px, py) + w.h * (0.85 + 0.3 * Math.sin(i * 1.7) * Math.sin(i * 0.61));   // 牆頂高高低低
      for (const [k, t] of [[1, 0], [0.55, 1], [-0.55, 1], [-1, 0]]) { const x = X + nx * hw * k, z = Z + ny * hw * k; v.push(x, t ? top : G(mx(x), my(z)) - 0.3, z); }
      if (i && !cut[i] && !cut[i - 1]) for (let s = 0; s < 3; s++) { const a = (i - 1) * 4 + s, b = i * 4 + s; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, mat(w.color, { side: THREE.DoubleSide, flatShading: true })));
  }
  walls.forEach(w => ground?.lavaMats.push(ribbon(w.pts, w.width, w.color, 0.1, w.lava ? lavaLook() : { emissive: w.color, emissiveIntensity: 0.4 }).material));   // lava：熔岩的貼圖
  // 3D 建築（models/buildings）：blocks、bridges、gates 加 model 就把方塊換成模型（碰撞照舊），I.props 是沒有方塊的模型
  // turn＝正面轉幾度（0＝朝地圖下方，90＝朝右），或 face＝正面朝向地圖上的哪一點；part＝只取模型裡的一個物件（小道具）；r＝擋路的半徑（公尺）；drape＝貼著地形高低（斜坡上的東西）
  // 路牌上的字：p.signs＝[上面那塊, 下面那塊] 的地名；木牌的高度和指的方向照 yj_landmarks.py、hj_landmarks.py 的 signpost（+1＝模型的 +x）
  const BOARDS = { yj_props: [[3.2, -1], [2.2, 1]], hj_props: [[3.3, 1], [2.35, -1]] };
  function signText(m, p) {
    (BOARDS[p.model] ?? []).forEach(([h, d], i) => {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = 256; c.height = 64;
      g.font = '700 40px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#3a2412';
      g.fillText(p.signs[i] ?? '', 128, 34, 236);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true });
      for (const [z, ry] of [[0.37, 0], [0.11, Math.PI]]) {   // 木牌前面在 z 0.33～0.35，後面 0.14～0.15   // 正面、背面各一片（背面轉過來，字才不會左右相反）
        const t = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), mat);
        t.position.set(0.55 * d, h, z); t.rotation.y = ry; m.add(t);
      }
    });
  }
  async function addModel(o, x, y) {   // x, y：地圖像素座標的中心
    let m = await loadProp(o.model);
    if (o.part) {
      const p = m.getObjectByName(o.part), q = m.getObjectByName(o.part + '_open'); p.position.set(0, 0, 0); m = new THREE.Group().add(p);
      if (q) { q.position.set(0, 0, 0); m.add(q); (o.setOpen = v => { q.visible = v; p.visible = !v; })(!!o.opened); }   // 寶箱：關著的、打開的兩個模型換著顯示（2026-12-14）
    }
    m.position.set(wx(x), o.y ?? G(x, y), wz(y));   // y：直接給高度（公尺），例如浮在海面上的沉船
    m.rotation.y = o.face ? Math.atan2(wx(o.face[0]) - wx(x), wz(o.face[1]) - wz(y)) : (o.turn ?? 0) * Math.PI / 180;
    scene.add(m);
    if (o.drape) {   // drape：每個頂點照地形高低往上下推（醒來的海邊放在往海裡斜的沙灘上，坑和漂流木要貼著地）
      m.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      m.traverse(c => {
        if (!c.isMesh) return;
        c.geometry = c.geometry.clone();   // 複製一份，不動快取裡的網格
        const pos = c.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          c.localToWorld(v.fromBufferAttribute(pos, i));
          v.y += G(mx(v.x), my(v.z)) - m.position.y;
          c.worldToLocal(v); pos.setXYZ(i, v.x, v.y, v.z);
        }
        c.geometry.computeVertexNormals(); c.geometry.computeBoundingSphere();
      });
    }
    return m;
  }
  function drawbridge(m) {   // 吊橋：plank 繞轉軸收起來（rotation.x = -90°），兩條鐵鍊一直連著木板末端的鐵環；回傳每格要呼叫的放下動畫
    const plank = m.getObjectByName('plank'), chains = ['chain_L', 'chain_R'].map(n => m.getObjectByName(n)), Y = new THREE.Vector3(0, 1, 0);
    m.updateMatrixWorld(true);
    for (const c of chains) {   // 網格最遠的點＝鐵環；把網格轉成沿 +Y 伸出去，之後只要轉方向、拉長 y
      const pos = c.geometry.attributes.position, v = new THREE.Vector3(), far = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) if (v.fromBufferAttribute(pos, i).lengthSq() > far.lengthSq()) far.copy(v);
      c.userData.len = far.length();
      c.userData.ring = plank.worldToLocal(c.localToWorld(far.clone()));
      const q = new THREE.Quaternion().setFromUnitVectors(far.normalize(), Y);
      for (const o of [c, ...c.children]) o.geometry = o.geometry.clone().applyQuaternion(q);   // 複製一份，不動快取裡的網格
    }
    let t = 0;
    const end = new THREE.Vector3();
    const update = dt => {
      t = Math.min(1, t + dt / 2.5);
      plank.rotation.x = -Math.PI / 2 * (1 - t * t * (3 - 2 * t));
      plank.updateMatrixWorld();
      for (const c of chains) {
        c.parent.worldToLocal(plank.localToWorld(end.copy(c.userData.ring))).sub(c.position);
        c.scale.y = end.length() / c.userData.len;
        c.quaternion.setFromUnitVectors(Y, end.normalize());
      }
    };
    update(0);
    return dt => (update(dt), t);   // 回傳放下的進度（1＝放平了）
  }
  function chainWalls(m) {   // 放平以後，鐵鍊比主角矮的那一段擋路（2026-12-20：以前鐵鍊從頭上穿過去）；絞盤那頭比人高，從底下走過去
    for (const n of ['chain_L', 'chain_R']) {
      const c = m.getObjectByName(n), a = m.getObjectByName('plank').localToWorld(c.userData.ring.clone()), b = c.getWorldPosition(new THREE.Vector3());
      b.lerpVectors(a, b, Math.min(1, 1.4 * CHAR / (b.y - a.y)));   // 主角連頭髮高 1.4 × CHAR
      solids.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.35, always: true });
    }
  }
  // 模型旁邊同名的 json（models/buildings/<model>.json）：walls 擋路的線段、stairs／top／decks 走得上去的樓梯和平台、gate 會開的大門
  const solids = [], decks = [], areas = [], cores = [];
  const occluders = [], occlude = m => { m.updateMatrixWorld(true); m.userData.box = new THREE.Box3().setFromObject(m); occluders.push(m); };   // 會擋住鏡頭的建築（鏡頭那段在下面 unblock）
  const segDist = (x, z, s) => {
    const dx = s.bx - s.ax, dz = s.bz - s.az, L = dx * dx + dz * dz, t = L ? THREE.MathUtils.clamp(((x - s.ax) * dx + (z - s.az) * dz) / L, 0, 1) : 0;
    return [Math.hypot(x - s.ax - dx * t, z - s.az - dz * t), t];
  };
  const deckList = (d, W, base) => [   // json 的 stairs（[x, z, y] 一串點）、top（平台多邊形＋topY）→ 走得上去的面
    ...(d.stairs ? [{ path: d.stairs.map(([x, z, y]) => [...W(x, z), base + y]), half: (d.stairWidth ?? 1.5) / 2 }] : []),
    ...(d.flights ?? []).map(p => ({ path: p.map(([x, z, y]) => [...W(x, z), base + y]), half: (d.stairWidth ?? 1.5) / 2 })),   // flights：第二座以後的樓梯（天衡島宿屋左右兩座）
    ...(d.top ? [{ poly: d.top.map(p => W(...p)), y: base + d.topY }] : []),
    ...(d.decks ?? []).map(k => ({ poly: k.poly.map(p => W(...p)), y: base + k.y }))];   // decks：好幾層平台（傳送石的兩階石台）
  const inPolyXZ = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  async function addShape(o, m) {
    if (o.part) return;
    const d = await get(new URL(`../models/buildings/${o.model}.json`, import.meta.url)).then(r => r.json()).catch(() => null);
    if (!d || d.none) return;   // none：這棟沒有牆和樓梯的資料，照地圖上的圓擋路（檔案放著只是不讓瀏覽器一直問不存在的檔）
    const c = Math.cos(m.rotation.y), sn = Math.sin(m.rotation.y), base = m.position.y;
    const W = (x, z) => [m.position.x + x * c + z * sn, m.position.z - x * sn + z * c];   // 模型座標 → 世界座標
    const seg = ([x1, z1, x2, z2, t = 0.3], extra) => { const [ax, az] = W(x1, z1), [bx, bz] = W(x2, z2); return { ax, az, bx, bz, r: t / 2, ...extra }; };
    const dot = ([x, z, r]) => { const [X, Z] = W(x, z); return { ax: X, az: Z, bx: X, bz: Z, r, always: true }; };   // always：站在平台上也會擋（火盆、柱子）
    const mine = (d.walls ?? []).map(w => seg(w)); solids.push(...mine);
    // 門口石階盡頭的那道牆（門）：站在石階上平常不看牆，所以身體會穿進門裡，再往前還能走進空的屋子裡（2026-12-14）→ 石階最後一段往前延伸 1.5 公尺碰到的牆標成 door，站在石階上也擋
    const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    for (const P of [d.stairs, ...(d.flights ?? [])].filter(Boolean)) {
      const [x1, z1] = P.at(-2), [x2, z2] = P.at(-1), l = Math.hypot(x2 - x1, z2 - z1) || 1, a = W(x1, z1), b = W(x2 + (x2 - x1) / l * 1.5, z2 + (z2 - z1) / l * 1.5);
      for (const s of mine) { const p = [s.ax, s.az], q = [s.bx, s.bz]; if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) s.door = true; }
    }
    for (const p of d.pillars ?? []) solids.push(dot(p));
    for (const k of ['bowl', 'pole']) if (d[k]) solids.push(dot(d[k]));   // 烽火台頂上的火盆、旗竿
    decks.push(...deckList(d, W, base));
    if (d.core) cores.push({ x: m.position.x, z: m.position.z, base, c: d.core });   // 烽火台的塔身：[地面半徑, 塔頂半徑, 塔頂高, 多高以下才擋]（2026-12-13：以前塔身沒有碰撞，從低的石階往裡走會掉進塔身裡出不來）
    if (d.walls) { const b = new THREE.Box3().setFromObject(m), r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2; areas.push([m.position.x, m.position.z, r]); }   // 模型範圍內不看地圖的方塊，改看 walls
    if (o.hit) o.hit.r = 0;   // 有 json 就不用原本那個大圓
    if (d.gate && o.opensAt) {   // 大門：關著時擋路，opensAt 的標記都走過就往裡面打開
      const g = { opensAt: o.opensAt, note: o.note, open: false, t: 0 };
      for (const s of d.gate) solids.push(seg(s, { gate: g }));
      const doors = Object.entries(d.gateOpen ?? {}).map(([n, a]) => [m.getObjectByName(n), a]).filter(([x]) => x);
      g.lower = dt => { g.t = Math.min(1, g.t + dt / 2); for (const [x, a] of doors) x.rotation.y = a * THREE.MathUtils.smoothstep(g.t, 0, 1); };
      gates.push(g);
      openGates();   // 模型比讀檔晚載完：條件（劇情旗標）已經成立的門要補開，不然讀檔後角鬥場大門關著
    }
  }
  // 柱子（always，圓點）多留 0.5（身體半徑 0.35＋一點），牆照舊 0.7。2026-12-14：柱子以前也是 0.7，門口石階旁的柱子、繩圈把石階吃掉一半，偏一邊走上去會卡在第一階（鎮長家只剩中間 0.8 公尺走得上去）
  const hitSolid = (x, z, all) => solids.some(s => (all || s.always) && !s.gate?.open && segDist(x, z, s)[0] < s.r + (s.always ? 0.5 : 0.7));
  function deckAt(x, z, cur, list = decks) {   // 站在樓梯、平台上的高度；重疊時取最接近現在高度的那個（螺旋樓梯）
    let y = null;
    for (const d of list) {
      let h = null;
      if (d.poly) { if (inPolyXZ(x, z, d.poly)) h = d.y; }
      else for (let i = 1, best = Infinity; i < d.path.length; i++) {
        const [a, b] = [d.path[i - 1], d.path[i]], [dd, t] = segDist(x, z, { ax: a[0], az: a[1], bx: b[0], bz: b[1] });
        if (d.near) { if (dd < d.half - 0.25 && dd < best) { best = dd; h = a[2] + (b[2] - a[2]) * t; } continue; }   // 拱橋：取最近的那一段（橋面很寬，好幾段都夠近）
        if (dd < d.half - 0.25) { const hh = a[2] + (b[2] - a[2]) * t; if (h === null || Math.abs(hh - cur) < Math.abs(h - cur)) h = hh; }   // 留一點身體寬，不會貼進塔身（2026-12-12 從 0.5 放寬：樓梯看起來 2.3 公尺寬，能走的只有 1.3 公尺，南烽火台很容易卡住）
      }
      if (h !== null && (y === null || Math.abs(h - cur) < Math.abs(y - cur))) y = h;
    }
    return y;
  }
  function stairMid(x, z, cur) {   // 站在樓梯上卡住時：最近的樓梯中線上的點（高度要差不多，螺旋樓梯上下層不算）＋那一段往上的方向 [x, z, 方向x, 方向z]
    let best = null, bd = Infinity;
    for (const d of decks) if (d.path) for (let i = 1; i < d.path.length; i++) {
      const [a, b] = [d.path[i - 1], d.path[i]], [dd, t] = segDist(x, z, { ax: a[0], az: a[1], bx: b[0], bz: b[1] });
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (dd < bd && dd < d.half + 0.5 && Math.abs(a[2] + (b[2] - a[2]) * t - cur) < 0.8) { bd = dd; best = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
    }
    return best;
  }
  const propHits = [];
  for (const p of I.props ?? []) {
    if (p.r) propHits.push(p.hit = { x: wx(p.at[0]), z: wz(p.at[1]), r: p.r });
    if (!p.model) continue;   // 沒有模型的：只是地形上已經有的東西（草堆）可以查看（2026-12-14）
    if (!noModels) addModel(p, ...p.at).then(m => {
      p.obj = m;
      if (p.signs) signText(m, p);
      if (!p.r && p.part) {   // 小道具（椅子、路牌、花圃…）沒給 r：照模型大小擋路，主角不會穿過去
        const sz = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
        propHits.push(p.hit = { x: wx(p.at[0]), z: wz(p.at[1]), r: Math.max(sz.x, sz.z) * 0.4 });
      }
      const sz = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
      if (Math.max(sz.x, sz.y, sz.z) > 6) occlude(m);   // 大的道具（訓練場、瞭望台）也會擋鏡頭；木桶、路牌不算
      return addShape(p, m);
    });
  }
  for (const b of bridges) {
    const [x, y, w, h] = b.rect;
    if (b.model && !noModels) addModel(b, x + w / 2, y + h / 2).then(m => bridgeDeck(b, m));
    else flat(new THREE.BoxGeometry(w * S, 0.4, h * S).translate(wx(x + w / 2), 0, wz(y + h / 2)), 0x7a5a3a, 0.2 + G(x + w / 2, y + h / 2));
  }
  // 拱橋（2026-12-13）：沿橋身中線往下打射線量橋面高度，當成一條走得上去的「樓梯」：上橋、下橋會跟著拱起來（以前照地面高度平平地走過去）
  function bridgeDeck(b, m, part = m) {   // part：只量模型的這一塊（吊橋的木板）
    if (!b.deck) return;
    m.updateMatrixWorld(true);
    const t = (b.turn ?? 0) * Math.PI / 180, L = b.deck[1] * S / 2 + 1, cx = wx(b.rect[0] + b.rect[2] / 2), cz = wz(b.rect[1] + b.rect[3] / 2), rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), path = [];
    for (let l = -L; l <= L + 1e-6; l += 0.5) {
      const X = cx + Math.sin(t) * l, Z = cz + Math.cos(t) * l;
      rc.set(new THREE.Vector3(X, m.position.y + 30, Z), down); const hit = rc.intersectObject(part, true)[0];
      path.push([X, Z, Math.max(hit ? hit.point.y : -Infinity, G(mx(X), my(Z)))]);   // 橋頭貼地：比地面低的地方照地面
    }
    decks.push({ path, half: b.deck[0] * S / 2, near: true });
  }
  for (const g of gates) {
    const [x, y, w, h] = g.rect;
    g.mesh = flat(new THREE.BoxGeometry(w * S, 4, h * S).translate(wx(x + w / 2), 2, wz(y + h / 2)), 0x4a3220, G(x + w / 2, y + h / 2));
    if (g.model && !noModels) {
      // 2026-12-14：吊橋架在兩岸比較高的那一邊（以前照河中間的高度放，木板比兩岸的路低、陷在路裡面）；放平之後木板是走得上去的橋面
      if (g.deck) { const t = (g.turn ?? 0) * Math.PI / 180, L = g.deck[1] / 2; g.y ??= Math.max(...[-L, L].map(l => G(x + w / 2 + Math.sin(t) * l, y + h / 2 + Math.cos(t) * l))); }
      addModel(g, x + w / 2, y + h / 2).then(m => { g.mesh.visible = false; const low = drawbridge(m); g.lower = dt => { if (low(dt) >= 1 && g.deck && !g.decked) { g.decked = true; bridgeDeck(g, m, m.getObjectByName('plank')); chainWalls(m); } }; return addShape(g, m); });
    }
  }
  for (const b of blocks) {
    if (b.after || b.until) continue;
    const h = b.h || 0.15, extra = b.lava ? lavaLook() : b.h ? {} : { emissive: b.color, emissiveIntensity: 0.5 };
    let geo;
    if (b.lava && b.ellipse && b.y !== undefined && ground) {   // 熔岩池（2026-12-16）：平平一片放在窪地（焰角島.html 的 dip 區域）裡、比岸低，邊緣不規則，岸邊的斜坡自然蓋住它的邊（以前是放在斜坡上的一塊圓柱，看起來像大圓盤）
      const [cx, cy, rx, ry] = b.ellipse, k = 1.25, pts = Array.from({ length: 72 }, (_, i) => { const a = i / 72 * 6.2832, r = k * (b.wobble !== undefined ? wobR(b.wobble, a) : 1); return [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]; });
      geo = new THREE.ShapeGeometry(shapeOf(pts)).rotateX(-Math.PI / 2);
      const u = geo.attributes.uv, P = geo.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, P.getX(i) / LAVA_TILE, P.getZ(i) / LAVA_TILE);
      const pool = flat(geo, 0xffffff, b.y, extra); pool.material.userData.pool = true; ground.lavaMats.push(pool.material); continue;
    }
    if (b.ellipse) { const [cx, cy, rx, ry] = b.ellipse; geo = new THREE.CylinderGeometry(1, 1, h, 40).scale(rx * S, 1, ry * S).translate(wx(cx), h / 2, wz(cy));
      if (b.lava) { const u = geo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * rx * S * 2 / LAVA_TILE, u.getY(i) * ry * S * 2 / LAVA_TILE); } }
    else if (b.rect) { const [x, y, w, hh] = b.rect; geo = new THREE.BoxGeometry(w * S, h, hh * S).translate(wx(x + w / 2), h / 2, wz(y + hh / 2)); }
    else geo = new THREE.ExtrudeGeometry(shapeOf(b.poly), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
    geo.computeBoundingBox(); const ctr = geo.boundingBox.getCenter(new THREE.Vector3());
    const box = flat(geo, b.lava ? 0xffffff : b.color, ground ? G(mx(ctr.x), my(ctr.z)) - (b.h ? 1 : -0.1) : 0, extra);   // 有地形時建築底部埋進地面一點
    if (b.lava) ground?.lavaMats.push(box.material);
    if (b.model && !noModels) addModel(b, mx(ctr.x), my(ctr.z)).then(m => { box.visible = false; occlude(m); return addShape(b, m); }, e => { occlude(box); console.warn(b.model, e); });   // 載不到就留著方塊
    else if (b.h) occlude(box);   // 沒高度的是地上的色塊，不算
  }

  // 樹（森林區隨機撒，避開道路），會擋路
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const trees = [];
  for (const f of ground ? [] : I.forests ?? []) {   // 有地形時樹由 terrain.js 撒
    const [cx, cy, rx, ry] = f.ellipse;
    for (let k = 0, n = 0; n < f.count && k < f.count * 20; k++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
      const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
      if (walkable(x, y) && roads.every(p => lineDist(x, y, p) > 14)) { trees.push(new THREE.Vector3(wx(x), 0, wz(y))); n++; }
    }
  }
  const trunk = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 5, 7).translate(0, 2.5, 0), mat(0x2f5a2a, { flatShading: true }), trees.length);
  trees.forEach((p, i) => trunk.setMatrixAt(i, new THREE.Matrix4().setPosition(p)));
  scene.add(trunk);

  // 標記：地上圓圈＋柱子＋名牌
  function label(text, color) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 512; c.height = 128;
    g.font = '700 56px Chocolate Classical Sans,system-ui,"Noto Sans TC",sans-serif';
    g.fillStyle = color; g.beginPath(); g.roundRect(4, 14, 504, 100, 50); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 66);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthTest: false }));
    s.scale.set(8, 2, 1); s.renderOrder = 10;
    return s;
  }
  const markers = I.markers.map(m => {
    const p = new THREE.Vector3(wx(m.at[0]), 0, wz(m.at[1])), r = m.r ?? 5;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.4, r, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: m.color, transparent: true, opacity: 0.7 }));
    const gy = G(...m.at);
    if (!I.formal) {   // formal：當正式版的島，不畫灰盒的標竿（地上的圈、圓柱、編號牌）；標記本身照樣用來開門、判斷傳送石
      ring.position.copy(p).y = 0.15 + gy; scene.add(ring);
      if (m.mid) flat(new THREE.BoxGeometry(3, 3, 3).translate(p.x, 1.5, p.z), 0xd6336c, gy);
      else flat(new THREE.CylinderGeometry(0.25, 0.25, 6, 8).translate(p.x, 3, p.z), m.color, gy);
      const s = label(`${circled(m.n)} ${m.name}`, m.color);
      s.position.set(p.x, (m.mid ? 6 : 9) + gy, p.z); scene.add(s);
    }
    return { ...m, p, r, inside: false };
  });

  // 玩家
  const player = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 0.7, 4, 10).translate(0, 0.8, 0), mat(0xff7a3c));
  const home = markers.find(m => m.n === I.spawn).p;
  player.position.copy(home).z += 3; scene.add(player); // 站在柱子南邊，不要卡在柱子裡
  if (I.resume?.x != null) { player.position.set(I.resume.x, 0, I.resume.z); player.rotation.y = I.resume.ry ?? 0; }   // 中斷記錄：從上次站的地方接著玩（save.js）
  // 從別的島傳送過來（warp.js）：一打開就是星圖，不出現說明畫面；島載完才淡出、主角從星光裡聚回來
  const inc = incoming(), arriveMap = inc?.to === I.name ? starMap(inc.from, inc.to, { arrived: true }) : null;
  if (arriveMap) { document.getElementById('help')?.remove(); player.scale.setScalar(0.001); } else setIncoming(null);
  let fx = null;

  // 3D 角色：玩家換成主角模型（?hero=girl 換女主角），I.cast 的角色擺在地圖上（?nomodels 全部不載，比較 fps）
  // shortcut: 角色不會擋路、巡邏只在兩點間來回，之後做正式的 NPC／怪物 AI 時換掉
  const params = new URLSearchParams(location.search), actors = [];
  const stats = save.hero();   // 主角的 HP、MP、星砂、道具、裝備（save.js；背包、商店頁也讀寫同一份）
  // 遊玩時間（2026-12-12，量一座島要玩多久）：畫面開著才算，每 5 秒記一次（戰鬥、商店頁開著也算）；全部的記在 star:hero.play，每座島的記在 playIsle（秒）
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    stats.play = (stats.play ?? 0) + 5; (stats.playIsle ??= {})[I.name] = (stats.playIsle[I.name] ?? 0) + 5;
    const h = save.hero(); h.play = stats.play; h.playIsle = stats.playIsle; save.saveHero(h);   // 只改時間，其他照存檔（戰鬥頁、背包頁可能剛寫過）
  }, 5000);
  let hero = null, look = Object.keys(stats.look).length ? stats.look : null;
  // 換裝備：背包頁（iframe）換上、卸下時傳 { heroLook: { staff, robe, shoes } } 過來，主角馬上跟著換；背包頁自己會把外觀存進存檔
  // noStaff：劇情把法杖寄放在別人那裡（天衡島的衡匠），主角空手；拿回來時 look 還沒有（沒換過裝備）就換回見習法杖
  const wear = () => { if (!hero) return; const off = I.noStaff?.(); if (off || look || wear.off) hero.userData.setStaff(off ? null : look?.staff ?? 'w_apprentice'); wear.off = off; if (!look) return; hero.userData.setRobe(look.robe); hero.userData.setShoes(look.shoes); };
  addEventListener('message', e => { if (e.origin === location.origin && e.data?.heroLook) { look = e.data.heroLook; wear(); } });
  if (!params.has('nomodels')) {
    loadHero(save.heroKind()).then(h => { hero = h; h.scale.setScalar(CHAR); player.material.visible = false; player.add(h); wear(); });
    for (const c of I.cast ?? []) loadHero(c.kind, { hue: c.hue }).then(h => {   // hue：借別的模型換色當替身（還沒做模型的島）
      const a = { ...c, h, p: new THREE.Vector3(wx(c.at[0]), 0, wz(c.at[1])), t: 0, rest: c.to ? c.anim ?? 'walk' : c.anim ?? 'idle' };
      if (c.to) { a.q = new THREE.Vector3(wx(c.to[0]), 0, wz(c.to[1])); h.userData.play(c.anim ?? 'walk'); a.sneak = c.sneak ?? /^goblin/.test(c.kind); }   // sneak：哥布林偷偷摸摸地走（sneak()）
      else if (c.anim) h.userData.play(c.anim);   // 站著的角色也可以一直做某個動作（居民的招牌動作）
      const look = c.face ? new THREE.Vector3(wx(c.face[0]), 0, wz(c.face[1])) : a.q;
      if (look) h.rotation.y = Math.atan2(look.x - a.p.x, look.z - a.p.z);
      h.scale.setScalar((c.scale ?? 1) * CHAR);
      h.position.copy(a.p); scene.add(h); actors.push(a);
      a.r = bodyRadius(h);
    });
  }

  // 自我檢查：出生點和非鎖住的標記都要站得上去
  console.assert(walkable(mx(home.x), my(home.z)), '出生點不能走');
  for (const m of markers) if (!m.locked) console.assert(walkable(...m.at), `${m.n} ${m.name} 站不上去`);

  // ---------- 輸入（和遊戲原型相同） ----------
  const input = { x: 0, y: 0 }, keys = {};
  addEventListener('keydown', e => { keys[e.code] = true; });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });   // 切到別的視窗時放開的鍵收不到
  fastTap('button,#dlg');
  const $ = id => document.getElementById(id);
  const stick = $('stick'), knob = $('knob');
  applyStick(stick);   // 設定頁的搖桿大小、高度
  const releaseStick = bindStick(stick, knob, 45, (x, y) => { input.x = x; input.y = -y; });   // 2026-12-19：改用 touch.js，手指放開沒收到也會自己回到中間
  let yaw = 0, pitch = 0.45, camId = null, lastX = 0, lastY = 0;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { if (camId !== null) return; camId = e.pointerId; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(camId); });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId !== camId) return;
    yaw -= (e.clientX - lastX) * 0.006;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lastY) * 0.004, 0.05, 1.3);
    lastX = e.clientX; lastY = e.clientY;
  });
  onLost(cv, id => { if (id === undefined || id === camId) camId = null; });

  // ---------- 計時與紀錄 ----------
  let total = 0, dist = 0, last = null, fps = 60;
  const seen = new Set(); // 走過的標記
  const log = [];
  function addLog(text) { log.unshift(text); $('log').innerHTML = log.slice(0, 6).map(t => `<div>${t}</div>`).join(''); }
  function checkMarkers() {
    for (const m of markers) {
      const inside = Math.hypot(player.position.x - m.p.x, player.position.z - m.p.z) < m.r;
      if (inside && !m.inside) {
        if (last && last.n !== m.n) addLog(`${circled(last.n)}→${circled(m.n)} ${(total - last.t).toFixed(1)} 秒・${Math.round(dist - last.d)} 公尺`);
        last = { n: m.n, t: total, d: dist };
        seen.add(m.n);
        openGates();
      }
      m.inside = inside;
    }
  }
  // 背景音樂：這座島的曲子；解封前變暗（海羯島解封前照設計不放，只有礦坑和大鐘的聲音，那些環境音還沒做）。劇情旗標一變（openGates）就重看一次
  const ISLE_BGM = { 橫甲島: 'bgm_isle_hengjia', 天衡島: 'bgm_isle_tianheng', 鬃王島: 'bgm_isle_zongwang', 鎏蹄島: 'bgm_isle_liuti' };   // 沒列的島都用「雲之小鎮」（bgm_isle_hengjia，2026-12-19）
  // 2026-12-19：道具店、工坊、宿屋、村長家（橫甲叫鎮長家、海羯叫工會長家）裡面放各島共用的室內曲，不變暗；海羯島解封前室內也不放
  // 走近流浪商人的攤位（10 公尺內，走出 14 公尺才換回來）放他自己的曲子，不變暗。解封後那天晚上他坐在山頂看星星，那裡照放島上的曲子
  let room = null, stall = false;
  function nearStall() {
    const a = !room && actors.find(a => a.kind === 'merchant' && a.h.visible !== false);
    const on = !!a && Math.hypot(a.h.position.x - player.position.x, a.h.position.z - player.position.z) < (stall ? 14 : 10);
    if (on !== stall) { stall = on; isleMusic(); }
  }
  function isleMusic() {
    const lit = !!ISLES.find(i => i.name === I.name)?.sealed?.(), inside = /道具店|工坊|宿屋|[村鎮]長家|工會長家/.test(room?.name);
    bgm.dim(!lit); bgm.home(I.name === '焰角島' && !I.flags?.has('yj.woke') ? 'bgm_beach'   // 剛在海邊醒來：只有海浪，朔走了才放島上的曲子
      : I.name === '海羯島' && !lit ? null : inside ? 'bgm_shop' : stall && !lit ? 'bgm_merchant' : ISLE_BGM[I.name] ?? 'bgm_isle_hengjia');
  }
  isleMusic();
  function openGates() {   // opensAt 可以是一個標記，或「全部都走過」的一串標記；字串是劇情旗標（I.flags，見 story.js）
    isleMusic();
    for (const g of gates) if (!g.open && [].concat(g.opensAt).every(n => typeof n === 'string' ? !!I.flags?.has(n) : seen.has(n))) {
      g.open = true; if (g.mesh) { g.mesh.scale.y = 0.1; g.mesh.material.color.set(0x7a5a3a); }
      addLog(g.note);
    }
  }
  $('home').addEventListener('click', () => { if (busy || talking) return; if (room) leaveRoom(); player.position.copy(home).z += 3; last = null; for (const m of markers) m.inside = false; addLog('回到傳送石'); });
  $('clear').addEventListener('click', () => { log.length = 0; $('log').innerHTML = ''; });

  // 小地圖：直接借用平面草圖的 SVG
  track(get(I.map)).then(r => r.text()).then(html => {
    const svg = new DOMParser().parseFromString(html, 'text/html').querySelector('svg');
    if (svg) $('mini').prepend(svg);
    // 地圖上 data-after="旗標" 的圖形：劇情旗標成立才顯示（橫甲島解封後潮灘變成湖，2026-12-14）
    const marks = svg ? [...svg.querySelectorAll('[data-after]')] : [];
    if (marks.length) setInterval(() => { for (const el of marks) el.style.display = I.flags?.has(el.dataset.after) === (el.dataset.hide === undefined) ? '' : 'none'; }, 1000);   // 加 data-hide：旗標成立之後藏起來
  });
  // pointerdown 不用 click：一隻手指按著搖桿時，另一隻點地圖不會產生 click
  $('mini').addEventListener('pointerdown', e => { e.stopPropagation(); $('mini').classList.toggle('big'); });
  addEventListener('pointerdown', () => $('mini').classList.remove('big'));   // 放大時點旁邊暗掉的地方也會收回

  // 角色、怪物會擋主角的路：用模型的寬度算一個圓（太扁的模型不會比 0.8 公尺小）
  function bodyRadius(h) {
    h.updateMatrixWorld(true);   // 子物件也要更新，不然量到的是舊位置和新位置混在一起的大框
    const s = new THREE.Box3().setFromObject(h).getSize(new THREE.Vector3());
    return Math.max(0.8, Math.max(s.x, s.z) * 0.35);
  }
  // 新位置撞到角色就不能走；本來就重疊（角色走到身上）的話，只准往離開的方向走
  // I.bodies（2026-12-14）：劇情叫出來的角色（朔、走回家的村長），以前不在 actors 裡，主角可以直接穿過去
  const bump = (x, z, ox, oz) => (room ? room.actors : [...actors, ...(I.bodies?.() ?? []).map(h => ({ h, r: 0.8 }))]).some(a => {
    if (a.h.visible === false) return false;   // 藏起來的角色不擋路
    const d = Math.hypot(x - a.h.position.x, z - a.h.position.z), r = a.r + 0.6;
    return d < r && d < Math.hypot(ox - a.h.position.x, oz - a.h.position.z);
  });

  // ---------- 載入中：超過 1 秒還沒載完，畫面最下面出現進度條（GLTFLoader 都用預設的 LoadingManager） ----------
  const bar = document.createElement('div'), barText = document.createElement('span');
  bar.id = 'loadbar'; bar.append(document.createElement('i'), document.createElement('b'), barText); document.body.append(bar);
  bar.querySelector('b').style.backgroundImage = `url(${gob.src})`;   // 這座島的哥布林（I.loadGoblin；預設焰角島的赤哥布林）   // i 條、b 奔跑的小哥布林、span 百分比
  let barTimer = null;
  THREE.DefaultLoadingManager.onStart = () => { barTimer ??= setTimeout(() => bar.classList.add('on'), 1000); };
  const setBar = p => { bar.style.setProperty('--p', `${p}%`); barText.textContent = `載入中 ${p}%`; };
  let gating = true;   // 開場：進度條照「等的東西載完幾個」走，不照 LoadingManager（它中途會以為載完了）
  THREE.DefaultLoadingManager.onProgress = (url, done, all) => { if (!gating) setBar(Math.round(done / all * 100)); };
  THREE.DefaultLoadingManager.onLoad = () => { clearTimeout(barTimer); barTimer = null; if (!gating) { bar.classList.remove('on'); setBar(0); } };

  // ---------- 室內（I.rooms）：走到門口淡出，換到另一個場景；老闆站定點，客人在空地上走來走去 ----------
  // 房間的模型和 json（models/buildings/yj_int_*.json：size、door、spots 站位、walk 走動點、blocks 擋路的長方形）第一次進門才載入
  // shortcut: 客人直線走到下一個走動點，不會繞開家具和其他人；之後做正式的 NPC AI 時換掉
  // doors：同一間的其他門口（天衡島議事堂左右兩扇門，2026-12-14）；走到哪一扇都進得去
  const rooms = (I.rooms ?? []).map(r => ({ ...r, p: new THREE.Vector3(wx(r.door[0]), 0, wz(r.door[1])), ps: (r.doors ?? []).map(([x, y]) => new THREE.Vector3(wx(x), 0, wz(y))) }));
  // 門口不畫黃圈（2026-12-09 你說怪）：走到門口（r＝範圍半徑，見 doors()；2026-12-13 從 3.2 公尺縮小，以前離門好幾步就進去了）
  let busy = false, snap = false, outView = null;
  const ui = id => { const e = document.createElement('div'); e.id = id; document.body.append(e); return e; };
  const fade = ui('fade');
  async function buildRoom(r) {
    const [model, data] = await Promise.all([loadProp(r.model), get(new URL(`../models/buildings/${r.model}.json`, import.meta.url)).then(x => x.json())]);
    const sc = new THREE.Scene();
    sc.background = new THREE.Color(0x3a2a20);
    sc.add(new THREE.HemisphereLight(0xffffff, 0x664433, 1.6));
    const l = new THREE.DirectionalLight(0xfff2d6, 1.4); l.position.set(30, 60, 40); sc.add(l);
    sc.add(model);
    const [w, d] = data.size, M = 0.8, decks = deckList(data, (x, z) => [x, z], 0);
    const ok = (x, z) => {   // 樓梯上：高度差不大才走得上去、不看擋路的方塊；在地上：不能走進樓梯底下
      const cur = player.position.y, h = deckAt(x, z, cur, decks);
      if (h !== null) return Math.abs(h - cur) < 1.2;
      return Math.abs(cur) < 1.2 && Math.hypot(x, z) < (data.walkR ?? Infinity) && x > -w / 2 + M && x < w / 2 - M && z > -d / 2 + M && z < d / 2 + 1.5 &&
        data.blocks.every(([bx, bz, bw, bd]) => Math.abs(x - bx) > bw / 2 + 0.5 || Math.abs(z - bz) > bd / 2 + 0.5);
    };
    const acts = await Promise.all((r.cast ?? []).map(async c => {
      const h = await loadHero(c.kind, { hue: c.hue });
      h.scale.setScalar(CHAR * (c.scale ?? 1));
      const s = c.spot && data.spots[c.spot], [x, z] = s ? s.at : data.walk[Math.floor(Math.random() * data.walk.length)];
      h.position.set(x, deckAt(x, z, 0, decks) ?? 0, z);   // 站位在平台上（殼堡的育兒台）就站在平台高度
      if (s) h.rotation.y = s.face * Math.PI / 180;   // face：0＝面向 +z（鏡頭），90＝面向 +x
      h.userData.play(c.anim ?? 'idle');
      sc.add(h);
      return { ...c, h, fixed: !!s, rest: c.anim ?? 'idle', wait: Math.random() * 2, r: bodyRadius(h) };
    }));
    // 房間裡可以看看的東西（r.things：spot＝json 的站位；跟外面的小東西一樣有 look、lookAfter、get）：沒有模型，只是一個可以按「看看」的點
    // 2026-12-14：也可以直接給位置（at＝[x, z]，公尺）和模型（model、part、turn，跟外面的小道具一樣；r＝擋路半徑）：空屋裡的家具、塔裡的寶箱
    for (const t of r.things ?? []) {
      const [x, z] = t.at ?? data.spots[t.spot].at;
      if (t.model) {
        loadProp(t.model).then(m => {
          if (t.part) { const p = m.getObjectByName(t.part), q = m.getObjectByName(t.part + '_open'); p.position.set(0, 0, 0); m = new THREE.Group().add(p); if (q) { q.position.set(0, 0, 0); m.add(q); (t.setOpen = v => { q.visible = v; p.visible = !v; })(!!t.opened); } }
          m.position.set(x, 0, z); m.rotation.y = (t.turn ?? 0) * Math.PI / 180; sc.add(m);
        });
        if (t.r) data.blocks.push([x, z, t.r * 2, t.r * 2]);
      }
      if (!t.look) continue;
      const act = { prop: t.model ? t : undefined, id: t.id, name: t.name, verb: t.verb, talk: t.look, after: t.lookAfter, get: t.get, thing: true, fixed: true, rest: 'idle', r: t.r !== undefined ? t.r + 1 : t.model ? 2 : 0,
        h: { position: new THREE.Vector3(x, 0, z), rotation: { y: 0 }, userData: { play() {}, update() {} } } };
      if (t.model && found(act)) { t.opened = true; t.setOpen?.(true); }   // 開過的寶箱一直開著
      acts.push(act);
    }
    return { ...r, scene: sc, data, ok, decks, actors: acts };
  }
  function wander(a, dt) {   // 客人：走到一個走動點，停 1.5～4 秒，再挑下一個
    a.h.userData.update(dt);
    if (a.fixed || a.talking) return;
    if (!a.goal) {
      if ((a.wait -= dt) > 0) return;
      // 2026-12-14：只挑直線走得到的走動點（中間不穿過家具；村長家的小孩會穿過大桌子）。這次沒挑到就下次再挑
      // shortcut: 有些屋子的走動點互相被家具隔開（橫甲、海羯的宿屋），連挑 20 次都沒有就照舊直走過去；要根治得重排那幾間的走動點
      const w = room.data.walk, [x, z] = w[Math.floor(Math.random() * w.length)], P = a.h.position, n = Math.ceil(Math.hypot(x - P.x, z - P.z) / 0.4);
      if ((a.miss = (a.miss ?? 0) + 1) <= 20) for (let i = 1; i < n; i++) { const px = P.x + (x - P.x) * i / n, pz = P.z + (z - P.z) * i / n; if (room.data.blocks.some(([bx, bz, bw, bd]) => Math.abs(px - bx) < bw / 2 + 0.4 && Math.abs(pz - bz) < bd / 2 + 0.4)) return; }
      a.miss = 0;
      a.goal = new THREE.Vector3(x, 0, z);
      a.h.userData.play('walk');
    }
    const v = a.goal.clone().sub(a.h.position), len = v.length(), step = (a.speed ?? 1.5) * CHAR * dt;
    if (len < step) { a.h.position.copy(a.goal); a.goal = null; a.wait = 1.5 + Math.random() * 2.5; a.h.userData.play('idle'); return; }
    // 2026-12-14：前面有人（別的客人、老闆、主角）就停下來，等一下再挑別的地方走，不穿過去；已經貼在一起的話，只准往離開的方向走
    const nx = a.h.position.x + v.x * step / len, nz = a.h.position.z + v.z * step / len;
    const hit = (p, r) => { const d = Math.hypot(nx - p.x, nz - p.z); return d < r && d < Math.hypot(a.h.position.x - p.x, a.h.position.z - p.z); };
    if (hit(player.position, a.r + 0.6) || room.actors.some(o => o !== a && !o.thing && o.h.visible !== false && hit(o.h.position, a.r + o.r))) {
      a.goal = null; a.wait = 0.5 + Math.random(); a.h.userData.play('idle'); return;
    }
    a.h.position.set(nx, a.h.position.y, nz);
    a.h.rotation.y = Math.atan2(v.x, v.z);
  }
  function leaveRoom() {
    scene.add(player);
    room = null; [yaw, pitch] = outView; snap = true; isleMusic();
  }
  async function waitRoom(r) {   // 室內還沒載好：轉黑之後出現進度條；載不到就回到原地、說一聲（之前會一直黑屏）
    r.built ??= buildRoom(r);
    const t = setTimeout(() => bar.classList.add('on'), 300);
    try { return await r.built; }
    catch (e) { console.warn(r.model, e); r.built = null; say('店裡還沒載好，網路好一點再走進門口試試'); return null; }
    finally { clearTimeout(t); if (!gating) bar.classList.remove('on'); }
  }
  async function go(r) {   // r＝要進的房間；null＝出去
    const px0 = player.position.x;
    busy = true;
    fade.classList.add('on');
    await new Promise(res => setTimeout(res, 250));
    if (r && !await waitRoom(r)) { fade.classList.remove('on'); busy = false; return; }
    if (r) {
      room = await r.built; isleMusic();
      outView = [yaw, pitch]; yaw = 0; pitch = room.data.gate ? 0.45 : 0.75;   // 從門口那邊往裡面看（天秤之塔：鏡頭壓低一點往上看，看得到整座大天秤，2026-12-14）
      room.scene.add(player);
      // inDoors（2026-12-14）：室內有兩扇門（x 位置，公尺）的，從外面哪一邊走進來就站在哪一扇前面
      const side = r.inDoors && Math.sign((px0 - [r.p, ...r.ps].reduce((s, p) => s + p.x, 0) / (r.ps.length + 1)) * (wz(r.out[1]) - r.p.z) || 1);
      player.position.set(r.inDoors ? r.inDoors[side < 0 ? 0 : 1] : room.data.door[0], 0, room.data.door[1] - 2.5);
      player.rotation.y = Math.PI;
    } else {
      if (!room) { fade.classList.remove('on'); busy = false; return; }
      const out = room.out, door = room.door;
      leaveRoom();
      player.position.set(wx(out[0]), G(...out), wz(out[1]));
      if (door) {   // 出來面向外面（從門口往外走的方向），鏡頭在背後
        player.rotation.y = Math.atan2(wx(out[0]) - wx(door[0]), wz(out[1]) - wz(door[1]));
        yaw = player.rotation.y + Math.PI;
      }
    }
    snap = true;
    fade.classList.remove('on');
    busy = false;
  }
  // ---------- 標題畫面（docs/系統設計.md §7）：繼續冒險／新的冒險；新的冒險先選男女，名字到 Y02 朔丟手冊時才取 ----------
  // 背景：沙灘上插著見習法杖的插畫（models/art/title.webp，美術提示詞 24.1）＋偶爾劃過的星星；上面放遊戲名稱，下面放選單
  // 2026-12-12 拿掉以前那一圈 12 個星座（你說醜）
  // 遊戲名稱是 LOGO 圖（models/art/logo.webp，美術提示詞 24.2，白底去背）
  // 「繼續冒險」：選記錄檔（slots.js）→ 換成那時候的狀態 → 換頁到那座島（2026-12-13）
  function titleScreen(help, btn) {   // 一開始就畫好，按鈕先顯示載入進度；載完呼叫回傳的函式換成選單
    const falls = Array.from({ length: 6 }, (_, k) => `<i style="left:${10 + k * 15}%;animation-delay:${k * 1.7}s"></i>`).join('');
    const menu = () => help.querySelector('.menu');
    bgm.play('bgm_title'); track(bgm.ready('bgm_title'));   // 碰一下畫面（解鎖聲音）才會真的出聲；曲子在進度條階段就下載好，點下去馬上有音樂
    help.className = 'title';
    help.innerHTML = `<div class="falls">${falls}</div><h1><img src="../models/art/logo.webp?v=2" alt="星圖守望者 Zodiac Tracer"></h1><div class="menu"></div>`;
    // 選性別的兩張頭像在進度條階段就讀好，按下「新的冒險」直接放這兩張（2026-12-20：以前按了才下載，頭像框會空白一下）
    const pics = ['boy', 'girl'].map(g => Object.assign(new Image(), { alt: '', decoding: 'sync', src: new URL(`../models/portraits/hero_${g}.png?v=3`, location.href).href }));
    for (const im of pics) track(im.decode().catch(() => {}));
    const home = () => {
      menu().innerHTML = `<button data-a="new">新的冒險</button>${save.hasProgress() ? '<button data-a="go">繼續冒險</button>' : ''}`;   // 2026-12-12：繼續冒險放在新的冒險下面
    };
    // 手機的網頁要玩家碰過畫面才准出聲：載完先只放這一句，點哪裡都可以，音樂跟選單一起出來（2026-12-20）。以前第一下就是按「新的冒險」，標題音樂沒機會聽到
    const tap = () => { menu().innerHTML = '<button class="tap" data-a="home">點一下畫面開始</button>'; };
    const pick = () => {
      bgm.ready('jingle_opening');
      // 2026-12-12：頭像（不用全身 Q 版），點一下只是選，按「確定」才往下
      menu().innerHTML = `<p>選擇主角性別</p><div class="pick"><button data-g="boy"><b>男</b></button><button data-g="girl"><b>女</b></button></div><div class="row"><button data-a="home" class="back">返回</button><button data-a="pickok" disabled>確定</button></div>`;
      menu().querySelectorAll('[data-g]').forEach((b, i) => b.prepend(pics[i]));
    };
    const load = async () => {   // 記錄檔不會被新的冒險洗掉，所以不用再問「確定嗎？」
      const i = await pickSlot('load');
      if (i < 0) return;
      const isle = save.loadSlot(i);
      location.replace(isle === I.name ? location.pathname : `${isle}.html`);
    };
    // 開頭動畫在按「確定」的當下就播（算玩家自己按的，手機才一定准播，不會跳出「▶ 播放」）；播完再換頁開始，換頁後不再播。影片都不能跳過（2026-12-13）
    const start = g => {
      save.newGame(g, true);
      const go = () => location.replace(I.name === '焰角島' ? location.pathname : '焰角島.html');   // 新的冒險一律從焰角島的海邊開始（2026-12-14：橫甲島也有標題畫面了）
      const v = Object.assign(document.createElement('video'), { src: new URL('../models/art/opening.mp4', import.meta.url).href, muted: true, playsInline: true, preload: 'auto' });
      v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      const box = document.createElement('div'); box.id = 'movie';
      const prog = document.createElement('i');   // prog：下面一條細細的播放進度
      box.append(v, prog); document.body.append(box);
      v.ontimeupdate = () => { prog.style.width = `${v.currentTime / (v.duration || 1) * 100}%`; };
      v.onplaying = () => { v.onplaying = null; bgm.jingle('jingle_opening', 0, true); };   // 音樂和海浪做在同一個檔，照影片的時間（docs/音效_收集/bgm/循環檔腳本/opening.py）
      v.onended = v.onerror = go;
      v.play().catch(go);
    };
    help.onclick = e => {
      const b = e.target.closest('button') ?? help.querySelector('.tap'); if (!b) return;
      if (b.dataset.a === 'go') load();
      else if (b.dataset.a === 'new' || b.dataset.a === 'pick') pick();
      else if (b.dataset.a === 'home') home();
      else if (b.dataset.g) { for (const x of help.querySelectorAll('[data-g]')) x.classList.toggle('on', x === b); help.querySelector('[data-a="pickok"]').disabled = false; }
      else if (b.dataset.a === 'pickok') start(help.querySelector('[data-g].on').dataset.g);
    };
    menu().append(bar); bar.classList.add('intitle');   // 載入中：選單的位置放跑步的哥布林進度條（以前只有一顆灰色的「載入中 N%」按鈕）
    return () => { bar.classList.remove('intitle'); document.body.append(bar); tap(); };   // 載完：進度條放回原處（之後進室內還會用到），換成「點一下畫面開始」
  }

  // 對話的頭像先讀好（2026-12-13：第一次跟人說話，頭像要等一下才出來）：同一頁之後用一樣的網址就直接拿到，不再去網路上問
  const faces = new Set([...(I.cast ?? []), ...rooms.flatMap(r => r.cast ?? [])].filter(c => c.name && !c.hue).map(c => c.portrait ?? c.kind).concat(I.portraits ?? [], `hero_${save.heroKind()}`));
  const facePics = [...faces].map(k => Object.assign(new Image(), { src: new URL(`../models/portraits/${k}.png?v=3`, location.href).href }));
  if (!noModels) for (const im of facePics) track(im.decode().catch(() => {}));
  // ---------- 開場：室內也先載好，全部載完才能按「開始走」 ----------
  for (const r of rooms) if (!noModels) r.built = track(buildRoom(r));
  (async () => {
    const help = $('help'), btn = help?.querySelector('button');
    if (btn) btn.disabled = true;   // HTML 裡本來就鎖著（graybox.js 還沒下載完也按不下去）；正式版的島沒有這顆按鈕，放的是進度條
    const title = help && I.formal && !params.has('hero') && !save.freshStart && titleScreen(help, btn);   // 正式版：標題畫面（網址帶 hero＝測試，照舊點一下就開始）
    // 2026-12-14 從別的島傳送過來：進度條放到星圖上面（以前被星圖蓋住，看起來像當機），比「前往○○」那行字高一點
    if (arriveMap) Object.assign(bar.style, { zIndex: 61, bottom: 'calc(16% + 56px + env(safe-area-inset-bottom))' });
    bar.classList.add('on');
    let done = 0, seen = 0;
    for (;;) {   // 載的過程中還會冒出新的（室內載完才載裡面的人），所以一直等到沒有新的為止
      const n = pending.length;
      for (; seen < n; seen++) pending[seen].finally(() => { done++; const p = Math.round(done / pending.length * 100); setBar(p); if (btn) btn.textContent = `載入中 ${p}%`; });
      await Promise.allSettled(pending);
      if (pending.length === n) break;
    }
    gating = false; setBar(100); prepare();
    setTimeout(() => { bar.classList.remove('on'); setBar(0); bar.style.zIndex = bar.style.bottom = ''; }, 400);
    if (help && save.freshStart) help.remove();   // 剛選完「新的冒險」：直接開場
    else if (title) title();
    else if (help) { help.querySelector('#loadbar')?.remove(); const b = btn ?? help.querySelector('.menu').appendChild(document.createElement('button')); b.disabled = false; b.textContent = '開始走'; help.onclick = () => help.remove(); }   // 測試用（網址帶 hero）：點一下就開始
    if (arriveMap) arrive();
    else if (I.resume?.room) wakeIn(I.resume.room);   // 讀檔：從宿屋二樓醒來
    console.log(`開場載完 ${pending.length} 個`);
    setTimeout(() => prewarm(), 3000);   // 戰鬥頁先在背景備好（見 prewarm）
  })();

  // ---------- 全螢幕的介面頁（背包、商店、戰鬥）：蓋一層 iframe，開著的時候地圖不畫（手機才不會兩個 3D 一起跑）----------
  const sheet = ui('uisheet'), frameEl = document.createElement('iframe'), close = document.createElement('button');
  close.textContent = '‹ 返回'; sheet.append(frameEl, close);   // 2026-12-12 玩家意見：交易畫面左上角寫「返回」
  let sheetDone = null;
  // 戰鬥頁先備好（2026-12-13：碰到怪要等很久）：在背景開一頁 ?warm 的戰鬥頁，three.js、主角和怪的模型檔先載進記憶體，
  // 頁面停在等參數的地方（還沒開 3D，不吃手機的顯示晶片）；碰到怪只把這場的參數傳過去。打完那頁丟掉，再備一頁
  let warm = null, shown = frameEl;   // shown：現在蓋在畫面上的那頁
  function prewarm() {
    if (!I.formal || warm) return;
    warm = Object.assign(document.createElement('iframe'), { hidden: true, src: new URL(`../docs/介面/戰鬥介面.html?warm&hero=${save.heroKind()}&isle=${I.isle ?? ''}&game&play`, import.meta.url).href });
    sheet.append(warm);
  }
  function openSheet(url, { noClose, fight } = {}) {   // fight：已經備好的戰鬥頁，url 是這場的參數
    frameEl.hidden = !!fight; shown = fight ?? frameEl;
    if (fight) { fight.hidden = false; fight.contentWindow.postMessage({ fight: url }, location.origin); } else frameEl.src = new URL(url, import.meta.url).href;
    if (!fight) sfx('ui_open'); sheet.classList.add('on'); sheet.classList.toggle('full', !!noClose); close.style.display = noClose ? 'none' : ''; renderer.setAnimationLoop(null);
    return new Promise(res => { sheetDone = res; });
  }
  function closeSheet(v) {
    if (fighting) { fighting = false; bgm.back(); }
    if (upT) levelUp();
    if (shown === frameEl) sfx('ui_close'); sheet.classList.remove('on'); frameEl.src = 'about:blank'; clock.getDelta(); renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 0.05)));
    if (shown !== frameEl) { shown.remove(); shown = frameEl; frameEl.hidden = false; setTimeout(prewarm, 2000); }   // 用過的戰鬥頁丟掉，再備一頁
    Object.assign(stats, save.hero()); if (Object.keys(stats.look).length) { look = stats.look; wear(); }   // 背包、商店頁改過的存檔讀回來
    const d = sheetDone; sheetDone = null; d?.(v); applyStick(stick); if (lost3d) check3d();
    try { if ((JSON.parse(localStorage.getItem('star:settings'))?.gfx ?? 'high') !== GFX) reload(); } catch {}   // 設定頁換了 3D 效果
  }
  let backToBag = false;   // 從背包的「設定」分頁開的設定頁：左上「‹ 返回」回到背包，不是回地圖（2026-12-14）
  close.onclick = () => backToBag ? (backToBag = false, openBag()) : closeSheet();
  const openBag = () => openSheet(`../docs/介面/商店與背包.html#game&tab=bag&hero=${save.heroKind()}`);
  const openBook = () => { localStorage.setItem('star:book', JSON.stringify(I.book?.() ?? {})); openSheet('../docs/介面/星圖手冊.html#game', { noClose: true }); };   // 手冊自己有 ✕
  // 戰鬥（docs/介面/戰鬥介面.html?game）：打完頁面傳 { battle: 'win'／'lose' } 過來
  // b：魔王的名字（'chidou'），或一般的怪 { mob: 'slime', n: 2, time: 60, bg: 'sand' }；戰鬥頁從存檔讀主角的 HP、MP、背包，打完寫回去（closeSheet 讀回來）
  let fighting = false;
  const battle = (b, elite) => {   // elite：中型怪、限時戰（story.js 的 fight 判斷），換緊張一點的戰鬥曲
    save.saveHero(stats); fighting = true; bgm.ready('jingle_win'); bgm.ready('jingle_lose'); if (typeof b === 'string') bgm.ready('jingle_unseal'); bgm.play(typeof b === 'string' ? 'bgm_boss' : elite ? 'bgm_battle_elite' : 'bgm_battle');   // jingle_unseal：打贏魔王的解封動畫要放
    const q = `${typeof b === 'string' ? `boss=${b}` : new URLSearchParams(b)}&hero=${save.heroKind()}&cap=${I.lvCap ?? 99}&isle=${I.isle ?? ''}&game&play`;
    if (warm?.dataset.ready) { const f = warm; warm = null; return openSheet(q, { noClose: true, fight: f }); }   // 備好的頁
    return openSheet(`../docs/介面/戰鬥介面.html?${q}`, { noClose: true });   // 還沒備好（剛上島、剛打完）：照舊整頁開
  };
  const unsealVideo = () => playVideo(null, `../models/art/unseal_${ISLES.find(i => i.name === I.name)?.art}.mp4`);   // 這座島的解封動畫（還沒做的島：載不到就直接繼續）
  let upT = 0; const levelUp = () => { clearTimeout(upT); upT = 0; sfx('levelup'); };
  let leaving = false;
  addEventListener('message', e => {
    if (e.origin !== location.origin) return;
    if (e.data?.ko) {   // 體力耗盡：黑幕寫一行字，回到上一個記錄點（save.fallBack）；戰鬥的 Promise 不回，劇情不會往下走
      leaving = true; save.fallBack(); fade.textContent = '體力耗盡……'; fade.classList.add('on', 'say'); setTimeout(() => location.reload(), 1800); return;
    }
    if (e.data?.open === 'book') return openBook();   // 背包的「📖 手冊」分頁、手冊的「🎒 背包」：在同一層換頁
    if (e.data?.warm === 'ready') { if (warm && e.source === warm.contentWindow) warm.dataset.ready = 1; return; }   // 戰鬥頁備好了
    if (e.data?.lost3d) return revive();   // 戰鬥頁的 3D 被手機收走：回到開打前
    if (e.data?.open === 'bag') return openBag();
    if (e.data?.open === 'settings') { backToBag = true; return openSheet('../docs/介面/設定.html'); }   // 背包的「設定」分頁
    if (e.data?.warp === 'waystone') { closeSheet(); return toWaystone(); }   // 背包用了歸星石
    if (e.data?.unseal) { const f = shown.contentWindow; unsealVideo().then(() => { f.postMessage({ unsealed: 1 }, location.origin); }); return; }   // 魔王最後一擊：播完才讓戰鬥頁跳勝利（2026-12-19）
    if (e.data?.jingle) { bgm.jingle(e.data.jingle); if (e.data.up) upT = setTimeout(levelUp, 400); return; }   // 跳出結束的對話框：放勝利或戰敗；有升級就疊著放升級聲（2026-12-19 使用者：等勝利放完才響，人都回到地圖了）。晚 0.4 秒，兩個開頭才都聽得到
    if (e.data?.battle || e.data?.close) closeSheet(e.data.battle === 'win');   // close：介面頁自己說要關（星圖手冊的動畫演完）
  });   // close：介面頁自己說要關（星圖手冊的動畫演完）
  if (I.formal) {   // 正式版的島：拿掉試玩用的東西（計時、紀錄、回傳送石、清除紀錄、介面選單），右下只有背包
    document.body.insertAdjacentHTML('beforeend', `<div id="ver">試玩版 ${VERSION}</div>`);   // 蓋在所有畫面上面、不擋點擊：每張截圖都帶著版本號，回報才對得起來
    for (const id of ['home', 'clear']) $(id).remove();
    $('info').style.display = $('log').style.display = 'none';
    // 右下只有背包（2026-12-13：放大 1.5 倍；設定、星圖手冊都是背包裡的分頁，手冊裡有「背包」切回來）
    const bagBtn = document.createElement('button'); bagBtn.textContent = '背包'; bagBtn.className = 'big'; $('btns').prepend(bagBtn);
    bagBtn.onclick = () => { if (!busy && !talking) openBag(); };
  } else {   // 灰盒試走：右下「介面」→ 背包、道具店、武器防具店、戰鬥
    const UIS = [['背包', '../docs/介面/商店與背包.html#game&tab=bag'], ['道具店', '../docs/介面/商店與背包.html#game&tab=item'], ['工坊', '../docs/介面/商店與背包.html#game&tab=gear'],
      ['戰鬥', `../docs/介面/戰鬥介面.html?boss=${I.boss ?? 'chidou'}&hero=${save.heroKind()}`]];
    const menuBtn = document.createElement('button'), menu = ui('uimenu');
    menuBtn.textContent = '介面'; $('btns').prepend(menuBtn);
    for (const [name, url] of UIS) {
      const b = document.createElement('button'); b.textContent = name; menu.append(b);
      b.onclick = () => { menu.classList.remove('on'); openSheet(url); };
    }
    menuBtn.onclick = () => menu.classList.toggle('on');
  }
  // 常駐的 HP、MP、星砂：主角可以自由走動時才顯示（劇情、對話、轉場時藏起來，連右下的按鈕一起）
  const hud = ui('hud');
  let hudKey = '';
  function showHud() {
    const free = !busy && !talking && !I.cine && !wayOpen && !sheet.classList.contains('on') && !$('help') && !document.getElementById('warp');
    hud.style.display = free ? 'block' : 'none'; $('btns').style.visibility = free ? '' : 'hidden';
    const k = `${stats.hp}/${stats.maxHp}/${stats.mp}/${stats.maxMp}/${stats.money}`;
    if (!free || k === hudKey) return;
    hudKey = k;
    hud.innerHTML = `<div class="bar hp"><i style="width:${stats.hp / stats.maxHp * 100}%"></i><span>HP ${stats.hp}／${stats.maxHp}</span></div>`
      + `<div class="bar mp"><i style="width:${stats.mp / stats.maxMp * 100}%"></i><span>MP ${stats.mp}／${stats.maxMp}</span></div>`
      + `<div class="sd"><img src="../models/icons/stardust.png" alt="星砂">${stats.money.toLocaleString()}</div>`;
  }
  // 2026-12-13 拿掉中斷記錄：關掉、重新整理就回到標題畫面。只有遊戲自己重新整理時帶著目前的位置（save.keep）
  const reload = () => { save.keep(I.name, room ? { room: room.name } : { x: player.position.x, z: player.position.z, ry: player.rotation.y }); location.reload(); };

  // 同一棟的樓上樓下：json 的 up／down＝{ room: 模型名, at: 走到這裡就換, spawn: 到了那邊站的位置, face: 面向（度，0＝+z） }
  const linked = {}, toast = ui('toast');
  if (!localStorage.getItem('star:hero')) { if (I.stardust != null) stats.money = I.stardust; save.saveHero(stats); }   // 新的冒險：先存一份，背包、商店頁才讀得到（灰盒試走的島開場星砂照島的設定）   // shortcut: 灰盒還沒有戰鬥和背包，只有住宿會用到（焰角島星砂 50＝住得起兩晚；I.stardust 換別的島的開場星砂）；做戰鬥時換成正式的角色資料
  // 訊息只在標點後面換行（跟對話一樣，2026-12-12）；文字都是遊戲自己寫的，名字也濾過（save.cleanName）
  function say(text) { addLog(text); toast.innerHTML = phrases(text); toast.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('on'), 2800); }
  async function swapRoom(model, place, dark = 0, slow = 0) {   // 淡出、換到 model 那間（第一次才載入），place(房間) → [x, z, 面向]；slow＝慢慢暗下來的毫秒數（睡覺），醒來時一下子就亮
    busy = true;
    if (slow) fade.style.transition = `opacity ${slow}ms ease-in`;
    fade.classList.add('on');
    await new Promise(res => setTimeout(res, (slow || 250) + dark));
    const to = rooms.find(r => r.model === model) ?? (linked[model] ??= { name: room.name, model, out: room.out, door: room.door });
    const next = await waitRoom(to);
    if (next) {
      const [x, z, face] = place(next);
      room = next; room.scene.add(player); isleMusic();
      player.position.set(x, deckAt(x, z, 0, room.decks) ?? 0, z);
      player.rotation.y = face * Math.PI / 180;
    }
    snap = true;
    if (slow) { fade.style.transition = 'none'; fade.classList.remove('on'); void fade.offsetWidth; fade.style.transition = ''; } else fade.classList.remove('on');
    busy = false;
    return next;
  }
  let linkLock = false;   // 剛換樓層：先離開樓梯口的範圍，才會再觸發（不然一到就被彈回去）
  const climb = l => swapRoom(l.room, () => [...l.spawn, l.face ?? 0]).then(r => { if (r) { yaw = (l.face ?? 0) * Math.PI / 180 + Math.PI; linkLock = true; } });   // 鏡頭轉到主角背後
  const wakeUp = (dark = 900, slow = 0) => room?.data.up && swapRoom(room.data.up.room, r => [...r.data.spots.wake.at, r.data.spots.wake.face], dark, slow);   // 轉黑 → 在二樓客房的床邊（json 的 wake 站位）醒來
  async function night(wake) {   // 睡一晚（2026-12-19）：先收掉原本的音樂，黑畫面裡只放 jingle_inn（5 秒），放完才醒來（wake），接回原本的音樂
    const quiet = bgm.jingle('jingle_inn'), r = await wake();
    quiet(); bgm.back();
    return r;
  }
  async function wakeIn(name, slept) {   // 從外面直接到某間宿屋的二樓醒來（讀正式記錄、劇情的隔天早上）；slept：剛睡了一晚，放睡覺的音樂
    const r = rooms.find(r => r.name === name);
    if (!r) return;
    const t0 = performance.now(), wake = async () => { if (room !== r) await go(r); return wakeUp(slept ? Math.max(0, 4700 - (performance.now() - t0)) : 0); };
    await (slept ? night(wake) : wake());
  }
  async function record(at = room?.name ?? '宿屋') {   // 記錄點：選一格存（slots.js）；回傳有沒有存。at：讀檔時在哪間醒來
    if (!I.formal) return false;
    const was = busy; busy = true;
    const i = await pickSlot('save');
    busy = was;
    if (i < 0) return false;
    save.writeSave(I.name, { room: at }, i);
    say(`寫進冒險筆記第 ${i + 1} 頁了`);
    return true;
  }
  async function stay(rec = true) {   // 住宿：轉黑 → 在二樓客房醒來，HP／MP 回滿；rec：醒來再選一格記錄
    if (!room?.data.up || !await night(() => wakeUp(2750, 2200))) return;   // 2.2 秒慢慢變黑，睡覺的音樂放完，一睜眼就在二樓
    stats.hp = stats.maxHp; stats.mp = stats.maxMp; save.saveHero(stats);
    say('睡了一晚，體力和魔力都恢復了');
    if (rec) await record();
  }
  function stairLinks() {
    if (busy) return;
    // 範圍跟樓梯一樣寬：原本只有半徑 0.8，從樓梯邊邊走下去會錯過，走到樓梯盡頭卡住
    const R = Math.max(0.8, (room.data.stairWidth ?? 1.6) / 2 + 0.2), links = [room.data.up, room.data.down, ...(room.data.links ?? [])].filter(Boolean);   // links：另一座樓梯的上下樓
    const d = l => Math.hypot(player.position.x - l.at[0], player.position.z - l.at[1]);
    if (linkLock) { linkLock = links.some(l => d(l) < R + 0.3); return; }
    for (const l of links) {
      // needs（2026-12-14，天秤之塔）：劇情旗標還沒成立，門是關的，走到門前只說一句（locked），走開再回來才再說
      if (l.needs && !I.flags?.has(l.needs)) { if (d(l) < R + 0.4 && !l.told) { l.told = true; say(l.locked ?? '門關著，過不去。'); } else if (d(l) > R + 2) l.told = false; continue; }
      if (d(l) < R) return climb(l);
    }
  }
  // 範圍：1.3 公尺，門口前面有台階、門框擋著走不到那麼近的，就放寬到「走得到最近的地方＋0.5」（模型載完才量，載完前擋路的還不全）
  const reach = r => { const dx = wx(r.out[0]) - r.p.x, dz = wz(r.out[1]) - r.p.z, L = Math.hypot(dx, dz) || 1; let t = 0; while (t < 5 && !ok(r.p.x + dx / L * t, r.p.z + dz / L * t)) t += 0.05; return Math.max(1.3, t + 0.5); };
  // 擋路的牆（建築的 json）比模型晚到，開場量的時候可能還沒有：牆變多了就重量一次（2026-12-13：武器屋門前的台階以前量成 1.3，走到 1.3 公尺就被台階擋住，進不去）
  function doors() {
    if (busy || gating) return;
    for (const r of rooms) {
      const shut = r.needs && ![].concat(r.needs).every(f => f[0] === '!' ? !I.flags?.has(f.slice(1)) : I.flags?.has(f));
      if (shut && !r.locked) continue;   // 可以寫好幾個；'!旗標'＝還沒有才進得去（月潮洞窟解封後關起來，2026-12-14）   // needs：劇情旗標，還沒走到就進不去（橫甲島的殼堡內部，2026-12-14）
      r.fixed ??= r.r !== undefined;   // 島的資料自己寫了 r 的照它
      if (!r.fixed && r.n !== solids.length) { r.n = solids.length; r.r = reach(r); }
      const at = [r.p, ...r.ps].some(p => Math.hypot(player.position.x - p.x, player.position.z - p.z) < r.r) || onLanding(r);
      if (shut) { if (at && !r.told) say(r.locked); r.told = at; continue; }   // locked（2026-12-14）：還不能進的房間，走到門口說一句，離開再回來才再說
      if (at) return go(r);
    }
  }
  // 2026-12-14：有石階的門（step）：走上最上面那階、在門前 1.5 公尺內、左右不超過 1.2 公尺就進去。以前只看門前的小圓圈，
  // 斜著走上石階會卡在門旁邊的牆角，要左右挪一挪才進得去
  function onLanding(r) {
    if (!r.step || !r.out) return false;
    const ox = wx(r.out[0]) - r.p.x, oz = wz(r.out[1]) - r.p.z, L = Math.hypot(ox, oz) || 1, dx = player.position.x - r.p.x, dz = player.position.z - r.p.z;
    const along = (dx * ox + dz * oz) / L, side = (dx * oz - dz * ox) / L;
    return along > -1 && along < 1.5 && Math.abs(side) < 1.2 && player.position.y - G(...r.out) > r.step * 0.3;   // along > -1：2026-12-14 以前沒有下限，門後面那條 2.4 公尺寬的直線一路到地圖另一頭，地形比石階底高就會瞬移進屋（橫甲島傳送石東邊的小石頭→鎮長家、商人北邊→工坊、沉船前→道具店）   // 地形比石階底高一點（橫甲島的店：最上階只比門外高 0.25）
  }

  // ---------- 對話：靠近有 talk 的角色（室外的 I.cast 也可以）就出現按鈕，點一下說一句 ----------
  const talkBtn = document.createElement('button'), dlg = ui('dlg');
  talkBtn.id = 'talk'; document.body.append(talkBtn);
  let near = null, talking = null;
  // 劇情（story.js）照進度挑台詞；沒有劇情就用 talk 陣列。看過、東西拿走了的小東西說 after
  const found = a => a.get && stats.found?.includes(a.id ?? a.name);   // id：同名的東西（兩個寶箱）分開記
  const lines = a => found(a) ? I.lines?.(a, 'after') ?? a.after : I.lines?.(a) ?? a.talk;
  // 可以看看的小東西（I.props 有 look 的：水井、陶罐…，2026-12-12）：走近出現「🔍 看看」，用跟說話一樣的對話框（沒有頭像、名字）
  // get：第一次看會拿到東西（{ item, n } 或 { money }，text＝提示），拿過記在主角存檔 stats.found，之後說 lookAfter（2026-12-13）
  for (const p of I.props ?? []) if (p.signs && !p.look) { p.name ??= '路牌'; p.look = (BOARDS[p.model] ?? []).map(([, d], i) => d < 0 ? `「← ${p.signs[i]}」` : `「${p.signs[i]} →」`); }   // 路牌（2026-12-14）：看看＝木牌上的字和指的方向
  const things = (I.props ?? []).filter(p => p.look).map(p => ({ prop: p, id: p.id, name: p.name, verb: p.verb, talk: p.look, after: p.lookAfter, get: p.get, thing: true, rest: 'idle', r: (p.r ?? 1) + 1,
    h: { position: new THREE.Vector3(wx(p.at[0]), G(...p.at), wz(p.at[1])), rotation: { y: 0 }, userData: { play() {} } } }));
  for (const a of things) if (found(a)) { a.prop.opened = true; a.prop.setOpen?.(true); }   // 開過的寶箱一直開著（模型還沒載完就先記 opened）
  function nearTalk() {
    let best = null, bd = 6, thing = null, td = 1.8;   // 老闆站在櫃台後面，隔著櫃台也要叫得到
    const fx = Math.sin(player.rotation.y), fz = Math.cos(player.rotation.y);
    if (!talking && !busy) for (const a of room ? room.actors : [...actors, ...things]) {
      if (a.h.visible === false) continue;   // 劇情藏起來的角色（解封後收攤的流浪商人）不出現「說話」
      const d = lines(a)?.length && Math.hypot(a.h.position.x - player.position.x, a.h.position.z - player.position.z) - Math.max(0, (a.r ?? 0) - 1);   // 大隻的（熔岩龜、石像）身體寬，量到身體邊緣
      if (!d) continue;
      if (!a.thing) { if (d < bd) { bd = d; best = a; } }
      else if (d < td && (a.h.position.x - player.position.x) * fx + (a.h.position.z - player.position.z) * fz >= 0) { td = d; thing = a; }   // 背對的東西不出現「看看」（2026-12-14：面對桌子，跳出來的是背後的掛衣架）
      //   // 小東西要走到旁邊（離邊緣 1.8 公尺內）才出現「看看」（2026-12-13，以前 6 公尺）
    }
    // 2026-12-14：人優先。旁邊 2.5 公尺內有人可以說話，就不出現「看看」（以前站在鐵鬚旁邊按到的是淬火桶）；還沒拿的東西（寶箱、有道具的）照舊最近的優先
    if (thing && (!best || bd > 2.5 || (thing.get && !found(thing) && td < bd))) best = thing;
    if (best === near) return;
    near = best;
    talkBtn.style.display = best ? 'block' : 'none';
    if (best) talkBtn.textContent = best.thing ? `${best.verb ?? '看看'}${best.name}` : `跟${best.name}說話`;   // verb：寶箱是「打開」
  }
  const faceOf = a => a.hue || a.thing ? '' : `<img src="../models/portraits/${a.portrait ?? a.kind}.png?v=3" alt="" onerror="this.remove()">`;   // 換色的路人沒有頭像
  function showLine() {
    const { a, i, L } = talking;
    dlg.innerHTML = `${faceOf(a)}<div>${a.thing ? '' : `<b>${a.name}</b>`}${phrases(L[i])}<small>${i + 1 < L.length ? '點一下繼續 ▶' : '點一下結束'}</small></div>`;
    dlg.style.display = 'flex'; typeIn(dlg.querySelector('div'), textCps());
  }
  function openTalk() {
    const a = near;
    if (!a || talking) return;
    if (a.prop) { if (a.prop.setOpen && !a.prop.opened) sfx('chest_open'); a.prop.opened = true; a.prop.setOpen?.(true); }   // 按下「打開寶箱」的瞬間就打開
    const rot = a.h.rotation.y, ev = a.thing ? null : I.talkEvent?.(a);
    a.talking = true;   // 走來走去的人先停下來
    a.h.rotation.y = Math.atan2(player.position.x - a.h.position.x, player.position.z - a.h.position.z);
    player.rotation.y = a.h.rotation.y + Math.PI;
    near = null; talkBtn.style.display = 'none';
    if (ev) {   // 有劇情、支線的話：直接演（不先說平常那幾句）；店長、宿屋老闆演完再問要不要買、住
      I.fireTalk(ev).then(() => {
        talking = { a, i: 0, rot, L: [], quietEnd: true };
        if (a.shop || a.stay) { dlg.style.display = 'flex'; return a.shop ? askShop(ev.shopAsk) : askStay(); }   // 劇情演完會把對話框收起來，要再打開
        endTalk(true);
      });
      return;
    }
    talking = { a, i: 0, rot, L: lines(a) };
    a.h.userData.play('talk');
    showLine();
  }
  function nextLine() {
    if (!talking || talking.asking || skipTyping()) return;
    if (++talking.i < talking.L.length) return showLine();
    if (talking.a.stay && !talking.poor) return askStay();
    if (talking.a.shop && !talking.after) return askShop();
    const a = talking.a;
    endTalk();
    if (a.get && !found(a)) {   // 小東西裡找到的：放進背包（最多 9 個，跟 story_yj give 一樣）
      const { item, n = 1, money, items = {} } = a.get;   // items：一次拿好幾樣 { hp_s: 1, mp_s: 1 }
      for (const [k, v] of Object.entries({ ...(item && { [item]: n }), ...items })) stats.bag[k] = Math.min(9, (stats.bag[k] ?? 0) + v);
      if (money) stats.money += money;
      (stats.found ??= []).push(a.id ?? a.name); save.saveHero(stats); say(`拿到了${a.get.text}`); setTimeout(() => sfx('get_item'), a.prop?.setOpen ? 450 : 0);   // 寶箱：開箱聲之後
    }
  }
  function askStay() {   // 宿屋老闆說完話：住一晚＋記錄／只記錄（免費）／只住一晚／不用了（2026-12-13）；住宿要付得起，付不起老闆說一句就結束
    const { a } = talking;
    talking.asking = true;
    dlg.innerHTML = `${faceOf(a)}<div><b>${a.name}</b>住一晚 ${a.stay} 星砂。要做什麼呢？<span class="ask col"><button>住一晚＋記錄</button><button>只記錄</button><button>只住一晚</button><button>不用了</button></span></div>`;
    const [both, rec, sleep, no] = dlg.querySelectorAll('.ask button');
    const inn = r => e => {
      e.stopPropagation();
      if (stats.money < a.stay) { talking.asking = false; talking.poor = true; dlg.innerHTML = `${faceOf(a)}<div><b>${a.name}</b>${a.poor ?? '星砂好像不太夠呢……去外面打些怪再回來吧。'}</div>`; return; }
      stats.money -= a.stay; save.saveHero(stats); endTalk(); stay(r);
    };
    both.onclick = inn(true); sleep.onclick = inn(false);
    rec.onclick = e => { e.stopPropagation(); endTalk(); record(); };
    no.onclick = e => { e.stopPropagation(); endTalk(); };
  }
  function askShop(text = '要看看商品嗎？') {   // text：剛演完買東西的支線，改問「還要再看看其他商品嗎？」   // 店長說完話：要不要看商品 → 開商店頁（星砂、道具、裝備是存檔裡那一份）
    const { a } = talking;
    talking.asking = true;
    dlg.innerHTML = `${faceOf(a)}<div><b>${a.name}</b>${text}<span class="ask"><button>看看</button><button>不用了</button></span></div>`;
    const [yes, no] = dlg.querySelectorAll('.ask button');
    const q = talking.quietEnd;   // 剛演完支線的話：交易完不再接著演
    yes.onclick = e => { e.stopPropagation(); endTalk(true); openSheet(`../docs/介面/商店與背包.html#game&tab=${a.shop}&isle=${I.isle ?? ''}&hero=${save.heroKind()}`).then(() => afterShop(a, q)); };
    no.onclick = e => { e.stopPropagation(); endTalk(true); afterShop(a, q); };
  }
  function afterShop(a, quiet) {   // 交易完（或不買）店長再說幾句：after 跟 talk 一樣照劇情階段挑
    const L = I.lines?.(a, 'after') ?? a.after;
    if (!L?.length || talking) return quiet || I.onTalk?.(a);   // 店長的劇情事件（例如問炎老在哪）等交易完的話說完才算
    talking = { a, i: 0, rot: a.h.rotation.y, L, after: true, quietEnd: quiet };
    a.talking = true; a.h.rotation.y = Math.atan2(player.position.x - a.h.position.x, player.position.z - a.h.position.z); a.h.userData.play('talk');
    showLine();
  }
  function endTalk(quiet) {
    const { a, rot, quietEnd } = talking;
    a.talking = false; a.h.rotation.y = rot; a.h.userData.play(a.goal ? 'walk' : a.rest);
    talking = null; dlg.style.display = 'none';
    if (!quiet && !quietEnd) I.onTalk?.(a);
  }
  talkBtn.addEventListener('click', openTalk);

  // ---------- 傳送石：站上去出現按鈕，點了打開選島畫面（waystone.js）。I.waystoneOpen() 回傳 false＝劇情還沒走到，不出現 ----------
  const wayBtn = document.createElement('button'), way = markers.find(m => m.name === '傳送石');
  wayBtn.id = 'way'; wayBtn.style.display = 'none'; wayBtn.textContent = '使用傳送石'; document.body.append(wayBtn);
  let wayOpen = false;
  wayBtn.addEventListener('click', () => { wayOpen = true; wayBtn.style.display = 'none'; busy = true; bgm.play('bgm_starmap'); openWaystone(I.name, { fade, onClose: () => { wayOpen = false; busy = false; bgm.back(); }, onGo: warpOut }); });
  async function warpOut(to) {   // 出發：星光陣 → 主角化成星光往上飛、鏡頭抬頭看天 → 星圖上一道光劃到目的地 → 換頁
    hero?.userData.play('cast');
    fx = warpFx(THREE, scene, player.position.clone(), hero ? CHAR : 1);
    const cam0 = camera.position.clone(), look0 = camTarget.clone();
    I.cine = { pos: cam0.clone(), look: look0.clone() };
    const map = starMap(I.name, to);
    await fx.run('out', 1.5, t => {
      player.scale.set(1 - smooth((t - 0.5) / 0.6), 1 + 0.6 * smooth((t - 0.4) / 0.7), 1 - smooth((t - 0.5) / 0.6)).max(new THREE.Vector3(0.001, 0.001, 0.001));   // 變細、拉長、消失
      I.cine.pos.copy(cam0).y -= 2 * smooth(t / 1.5); I.cine.look.copy(look0).y += 9 * smooth((t - 0.5) / 1.0);   // 稍微蹲低、抬頭看星光往上飛（主角還在畫面裡）
      if (t > 1.1 && map.el.style.opacity !== '1') map.show();
    });
    await sleep(300); bgm.play(null); await map.streak(1100);   // 換頁前淡出選島的曲子
    await sleep(250);
    setIncoming({ from: I.name, to });
    const q = new URLSearchParams(location.search); q.delete('flags'); q.delete('reset');
    location.href = `${to}.html${q.size ? `?${q}` : ''}`;
  }
  async function arrive() {   // 抵達：星圖淡出 → 鏡頭從上面降下來、星光落下聚回主角 → 浮出島名
    setIncoming(null); busy = true;
    if (way) { player.position.copy(way.p).z += 3; }
    fx = warpFx(THREE, scene, player.position.clone(), hero ? CHAR : 1);
    const look = player.position.clone().setY(player.position.y + (hero ? CHAR : 1.5));
    I.cine = { pos: look.clone().add(new THREE.Vector3(0, 26, 12)), look }; snap = true;
    arriveMap.hide();
    setTimeout(() => { I.cine = null; }, 500);   // 放開鏡頭，自己平順地降回主角後面
    setTimeout(() => islandTitle(I.name), 900);
    await fx.run('in', 1.6, t => { const s = Math.max(0.001, smooth((t - 0.6) / 0.6)); player.scale.set(s, 1 + 0.6 * (1 - s), s); });
    player.scale.setScalar(1); fx.dispose(); fx = null; arriveMap.remove(); busy = false;
  }
  async function toWaystone() {   // 歸星石：腳下星光陣、主角化成星光往上飛（傳送的出發，短版）→ 轉黑 → 在傳送石前面星光落下來聚回主角（室內也直接出來）
    busy = true; hero?.userData.play('cast');
    const thin = s => player.scale.set(s, 1 + 0.6 * (1 - s), s);   // 變細、拉長
    fx = warpFx(THREE, scene, player.position.clone(), hero ? CHAR : 1);
    await fx.run('out', 1.3, t => thin(Math.max(0.001, 1 - smooth((t - 0.5) / 0.6))));
    fx.dispose(); fade.classList.add('on');
    await sleep(400);
    if (room) leaveRoom();
    player.position.copy((way ?? markers.find(m => m.n === I.spawn)).p).z += 3; player.position.y = G(mx(player.position.x), my(player.position.z));
    snap = true; fade.classList.remove('on');
    fx = warpFx(THREE, scene, player.position.clone(), hero ? CHAR : 1);
    await fx.run('in', 1.4, t => thin(Math.max(0.001, smooth((t - 0.5) / 0.6))));
    player.scale.setScalar(1); fx.dispose(); fx = null; busy = false;
    say('歸星石碎掉了。回到了傳送石');
  }
  function nearWay() {
    const on = way && !room && !talking && !busy && !wayOpen && (I.waystoneOpen?.() ?? true) && Math.hypot(player.position.x - way.p.x, player.position.z - way.p.z) < 6;
    if (on && wayBtn.style.display === 'none') bgm.ready('bgm_starmap');
    wayBtn.style.display = on ? 'block' : 'none';
  }
  dlg.addEventListener('click', nextLine);
  addEventListener('keydown', e => { if (e.code === 'Space' || e.code === 'Enter') talking ? nextLine() : openTalk(); });

  // ---------- 主迴圈 ----------
  const clock = new THREE.Clock(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();
  const camTarget = new THREE.Vector3(), camWant = new THREE.Vector3();
  // 主角被建築物擋住：鏡頭先拉到牆前面（不會鑽進牆裡、看穿建築），手沒在轉視角時，再慢慢轉到看得到主角的角度（左右轉，不行就抬高）
  const ray = new THREE.Raycaster(), rayDir = new THREE.Vector3(), rayHit = new THREE.Vector3();
  let aim = null, aimWait = 0;
  function hitAt(dir, far, from = camTarget) {   // 從主角胸口往鏡頭那邊，最近碰到哪棟建築（先用外框篩，手機上才不會每格算每個三角形）
    ray.set(from, dir); ray.far = far;
    const near = occluders.filter(o => o.userData.box.containsPoint(from) || (ray.ray.intersectBox(o.userData.box, rayHit) && rayHit.distanceTo(from) < far));   // 起點在外框裡面時 intersectBox 給的是出口，要另外算
    return near.length ? ray.intersectObjects(near, true)[0]?.distance : undefined;
  }
  function clearView(a, b) {   // 劇情鏡頭用：a 看得到 b 嗎（建築、大道具，還有中間的山坡）
    for (let t = 0; t <= 0.9; t += 0.1) {
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      if (a.y + (b.y - a.y) * t < G(mx(x), my(z)) + (t ? 0.3 : 1.5)) return false;   // 鏡頭本身離地至少 1.5 公尺
    }
    return hitAt(new THREE.Vector3().subVectors(b, a).normalize(), a.distanceTo(b), a) === undefined;
  }
  const dirOf = (yw, pt) => rayDir.set(Math.sin(yw) * Math.cos(pt), Math.sin(pt), Math.cos(yw) * Math.cos(pt));
  function unblock(dt) {
    const far = camWant.distanceTo(camTarget), hit = hitAt(rayDir.subVectors(camWant, camTarget).normalize(), far);
    if (hit !== undefined) camWant.sub(camTarget).setLength(Math.max(1.5, hit - 0.6)).add(camTarget);
    if (camId !== null) { aim = null; return; }   // 玩家正在轉視角：不跟他搶
    if (hit !== undefined && !aim && (aimWait -= dt) <= 0) {
      aimWait = 0.3;
      for (const [dy, dp] of [[0.3, 0], [-0.3, 0], [0.6, 0], [-0.6, 0], [0, 0.4], [0.9, 0], [-0.9, 0], [1.3, 0], [-1.3, 0], [0, 0.85], [1.8, 0], [-1.8, 0]]) {
        const pt = Math.min(1.3, pitch + dp);
        if (hitAt(dirOf(yaw + dy, pt), far) === undefined) { aim = [yaw + dy, pt]; break; }
      }
    }
    if (aim) {   // 流暢地轉過去（約 1 秒轉到）
      const k = 1 - Math.exp(-3.5 * dt);
      yaw += (aim[0] - yaw) * k; pitch += (aim[1] - pitch) * k;
      if (Math.abs(aim[0] - yaw) + Math.abs(aim[1] - pitch) < 0.01) aim = null;
    }
  }
  const obstacles = ground ? ground.obstacles : trees.map(t => ({ x: t.x, z: t.z, r: 1.2 }));
  const BODY = 0.35;   // 主角身體的半徑：擋路的東西要多算這一點，不然身體會穿進去一半
  const clear = t => (x, z) => t.every(o => Math.hypot(x - o.x, z - o.z) > o.r + BODY);
  const ok = (x, z) => (walkable(mx(x), my(z)) || areas.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) && clear(obstacles)(x, z) && clear(propHits)(x, z) && !hitSolid(x, z, true);   // propHits 是載完模型才補的，所以每次都看最新的
  const inCore = (x, z, y) => cores.find(({ x: cx, z: cz, base, c: [r0, r1, hb, top] }) => y - base < top && Math.hypot(x - cx, z - cz) < 0.6 + r0 + (r1 - r0) * THREE.MathUtils.clamp((y - base) / hb, 0, 1));   // ＋0.6：主角的身體有寬度，以前貼著塔身走半個身體會陷進牆裡（2026-12-14）
  function step(x, z) {   // 樓梯、平台：高度差不大才走得上去，牆不擋；站在高處不能直接走到地面（不會跳下去）
    if (hitBlock(mx(x), my(z), true)) return false;   // 劇情擋路的方塊（旋風精靈堵門）在建築模型的範圍裡、在橋面上也要擋：以前模型範圍內不看地圖的方塊，走得過去
    const cur = player.position.y, k = inCore(x, z, cur);
    if (k && Math.hypot(x - k.x, z - k.z) <= Math.hypot(player.position.x - k.x, player.position.z - k.z)) return false;   // 塔身擋住；已經在裡面的（舊版卡進去的）只准往外走
    const d = deckAt(x, z, cur);
    if (d !== null) {
      if (Math.abs(d - cur) >= 1.2 || hitSolid(x, z, false) || solids.some(s => s.door && segDist(x, z, s)[0] < s.r + 0.15)) return false;
      // 2026-12-14：往前多看一個身體的寬度，前面沒有平台（會掉下去）就不走：以前站到平台邊緣，身體一半穿過欄杆（訓練場的眺望台）
      const dx = x - player.position.x, dz = z - player.position.z, l = Math.hypot(dx, dz);
      if (l < 1e-6) return true;
      const ax = x + dx / l * BODY, az = z + dz / l * BODY, d2 = deckAt(ax, az, d);
      return d2 !== null ? Math.abs(d2 - d) < 1.2 : d - G(mx(ax), my(az)) < 1.2;
    }
    return cur - G(mx(x), my(z)) < 1.2 && ok(x, z);
  }
  // 哥布林（2026-12-13）：偷偷摸摸的——慢慢走一段、停下來東張西望、突然跑一段、躲到附近的石頭後面（背對主角那一側）蹲著探頭
  // 在家（巡邏起點）附近 16 公尺內活動；目標點只挑站得住的地方。shortcut: 直線走，不繞開石頭；之後做正式的怪物 AI 時換掉
  const SNEAK_R = 16, anim = (a, n) => { if (a.anim !== n) { a.anim = n; a.h.userData.play(n); } };
  function sneakSpot(a, far) {
    for (let k = 0; k < 12; k++) {
      const t = Math.random() * 6.283, l = (far ? 0.5 + 0.5 * Math.random() : Math.sqrt(Math.random())) * SNEAK_R, x = a.home.x + Math.cos(t) * l, z = a.home.z + Math.sin(t) * l;
      if (ok(x, z)) return new THREE.Vector3(x, 0, z);
    }
    return null;
  }
  function rockSpot(a) {   // 離自己最近的石頭，躲到背對主角那一邊
    const h = a.h.position, P = player.position;
    let best = null, bd = 14;
    for (const o of obstacles) if (o.r > 0.5 && o.r < 4) { const d = Math.hypot(o.x - h.x, o.z - h.z); if (d < bd && Math.hypot(o.x - a.home.x, o.z - a.home.z) < SNEAK_R) { bd = d; best = o; } }
    if (!best) return null;
    const ux = best.x - P.x, uz = best.z - P.z, l = Math.hypot(ux, uz) || 1, x = best.x + ux / l * (best.r + 0.9), z = best.z + uz / l * (best.r + 0.9);
    return ok(x, z) ? new THREE.Vector3(x, 0, z) : null;
  }
  function sneakNext(a) {
    const h = a.h.position, near = Math.hypot(player.position.x - h.x, player.position.z - h.z) < 20, r = Math.random();
    a.hidden = false;
    if (a.st === 'walk' || a.st === 'dash') { a.st = 'pause'; a.stT = 0.6 + Math.random() * 1.4; a.goal = null; anim(a, Math.random() < 0.5 ? 'alert' : 'idle'); return; }   // 走完先停下來看看
    const rock = r < (near ? 0.6 : 0.3) && rockSpot(a);
    if (rock) { a.st = 'hide'; a.goal = rock; a.stT = 6; return anim(a, 'run'); }
    const dash = r > 0.65 || r < (near ? 0.6 : 0.3);   // 想躲但附近沒有石頭（天衡島的草地）：改成小跑一段（2026-12-14，以前幾乎都用走的）
    a.goal = sneakSpot(a, dash);
    if (!a.goal) { a.st = 'pause'; a.stT = 1; return anim(a, 'idle'); }
    a.st = dash ? 'dash' : 'walk'; a.stT = a.st === 'dash' ? 3 : 6; anim(a, a.st === 'dash' ? 'run' : 'walk');
  }
  function sneak(a, dt) {
    a.home ??= a.p.clone();
    const h = a.h.position, P = player.position;
    if ((a.stT = (a.stT ?? 0) - dt) <= 0 || !a.st) sneakNext(a);
    if (a.st === 'hide' && !a.goal) {   // 蹲在石頭後面：偶爾轉頭看主角
      if ((a.peek = (a.peek ?? 0) - dt) <= 0) { a.peek = 1 + Math.random(); a.h.rotation.y = Math.atan2(P.x - h.x, P.z - h.z); anim(a, a.anim === 'alert' ? 'idle' : 'alert'); }
    } else if (a.goal) {
      // 走路的速度要跟走路動作的步伐對上（以前 1.2 m/s 配原速的走路動作，腳步比移動快三倍，看起來像在飄）：躡手躡腳＝速度、動作都放慢一半
      const walk = a.st === 'walk', v = walk ? (a.speed ?? 1.5) * CHAR * 0.5 : 6;
      const dx = a.goal.x - h.x, dz = a.goal.z - h.z, d = Math.hypot(dx, dz), st = Math.min(d, v * dt);
      const nx = h.x + dx / (d || 1) * st, nz = h.z + dz / (d || 1) * st, dN = Math.hypot(nx - P.x, nz - P.z);
      const stop = dN < (a.r ?? 1) + BODY + 0.2 && dN < Math.hypot(h.x - P.x, h.z - P.z);
      if (!stop) { h.x = nx; h.z = nz; }   // 主角擋在路上就停
      a.animK = stop ? 0 : walk ? 0.5 : 1;
      if (d > 0.05) a.h.rotation.y = Math.atan2(dx, dz);
      if (d < 0.15) { if (a.st === 'hide') { a.goal = null; a.hidden = true; a.stT = 2.5 + Math.random() * 3; anim(a, 'idle'); } else sneakNext(a); }
    }
    if (!a.goal) a.animK = 1;
    const s0 = (a.scale ?? 1) * CHAR; a.h.scale.y += (s0 * (a.hidden ? 0.8 : 1) - a.h.scale.y) * Math.min(1, dt * 8);   // 躲著的時候蹲低一點
  }
  camera.position.set(home.x, 20, home.z + 20);
  // 測試用：主控台可以用 graybox.frame(dt, false) 一格一格模擬走路（false＝不繪圖，免得 WebGL 被瀏覽器封鎖）
  window.graybox = { frame, input, player, obstacles, clearView, walkable, gates, decks, solids, ok, step, deckAt, actors, stats, stay, wakeIn, get room() { return room; }, toMap: p => [mx(p.x), my(p.z)], G, log, I, sample, scene, camera, renderer, rooms, go, openTalk };
  if (params.has('perf')) import('./perf.js').then(m => m.perf(window.graybox));   // 手機效能測試（網址加 ?perf）
  I.story?.({ wear, clockSky, THREE, scene, camera, sun, sky, clearView, ground, ok, deckAt, player, actors, markers, rooms, gates, seen, wx, wz, mx, my, G, CHAR, loadHero: loadHero0, say, addLog, fade, dlg, faceOf, go, stay, openGates,
    busy: v => { busy = v; }, battle, openSheet, stats, saveStats: () => save.saveHero(stats), wakeIn, record, unsealVideo, get room() { return room; }, get hero() { return hero; }, get talking() { return talking; } });
  if (new URLSearchParams(location.search).has('verify')) { import('./verify.js'); import('./rough.js'); } // 開發用：尋路檢查、海岸線產生器
  renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 0.05)));
  function frame(dt, draw = true) {
    total += dt; seaTime.value = total;
    const ix = THREE.MathUtils.clamp(input.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), -1, 1);
    const iy = THREE.MathUtils.clamp(input.y + (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), -1, 1);
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    move.copy(right).multiplyScalar(ix).addScaledVector(fwd, iy);
    if (move.lengthSq() > 1) move.normalize();
    const mapOpen = $('mini').classList.contains('big');   // 2026-12-14：放大地圖時主角不能動（點旁邊收回地圖才能走）
    const moving = !talking && !busy && !mapOpen && move.lengthSq() > 0.01;
    hero?.userData.update(dt, moving);
    const lock = talking || busy || !!I.cine || mapOpen;   // 演劇情、說話時搖桿收起來（2026-12-13：玩家以為還能走）
    if (stick.hidden !== lock) { stick.hidden = lock; if (lock) releaseStick(); }
    for (const g of gates) if (g.open) g.lower?.(dt);
    if (room) for (const a of room.actors) wander(a, dt);
    for (const a of room ? [] : actors) {
      let step = dt;
      if (a.hop) { a.per ??= 0.8 + Math.random() * 0.25; a.ph = ((a.ph ?? Math.random()) + dt / a.per) % 1;   // 每隻起跳時間、節奏都不一樣（2026-12-16：以前一起跳，像在跳舞）
      step = a.ph > 0.25 ? dt * 1.4 : 0; }   // hop（史萊姆）：先壓扁蓄力，跳起來的時候才往前
      if (a.sneak && !a.talking) sneak(a, dt);
      else if (a.q && !a.talking) { // 在 at 和 to 之間來回走，速度用模型原本的步速（speed，公尺／秒，沒寫是 1.5），跟著角色放大
        const len = a.p.distanceTo(a.q), t2 = a.t + step * (a.speed ?? 1.5) * CHAR / len, k = t2 % 2, f = k < 1 ? k : 2 - k;
        // 主角擋在路上就停下來等，不穿過去（shortcut: 正式版碰到怪物就進戰鬥，這裡只是灰盒；之後做怪物 AI 時換掉）
        const nx = a.p.x + (a.q.x - a.p.x) * f, nz = a.p.z + (a.q.z - a.p.z) * f, px = player.position.x, pz = player.position.z;
        const dNext = Math.hypot(nx - px, nz - pz), blocked = !!a.hold || dNext < (a.r ?? 1) + BODY + 0.2 && dNext < Math.hypot(a.h.position.x - px, a.h.position.z - pz);   // hold：劇情裡有人要走過去，站著等他
        if (blocked !== !!a.blocked) { a.blocked = blocked; a.h.userData.play(blocked ? 'idle' : a.rest); }
        if (!blocked) {
          a.t = t2; a.h.position.set(nx, 0, nz);
          a.h.rotation.y = Math.atan2(a.q.x - a.p.x, a.q.z - a.p.z) + (k < 1 ? 0 : Math.PI);
        }
      }
      a.h.position.y = (a.deck ? deckAt(a.h.position.x, a.h.position.z, a.h.position.y) : null) ?? G(mx(a.h.position.x), my(a.h.position.z));   // deck：站在平台上的人（碼頭上的老鹹）
      if (a.hop) {   // 像軟糖一樣：落地壓扁、空中拉長
        const up = a.ph > 0.25 ? Math.sin((a.ph - 0.25) / 0.75 * Math.PI) : 0, sq = a.ph <= 0.25 ? Math.sin(a.ph / 0.25 * Math.PI) : 0, s0 = (a.scale ?? 1) * CHAR;
        a.h.position.y += up * 0.7 * CHAR;
        a.h.scale.set(s0 * (1 + 0.2 * sq - 0.06 * up), s0 * (1 - 0.3 * sq + 0.15 * up), s0 * (1 + 0.2 * sq - 0.06 * up));
      }
      a.h.userData.update(dt * (a.animK ?? 1));   // animK：哥布林躡手躡腳時動作放慢
    }
    if (moving) {
      const p = player.position, ox = p.x, oz = p.z, nx = ox + move.x * SPEED * dt, nz = oz + move.z * SPEED * dt;
      const OK = (x, z) => (room ? room.ok(x, z) : step(x, z)) && !bump(x, z, ox, oz);
      if (OK(nx, nz)) { p.x = nx; p.z = nz; }
      else if (OK(nx, oz)) p.x = nx;   // 撞牆時沿著牆滑
      else if (OK(ox, nz)) p.z = nz;
      else if (![0.6, -0.6, 1.2, -1.2].some(r => {   // 斜著撞到彎的牆（烽火台的石階）：試試偏一點的方向，不會卡住
        const c = Math.cos(r), sn = Math.sin(r), vx = (move.x * c - move.z * sn) * SPEED * dt * 0.8, vz = (move.x * sn + move.z * c) * SPEED * dt * 0.8;
        if (OK(ox + vx, oz + vz)) { p.x = ox + vx; p.z = oz + vz; return true; }
      }) && !room) {   // 還是動不了，又站在樓梯上：順著樓梯往搖桿那一頭（上或下）走，同時拉回樓梯中間（2026-12-13：螺旋樓梯上搖桿方向跟樓梯差太多會卡住）
        const c = stairMid(ox, oz, p.y);
        if (c) {
          const sgn = Math.sign(move.x * c[2] + move.z * c[3]) || 1, l = Math.hypot(c[0] - ox, c[1] - oz), pull = Math.min(l, SPEED * dt * 0.4);
          const nx2 = ox + c[2] * sgn * SPEED * dt * 0.7 + (l > 0.05 ? (c[0] - ox) / l * pull : 0), nz2 = oz + c[3] * sgn * SPEED * dt * 0.7 + (l > 0.05 ? (c[1] - oz) / l * pull : 0);
          if (OK(nx2, nz2)) { p.x = nx2; p.z = nz2; }
          else if (l > 0.05) { p.x += (c[0] - ox) / l * pull; p.z += (c[1] - oz) / l * pull; }
        }
      }
      dist += Math.hypot(p.x - ox, p.z - oz);
      player.rotation.y = Math.atan2(move.x, move.z);
    }
    player.position.y = room ? deckAt(player.position.x, player.position.z, player.position.y, room.decks) ?? 0 : deckAt(player.position.x, player.position.z, player.position.y) ?? G(mx(player.position.x), my(player.position.z));
    if (!room) { ground?.update(dt, total, camera.position, player.position); checkMarkers(); doors(); }
    else if (!busy && player.position.z > room.data.size[1] / 2 - 0.3) { const dn = room.data.down, edge = room.data.size[1] / 2; if (!dn) go(null); else if (dn.at[1] > edge - 2) climb(dn); else player.position.z = edge - 0.3; }   // 有往下樓梯的都是樓上，沒有門：站在樓梯口（樓梯上不看擋路方塊）往前走不會走到屋外（2026-12-14）   // 從前面走出去；前面門口就是往下的樓梯（天秤之塔二、三層）的話，走到哪裡都是下樓
    else stairLinks();
    for (const a of things) if (a.prop.until) { const on = !I.flags?.has(a.prop.until), p = a.prop; a.h.visible = on; if (p.obj) p.obj.visible = on; if (p.hit) { p.hit.r0 ??= p.hit.r; p.hit.r = on ? p.hit.r0 : 0; } }   // until：劇情到了就收走的擺設（解封後流浪商人的推車，2026-12-14）
    nearTalk(); nearWay(); nearStall();
    I.tick?.(dt);
    showHud();
    fx?.update(dt);
    const seg = last ? `從${circled(last.n)}出發 ${(total - last.t).toFixed(1)} 秒・${Math.round(dist - last.d)} 公尺` : '走進任一個圓圈開始計時';
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
    $('info').textContent = room ? `${I.name}・${room.name}　${Math.round(fps)} fps` : `${I.name}　${seg}　${Math.round(fps)} fps`;
    const dot = $('dot'), [dx, dy] = room?.out ?? [mx(player.position.x), my(player.position.z)];   // 在屋子裡：停在門口（屋內的座標跟地圖無關，以前會跑到島中間），箭頭維持進門時的方向
    dot.style.left = `${dx / 900 * 100}%`; dot.style.top = `${dy / 1120 * 100}%`; if (!room) dot.style.transform = `rotate(${Math.PI - player.rotation.y}rad)`;   // 尖角＝主角面向的方向（地圖上方是北；rotation.y 0＝面向南）
    for (const a of actors) if (a.name && a.dot) { a.dot.remove(); a.dot = null; }   // 打倒的中型怪變成可以說話的：不再畫
    else if (!a.name && a.kind !== 'yanlao') {   // 怪物和魔王：小地圖上的橘點，跟著巡邏移動（居民、星術師不畫）；中型怪（熔岩龜、石像）深一點的橘
      a.dot ??= $('mini').appendChild(Object.assign(document.createElement('i'), { className: ['turtle', 'statue', 'chidou'].includes(a.kind) ? 'mob mid' : 'mob' }));
      a.dot.style.left = `${mx(a.h.position.x) / 900 * 100}%`; a.dot.style.top = `${my(a.h.position.z) / 1120 * 100}%`;
    }

    if (!draw) return;
    camTarget.copy(player.position).y += (hero ? 0.9 * CHAR : 1.5) + (room?.data.gate ? 1.6 : 0);   // 看主角胸口（天秤之塔：看高一點，多一點仰角）
    if (room?.data.cam === 'free') pitch = Math.max(pitch, 1.0);   // 長長的洞窟迷宮（json 的 cam: 'free'，2026-12-14）：可以轉一圈，鏡頭至少斜 57° 往下看，從矮牆上面看得到走道
    else if (room?.data.cam === 'round') pitch = Math.max(pitch, 0.55);   // 圓形的大廳（殼堡內部，json 的 cam: 'round'，2026-12-14）：可以轉一圈，鏡頭夾在圓牆裡面（以前只能左右轉 70°，有些角度看不到）
    else if (room) { yaw = THREE.MathUtils.clamp(yaw, -1.2, 1.2); pitch = Math.max(pitch, room.data.gate ? 0.3 : 0.55); }   // 室內可以轉到快 70°，鏡頭被牆擋住時夾在牆內（家具最多擋住約 1/3）
    camWant.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(hero ? 16 * CHAR / 3 : 10).add(camTarget);   // 鏡頭距離跟著角色大小（放大 3 倍時是 16 公尺）
    if (!room) camWant.y = Math.max(camWant.y, G(mx(camWant.x), my(camWant.z)) + 2);   // 鏡頭不要鑽進山坡
    else if (room.data.cam === 'round') { const R = room.data.walkR - 1.5, l = Math.hypot(camWant.x, camWant.z); if (l > R) { camWant.x *= R / l; camWant.z *= R / l; } }
    else {   // 鏡頭不要跑到側牆、後牆外面（不然牆會擋住整個畫面）
      const [w, d] = room.data.size;
      camWant.x = THREE.MathUtils.clamp(camWant.x, -w / 2 + 1, w / 2 - 1);
      camWant.z = Math.max(camWant.z, -d / 2 + 1);
      if (room.data.cam === 'free') camWant.z = Math.min(camWant.z, d / 2 + 4);   // 轉到背對洞口時，鏡頭不要飛出洞口外面太遠
    }
    if (!room && !I.cine?.pos) unblock(dt);
    if (talking && !I.cine?.pos) {   // 跟居民說話：從主角斜後方（偏 30°）看兩個人（正後方的話主角會擋住對方，2026-12-12）
      const o = talking.a.h.position, u = new THREE.Vector3().subVectors(o, player.position).setY(0).normalize(), k = CHAR / 2.4;
      camTarget.addVectors(player.position, o).multiplyScalar(0.5); camTarget.y += 1.6 * k;
      camWant.copy(player.position).addScaledVector(u, -7 * k).add(new THREE.Vector3(-u.z, 0, u.x).multiplyScalar(4 * k)); camWant.y = player.position.y + 5 * k;
    }
    if (I.cine?.pos) { camWant.copy(I.cine.pos); camTarget.copy(I.cine.look); }   // 劇情演出時鏡頭由 story.js 指定
    camera.position.lerp(camWant, snap ? 1 : 1 - Math.exp(-10 * dt)); snap = false;   // 進出門直接跳過去
    camera.lookAt(camTarget);
    if (!room) { sky.update(total); lookV2?.update(dt, total, player.position); }
    renderer.render(room ? room.scene : scene, camera);
  }
}
