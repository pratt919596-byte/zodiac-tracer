// 建築和小道具（models/buildings/<name>.glb，Blender 做的、不會動的模型）。
// 載入後換成跟角色一樣的卡通著色（3 階明暗）＋黑色描邊：
//   const inn = await loadProp('yj_inn'); scene.add(inn);
// 同一個名字只下載一次，之後都是複製（例如三座烽火台）。模型裡的物件名稱會保留，
// 要動的零件（例如吊橋的 plank、角鬥場的 gate_L、gate_R）用 root.getObjectByName() 找。
import * as THREE from '../lib/three.module.js';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { mergeVertices } from '../lib/addons/utils/BufferGeometryUtils.js';
import { outlineMat, ramp } from './hero_glb.js?v=4';

const loader = new GLTFLoader(), cache = {};
// 建築是公尺大小（角色只有 1.4 公尺高），描邊要粗一點；遊戲裡建築不再縮放
const propOutline = outlineMat.clone();
propOutline.uniforms.thickness.value = 0.06;

// models/src/squeeze.py 壓過的模型（primitive 的 extras.q）：還原成一般的格式，後面的程式和沒壓過的一樣用
function unpack(g) {
  const q = g.userData.q, n = g.attributes.position.count, { position: p, normal: m, color: c } = g.attributes;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = p.getComponent(i, k) * q.s + q.c[k]; if (m) N[i * 3 + k] = m.getComponent(i, k); }
    if (c) for (let k = 0; k < 4; k++) { const v = c.getComponent(i, k); C[i * 4 + k] = Math.round((k < 3 ? v * v : v) * 65535); }   // 顏色是開根號存的
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (m) g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (c) g.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
  g.computeBoundingBox(); g.computeBoundingSphere();
}

function toon(src) {
  const root = src.scene;
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const g = o.geometry, m = o.material;
    if (g.userData.q) { unpack(g); delete g.userData.q; }
    o.material = new THREE.MeshToonMaterial({ map: m.map, color: m.map || g.attributes.color ? 0xffffff : m.color,
      vertexColors: !!g.attributes.color, gradientMap: ramp, side: m.side });
    // 反光（2026-12-15 試做）：頂點色的 alpha < 1 的地方（建模時標的金屬）加一道亮點；alpha＝1－反光強度。材質不透明，alpha 不會讓東西變透明
    const ca = g.attributes.color;
    if (ca?.itemSize === 4 && ca.array.some((v, i) => i % 4 === 3 && v < (ca.normalized ? 0.99 * (ca.array instanceof Uint16Array ? 65535 : 255) : 0.99))) {
      o.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
        `outgoingLight += (1.0 - vColor.a) * smoothstep(0.45, 0.6, pow(max(dot(normalize(normal), normalize(normalize(vViewPosition) + vec3(0.3, 0.8, 0.5))), 0.0), 24.0)) * vec3(0.5, 0.47, 0.4);
        #include <opaque_fragment>`); };
      o.material.customProgramCacheKey = () => 'gloss';
    }
    const glow = o.name.match(/_glow(\d*)$/);   // 物件名稱結尾 _glow（或 _glow3＝0.3 倍）：用自己的頂點色發光、不畫描邊（傳送石的星座線）
    if (glow && g.attributes.color) {
      const c = g.attributes.color;
      o.material.emissive.setRGB(c.getX(0), c.getY(0), c.getZ(0));
      o.material.emissiveIntensity = glow[1] ? glow[1] / 10 : 1;
      continue;
    }
    // 描邊用合併過頂點、平滑的法線往外推，方塊的稜角才不會裂開
    const og = new THREE.BufferGeometry().setAttribute('position', g.attributes.position);
    if (g.index) og.setIndex(g.index);
    const smooth = mergeVertices(og, 1e-3); smooth.computeVertexNormals();
    const ol = new THREE.Mesh(smooth, propOutline);
    ol.userData.isOutline = true; ol.raycast = () => {};
    o.add(ol);
  }
  return root;
}

const VER = { hj_castle: 2, hj_castle_int: 2, hj_castle_maze: 3, hj_cave: 2, hj_chief_house: 2, hj_house_a: 2, hj_house_b: 2, hj_inn: 2, hj_int_chief_house: 2, hj_int_house_a: 2, hj_int_house_b: 2, hj_int_inn: 2, hj_int_inn_2f: 2, hj_int_item_shop: 2, hj_int_smithy: 2, hj_item_shop: 2, hj_lighthouse: 2, hj_moon_cave: 5, hj_moon_cave_f2: 3, hj_moon_cave_f3: 3, hj_moon_cave_f4: 3, hj_pier: 2, hj_props: 2, hj_shell_clam: 2, hj_shell_conch: 2, hj_shell_scallop: 2, hj_shipwreck: 2, hj_smithy: 2, hk_chief_house: 2, hk_clocktower: 2, hk_clocktower_int: 2, hk_deep_mine: 2, hk_house_a: 2, hk_house_b: 2, hk_inn: 2, hk_int_chief_house: 2, hk_int_inn: 2, hk_int_inn_2f: 2, hk_int_item_shop: 2, hk_int_smithy: 2, hk_item_shop: 2, hk_mine: 2, hk_mine_boss: 2, hk_mine_int: 2, hk_pier: 2, hk_props: 3, hk_quarry: 2, hk_smithy: 2, tq_cloud_bridge: 2, tq_council: 2, tq_council_int: 2, tq_house_a: 2, tq_house_b: 2, tq_house_c: 2, tq_inn: 2, tq_inn_empty: 2, tq_int_empty: 2, tq_int_empty2: 2, tq_int_inn: 2, tq_int_inn_2f: 2, tq_int_item_shop: 2, tq_int_smithy: 2, tq_item_shop: 2, tq_mansion: 2, tq_mansion_int: 2, tq_props: 2, tq_smithy: 2, tq_tower: 2, tq_tower_f2: 2, tq_tower_f3: 2, tq_tower_int: 3, tq_tower_top: 2, tq_windmill: 2, yj_arena: 2, yj_beacon: 2, yj_chief_house: 2, yj_drawbridge: 2, yj_house_a: 2, yj_house_b: 2, yj_inn: 2, yj_int_chief_house: 2, yj_int_house: 2, yj_int_inn: 2, yj_int_inn_2f: 3, yj_int_item_shop: 2, yj_int_smithy: 2, yj_item_shop: 2, yj_props: 2, yj_smithy: 2, yj_stone_bridge: 2, yj_training: 2, yj_wake_beach: 2 };   // 重做過的模型加版本號：手機會把 glb 留一小時，舊模型配新的 json（擋路資料）會對不上
export const propUrl = name => new URL(`./buildings/${name}.glb${VER[name] ? `?v=${VER[name]}` : ''}`, import.meta.url).href;
export async function loadProp(name) {
  const url = propUrl(name);
  cache[name] ??= loader.loadAsync(url).catch(() => loader.loadAsync(url)).catch(() => loader.loadAsync(url)).then(toon)   // 手機網路斷一下就再抓一次
    .catch(e => { delete cache[name]; throw e; });   // 失敗不要留在快取裡，下次還能重抓
  const root = (await cache[name]).clone(true);   // 形狀和材質共用，只複製物件
  root.userData.kind = name;
  return root;
}
