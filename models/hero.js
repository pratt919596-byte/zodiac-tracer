// 主角的程式示意模型：用簡單形狀組出 3 頭身的 Q 版主角，卡通著色（3 階明暗）＋黑色描邊（反轉外殼）。
// 造型照 docs/美術/ 的設計稿；只是確認風格和手機效能用的示意，不是最終模型。
// 座標：公尺，腳底 y=0，臉朝 +z；角色的左邊是 +x（扣環、女主角的馬尾），右邊是 -x（法杖、皮包）。
import * as THREE from '../lib/three.module.js';

const C = {
  skin: 0xffd9b8, hair: 0xa8552a, eye: 0x3a2412, iris: 0xd98a1c, robe: 0xf3ead6, navy: 0x2b3a9e,
  brown: 0x8a4f2a, boot: 0xa8602f, gold: 0xf2b820, wood: 0xa86a3a, ribbon: 0xffd23f, mouth: 0x7a2a22, white: 0xffffff,
};

// 3 階明暗的色階貼圖（所有材質共用，只有 3 個像素）
const ramp = new THREE.DataTexture(new Uint8Array([90, 175, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const mats = new Map();
const toon = (color, extra = {}) => {
  if (extra.map) return new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra }); // 有貼圖的不共用
  const key = color + JSON.stringify(extra);
  if (!mats.has(key)) mats.set(key, new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra }));
  return mats.get(key);
};
const flat = color => toon(color, { emissive: color, emissiveIntensity: 0.6 }); // 眼睛、嘴巴這類不要陰影的

// 描邊：沿法線往外推一點、只畫背面，看起來就像插圖的黑線
export const outlineMat = new THREE.ShaderMaterial({
  uniforms: { thickness: { value: 0.009 }, color: { value: new THREE.Color(0x1a1410) } },
  vertexShader: 'uniform float thickness; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * thickness, 1.0); }',
  fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }',
  side: THREE.BackSide,
});

function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}
const ball = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);

// 一撮頭髮：往 dir 方向長出去的圓圓髮束（橢圓球，不用尖錐，避免刺刺的頭髮）
function tuft(parent, at, dir, len, r, color = C.hair) {
  const g = new THREE.SphereGeometry(r, 8, 6).scale(1, len / (2 * r), 0.85).translate(0, len * 0.4, 0);
  const m = mesh(g, toon(color), ...at, parent);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
  return m;
}

// 斗篷內裡的星點貼圖（128×128，約 64 KB）
function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#26307f'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffd23f';
  for (const [x, y, s] of [[20, 24, 7], [80, 14, 4], [104, 60, 8], [44, 70, 4], [70, 104, 6], [14, 104, 3], [112, 112, 3]]) {
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? s * 0.3 : s; g.lineTo(x + Math.sin(a) * rr, y - Math.cos(a) * rr); }
    g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 2); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 法杖：兩股扭在一起的杖身＋Y 字形分叉＋有厚度的星星（設計圖 docs/美術/介面/法杖_設計圖_v2.png）
function makeStaff() {
  const staff = new THREE.Group(), wood = toon(C.wood);
  for (const ph of [0, Math.PI]) {
    const pts = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, a = ph + t * Math.PI * 7; pts.push(new THREE.Vector3(Math.cos(a) * 0.011, -0.62 + t * 1.12, Math.sin(a) * 0.011)); }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.016, 5), wood, 0, 0, 0, staff);
  }
  for (const s of [-1, 1]) { // 分叉的兩根尖端往上、稍微往外，不能往內彎成圈（會像新月）
    const curve = new THREE.CatmullRomCurve3([[0, 0.48, 0], [s * 0.04, 0.56, 0], [s * 0.075, 0.64, 0], [s * 0.08, 0.72, 0]].map(p => new THREE.Vector3(...p)));
    mesh(new THREE.TubeGeometry(curve, 8, 0.015, 5), wood, 0, 0, 0, staff);
  }
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 0.028 : 0.065; sh[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
  const star = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 1 }).center(),
    toon(C.gold, { emissive: C.gold, emissiveIntensity: 0.35 }), 0, 0.63, 0, staff);
  star.name = 'star';
  return staff;
}

export function makeHero(kind = 'boy') {
  const girl = kind === 'girl';
  const root = new THREE.Group();          // 放在地上的位置（遊戲移動的是它）
  const roll = new THREE.Group(); roll.position.y = 0.5; root.add(roll);   // 翻滾的轉軸，在身體中間
  const body = new THREE.Group(); body.position.y = -0.5; roll.add(body);

  // 腳：靴子＋一小段腿，髖關節是轉軸
  const legs = [-1, 1].map(s => {
    const leg = new THREE.Group(); leg.position.set(s * 0.075, 0.32, 0); body.add(leg);
    mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.12, 8), toon(C.skin), 0, -0.06, 0, leg);
    mesh(new THREE.CylinderGeometry(0.088, 0.078, 0.2, 10), toon(C.boot), 0, -0.2, 0, leg);   // 大大的靴筒
    mesh(new THREE.TorusGeometry(0.088, 0.018, 5, 10).rotateX(Math.PI / 2), toon(C.boot), 0, -0.1, 0, leg); // 靴口的翻邊
    mesh(ball(0.08, 10, 6).scale(1, 0.7, 1.5), toon(C.boot), 0, -0.28, 0.035, leg);         // 鞋頭
    return leg;
  });

  // 法袍：象牙白，往下散開；藍色滾邊
  const robePts = [[0.2, 0.29], [0.23, 0.3], [0.17, 0.45], [0.15, 0.56], [0.165, 0.7], [0.15, 0.75], [0.06, 0.8]].map(([r, y]) => new THREE.Vector2(r, y)); // 由下往上排，面才會朝外
  mesh(new THREE.LatheGeometry(robePts, 12), toon(C.robe), 0, 0, 0, body);
  mesh(new THREE.TorusGeometry(0.228, 0.016, 5, 16).rotateX(Math.PI / 2), toon(C.navy), 0, 0.305, 0, body);
  for (const s of [-1, 1]) { // 前面中間的兩條藍線
    const st = mesh(new THREE.BoxGeometry(0.022, 0.44, 0.01), toon(C.navy), s * 0.03, 0.5, 0.19, body);
    st.rotation.x = -0.17;
  }
  mesh(new THREE.TorusGeometry(0.156, 0.018, 5, 14).rotateX(Math.PI / 2), toon(C.brown), 0, 0.56, 0, body); // 腰帶
  mesh(new THREE.BoxGeometry(0.05, 0.04, 0.02), toon(C.gold), 0, 0.56, 0.17, body);

  // 斜背的皮帶和皮包：從左肩（扣環那邊）到右邊腰
  const a = new THREE.Vector3(0.12, 0.74, 0.12), b = new THREE.Vector3(-0.16, 0.44, 0.19);
  const strap = mesh(new THREE.BoxGeometry(0.03, a.distanceTo(b), 0.012), toon(C.brown), ...a.clone().add(b).multiplyScalar(0.5).toArray(), body);
  strap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).normalize());
  mesh(new THREE.BoxGeometry(0.12, 0.1, 0.05), toon(C.brown), -0.17, 0.4, 0.17, body).rotation.y = -0.5;
  mesh(ball(0.012, 6, 4), toon(C.gold), -0.15, 0.41, 0.205, body);

  // 手臂：寬寬的袖子＋藍色袖口＋手，肩膀是轉軸
  const arms = [-1, 1].map(s => {
    const arm = new THREE.Group(); arm.position.set(s * 0.17, 0.7, 0); body.add(arm);
    mesh(new THREE.CylinderGeometry(0.05, 0.095, 0.24, 9, 1, true), toon(C.robe, { side: THREE.DoubleSide }), 0, -0.12, 0, arm);
    mesh(new THREE.TorusGeometry(0.095, 0.015, 5, 10).rotateX(Math.PI / 2), toon(C.navy), 0, -0.24, 0, arm);
    mesh(ball(0.052), toon(C.skin), 0, -0.27, 0, arm);
    return arm;
  });
  const [armR, armL] = arms; // s=-1 是右手（-x）
  const staff = makeStaff(); staff.position.set(-0.07, -0.27, 0.05); armR.add(staff); // 握在手的外側，星星才不會撞到頭

  // 斗篷：外面藍色、裡面星點，前面開口；兜帽堆在脖子後面
  const cape = new THREE.Group(); cape.position.y = 0.8; body.add(cape);
  const capePts = [[0.3, -0.6], [0.25, -0.35], [0.215, -0.14], [0.18, -0.06], [0.1, 0]].map(([r, y]) => new THREE.Vector2(r, y)); // 由下往上排，面才會朝外
  const capeGeo = new THREE.LatheGeometry(capePts, 14, 0.6, Math.PI * 2 - 1.2);
  mesh(capeGeo, toon(C.navy), 0, 0, 0, cape);
  const lining = mesh(capeGeo, toon(0xffffff, { map: starTexture(), side: THREE.BackSide }), 0, 0, 0, cape); lining.userData.noOutline = true;
  mesh(new THREE.TorusGeometry(0.13, 0.045, 6, 12).rotateX(Math.PI / 2), toon(C.navy), 0, -0.02, 0, cape);          // 領口堆起來的布
  mesh(ball(0.12, 10, 6).scale(1.15, 0.75, 0.8), toon(C.navy), 0, 0.0, -0.17, cape);                              // 兜帽
  mesh(ball(0.028, 8, 6), toon(C.gold, { emissive: C.gold, emissiveIntensity: 0.25 }), 0.13, -0.05, 0.1, cape); // 左肩的小扣環（蛇的圖案只在特寫）

  // 頭：比例大（3 頭身），臉朝 +z
  const head = new THREE.Group(); head.position.y = 1.03; body.add(head);
  mesh(ball(0.235, 14, 10), toon(C.skin), 0, 0, 0, head);
  for (const s of [-1, 1]) {
    mesh(ball(0.04, 6, 5), toon(C.skin), s * 0.23, -0.01, 0, head);                                                 // 耳朵
    const eye = new THREE.Group(); eye.position.set(s * 0.085, -0.005, 0.205); eye.rotation.y = s * 0.38; head.add(eye);
    mesh(ball(0.045, 8, 6).scale(0.72, 1, 0.35), flat(C.eye), 0, 0, 0, eye).userData.noOutline = true;
    mesh(ball(0.03, 8, 6).scale(0.75, 0.95, 0.3), flat(C.iris), 0, -0.008, 0.006, eye).userData.noOutline = true;
    mesh(ball(0.011, 5, 4), flat(C.white), s * -0.01, 0.015, 0.014, eye).userData.noOutline = true;              // 眼睛的反光
    const brow = mesh(new THREE.BoxGeometry(0.06, 0.012, 0.01), flat(C.hair), s * 0.088, 0.07, 0.212, head);
    brow.rotation.set(-0.3, s * 0.35, s * (girl ? 0.05 : -0.15)); brow.userData.noOutline = true;
  }
  const mouth = mesh(new THREE.TorusGeometry(0.035, 0.009, 4, 10, Math.PI), flat(C.mouth), 0, -0.085, 0.222, head);
  mouth.rotation.set(-0.25, 0, Math.PI); mouth.userData.noOutline = true;                                         // 笑的嘴

  // 頭髮：一頂帽子形狀打底，再加一撮一撮
  mesh(new THREE.SphereGeometry(0.25, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), toon(C.hair), 0, 0.03, -0.02, head).rotation.x = -0.4; // 往後傾，後腦勺包得比較低
  const H = (at, dir, len, r) => tuft(head, at, dir, len, r);
  if (!girl) {
    // 男：軟軟亂亂的栗色短髮，圓圓的髮束，頭頂一撮捲起來的翹毛（不要刺刺的）
    for (let i = 0; i < 8; i++) { const ang = Math.PI * 0.35 + (i / 7) * Math.PI * 1.3; H([Math.sin(ang) * 0.17, 0.08, Math.cos(ang) * 0.17], [Math.sin(ang), -0.45, Math.cos(ang)], 0.17, 0.08); } // 兩側和後面，往下垂
    for (const [x, z] of [[-0.1, 0.02], [0.02, -0.06], [0.12, 0.0], [-0.02, 0.08]]) H([x, 0.2, z], [x * 2, 1, z * 2 - 0.2], 0.12, 0.075);         // 頭頂蓬蓬的
    for (const x of [-0.13, -0.06, 0.01, 0.08, 0.14]) H([x, 0.19, 0.1], [x * 1.2, -1, 0.45], 0.17, 0.06);             // 瀏海蓋住額頭
    const curl = new THREE.CatmullRomCurve3([[0, 0.24, 0.0], [0.02, 0.33, 0.03], [0.07, 0.36, 0.06], [0.09, 0.31, 0.08]].map(p => new THREE.Vector3(...p)));
    mesh(new THREE.TubeGeometry(curl, 8, 0.016, 5), toon(C.hair), 0, 0, 0, head);                                  // 翹毛
  } else {
    // 女：同色，瀏海＋兩邊垂下來的頭髮＋左邊的高馬尾、黃色髮帶
    for (const x of [-0.13, -0.06, 0.01, 0.08, 0.14]) H([x, 0.19, 0.1], [x * 1.2, -1, 0.45], 0.17, 0.06);             // 瀏海蓋住額頭
    for (const s of [-1, 1]) H([s * 0.19, 0.06, 0.08], [s * 0.15, -1, 0.1], 0.24, 0.055);                           // 兩邊垂到臉頰
    for (let i = 0; i < 6; i++) { const ang = Math.PI * 0.45 + (i / 5) * Math.PI * 1.1; H([Math.sin(ang) * 0.17, 0.08, Math.cos(ang) * 0.17], [Math.sin(ang), -0.5, Math.cos(ang)], 0.16, 0.075); }
    const tail = new THREE.Group(); tail.position.set(0.17, 0.17, -0.05); head.add(tail); // 偏左側的高馬尾，正面看得到
    mesh(new THREE.TorusGeometry(0.035, 0.016, 5, 8), toon(C.ribbon), 0, 0, 0, tail).rotation.set(1.2, 0, 0.6);
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.07, 0.04, 0.012), toon(C.ribbon), s * 0.04, 0.01, 0.01, tail).rotation.z = s * 0.5;
    tuft(tail, [0, 0, 0], [0.5, 0.6, -0.3], 0.14, 0.06);
    tuft(tail, [0.05, 0.06, -0.02], [1, -0.3, -0.3], 0.24, 0.07);
    tuft(tail, [0.04, 0.02, -0.04], [0.5, -1, -0.2], 0.28, 0.065);
  }

  // 每個網格加上描邊（眼睛、嘴巴、斗篷內裡除外）
  const toOutline = [];
  root.traverse(o => { if (o.isMesh && !o.userData.noOutline) toOutline.push(o); });
  for (const o of toOutline) { const ol = new THREE.Mesh(o.geometry, outlineMat); ol.userData.isOutline = true; ol.raycast = () => {}; o.add(ol); }

  // ---------- 動作（程式算的，不用動畫檔） ----------
  let t = 0, action = null, actionT = 0;
  const glyph = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[0, 0.16], [0.14, -0.08], [-0.14, -0.08]].map(([x, y]) => new THREE.Vector3(x, y, 0))),
    new THREE.LineBasicMaterial({ color: 0xffe066 }));
  glyph.position.set(-0.1, 0.95, 0.55); glyph.visible = false; body.add(glyph);   // 施法時畫在空中的 △

  root.userData = {
    kind,
    play(name) { action = name; actionT = 0; },  // 一次性的動作：dodge、cast、attack、hurt、win、down
    update(dt, moving = false) {
      t += dt; actionT += dt;
      const run = moving && !action ? 1 : 0, w = Math.sin(t * 13);
      // 先回到站姿
      roll.rotation.set(0, 0, 0); body.position.set(0, -0.5, 0); body.rotation.set(0, 0, 0);
      for (const g of [...legs, ...arms, cape, head]) g.rotation.set(0, 0, 0);
      armR.rotation.z = -0.3; armL.rotation.z = 0.12; staff.rotation.set(0.08, 0, 0.3); glyph.visible = false; // 法杖抵消手臂的角度，保持直立
      // 待機：呼吸；跑：手腳擺動、身體前傾、斗篷往後飛
      body.position.y += run ? Math.abs(w) * 0.04 : Math.sin(t * 2.5) * 0.008;
      body.rotation.x = run * 0.18;
      legs[0].rotation.x = run * w * 0.9; legs[1].rotation.x = -run * w * 0.9;
      armR.rotation.x = -run * w * 0.6 - run * 0.2; armL.rotation.x = run * w * 0.8;
      cape.rotation.x = run ? 0.55 + Math.sin(t * 9) * 0.08 : 0.05 + Math.sin(t * 2) * 0.02;
      const p = actionT;
      if (action === 'dodge') {                       // 翻滾：0.5 秒轉一圈，斗篷翻起來
        const k = Math.min(p / 0.5, 1);
        roll.rotation.x = k * Math.PI * 2; body.position.y -= Math.sin(k * Math.PI) * 0.15;
        for (const l of legs) l.rotation.x = -1.2 * Math.sin(k * Math.PI);
        cape.rotation.x = 1.4 * Math.sin(k * Math.PI);
        if (k >= 1) action = null;
      } else if (action === 'cast') {                 // 施法：右手往前舉杖，空中出現 △
        const k = Math.min(p / 0.25, 1);
        armR.rotation.x = -1.45 * k; armL.rotation.x = -0.5 * k; armL.rotation.z = 0.5 * k;
        body.rotation.y = -0.15 * k; glyph.visible = p > 0.2; glyph.material.opacity = 1;
        if (p > 1.2) action = null;
      } else if (action === 'attack') {               // 普攻：舉起來往前揮
        const k = Math.min(p / 0.35, 1), swing = k < 0.4 ? -2.6 * (k / 0.4) : -2.6 + 2.2 * ((k - 0.4) / 0.6);
        armR.rotation.x = swing; armL.rotation.x = swing * 0.8; body.rotation.y = -0.3 + k * 0.5;
        if (p > 0.55) action = null;
      } else if (action === 'hurt') {                 // 受傷：往後仰
        const k = Math.sin(Math.min(p / 0.4, 1) * Math.PI);
        body.rotation.x = -0.4 * k; armR.rotation.x = -0.8 * k; armL.rotation.x = -1.0 * k; head.rotation.x = -0.3 * k;
        if (p > 0.4) action = null;
      } else if (action === 'win') {                  // 勝利：舉杖
        const k = Math.min(p / 0.3, 1);
        armR.rotation.x = -2.9 * k; armR.rotation.z = -0.25; armL.rotation.x = -1.6 * k; armL.rotation.z = 0.9 * k;
        staff.rotation.x = 0.08 + 2.9 * k; staff.rotation.z = 0.25;   // 手舉高時法杖仍然星星朝上
        body.position.y += Math.abs(Math.sin(p * 6)) * 0.05 * k;
      } else if (action === 'down') {                 // 倒下：跪下、法杖放開
        const k = Math.min(p / 0.6, 1);
        body.position.y -= 0.18 * k; for (const l of legs) l.rotation.x = -1.4 * k;
        body.rotation.x = 0.5 * k; head.rotation.x = 0.4 * k; armR.rotation.x = -0.9 * k; armL.rotation.x = -0.9 * k;
        staff.rotation.x = 0.08 + 1.3 * k;
      }
    },
  };
  return root;
}

// 不含描邊的三角形數（描邊共用同一份形狀，畫的時候三角形數會變兩倍）
export function countTriangles(obj) {
  let n = 0;
  obj.traverse(o => { if (o.isMesh && !o.userData.isOutline) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return Math.round(n);
}
