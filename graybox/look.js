// 畫面：① 影子是預設就有的（2026-12-11）；②～⑥ 原本是升級樣品，2026-12-11 起也是預設（full）；網址加 ?look=old 看舊版。只改「怎麼畫」，不動模型和地圖。
// ① 影子：太陽投影子（角色、建築、樹、石頭），影子範圍跟著主角走
// ② 空氣感：遠的東西越來越淡、融進天空的顏色（指數霧）
// ④ 風：草、花、樹叢、樹跟著風搖，一陣一陣從同一個方向吹過去
// ⑤ 地面質感：地面加大小兩層的色塊和斜斜的筆觸，像手繪
// ⑥ 飄在空中的光點（白天像花粉、晚上像螢火蟲）、畫面四角微微壓暗
import * as THREE from '../lib/three.module.js';

const NOISE = `
float lkHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lkNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lkHash(i), lkHash(i + vec2(1, 0)), f.x), mix(lkHash(i + vec2(0, 1)), lkHash(i + vec2(1, 1)), f.x), f.y); }`;

export function makeLook({ renderer, scene, sun, sky }, full) {
  const uTime = { value: 0 };

  // ① 影子
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 420 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05;
  scene.add(sun.target);
  let dir = sun.position.clone().normalize(), skyName = sky.name;   // sky.js 把太陽放在「方向 × 200」（對準原點）

  // ② 空氣感
  if (full) scene.fog = new THREE.FogExp2(scene.fog.color.getHex(), 0.0045);

  // ⑥ 光點、四角壓暗
  const M = 160, mxyz = new Float32Array(M * 3), mg = new THREE.BufferGeometry(), seeds = Array.from({ length: M }, () => [Math.random(), Math.random(), Math.random(), Math.random() * 6.3]);
  mg.setAttribute('position', new THREE.BufferAttribute(mxyz, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 64;
  { const g = dot.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.35, '#fff6c8aa'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
  const motes = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.2, map: new THREE.CanvasTexture(dot), color: 0xfff3c0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  motes.frustumCulled = false; if (full) scene.add(motes);
  const vig = document.createElement('div');
  vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,#0000 55%,#1a103022 75%,#1a103055)';
  if (full) renderer.domElement.after(vig);

  // 材質加工（onBeforeCompile 加幾行著色器）
  function sway(m) {   // ④ 草、樹：越高的地方搖越多；用世界座標，整片一起一陣一陣吹
    m.onBeforeCompile = s => {
      s.uniforms.uTime = uTime;
      s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <project_vertex>', THREE.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;', `
        float lkY = max(transformed.y, 0.0), lkAmp = lkY * mix(0.09, 0.032, smoothstep(1.0, 3.0, lkY));
        float lkGust = 0.55 + 0.45 * sin(uTime * 0.7 - mvPosition.x * 0.035 - mvPosition.z * 0.02);
        float lkPh = uTime * 2.1 + mvPosition.x * 0.21 + mvPosition.z * 0.13;
        mvPosition.xz += vec2(0.8 + 0.5 * sin(lkPh), 0.35 * sin(lkPh * 0.83 + 1.7)) * lkAmp * lkGust;
        mvPosition = modelViewMatrix * mvPosition;`));
      if (m.userData.noFlip) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replaceAll('normal *= faceDirection;', ''));   // 葉子、花瓣背面也照正面的亮度（不然背面一片黑）
    };
    m.needsUpdate = true;
  }
  function ground(m) {   // ⑤
    m.onBeforeCompile = s => {
      s.vertexShader = 'varying vec3 lkW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlkW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = 'varying vec3 lkW;\n' + NOISE + '\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float lkBig = lkNoise(lkW.xz * 0.045), lkMid = lkNoise(lkW.xz * 0.21 + 7.0);
        float lkStroke = lkNoise(vec2(lkW.x * 2.6 + lkW.z * 1.3, lkW.z * 0.32 - lkW.x * 0.12)) + 0.5 * lkNoise(vec2(lkW.x * 5.5 - lkW.z * 2.0, lkW.z * 0.7 + lkW.x * 0.2));   // 斜斜的短筆觸，兩層
        diffuseColor.rgb *= 0.8 + 0.26 * lkBig + 0.12 * lkMid + 0.12 * (lkStroke - 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.07, 1.04, 0.88), smoothstep(0.55, 0.85, lkBig));`);
    };
    m.needsUpdate = true;
  }
  const done = new WeakSet();
  function scan() {   // 新載進來的模型（角色、建築）也要投影子、加工材質
    scene.traverse(o => {
      if (full && o.isPoints && !o.material.map && !done.has(o)) { done.add(o); o.material.map = motes.material.map; o.material.needsUpdate = true; }   // 熔岩的火星本來是方塊，換成圓的光點
      if (!o.isMesh || done.has(o)) return;
      done.add(o);
      const m = o.material;
      if (!m || Array.isArray(m) || m.isShaderMaterial || m.isMeshBasicMaterial) return;   // 描邊、天空、發光的東西不管
      o.receiveShadow = !o.isSkinnedMesh;   // 角色不接自己的影子（卡通臉會一塊黑）
      if (m.userData.ground) { o.castShadow = false; if (full && !done.has(m)) { done.add(m); ground(m); } return; }
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      o.castShadow = !m.transparent && !(o.isInstancedMesh && o.geometry.boundingSphere.radius < 0.9);   // 小草、小花不投影子（太多、看不出來）
      if (done.has(m)) return;
      done.add(m);
      if (full && m.userData.sway) sway(m);
    });
  }
  let scanT = 0;
  return {
    update(dt, time, focus) {
      uTime.value = time;
      if ((scanT -= dt) <= 0) { scan(); scanT = 1; }
      if (sky.name !== skyName) { skyName = sky.name; dir = sun.position.clone().normalize(); }
      sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(dir, 200);   // 影子範圍跟著主角
      for (let i = 0; full && i < M; i++) {   // 光點在主角四周 36 公尺的方塊裡慢慢飄，飄出去就從另一邊回來
        const [a, b, c, ph] = seeds[i], w = 36;
        const x = ((a * w + Math.sin(time * 0.3 + ph) * 3 + time * 0.6 - focus.x) % w + w) % w - w / 2;
        const z = ((c * w + Math.cos(time * 0.25 + ph) * 3 - focus.z) % w + w) % w - w / 2;
        mxyz[i * 3] = focus.x + x; mxyz[i * 3 + 1] = focus.y + 0.6 + b * 7 + Math.sin(time * 0.8 + ph) * 0.6; mxyz[i * 3 + 2] = focus.z + z;
      }
      if (!full) return;
      mg.attributes.position.needsUpdate = true;
      motes.material.opacity = 0.45 + 0.35 * Math.sin(time * 1.3);
    },
  };
}
