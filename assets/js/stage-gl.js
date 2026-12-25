// =========================================================
// 固定の WebGL 舞台：動くグラデーションと、それを映し込むガラスの立体
//   - ガラスは three.js の transmission を使わず、背景と同じ式を法線方向にずらして描く（屈折の見え方を軽く作る）
//   - シーンが変わると立体の配置を組み替え、シーン内のスクロール量で全体をゆっくり回す
// =========================================================
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';

const isSP = () => matchMedia('(max-width: 1023px)').matches;

// ---------- 背景の式（背景とガラスで共有） ----------
const BG_GLSL = /* glsl */`
uniform float uTime;
uniform vec2 uRes;
uniform float uWhite;
uniform vec2 uFocus;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float blob(vec2 p, vec2 c, float k) { vec2 d = p - c; return exp(-dot(d, d) * k); }
vec3 bgCol(vec2 uv) {
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 f = vec2(uFocus.x * asp, uFocus.y);
  float t = uTime;
  vec3 col = vec3(1.0);
  col = mix(col, vec3(0.86, 0.90, 1.0), blob(p, vec2(asp * 0.78 + sin(t * 0.21) * 0.14, 0.78 + cos(t * 0.17) * 0.1), 1.6) * 0.95);
  col = mix(col, vec3(0.60, 0.70, 1.0), blob(p, f + vec2(sin(t * 0.31) * 0.14, cos(t * 0.27) * 0.1), 4.5) * 0.9);
  col = mix(col, vec3(0.25, 0.40, 0.98), blob(p, f + vec2(0.16, -0.18) + vec2(cos(t * 0.23 + 1.0) * 0.22, sin(t * 0.29 + 2.0) * 0.16), 13.0) * 0.8);
  col = mix(col, vec3(1.0, 0.64, 0.47), blob(p, f + vec2(-0.32, 0.24) + vec2(sin(t * 0.19) * 0.1, cos(t * 0.25) * 0.08), 20.0) * 0.6);
  float n = noise(p * 2.4 + t * 0.04) * 0.72 + noise(p * 8.0 - t * 0.03) * 0.28;
  col = mix(col, vec3(1.0), smoothstep(n - 0.12, n + 0.12, uWhite * 1.3 - 0.15));
  return col;
}
`;

const BG_FRAG = /* glsl */`
precision highp float;
${BG_GLSL}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = bgCol(uv);
  c += (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

const GLASS_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const GLASS_FRAG = /* glsl */`
precision highp float;
${BG_GLSL}
uniform vec3 uTint;
uniform float uOpacity;
uniform float uRefr;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 off = n.xy * uRefr;
  // 色ごとに少しずらして、ガラスのにじみを出す
  vec3 c = vec3(bgCol(uv - off).r, bgCol(uv - off * 1.08).g, bgCol(uv - off * 1.16).b);
  c *= uTint;
  c *= mix(0.84, 1.04, n.y * 0.5 + 0.5);
  float nv = max(dot(n, v), 0.0);
  float fr = pow(1.0 - nv, 2.6);
  c = mix(c, vec3(1.0), fr * 0.6);
  vec3 l1 = normalize(vec3(-0.45, 0.8, 0.6));
  vec3 l2 = normalize(vec3(0.7, -0.2, 0.5));
  c += pow(max(dot(n, normalize(l1 + v)), 0.0), 70.0) * 0.85;
  c += pow(max(dot(n, normalize(l2 + v)), 0.0), 14.0) * 0.12;
  gl_FragColor = vec4(c, uOpacity);
}`;

// ---------- 形 ----------
function roundedRectPath(path, x, y, w, h, r) {
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y); path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r); path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h); path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r); path.quadraticCurveTo(x, y, x + r, y);
  return path;
}
const extrude = (shape, depth, bevel, seg = 28) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * .85, bevelSegments: 8, curveSegments: seg });
  g.center(); g.computeVertexNormals();
  return g;
};
const GEO = {
  // ブラウザの窓（上の帯に丸い穴3つ）
  frame() {
    const s = roundedRectPath(new THREE.Shape(), -7, -5, 14, 10, 1.6);
    s.holes.push(roundedRectPath(new THREE.Path(), -6.1, -4.1, 12.2, 6.6, .8));
    [-5.1, -4, -2.9].forEach((x) => { const h = new THREE.Path(); h.absarc(x, 3.75, .36, 0, Math.PI * 2, true); s.holes.push(h); });
    return extrude(s, 1.6, .5);
  },
  // カーソルの矢印
  cursor() {
    const p = [[0, 0], [0, -10.4], [2.7, -7.8], [4.6, -12], [6.5, -11.2], [4.6, -7.1], [8.2, -7.1]];
    const s = new THREE.Shape(); s.moveTo(...p[0]); p.slice(1).forEach((q) => s.lineTo(...q)); s.closePath();
    return extrude(s, 1.8, .6, 4);
  },
  // 光（AI のひらめき）
  spark() {
    const s = new THREE.Shape(); const R = 6.2, k = .16;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, b = a + Math.PI / 2;
      const tip = [Math.cos(a) * R, Math.sin(a) * R], next = [Math.cos(b) * R, Math.sin(b) * R];
      if (i === 0) s.moveTo(...tip);
      s.quadraticCurveTo((tip[0] + next[0]) * k, (tip[1] + next[1]) * k, ...next);
    }
    return extrude(s, 2, .7);
  },
  sphere: () => new THREE.SphereGeometry(2.8, 48, 32),
  cube() { return extrude(roundedRectPath(new THREE.Shape(), -2.4, -2.4, 4.8, 4.8, 1.1), 3.4, .8, 16); },
  torus: () => new THREE.TorusGeometry(2.4, .95, 28, 64),
  capsule: () => new THREE.CapsuleGeometry(1.3, 3.6, 12, 32),
};

// ガラスの色味（背景にかけ合わせる）
const TINT = {
  blue: [.80, .86, 1.0], deep: [.62, .72, 1.0], white: [.98, .985, 1.0], warm: [1.0, .86, .78],
};

// [形, 色, 大きさ, ゆれ（周期・幅）]
const SHAPES = [
  ['frame', 'blue', 1, [7, 1.1]],
  ['cursor', 'white', .9, [5.5, 1]],
  ['spark', 'warm', .85, [6.2, 1.2]],
  ['sphere', 'deep', .9, [5, .9]],
  ['cube', 'white', .8, [4.4, .8]],
  ['torus', 'blue', .85, [6, .9]],
  ['capsule', 'warm', .75, [4.8, .7]],
  ['sphere', 'white', .5, [4, .6]],
  ['cube', 'deep', .5, [4.2, .6]],
  ['torus', 'white', .5, [4.6, .6]],
  ['spark', 'blue', .4, [3.8, .5]],
  ['capsule', 'blue', .5, [4.4, .6]],
];
const SP_COUNT = 8;

// ---------- シーンごとの配置 ----------
// 主役3つ：[nx, ny, z, 大きさ]（nx・ny は画面の端を ±1 とした位置）
// 小さい形：避ける範囲を指定して、決まった乱数で並べる
// bg：白く溶かす量 / focus：グラデーションの濃い所（0〜1 の画面座標）
const PC = [
  { main: [[.42, .26, 0, 1], [.66, -.2, 8, .95], [.2, -.32, -6, .9]], avoid: [[-1, -1, .05, .1]], bg: 0, focus: [.68, .55] },             // Top
  { main: [[.86, -.62, -6, .7], [-.12, .66, 2, .55], [.94, .58, -12, .7]], avoid: [[-1, -.7, .1, .55], [.05, -.75, .85, .75]], bg: .3, focus: [.78, .35] }, // Message
  { main: [[.5, .42, -2, .85], [-.4, .5, -8, .6], [.85, .1, -4, .7]], avoid: [[-1, -1, 1, -.1]], bg: .05, focus: [.55, .7] },             // Numbers
  { ring: [.32, .22, .5], avoid: [], bg: 0, focus: [.62, .62] },                                                                           // Engine
  { main: [[.88, .62, -30, .8], [-.86, -.4, -26, .7], [-.6, .7, -36, .7]], avoid: [[-.75, -.8, .75, .7]], depth: -30, bg: .5, focus: [.5, .5] }, // Works
  { main: [[.9, .78, -14, .55], [-.9, -.86, -10, .45], [.98, -.7, -16, .5]], avoid: [[-1, -1, .92, .66]], depth: -16, bg: .5, focus: [.85, .8] }, // Plan
  { main: [[.62, .45, -4, .8], [.28, .62, 4, .6], [.9, .1, -10, .7]], avoid: [[-1, -1, 1, .05], [-1, .05, .1, 1]], bg: .35, focus: [.75, .75] }, // Flow
  { main: [[.9, .72, -14, .55], [-.92, -.85, -12, .45], [.2, .8, -22, .5]], avoid: [[-1, -1, .92, .62]], depth: -18, bg: .62, focus: [.8, .85] }, // Scope
  { main: [[-.62, -.35, -2, .9], [-.3, -.72, 6, .7], [-.85, .2, -8, .7]], avoid: [[-.1, -1, 1, .7]], bg: .45, focus: [.25, .35] },       // FAQ
  { main: [[.45, .1, 0, 1.05], [.7, -.35, 6, .9], [.22, -.42, -4, .85]], avoid: [[-1, -1, .05, 1]], bg: 0, focus: [.65, .45] },          // Contact
];
const SP = [
  { main: [[.35, .5, 0, .95], [-.45, .34, 6, .85], [.55, .1, -6, .8]], avoid: [[-1, -1, 1, 0]], bg: 0, focus: [.6, .72] },
  { main: [[-.5, .5, -4, .7], [.15, .72, 2, .55], [.7, .15, -8, .6]], avoid: [[-1, -1, 1, .0]], bg: .3, focus: [.5, .78] },
  { main: [[.45, .45, -2, .8], [-.45, .25, -6, .6], [.1, .7, -10, .6]], avoid: [[-1, -1, 1, .05]], bg: .05, focus: [.5, .72] },
  { ring: [0, .42, .58], avoid: [], bg: .25, focus: [.5, .72] },
  { main: [[.7, .72, -30, .7], [-.7, -.75, -26, .6], [-.6, .8, -36, .6]], avoid: [[-1, -.5, 1, .55]], depth: -30, bg: .5, focus: [.5, .5] },
  { main: [[.8, .82, -16, .5], [-.8, -.9, -12, .45], [.9, -.86, -16, .4]], avoid: [[-1, -1, 1, .7]], depth: -20, bg: .55, focus: [.85, .9] },
  { main: [[.6, .78, -10, .6], [.2, .86, -4, .45], [.9, .5, -14, .5]], avoid: [[-1, -1, 1, .55]], depth: -12, bg: .4, focus: [.8, .85] },
  { main: [[.8, .82, -16, .5], [-.8, -.92, -12, .45], [.3, .9, -22, .45]], avoid: [[-1, -1, 1, .72]], depth: -20, bg: .62, focus: [.85, .9] },
  { main: [[.62, .82, -10, .55], [-.5, .86, -6, .45], [.9, .56, -16, .45]], avoid: [[-1, -1, 1, .62]], depth: -14, bg: .45, focus: [.8, .88] },
  { main: [[.3, .32, 0, .95], [-.4, .1, 6, .8], [.55, -.12, -4, .75]], avoid: [[-1, -1, 1, -.2]], bg: 0, focus: [.55, .62] },
];

function seeded(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// 小さい形を、避ける範囲の外に並べる
function placeSubs(cfg, count, seed) {
  const rnd = seeded(seed * 97 + 13);
  const out = [];
  const inAvoid = (x, y) => cfg.avoid.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1);
  for (let i = 0; i < count; i++) {
    let x = 0, y = 0;
    for (let k = 0; k < 40; k++) {
      x = rnd() * 2.1 - 1.05; y = rnd() * 2.1 - 1.05;
      const far = out.every((o) => Math.hypot(o[0] - x, o[1] - y) > .32);
      if (!inAvoid(x, y) && far) break;
    }
    out.push([x, y, (cfg.depth || 0) - 4 - rnd() * 22, .75 + rnd() * .45]);
  }
  return out;
}

function buildPoses(table, count) {
  return table.map((cfg, si) => {
    const rnd = seeded(si * 31 + 7);
    const rot = () => [(rnd() - .5) * 1.4, (rnd() - .5) * 1.8, (rnd() - .5) * 1.2];
    if (cfg.ring) return { ring: cfg.ring, bg: cfg.bg, focus: cfg.focus, rots: Array.from({ length: count }, rot) };
    const subs = placeSubs(cfg, count - 3, si + 1);
    const items = [...cfg.main, ...subs].slice(0, count).map((p, i) => {
      const r = i < 3 ? [(rnd() - .5) * .5, (rnd() - .5) * .8, (rnd() - .5) * .3] : rot();
      return { x: p[0], y: p[1], z: p[2], s: p[3], rx: r[0], ry: r[1], rz: r[2] };
    });
    return { items, bg: cfg.bg, focus: cfg.focus };
  });
}

// =========================================================
export function initStage(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  const sp = isSP();
  let dprMax = sp ? 1.25 : 1.5;
  let dpr = Math.min(devicePixelRatio || 1, dprMax);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0xffffff, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 600);
  const camZ = sp ? 150 : 110;
  camera.position.set(0, 0, camZ);

  const shared = {
    uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uWhite: { value: 1 }, uFocus: { value: new THREE.Vector2(.68, .55) },
  };

  // 背景（画面いっぱいの板）
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: shared, depthWrite: false, depthTest: false,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: BG_FRAG,
  }));
  bg.frustumCulled = false; bg.renderOrder = -1;
  scene.add(bg);

  // 立体
  const count = sp ? SP_COUNT : SHAPES.length;
  const root = new THREE.Group();
  scene.add(root);
  const geoCache = {};
  const shapes = SHAPES.slice(0, count).map(([type, tint, size, sway], i) => {
    const geo = geoCache[type] || (geoCache[type] = GEO[type]());
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uTint: { value: new THREE.Vector3(...TINT[tint]) }, uOpacity: { value: 1 }, uRefr: { value: .05 } },
      vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, transparent: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const holder = new THREE.Group();
    holder.add(mesh);
    root.add(holder);
    const r = seeded(i * 7 + 3);
    return {
      holder, mesh, mat, size,
      sway: { period: sway[0], amp: sway[1], phase: r() * Math.PI * 2 },
      spin: [(r() - .5) * .25, (r() - .5) * .3, (r() - .5) * .2],
      pose: { x: 0, y: 0, z: 0, s: 0, rx: 0, ry: 0, rz: 0 },
      intro: { z: -260 - i * 30, o: 0 },
    };
  });

  let poses = buildPoses(sp ? SP : PC, count);
  // 外から舞台に物を足すための呼び出し口（index.html のかわっちが使う。使わないページには影響しない）
  const hooks = { tick: [], scene: [] };
  let current = 0, progress = 0, smoothP = 0, ringAngle = 0;
  const mouse = { x: 0, y: 0, cx: 0, cy: 0 };
  let halfH = 1, halfW = 1, spScale = 1;

  function resize() {
    const w = innerWidth, h = Math.max(document.documentElement.clientHeight, innerHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    shared.uRes.value.copy(buf);
    halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camZ;
    halfW = halfH * camera.aspect;
    spScale = Math.min(1, camera.aspect / .9);
  }
  resize();

  // 配置を組み替える
  function applyScene(i, immediate) {
    current = i;
    hooks.scene.forEach((f) => f(i, immediate));
    const P = poses[i];
    const gsap = window.gsap;
    const dur = immediate ? 0 : .95;
    if (gsap) {
      gsap.to(shared.uWhite, { value: P.bg, duration: immediate ? 0 : 1.2, ease: 'sine.inOut', overwrite: true });
      gsap.to(shared.uFocus.value, { x: P.focus[0], y: P.focus[1], duration: immediate ? 0 : 1.6, ease: 'sine.inOut', overwrite: true });
    }
    shapes.forEach((sh, k) => {
      let target;
      if (P.ring) {
        target = { ...sh.pose, s: (k < 3 ? .62 : .55) * (sh.size < .6 ? 1.3 : 1), rx: P.rots[k][0], ry: P.rots[k][1], rz: P.rots[k][2], ring: 1 };
      } else {
        const it = P.items[k];
        target = { x: it.x, y: it.y, z: it.z, s: it.s, rx: it.rx, ry: it.ry, rz: it.rz, ring: 0 };
      }
      if (gsap && !immediate) {
        gsap.to(sh.pose, { ...target, duration: dur + (k % 4) * .06, delay: k * .025, ease: 'expo.inOut', overwrite: true });
      } else Object.assign(sh.pose, target);
    });
  }
  shapes.forEach((sh) => { sh.pose.ring = 0; });

  // ---------- 描画 ----------
  let running = false, last = performance.now(), t = 0, frames = 0, slowAcc = 0;
  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, .05); last = now;
    t += dt;
    shared.uTime.value = t;

    // 遅い環境では解像度を下げる（最初の 90 フレームで判断）
    if (frames < 90) {
      frames++;
      if (frames > 10) slowAcc += dt;
      if (frames === 90 && slowAcc / 80 > 1 / 45 && dpr > .8) {
        dpr = Math.max(.8, dpr - .35); renderer.setPixelRatio(dpr); resize(); frames = 0; slowAcc = 0;
      }
    }

    smoothP += (progress - smoothP) * Math.min(1, dt * 6);
    mouse.cx += (mouse.x - mouse.cx) * Math.min(1, dt * 2.4);
    mouse.cy += (mouse.y - mouse.cy) * Math.min(1, dt * 2.4);
    camera.position.x = mouse.cx * 2.2;
    camera.position.y = mouse.cy * 1.4;
    camera.lookAt(0, 0, 0);

    // シーン内の進み具合で、全体をゆっくり回す
    root.rotation.y = (smoothP - .5) * .28;
    root.rotation.x = (smoothP - .5) * -.08;
    root.position.y = (smoothP - .5) * -halfH * .1;

    const P = poses[current];
    ringAngle = smoothP * Math.PI * .9 + t * .06;
    const ring = P.ring || poses[3].ring;
    const unit = Math.min(halfW, halfH);
    shapes.forEach((sh, k) => {
      const p = sh.pose;
      // 輪の位置（Engine のシーン）
      const a = ringAngle + (k / shapes.length) * Math.PI * 2;
      const rx = ring[0] * halfW + Math.cos(a) * ring[2] * unit;
      const ry = ring[1] * halfH + Math.sin(a) * ring[2] * unit * .9;
      const rz = Math.sin(a) * 8 - 4;
      const bx = p.x * halfW, by = p.y * halfH;
      const x = bx + (rx - bx) * p.ring;
      const y = by + (ry - by) * p.ring;
      const z = p.z + (rz - p.z) * p.ring;
      const sw = Math.sin(t * Math.PI * 2 / sh.sway.period + sh.sway.phase) * sh.sway.amp;
      sh.holder.position.set(x, y + sw, z + sh.intro.z);
      const s = Math.max(p.s * sh.size * spScale, .0001);
      sh.holder.scale.setScalar(s);
      sh.holder.rotation.set(p.rx, p.ry, p.rz);
      sh.mesh.rotation.x += sh.spin[0] * dt;
      sh.mesh.rotation.y += sh.spin[1] * dt;
      sh.mesh.rotation.z += sh.spin[2] * dt;
      sh.mat.uniforms.uOpacity.value = sh.intro.o;
    });
    for (let k = 0; k < hooks.tick.length; k++) hooks.tick[k](dt, t);
    renderer.render(scene, camera);
  }

  const api = {
    renderer,
    ext: {
      scene, camera, renderer, camZ,
      get current() { return current; },
      get progress() { return smoothP; },
      get mouse() { return mouse; },
      onTick(f) { hooks.tick.push(f); },
      onScene(f) { hooks.scene.push(f); },
    },
    setScene(i) { if (i !== current) applyScene(i, false); },
    setProgress(p) { progress = p; },
    setMouse(x, y) { mouse.x = x; mouse.y = y; },
    start() { if (running) return; running = true; last = performance.now(); requestAnimationFrame(tick); },
    stop() { running = false; },
    // オープニング：奥から飛んでくる＋白から色が溶け出す
    intro() {
      const gsap = window.gsap;
      shapes.forEach((sh, k) => {
        gsap.to(sh.intro, { z: 0, duration: 1.5, delay: .05 + k * .045, ease: 'power4.out' });
        gsap.to(sh.intro, { o: 1, duration: .6, delay: .05 + k * .045, ease: 'none' });
      });
      gsap.fromTo(shared.uWhite, { value: 1 }, { value: poses[current].bg, duration: 1.4, ease: 'sine.inOut' });
    },
  };

  applyScene(0, true);
  shared.uWhite.value = 1;
  // シェーダーを先に用意しておく（最初のスクロールでつまらないように）
  renderer.compile(scene, camera);
  renderer.render(scene, camera);

  let rt;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const wasSP = poses.length && sp;
      resize();
      if (isSP() !== wasSP) location.reload();
    }, 150);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) api.stop(); else api.start(); });
  return api;
}

window.StageGL = { initStage };
