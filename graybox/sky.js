// 天空：清晨、大中午、傍晚、深夜四種。漸層的天空球＋太陽（月亮）＋雲＋星星，光線和霧跟著換。
// 哪一種：網址 ?sky=dawn|noon|dusk|night（測試用）＞島自己指定（I.sky，例如永遠停在正中午的島）＞手機的時間（clockSky）。劇情演出可以暫時換（story.js 的 S.sky）。
// 2026-12-14 深夜調亮（你說太暗）：月光 0.55 → 0.95、環境光 1.0 → 1.4、地面反光亮一點；天空顏色不動，看起來還是晚上
export const SKIES = {
  dawn:  { top: 0x6d8fd6, horizon: 0xffc9a0, bottom: 0xf3d2b8, sun: [0.9, 0.18, -0.3], disc: 0xffe2b0, discSize: 70, light: 0xffd6b0, lightI: 1.1, hemiSky: 0xffe6d6, hemiGround: 0x6a5a4a, hemiI: 1.3, cloud: 0xffd2c4, stars: 0.15 },
  noon:  { top: 0x3f8ee6, horizon: 0xbfe4ff, bottom: 0xd8eeff, sun: [0.35, 0.9, 0.25], disc: 0xfffbe8, discSize: 60, light: 0xfff2d6, lightI: 1.4, hemiSky: 0xffffff, hemiGround: 0x556644, hemiI: 1.6, cloud: 0xffffff, stars: 0 },
  dusk:  { top: 0x46549a, horizon: 0xf3b49c, bottom: 0xe8c6b4, sun: [-0.9, 0.12, 0.35], disc: 0xffd29a, discSize: 85, light: 0xffd6bc, lightI: 1.2, hemiSky: 0xffe4d6, hemiGround: 0x5a4a58, hemiI: 1.3, cloud: 0xf2c2b8, stars: 0.25 },
  night: { top: 0x070b24, horizon: 0x26305e, bottom: 0x1a2048, sun: [-0.4, 0.75, -0.5], disc: 0xe8eeff, discSize: 45, light: 0xb4c4ff, lightI: 0.95, hemiSky: 0xa8b8ff, hemiGround: 0x4a4a6c, hemiI: 1.4, cloud: 0x3a4270, stars: 1 },
};
// 清晨 04:30–09:00、正午 09:00–16:00、傍晚 16:00–18:30、深夜 18:30–04:30（2026-12-11）
export const clockSky = (d = new Date()) => { const m = d.getHours() * 60 + d.getMinutes(); return m >= 270 && m < 540 ? 'dawn' : m >= 540 && m < 960 ? 'noon' : m >= 960 && m < 1110 ? 'dusk' : 'night'; };
console.assert([[4, 29, 'night'], [4, 30, 'dawn'], [8, 59, 'dawn'], [9, 0, 'noon'], [16, 0, 'dusk'], [18, 29, 'dusk'], [18, 30, 'night']].every(([h, m, w]) => clockSky(new Date(2026, 0, 1, h, m)) === w), 'clockSky 時段');

function softTexture(THREE, draw, w = 128, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeSky(THREE, { scene, camera, sun, hemi }) {
  const R = 480;   // 比鏡頭的 far（600）近，才畫得出來
  const uni = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vP;
      void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(horizon, top, pow(min(y * 1.6, 1.0), 0.7)) : mix(horizon, bottom, min(-y * 4.0, 1.0)); gl_FragColor = vec4(c, 1.0); }`,
  }));
  dome.renderOrder = -10; dome.frustumCulled = false;

  const glowTex = softTexture(THREE, (x, w, h) => {   // 太陽、月亮：中間實心、外面一圈光暈
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#fff'); g.addColorStop(0.22, '#fff'); g.addColorStop(0.3, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false }));
  disc.renderOrder = -9;

  const cloudTex = softTexture(THREE, (x, w, h) => {   // 一朵蓬蓬的雲：幾個圓疊起來
    x.fillStyle = '#fff';
    for (const [cx, cy, r] of [[40, 70, 26], [70, 58, 32], [100, 72, 24], [58, 80, 22], [86, 82, 22]]) {
      const g = x.createRadialGradient(cx, cy, r * 0.4, cx, cy, r); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }
  }, 140, 110);
  const clouds = Array.from({ length: 14 }, (_, k) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0.9 }));
    const a = k / 14 * Math.PI * 2 + (k % 3) * 0.3, el = 0.12 + (k * 7 % 5) * 0.05;   // 圍一圈，高低錯開
    s.userData = { a, el, sz: 110 + (k * 13 % 4) * 30 };
    s.renderOrder = -8; return s;
  });

  const starGeo = new THREE.BufferGeometry(), pos = [];
  for (let k = 0; k < 400; k++) {   // 上半球的星星（固定的亂數，每次一樣）
    const u = ((k * 9301 + 49297) % 233280) / 233280, v = ((k * 7919 + 1237) % 10007) / 10007;
    const a = u * Math.PI * 2, y = 0.08 + v * 0.92, r = Math.sqrt(1 - y * y);
    pos.push(Math.cos(a) * r * (R - 10), y * (R - 10), Math.sin(a) * r * (R - 10));
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
  stars.renderOrder = -9; stars.frustumCulled = false;

  const root = new THREE.Group(); root.add(dome, stars, disc, ...clouds); scene.add(root);
  let cur = null, P = null;
  const dir = new THREE.Vector3();
  return {
    disc,   // 太陽（月亮）本身：劇情調亮暗（焰角島解封前太陽是淡的）
    get name() { return cur; },
    set(name) {
      P = SKIES[name] ?? SKIES.noon; cur = SKIES[name] ? name : 'noon';
      uni.top.value.set(P.top); uni.horizon.value.set(P.horizon); uni.bottom.value.set(P.bottom);
      scene.background = new THREE.Color(P.horizon); scene.fog?.color.set(P.horizon);
      dir.set(...P.sun).normalize();
      sun.color.set(P.light); sun.intensity = P.lightI; sun.position.copy(dir).multiplyScalar(200);
      if (hemi) { hemi.color.set(P.hemiSky); hemi.groundColor.set(P.hemiGround); hemi.intensity = P.hemiI; }
      disc.material.color.set(P.disc); disc.material.opacity = 1; disc.scale.setScalar(P.discSize); disc.position.copy(dir).multiplyScalar(R - 20);
      for (const c of clouds) c.material.color.set(P.cloud);
      stars.material.opacity = P.stars; stars.visible = P.stars > 0;
    },
    update(t) {   // 每格：整片天空跟著鏡頭走（永遠在最遠的地方），雲慢慢飄
      root.position.copy(camera.position);
      for (const c of clouds) {
        const { a, el, sz } = c.userData, aa = a + t * 0.004, r = (R - 40) * Math.cos(el);
        c.position.set(Math.cos(aa) * r, (R - 40) * Math.sin(el), Math.sin(aa) * r); c.scale.set(sz, sz * 0.62, 1);
      }
    },
  };
}
