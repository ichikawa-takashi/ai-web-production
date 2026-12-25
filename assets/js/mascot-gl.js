// =========================================================
// かわっち（3D）：WebGL の舞台の中に立ち、スクロールに合わせてシーンからシーンへ跳んで移り、ポーズを変える
//   - 形は three.js の基本形状の組み合わせ（外部モデルなし）。色・服装は ichi_icon の AGENTS.md の「キャラクター固定」に合わせる
//       茶色とクリーム色の丸いカワウソ／大きな黒い瞳／丸い耳／黒い鼻／頬のひげ／短い手足／太い尾／ネイビージャケットと白いチーフ／眼鏡なし
//   - 立ち位置は、各シーンの DOM 要素を基準に rem で指定する（画面サイズが変わっても文字とぶつかりにくい）
//   - ポーズは関節の角度の表。毎フレーム目標へ補間するので、切り替えがつながって見える
//   - 動かすのは WebGL の中だけ（DOM には触らない）
// =========================================================
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';

const COL = {
  brown: 0x9A6644, dark: 0x5E3B27, cream: 0xF3E2C6, navy: 0x10284D, white: 0xFFFFFF,
  black: 0x1B1512, mouth: 0x6B2A2A, pink: 0xE8958A, silver: 0xD5DAE4, gold: 0xEFB542,
};

// ---------- シーンごとの立ち位置とポーズ ----------
// sel の要素の矩形を基準に、(ax, ay) は矩形内の割合、(dx, dy) は rem でのずらし。そこが足元
// h：立ったときの背の高さ（rem） / ry：体の向き（+ で画面の右を向く） / walk：Flow で、進み具合に合わせて ax を動かす範囲
const PC = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 57, dy: -.8, h: 21, pose: 'wave', ry: -.3 },            // Top：見出しの上に立つ
  { sel: '#message', ax: 0, ay: 0, dx: 86, dy: 86, h: 19, pose: 'think', ry: .2 },               // Message：写真の間
  { sel: '#numbers .num-list', ax: 0, ay: 0, dx: 27, dy: -2.5, h: 25, pose: 'thumbs', ry: .3 },  // Numbers：数字の上
  { sel: '#engine .eng-steps', ax: 0, ay: 0, dx: 4, dy: -2.4, h: 21, pose: 'laptop', ry: -.5 },  // Engine：立体の輪の中で作業
  { sel: '#works', ax: 0, ay: 1, dx: 92, dy: -3, h: 17, pose: 'magnifier', ry: -.2 },           // Works：カードの下で見比べる
  { sel: '#plan', ax: 0, ay: 1, dx: 113, dy: -2.2, h: 20, pose: 'idea', ry: -.3 },               // Plan：右下
  { sel: '#flow .flow-wrap', ax: 0, ay: 0, dx: 0, dy: -.2, h: 23, pose: 'point', ry: .45, walk: [.36, .86] }, // Flow：線の上を歩く
  { sel: '#scope', ax: 0, ay: 1, dx: 117, dy: -2.2, h: 19, pose: 'magnifier', ry: -.3 },        // Scope：右下
  { sel: '#faq', ax: 0, ay: 1, dx: 112, dy: -2.2, h: 25, pose: 'think', ry: -.3 },              // FAQ：質問の下
  { sel: '.ct-window', ax: 0, ay: 1, dx: 81, dy: -.2, h: 20, pose: 'wave', ry: -.35, scroll: true }, // Contact：いっちーの横
];
const SP = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 7, dy: -.6, h: 12, pose: 'wave', ry: .3 },
  { sel: '#message', ax: 1, ay: 0, dx: -5, dy: 16, h: 9.5, pose: 'think', ry: -.3 },
  { sel: '#numbers', ax: 1, ay: 0, dx: -6, dy: 16, h: 10, pose: 'thumbs', ry: -.3 },
  { sel: '#engine', ax: .5, ay: 1, dx: 0, dy: -12, h: 17, pose: 'laptop', ry: -.5 },
  { sel: '#works', ax: .5, ay: 0, dx: 0, dy: 65, h: 15, pose: 'magnifier', ry: -.2 },
  { sel: '#plan', ax: 1, ay: 0, dx: -6, dy: 16, h: 10, pose: 'idea', ry: -.3 },
  { sel: '#flow', ax: 1, ay: 0, dx: -5, dy: 24.5, h: 9, pose: 'point', ry: -.4 },
  { sel: '#scope', ax: 1, ay: 0, dx: -5, dy: 16, h: 9.5, pose: 'magnifier', ry: -.3 },
  { sel: '#faq', ax: .5, ay: 1, dx: 6, dy: -1.5, h: 19, pose: 'think', ry: -.3 },
  { sel: '.ct-window', ax: 0, ay: 1, dx: 9, dy: -.2, h: 13, pose: 'wave', ry: .3, scroll: true },
];

// ---------- ポーズ（関節の角度） ----------
// L＝体の +x 側の腕（画面の右側）、R＝-x 側の腕（画面の左側）。腕は下向きが 0、x の − で前に上がる、z で横に開く
const REST = {
  by: 0, brx: 0, brz: 0, hrx: 0, hry: 0, hrz: 0,
  lx: .05, lz: .28, rx: .05, rz: -.28, llx: 0, lrx: 0,
  mouth: 0, happy: 0, thumb: 0, laptop: 0, mag: 0, bulb: 0, look: 1,
};
const POSES = {
  stand: {},
  wave: { rz: -2.0, rx: -.25, hrz: .1, mouth: 1 },
  think: { rx: -2.05, rz: .62, hrz: -.14, hrx: -.06 },
  thumbs: { rx: -1.3, rz: -.45, thumb: 1, happy: 1, mouth: 1, brz: .05 },
  laptop: { by: -.55, llx: -1.5, lrx: -1.5, lx: -1.05, rx: -1.05, lz: .12, rz: -.12, hrx: .28, laptop: 1, look: .3 },
  magnifier: { rx: -1.95, rz: .2, hrz: .1, mouth: 1, mag: 1, look: .25 },
  idea: { rx: -.2, rz: -2.95, bulb: 1, happy: 1, mouth: 1, hrz: -.08 },
  point: { lz: 1.4, lx: -.35, hrz: .06 },
  joy: { lz: 2.6, rz: -2.6, happy: 1, mouth: 1 },
  hop: { lz: 1.1, rz: -1.1, llx: -.6, lrx: -.6, mouth: 1, look: 0 },
};

// ---------- 形を作る道具 ----------
const SPH = new THREE.SphereGeometry(1, 36, 26);
const mat = (hex, rough = .72, extra = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0, ...extra });
function ball(m, r, sx, sy, sz, x, y, z) {
  const o = new THREE.Mesh(SPH, m);
  o.scale.set(r * sx, r * sy, r * sz); o.position.set(x, y, z);
  return o;
}
function capsule(m, r, len, x, y, z) {
  const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 20), m);
  o.position.set(x, y, z);
  return o;
}
function group(x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); return g; }
// 2点を結ぶ棒
function rod(m, r, a, b) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), m);
  o.position.copy(A).add(B).multiplyScalar(.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return o;
}
// 弧（口・閉じた目）
function arc(m, r, tube, x, y, z, rotZ) {
  const o = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 20, Math.PI), m);
  o.position.set(x, y, z); o.rotation.z = rotZ;
  return o;
}

// ---------- かわっちを組み立てる（足元が原点、正面が +z、背の高さ 約10） ----------
function build() {
  const M = {
    brown: mat(COL.brown), dark: mat(COL.dark), cream: mat(COL.cream, .8), navy: mat(COL.navy, .62),
    white: mat(COL.white, .55), black: mat(COL.black, .22), mouth: mat(COL.mouth, .6), pink: mat(COL.pink, .6),
    silver: mat(COL.silver, .32, { metalness: .35 }),
    screen: new THREE.MeshStandardMaterial({ color: 0xA9BFFF, emissive: 0x5D7DF0, emissiveIntensity: .55, roughness: .4 }),
    gold: new THREE.MeshStandardMaterial({ color: COL.gold, emissive: COL.gold, emissiveIntensity: .7, roughness: .4 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xE4ECFF, roughness: .08, transparent: true, opacity: .4 }),
    hl: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  };
  const root = new THREE.Group();          // 位置・向き・大きさ
  const body = new THREE.Group();          // 上下（座る）・傾き・つぶれ
  root.add(body);
  const J = {};                            // 動かす関節

  // 胴（ネイビーのジャケット）と、開いた前から見えるクリーム色のおなか
  body.add(ball(M.navy, 2.0, 1.05, 1.2, .9, 0, 3.1, 0));
  body.add(ball(M.cream, 1.55, .78, 1.12, .6, 0, 3.0, 1.15));
  // 襟
  [-1, 1].forEach((s) => {
    const l = ball(M.navy, 1, .32, 1.35, .25, s * .95, 3.6, 1.45);
    l.rotation.z = s * .35; body.add(l);
  });
  // 白いポケットチーフ（向かって右の胸）
  const chief = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, .14), M.white);
  chief.position.set(1.33, 3.95, 1.2); chief.rotation.set(0, .55, Math.PI / 4);
  body.add(chief);

  // 脚（短い）
  [-1, 1].forEach((s) => {
    const hip = group(s * .85, 1.4, .2);
    hip.add(capsule(M.brown, .55, .5, 0, -.5, 0));
    hip.add(ball(M.brown, .62, 1, .6, 1.3, 0, -1.05, .28));
    body.add(hip);
    J[s > 0 ? 'legL' : 'legR'] = hip;
  });

  // 太い尾（3つの節。根元から振る）
  const tail = group(0, 1.5, -1.3);
  tail.rotation.set(-.55, .7, 0);
  body.add(tail);
  let seg = tail;
  [[.62, 1.1], [.52, 1.0], [.4, .9]].forEach(([r, len], i) => {
    const c = capsule(M.brown, r, len, 0, 0, -len / 2);
    c.rotation.x = Math.PI / 2;
    seg.add(c);
    const next = group(0, 0, -len);
    next.rotation.x = .5;
    seg.add(next);
    if (i < 2) seg = next;
  });
  J.tail = tail;

  // 腕（ネイビーの袖＋茶色の手）
  [-1, 1].forEach((s) => {
    const sh = group(s * 1.85, 4.55, .25);
    sh.add(capsule(M.navy, .58, .85, 0, -.75, 0));
    const paw = group(0, -1.7, 0);
    paw.add(ball(M.brown, .55, 1, .95, 1, 0, 0, 0));
    sh.add(paw);
    body.add(sh);
    J[s > 0 ? 'armL' : 'armR'] = sh;
    if (s < 0) {
      // 親指（いいねのときだけ出す）：腕を前に上げると、手の +z が上を向く
      const th = capsule(M.brown, .2, .38, 0, 0, .6);
      th.rotation.x = Math.PI / 2;
      const thumb = group(0, 0, 0); thumb.add(th); paw.add(thumb);
      J.thumb = thumb;
    }
  });

  // 頭（首の付け根を支点にする）
  const head = group(0, 5.2, .1);
  body.add(head);
  J.head = head;
  head.add(ball(M.brown, 2.5, 1.12, .96, 1.0, 0, 1.8, 0));
  head.add(ball(M.cream, 1.35, 1.55, .85, .8, 0, .8, 1.45));          // 口のまわり
  head.add(ball(M.black, .38, 1.25, .85, .8, 0, 1.45, 2.42));          // 鼻
  // 口：閉じた口（ω）と、開いた口
  const smile = new THREE.Group();
  smile.add(arc(M.black, .26, .055, -.26, 1.05, 2.5, Math.PI));
  smile.add(arc(M.black, .26, .055, .26, 1.05, 2.5, Math.PI));
  head.add(smile);
  const open = new THREE.Group();
  open.add(ball(M.mouth, .42, 1.1, .8, .4, 0, .72, 2.45));
  open.add(ball(M.pink, .25, 1.2, .6, .4, 0, .58, 2.55));
  head.add(open);
  J.smile = smile; J.open = open;
  // 目：開いた目（大きな黒い瞳＋光）と、笑って閉じた目（∩）
  J.eyes = []; J.happy = [];
  [-1, 1].forEach((s) => {
    const e = group(s * 1.0, 2.25, 2.15);
    e.add(ball(M.black, .5, .85, 1, .55, 0, 0, 0));
    e.add(ball(M.hl, .14, 1, 1, .5, -.14, .2, .26));
    e.add(ball(M.hl, .06, 1, 1, .5, .12, -.16, .27));
    head.add(e); J.eyes.push(e);
    const h = arc(M.black, .3, .075, s * 1.0, 2.15, 2.34, 0);
    head.add(h); J.happy.push(h);
    // 耳
    head.add(ball(M.brown, .72, 1, .9, .55, s * 1.95, 3.6, .1));
    head.add(ball(M.dark, .42, 1, .9, .4, s * 1.95, 3.58, .32));
    // 頬のひげ
    [.05, -.22].forEach((dy, k) => {
      const w = rod(M.dark, .03, [s * 1.75, .95 + dy, 2.05], [s * 2.75, 1.05 + dy - k * .18, 1.85]);
      head.add(w);
    });
  });

  // ---------- 持ち物 ----------
  // ノートPC（座ったひざの上。画面はかわっちの方を向き、見る人には天板が見える）
  const laptop = group(0, 1.3, 2.55);
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.8, .16, 1.9), M.silver);
  laptop.add(base);
  const lid = group(0, .08, .95);
  const lidM = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.9, .12), M.silver);
  lidM.position.set(0, .95, 0); lid.add(lidM);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.6), M.screen);
  scr.position.set(0, .95, -.07); scr.rotation.y = Math.PI; lid.add(scr);
  lid.rotation.x = .3;
  laptop.add(lid);
  body.add(laptop);
  J.laptop = laptop;
  // 虫眼鏡（右目の前。持ち手は右手へ）
  const mag = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.78, .13, 12, 36), M.dark);
  ring.position.set(-1.0, 2.15, 3.15); mag.add(ring);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(.72, 32), M.lens);
  glass.position.set(-1.0, 2.15, 3.15); mag.add(glass);
  mag.add(rod(M.dark, .13, [-1.35, 1.45, 3.05], [-1.85, .1, 1.95]));
  head.add(mag);
  J.mag = mag;
  // 電球（ひらめき）
  const bulb = group(1.6, 4.7, .4);
  bulb.add(ball(M.gold, .6, 1, 1.05, 1, 0, 0, 0));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.28, .3, .4, 16), M.silver);
  cap.position.set(0, -.75, 0); bulb.add(cap);
  [[-.95, .55, .6], [0, 1.15, 0], [.95, .55, -.6]].forEach(([x, y, rz]) => {
    const r = capsule(M.gold, .07, .35, x, y, 0); r.rotation.z = rz; bulb.add(r);
  });
  head.add(bulb);
  J.bulb = bulb;

  // 足元の影（ぼかした楕円）
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(14,20,36,.55)'); grd.addColorStop(1, 'rgba(14,20,36,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: .5 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .03;
  root.add(shadow);
  J.shadow = shadow;

  return { root, body, J };
}

// ---------- 動き ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k) => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const MODEL_H = 10.2;
const Z = 8;   // 立体より少し手前に立つ

export function attachMascot(gl) {
  const X = gl && gl.ext;
  if (!X) return null;
  const sp = matchMedia('(max-width: 1023px)').matches;
  const table = sp ? SP : PC;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { root, body, J } = build();
  root.visible = false;
  X.scene.add(root);

  // 光（ガラスの立体はシェーダーで描いているので、この光の影響は受けない）
  const hemi = new THREE.HemisphereLight(0xffffff, 0xBFCAF0, 1.9);
  const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-30, 50, 60);
  const fill = new THREE.DirectionalLight(0xC4D3FF, .8); fill.position.set(40, -10, 30);
  X.scene.add(hemi, key, fill);
  X.renderer.compile(X.scene, X.camera);

  // 立ち位置（画面の px → 立つ奥行きでの空間の座標）
  let rem = 10, vw = innerWidth, vh = innerHeight;
  const rects = [];
  function measure() {
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
    vw = innerWidth; vh = Math.max(document.documentElement.clientHeight, innerHeight);
    rects.length = 0;
  }
  function rectOf(i) {
    if (rects[i]) return rects[i];
    const el = document.querySelector(table[i].sel);
    const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: vw, height: vh };
    rects[i] = { left: r.left, top: r.top + (table[i].scroll ? scrollY : 0), width: r.width, height: r.height };
    return rects[i];
  }
  const half = () => Math.tan(THREE.MathUtils.degToRad(X.camera.fov / 2)) * (X.camZ - Z);
  function target(i, p) {
    const d = table[i], r = rectOf(i);
    const ax = d.walk ? d.walk[0] + (d.walk[1] - d.walk[0]) * clamp(p * 1.15 - .05) : d.ax;
    const px = r.left + ax * r.width + d.dx * rem;
    const py = r.top - (d.scroll ? scrollY : 0) + d.ay * r.height + d.dy * rem;
    const hh = half();
    return {
      x: (px / vw * 2 - 1) * hh * (vw / vh),
      y: (1 - py / vh * 2) * hh,
      s: (d.h * rem / vh * 2 * hh) / MODEL_H,
    };
  }

  // 状態
  const st = { x: 0, y: 0, s: 1, ry: 0, cur: X.current, travel: null, land: 1, blinkAt: 2, blink: 0, walk: 0, lastX: 0 };
  const jv = { ...REST };   // いまの関節の値
  let started = false;

  function startTravel(i, intro) {
    const to = target(i, X.progress);
    st.travel = { i, t: 0, dur: intro ? 1.1 : (reduce ? .01 : 1.05), fx: st.x, fy: intro ? to.y + 30 : st.y, fs: intro ? to.s : st.s, intro,
      hop: intro ? 0 : Math.min(9, 3 + Math.abs(to.x - st.x) * .25 + Math.abs(to.y - st.y) * .15) };
    if (intro) { st.x = to.x; st.s = to.s; }
  }
  X.onScene((i) => {
    if (i === st.cur) return;
    st.cur = i;
    if (started) startTravel(i, false);
  });
  addEventListener('resize', () => { measure(); });
  measure();

  X.onTick((dt, t) => {
    if (!started) return;
    const d = table[st.cur];
    const goal = target(st.cur, X.progress);

    // 位置：移動中は弧を描いて跳ぶ、着いたら目標にゆっくり寄る
    let air = 0;
    if (st.travel) {
      const tr = st.travel;
      tr.t += dt;
      const k = clamp(tr.t / tr.dur);
      if (tr.intro) {
        // 上から落ちてきて、2回はずむ
        const b = k < .55 ? 1 - Math.pow(k / .55, 2) : k < .8 ? Math.sin((k - .55) / .25 * Math.PI) * .12 : Math.sin((k - .8) / .2 * Math.PI) * .03;
        st.y = goal.y + b * 30;
        st.x = goal.x;
        if (k > .55 && st.land >= 1 && k < .6) st.land = 0;
      } else {
        const e = ease(k);
        st.x = tr.fx + (goal.x - tr.fx) * e;
        st.y = tr.fy + (goal.y - tr.fy) * e + Math.sin(Math.PI * k) * tr.hop;
        st.s = tr.fs + (goal.s - tr.fs) * e;
        air = Math.sin(Math.PI * clamp(k * 1.15 - .05));
        st.ry += ((Math.sign(goal.x - tr.fx) * .8 || 0) - st.ry) * Math.min(1, dt * 8);
      }
      if (k >= 1) { st.travel = null; st.land = 0; }
    } else {
      const f = Math.min(1, dt * 5);
      st.x += (goal.x - st.x) * f;
      st.y += (goal.y - st.y) * f;
      st.s += (goal.s - st.s) * f;
    }

    // 歩く（Flow など、着いたあとに横に動いているとき）
    const vx = (st.x - st.lastX) / Math.max(dt, 1e-3) / Math.max(st.s, .01);
    st.lastX = st.x;
    const walkGoal = st.travel ? 0 : clamp(Math.abs(vx) / 6);
    st.walk += (walkGoal - st.walk) * Math.min(1, dt * 6);
    const faceGoal = st.travel ? st.ry : (st.walk > .15 ? Math.sign(vx) * .9 : d.ry);
    if (!st.travel) st.ry += (faceGoal - st.ry) * Math.min(1, dt * 5);

    // 関節の目標
    const P = { ...REST, ...POSES[air > .25 ? 'hop' : d.pose] };
    if (!reduce) {
      if (d.pose === 'wave' && air <= .25) P.rz += Math.sin(t * 8) * .38;
      if (d.pose === 'laptop') { P.lx += Math.sin(t * 15) * .09; P.rx += Math.sin(t * 15 + Math.PI) * .09; }
      if (d.pose === 'thumbs') P.brz += Math.sin(t * 3) * .04;
      if (d.pose === 'magnifier') { P.hry += Math.sin(t * 1.3) * .12; }
      if (st.walk > .01) {
        const ph = t * 11;
        P.llx += Math.sin(ph) * .7 * st.walk; P.lrx -= Math.sin(ph) * .7 * st.walk;
        P.lx += -Math.sin(ph) * .35 * st.walk; P.rx += Math.sin(ph) * .35 * st.walk;
      }
      // マウスの方を見る
      const m = X.mouse;
      P.hry += m.cx * .45 * P.look; P.hrx += -m.cy * .18 * P.look;
    }
    const f = Math.min(1, dt * 9);
    for (const k in P) jv[k] += (P[k] - jv[k]) * f;

    // 反映
    root.position.set(st.x, st.y, Z);
    root.rotation.y = st.ry;
    const s = Math.max(st.s, .0001);
    // 着地でつぶれて戻る
    if (st.land < 1) st.land = Math.min(1, st.land + dt / .45);
    const sq = reduce ? 0 : Math.sin(st.land * Math.PI) * (1 - st.land) * .5;
    const breath = reduce ? 0 : Math.sin(t * 2.2) * .012;
    const bob = Math.abs(Math.sin(t * 11)) * .25 * st.walk;
    root.scale.set(s * (1 + sq * .6), s * (1 - sq + breath), s * (1 + sq * .6));
    body.position.y = jv.by + bob;
    body.rotation.set(jv.brx, 0, jv.brz);
    J.head.rotation.set(jv.hrx, jv.hry, jv.hrz);
    J.armL.rotation.set(jv.lx, 0, jv.lz);
    J.armR.rotation.set(jv.rx, 0, jv.rz);
    J.legL.rotation.x = jv.llx; J.legR.rotation.x = jv.lrx;
    J.tail.rotation.y = .7 + (reduce ? 0 : Math.sin(t * 3.2) * .28);
    // 表情・持ち物（0〜1 の値で大きさを変える）
    const vis = (o, v) => { o.visible = v > .02; o.scale.setScalar(Math.max(v, .0001)); };
    vis(J.open, jv.mouth); vis(J.smile, 1 - jv.mouth);
    vis(J.thumb, jv.thumb); vis(J.laptop, jv.laptop); vis(J.mag, jv.mag); vis(J.bulb, jv.bulb);
    if (J.bulb.visible && !reduce) J.bulb.position.y = 4.7 + Math.sin(t * 3) * .15;
    // まばたき（笑った目のときはしない）
    st.blinkAt -= dt;
    if (st.blinkAt < 0) { st.blink = .14; st.blinkAt = 2.2 + Math.random() * 3; }
    st.blink = Math.max(0, st.blink - dt);
    const ey = (st.blink > 0 ? .1 : 1) * (1 - jv.happy);
    J.eyes.forEach((e) => { e.visible = ey > .02; e.scale.set(1, Math.max(ey, .0001), 1); });
    J.happy.forEach((h) => vis(h, jv.happy));
    // 影は空中で小さく薄く
    const up = Math.max(0, st.y - goal.y);
    J.shadow.position.y = .03 - up / s;
    J.shadow.material.opacity = .5 * (1 - clamp(up / 12)) * (jv.by < -.3 ? .8 : 1);
    J.shadow.scale.setScalar(1 - clamp(up / 12) * .5);
  });

  const api = {
    // 確認用：いまの位置と状態
    get state() { return { x: st.x, y: st.y, s: st.s, cur: st.cur, started, visible: root.visible, travel: !!st.travel }; },
    // オープニングのあとに、上から落ちてくる
    intro(delay = 0) {
      setTimeout(() => {
        measure();
        st.cur = X.current;
        root.visible = true;
        started = true;
        startTravel(st.cur, true);
        st.lastX = st.x;
      }, delay * 1000);
    },
  };
  window.MascotGL.instance = api;
  return api;
}

window.MascotGL = { attach: attachMascot };
