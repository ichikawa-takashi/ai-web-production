// =========================================================
// ダイナミック版（dynamic.html）
//   - 1回のスクロール（ホイール・スワイプ・キー）で、画面全体が次のシーンへ切り替わる
//   - 境目ごとに切り替え方を変える（section の data-tr）
//       tilt   : 画面が傾きながら奥に引き、次の画面が下から起き上がる
//       wipe   : 色の面が2枚続けて画面を覆い、抜けると次の画面
//       split  : 画面が斜めに2つに割れて飛び、下から次の画面
//       cube   : 立方体の面のように横に回る（cubeX は縦に回る）
//       shrink : 画面が縮んでカードになり、横に入れ替わる
//       fall   : 画面が傾いて下に落ち、下から次の画面
//   - 戻るときは、同じ切り替えを逆再生する
//   - Engine / Works / Flow / Plan（スマホ）は、シーンの中で1段ずつ進む
//   - 動かすのは transform と opacity だけ
// =========================================================
(() => {
const html = document.documentElement;
const gsap = window.gsap;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mqSP = matchMedia('(max-width: 1023px)');
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

if (!gsap) { finishLoading(); return; }
history.scrollRestoration = 'manual';

// ---------- 文字の準備（main.js と同じ） ----------
$$('[data-chars]').forEach((el) => {
  const text = el.textContent;
  el.setAttribute('aria-label', text);
  el.innerHTML = [...text].map((c) => `<span class="ch" aria-hidden="true">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
});
$$('[data-roll]').forEach((el) => {
  const text = el.textContent;
  const chars = [...text].map((c, i) => `<span class="rl" style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  el.innerHTML = `<span class="rl-a">${chars}</span><span class="rl-b" aria-hidden="true">${chars}</span>`;
  el.setAttribute('aria-label', text);
});

// ---------- WebGL（Top の画面の中だけで使い、ほかのシーンでは止める） ----------
let gl = null;
try { gl = window.StageGL && window.StageGL.initStage($('#stage')); } catch (e) { gl = null; }
if (gl) html.classList.add('has-gl');

// ---------- 要素 ----------
const scenesEl = $('#scenes');
const scenes = $$('#scenes > .scene');
const N = scenes.length;
const label = $('#sceneLabel');
const progressBar = $('#sceneProgress');
const wipes = $$('.tr-wipe');
const squares = $$('.tr-sq');
const DARK = new Set(['numbers', 'works', 'flow', 'faq']);

const works = $$('.work-card');
const workMeta = $$('.works-meta li');
const workNo = $('#workNo');
const engSteps = $$('.eng-steps li');
const flowItems = $$('.flow-list li');
const flowFill = $('#flowFill');
const plans = $$('.plan');
const planDots = $$('.plan-dots i');
const photos = $$('.msg-photos .ph');
const flowBgs = $$('.flow-bg i');
const engPics = $$('.eng-pic');

let current = 0, step = 0, busy = false, unlockAt = 0, ready = false;
const rem = () => parseFloat(getComputedStyle(html).fontSize);
const onIdx = (items, idx) => items.forEach((it, k) => it.classList.toggle('is-on', k === idx));

// ---------- シーンの中の段 ----------
function stepsOf(i) {
  const id = scenes[i].id;
  if (id === 'engine') return engSteps.length;
  if (id === 'works') return works.length;
  if (id === 'flow') return flowItems.length;
  if (id === 'plan' && mqSP.matches) return plans.length;
  return 1;
}
const wk = { v: 0 }, pk = { v: 0 };
function renderWorks() {
  const sp = mqSP.matches;
  works.forEach((c, i) => {
    const d = i - wk.v, a = Math.abs(d);
    c.style.transform = `translate3d(${d * (sp ? 78 : 64)}%, 0, ${-a * 480}px) rotateY(${clamp(d, -1.6, 1.6) * -34}deg)`;
    c.style.opacity = clamp(1.6 - a * 1.1);
    c.style.zIndex = 100 - Math.round(a * 10);
  });
  const idx = Math.round(wk.v);
  if (workNo && workNo.textContent !== String(idx + 1)) { workNo.textContent = idx + 1; onIdx(workMeta, idx); }
}
function renderPlans() {
  if (!mqSP.matches) return;
  plans.forEach((p, i) => {
    const d = i - pk.v, a = Math.abs(d);
    p.style.transform = `translate3d(${d * 108}%, 0, 0) scale(${1 - Math.min(a, 1) * .06})`;
  });
  onIdx(planDots, Math.round(pk.v));
}
function applyStep(i, s, instant) {
  const id = scenes[i].id, dur = instant ? 0 : 1;
  if (id === 'engine') { onIdx(engSteps, s); onIdx(engPics, s); }
  if (id === 'works') gsap.to(wk, { v: s, duration: .95 * dur, ease: 'power3.inOut', overwrite: true, onUpdate: renderWorks, onComplete: renderWorks });
  if (id === 'plan') gsap.to(pk, { v: s, duration: .8 * dur, ease: 'power3.inOut', overwrite: true, onUpdate: renderPlans, onComplete: renderPlans });
  if (id === 'flow') {
    onIdx(flowItems, s);
    flowBgs.forEach((bg, k) => gsap.to(bg, { opacity: k < s ? 1 : 0, duration: 1.1 * dur, ease: 'power2.inOut', overwrite: true }));
    const p = (s + 1) / flowItems.length;
    if (flowFill) gsap.to(flowFill, mqSP.matches ? { scaleY: p, scaleX: 1 } : { scaleX: p, scaleY: 1 }, { duration: .8 * dur, ease: 'power3.inOut', overwrite: true });
  }
  updateProgress();
}
mqSP.addEventListener('change', () => { plans.forEach((p) => { p.style.transform = ''; }); renderWorks(); renderPlans(); });

// ---------- シーンの中身の出入り（main.js の enter と同じ動き） ----------
function resetContent(el) {
  const all = $$('.ln > span, .ch, .fx', el);
  if (!all.length) return;
  gsap.killTweensOf(all);
  const set = (list, v) => { if (list.length) gsap.set(list, v); };
  set($$('.en-title .ch', el), { opacity: 0, yPercent: 15, z: -50, rotationX: -115, scale: .92 });
  set($$('.ln > span', el), { y: 0, yPercent: 110 });
  set($$('.fx', el), { opacity: 0, y: 24 });
}
function enterContent(el, dir) {
  const d = reduce ? .01 : 1;
  const ch = $$('.en-title .ch', el), ln = $$('.ln > span', el), fx = $$('.fx', el);
  if (ch.length) gsap.fromTo(ch,
    { opacity: 0, yPercent: 15, z: -50, rotationX: -115, scale: .92 },
    { opacity: 1, yPercent: 0, z: 0, rotationX: 0, scale: 1, duration: 1.5 * d, ease: 'power4.out', stagger: .035 });
  if (ln.length) gsap.fromTo(ln, { y: 0, yPercent: dir < 0 ? -110 : 110 },
    { y: 0, yPercent: 0, duration: .95 * d, ease: 'expo.out', stagger: .07, delay: .1 * d });
  if (fx.length) gsap.fromTo(fx, { opacity: 0, y: 24 },
    { opacity: 1, y: 0, duration: .9 * d, ease: 'power3.out', stagger: .06, delay: .25 * d, clearProps: 'transform' });
  if (el.id === 'numbers') countUp(el);
  if (el.id === 'message' && photos.length) gsap.fromTo(photos, { y: (k, ph) => dir * 160 * +ph.dataset.depth },
    { y: 0, duration: 1.6 * d, ease: 'expo.out' });
}
function countUp(el) {
  $$('[data-count]', el).forEach((n) => {
    const to = +n.dataset.count, o = { v: 0 };
    gsap.to(o, { v: to, duration: reduce ? .01 : 1.4, ease: 'power3.out', delay: .2,
      onUpdate: () => { const v = Math.round(o.v); n.textContent = n.hasAttribute('data-comma') ? v.toLocaleString('en-US') : v; } });
  });
}
function setLabel(text) {
  if (!label || label.textContent === text) return;
  label.classList.add('is-out');
  setTimeout(() => {
    label.textContent = text;
    label.classList.remove('is-out'); label.classList.add('is-in');
    requestAnimationFrame(() => requestAnimationFrame(() => label.classList.remove('is-in')));
  }, 280);
}
function updateProgress() {
  if (!progressBar) return;
  const n = stepsOf(current);
  const p = (current + (n > 1 ? step / (n - 1) : 0)) / (N - 1);
  progressBar.style.transform = mqSP.matches ? `scaleX(${p})` : `scaleY(${p})`;
}
// 切り替えの途中（画面が入れ替わる瞬間）に、外枠のシーン名と色を変える
function swapChrome() {
  const el = scenes[current];
  html.classList.toggle('is-dark', DARK.has(el.id));
  html.classList.toggle('is-cue-paused', current !== 0);
  setLabel(el.dataset.label);
  updateProgress();
}

// =========================================================
// 切り替え方。どれも a（番号の小さいシーン）→ b（大きいシーン）の向きで作る
// =========================================================
const W = () => innerWidth, H = () => innerHeight;

// 小さな四角が中心から飛び散る
function burst(tl, at) {
  const r = rem();
  squares.forEach((sq, k) => {
    const ang = -Math.PI / 2 + k * (Math.PI * 2 / squares.length) + .35;
    const dist = (22 + (k % 3) * 9) * r;
    tl.fromTo(sq, { x: 0, y: 0, scale: .2, rotation: 0, opacity: 0 },
      { x: Math.cos(ang) * dist, y: Math.sin(ang) * dist, scale: 1.4 + (k % 2) * .5, rotation: (k % 2 ? -1 : 1) * (360 + k * 40), opacity: 1, duration: .75, ease: 'expo.out' }, at + k * .04);
    tl.to(sq, { opacity: 0, duration: .25, ease: 'power2.inOut' }, at + k * .04 + .5);
  });
}

const TR = {
  // 画面が傾きながら奥に引き、上へ抜ける。次の画面は下から傾いて入り、まっすぐ大きくなる
  tilt(a, b) {
    gsap.set(a, { zIndex: 1 }); gsap.set(b, { zIndex: 2 });
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(a, { scale: 1, rotation: 0, yPercent: 0 }, { scale: .82, rotation: -4, duration: .6, ease: 'power3.inOut' }, 0)
      .to(a, { yPercent: -118, rotation: -9, duration: .8, ease: 'power3.in' }, .4)
      .fromTo(b, { yPercent: 118, rotation: 8, scale: .82 }, { yPercent: 0, rotation: 0, duration: .9, ease: 'power3.out' }, .85)
      .to(b, { scale: 1, duration: .6, ease: 'power3.inOut' }, 1.5);
    return { tl, swap: 1.1, reveal: 1.6 };
  },

  // 青、続けて次の画面の色の面が、斜めに画面を覆って抜ける
  wipe(a, b, coverColor, blueTarget) {
    const [w1, w2] = wipes;
    w2.style.background = coverColor;
    w1.style.background = blueTarget ? 'var(--ink)' : 'var(--blue)';
    gsap.set(a, { zIndex: 2 }); gsap.set(b, { zIndex: 1 });
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(wipes, { visibility: 'visible', yPercent: 96, rotation: -6 }, { yPercent: 0, rotation: 0, duration: .65, ease: 'power3.in', stagger: .14 }, 0)
      .fromTo(a, { yPercent: 0, scale: 1 }, { yPercent: -6, scale: .96, duration: .75, ease: 'power2.in' }, 0)
      .to(a, { autoAlpha: 0, duration: .01 }, .8)
      .to(w1, { autoAlpha: 0, duration: .01 }, .8)
      .fromTo(b, { scale: 1.12 }, { scale: 1, duration: 1.1, ease: 'expo.out' }, .85)
      .to(w2, { yPercent: -96, rotation: 6, duration: .8, ease: 'power3.inOut' }, .82)
      .set(wipes, { visibility: 'hidden' });
    burst(tl, .7);
    return { tl, swap: .8, reveal: 1.15 };
  },

  // 画面が斜めに割れて、上下に飛ぶ。下から次の画面が近づく
  split(a, b, angle = -12) {
    const w = W(), h = H(), D = Math.hypot(w, h) * 1.25;
    const halves = [true, false].map((top) => {
      const wrap = document.createElement('div');
      wrap.className = 'tr-half';
      Object.assign(wrap.style, { width: `${D}px`, height: `${D / 2}px`, left: `${w / 2 - D / 2}px`, top: `${top ? h / 2 - D / 2 : h / 2}px`, transformOrigin: top ? '50% 100%' : '50% 0' });
      const c = a.cloneNode(true);
      c.removeAttribute('id'); $$('[id]', c).forEach((e) => e.removeAttribute('id'));
      c.classList.remove('is-moving');
      $$('canvas', c).forEach((e) => e.remove());
      Object.assign(c.style, { left: `${D / 2 - w / 2}px`, top: `${top ? D / 2 - h / 2 : -h / 2}px`, width: `${w}px`, height: `${h}px`, transformOrigin: `${w / 2}px ${h / 2}px`, transform: `rotate(${-angle}deg)` });
      wrap.appendChild(c);
      scenesEl.appendChild(wrap);
      return wrap;
    });
    gsap.set(b, { zIndex: 1 }); gsap.set(a, { zIndex: 2 });
    const rad = angle * Math.PI / 180, dist = h * .8 + w * .2;
    const nx = Math.sin(rad), ny = -Math.cos(rad);
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(a, { autoAlpha: 1 }, { autoAlpha: 0, duration: .01 }, 0);
    halves.forEach((hf, k) => {
      const s = k === 0 ? 1 : -1;
      tl.fromTo(hf, { x: 0, y: 0, rotation: angle }, { x: nx * 22 * s, y: ny * 22 * s, rotation: angle + 1.5 * s, duration: .35, ease: 'power2.out' }, 0)
        .to(hf, { x: nx * dist * s + (s * w * .08), y: ny * dist * s, rotation: angle + 9 * s, duration: .85, ease: 'power3.in' }, .3);
    });
    tl.fromTo(b, { scale: 1.25, rotation: angle * -.4 }, { scale: 1, rotation: 0, duration: 1.4, ease: 'expo.out' }, .3);
    return { tl, swap: .5, reveal: .75, cleanup: () => halves.forEach((hf) => hf.remove()) };
  },
  split2(a, b) { return TR.split(a, b, 10); },

  // 立方体の面のように回る（x: 縦方向）
  cube(a, b, axis = 'y') {
    const depth = (axis === 'x' ? H() : W()) / 2;
    const prop = axis === 'x' ? 'rotationX' : 'rotationY';
    const sign = axis === 'x' ? 1 : -1;
    gsap.set([a, b], { transformOrigin: `50% 50% ${-depth}px` });
    gsap.set(a, { zIndex: 1 }); gsap.set(b, { zIndex: 2 });
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(a, { [prop]: 0 }, { [prop]: 90 * sign, duration: 1.25, ease: 'power3.inOut' }, 0)
      .fromTo(b, { [prop]: -90 * sign }, { [prop]: 0, duration: 1.25, ease: 'power3.inOut' }, 0)
      .fromTo([a, b], { z: 0 }, { z: -depth * .9, duration: .62, ease: 'power2.in' }, 0)
      .to([a, b], { z: 0, duration: .63, ease: 'power2.out' }, .62);
    return { tl, swap: .62, reveal: 1.0 };
  },
  cubeX(a, b) { return TR.cube(a, b, 'x'); },

  // 画面が縮んでカードになり、横へ入れ替わってから広がる
  shrink(a, b) {
    const r = `${rem() * 1.6}px`;
    gsap.set([a, b], { borderRadius: r });
    gsap.set(a, { zIndex: 1 }); gsap.set(b, { zIndex: 2 });
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(a, { scale: 1, xPercent: 0, rotation: 0 }, { scale: .7, duration: .55, ease: 'power3.inOut' }, 0)
      .to(a, { xPercent: -128, rotation: -4, duration: .8, ease: 'power3.inOut' }, .5)
      .fromTo(b, { scale: .7, xPercent: 128, rotation: 4 }, { xPercent: 0, rotation: 0, duration: .8, ease: 'power3.inOut' }, .5)
      .to(b, { scale: 1, duration: .6, ease: 'power3.inOut' }, 1.25);
    burst(tl, .45);
    return { tl, swap: .9, reveal: 1.35 };
  },

  // 画面が左下を軸に傾き、下へ落ちる。下から次の画面が起き上がる
  fall(a, b) {
    gsap.set(a, { zIndex: 2, transformOrigin: '0% 100%' }); gsap.set(b, { zIndex: 1 });
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(a, { rotation: 0, yPercent: 0 }, { rotation: 7, yPercent: 3, duration: .45, ease: 'power2.inOut' }, 0)
      .to(a, { rotation: 26, yPercent: 125, duration: .75, ease: 'power3.in' }, .4)
      .fromTo(b, { scale: .86, rotation: -5, yPercent: 6 }, { scale: 1, rotation: 0, yPercent: 0, duration: 1.2, ease: 'expo.out' }, .7);
    return { tl, swap: .8, reveal: .95 };
  },

  // 動きを減らす設定のとき
  fade(a, b) {
    gsap.set(a, { zIndex: 2 }); gsap.set(b, { zIndex: 1 });
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(a, { autoAlpha: 1 }, { autoAlpha: 0, duration: .3, ease: 'none' }, 0);
    return { tl, swap: .15, reveal: .3 };
  },
};

function colorOf(el) {
  const c = getComputedStyle(el).backgroundColor;
  return c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent' ? c : '#EEF3FF';
}

// =========================================================
// シーンの切り替え
// =========================================================
function goScene(target, opts = {}) {
  if (busy || target === current || target < 0 || target >= N) return;
  const prev = current, dir = target > prev ? 1 : -1;
  const lo = Math.min(prev, target), hi = Math.max(prev, target);
  const a = scenes[lo], b = scenes[hi];
  const to = scenes[target], from = scenes[prev];
  const adjacent = hi - lo === 1;
  let kind = adjacent ? (a.dataset.tr || 'wipe') : 'wipe';
  if (reduce) kind = 'fade';

  busy = true;
  current = target;
  step = opts.step != null ? opts.step : (dir > 0 || !adjacent ? 0 : stepsOf(target) - 1);
  if (to.id === 'works') { wk.v = step; renderWorks(); }
  if (to.id === 'plan') { pk.v = step; renderPlans(); }
  applyStep(target, step, true);
  resetContent(to);
  if (target === 0 && gl) gl.start();

  [a, b].forEach((s) => s.classList.add('is-active', 'is-moving'));
  const cover = colorOf(to);
  const t = kind === 'wipe' ? TR.wipe(a, b, cover, to.id === 'works' || to.id === 'faq') : TR[kind](a, b);
  const { tl } = t;
  const T = tl.duration();

  // 画面が入れ替わる瞬間に外枠を、落ち着くころに中身を出す（戻るときは逆再生なので時刻を反転）
  tl.call(swapChrome, null, dir > 0 ? t.swap : Math.max(.01, T - t.swap));
  tl.call(() => enterContent(to, dir), null, dir > 0 ? t.reveal : Math.max(.02, T - t.reveal - .15));

  const done = () => {
    from.classList.remove('is-active');
    [a, b].forEach((s) => s.classList.remove('is-moving'));
    gsap.set([a, b], { clearProps: 'all' });
    gsap.set(wipes, { visibility: 'hidden' });
    if (t.cleanup) t.cleanup();
    if (prev === 0 && gl && current !== 0) gl.stop();
    busy = false; unlockAt = performance.now();
  };
  if (dir > 0) { tl.eventCallback('onComplete', done); tl.play(0); }
  else { tl.eventCallback('onReverseComplete', done); tl.progress(1, true).reverse(); }
}

function next(sign) {
  if (busy) return;
  const n = stepsOf(current);
  if (sign > 0 && step < n - 1) { step++; applyStep(current, step); lockFor(.75); return; }
  if (sign < 0 && step > 0) { step--; applyStep(current, step); lockFor(.75); return; }
  goScene(current + sign);
}
function lockFor(sec) {
  busy = true;
  setTimeout(() => { busy = false; unlockAt = performance.now(); }, sec * 1000);
}

// ---------- 入力：ホイール ----------
// トラックパッドの慣性で何枚も進まないよう、1回の操作で1段だけ進める
const canScroll = (el, dy) => (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0);
// 慣性は量が減り続ける。量が減っていない入力が続いたら、新しい操作（またはホイールを回し続けている）とみなす
let lastWheel = 0, lastAbs = 0, acc = 0, armed = true, steady = 0;
addEventListener('wheel', (e) => {
  if (html.classList.contains('menu-open')) return;
  const sc = e.target.closest && e.target.closest('[data-scroll]');
  if (sc && canScroll(sc, e.deltaY)) return;
  e.preventDefault();
  if (!ready) return;
  const now = performance.now();
  const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  const abs = Math.abs(dy), gap = now - lastWheel;
  lastWheel = now;
  steady = abs >= lastAbs ? steady + 1 : 0;
  if (gap > 400) { armed = true; acc = 0; }
  else if (!armed && !busy && now - unlockAt > 250) {
    if ((gap > 150 && abs >= lastAbs) || (abs > lastAbs * 1.6 && abs > 15) || (steady >= 3 && abs >= 10)) armed = true;
  }
  lastAbs = abs;
  if (!armed || busy) return;
  acc += dy;
  if (Math.abs(acc) >= 25) { armed = false; const s = Math.sign(acc); acc = 0; next(s); }
}, { passive: false });

// ---------- 入力：タッチ ----------
let ty = 0, tx = 0, tSc = null;
addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; tx = e.touches[0].clientX; tSc = e.target.closest && e.target.closest('[data-scroll]'); }, { passive: true });
addEventListener('touchmove', (e) => { if (!tSc && !html.classList.contains('menu-open')) e.preventDefault(); }, { passive: false });
addEventListener('touchend', (e) => {
  if (!ready || html.classList.contains('menu-open')) return;
  const t = e.changedTouches[0], dy = ty - t.clientY, dx = tx - t.clientX;
  if (Math.abs(dy) < 45 || Math.abs(dy) < Math.abs(dx)) return;
  if (tSc && canScroll(tSc, dy)) return;
  next(Math.sign(dy));
}, { passive: true });

// ---------- 入力：キー ----------
addEventListener('keydown', (e) => {
  if (!ready || (e.target.closest && e.target.closest('input, textarea, select'))) return;
  const k = e.key;
  if (['ArrowDown', 'PageDown', ' '].includes(k)) { e.preventDefault(); next(1); }
  else if (['ArrowUp', 'PageUp'].includes(k)) { e.preventDefault(); next(-1); }
  else if (k === 'Home') { e.preventDefault(); goScene(0); }
  else if (k === 'End') { e.preventDefault(); goScene(N - 1); }
});

// ---------- メニュー・ページ内リンク ----------
function closeMenu() {
  html.classList.remove('menu-open');
  $('#menuBtn')?.setAttribute('aria-expanded', 'false');
}
$$('[data-goto]').forEach((el) => el.addEventListener('click', (e) => {
  e.preventDefault();
  closeMenu();
  const i = +el.dataset.goto;
  if (i === current) { if (step !== 0 && !busy) { step = 0; applyStep(current, 0); } return; }
  goScene(i, { step: 0 });
}));
$('#menuBtn')?.addEventListener('click', () => {
  const open = html.classList.toggle('menu-open');
  $('#menuBtn').setAttribute('aria-expanded', String(open));
});

// ---------- マウス（PC のみ） ----------
if (gl && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  addEventListener('pointermove', (e) => gl.setMouse(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)), { passive: true });
}
// タブに戻ったとき、Top 以外なら WebGL は止めたままにする（stage-gl.js が再開するため）
document.addEventListener('visibilitychange', () => { if (!document.hidden && gl && current !== 0 && !busy) gl.stop(); });

// ---------- 画面サイズ ----------
let rt;
addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { renderWorks(); renderPlans(); updateProgress(); }, 150); });

// ---------- オープニング ----------
const ldBar = $('#ldBar');
let loadP = 0;
const setLoad = (p) => { loadP = Math.max(loadP, p); if (ldBar) ldBar.style.transform = `scaleX(${loadP})`; };
setLoad(.3);
const firstImg = $('.work-card img');
const waits = [
  document.fonts ? document.fonts.ready.then(() => setLoad(.7)) : null,
  firstImg && firstImg.decode ? firstImg.decode().catch(() => {}) : null,
].filter(Boolean);
Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 3000))]).then(() => {
  setLoad(1);
  setTimeout(start, 350);
});

function start() {
  renderWorks(); renderPlans();
  scenes[0].classList.add('is-active');
  finishLoading();
  // ローディング画面に隠れている間に、全シーンを数フレームだけ描画しておく
  // （画像やキャラクターを初めて出す瞬間に、描画の準備でつまらないように）
  html.classList.add('is-warm');
  const imgs = $$('.work-card img, .chara img, .eng-visual img');
  Promise.race([Promise.all(imgs.map((im) => (im.decode ? im.decode().catch(() => {}) : null))), new Promise((r) => setTimeout(r, 1500))])
    .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
    .then(openStage);
}
function openStage() {
  html.classList.remove('is-warm');
  if (gl) gl.start();
  const ld = $('#loading');
  gsap.to(ld, { opacity: 0, duration: .5, ease: 'power1.out', onComplete: () => { ld.style.display = 'none'; } });
  if (gl) gl.intro();
  setTimeout(() => html.classList.add('is-opened'), 250);
  setTimeout(() => { enterContent(scenes[0], 1); swapChrome(); ready = true; unlockAt = performance.now(); }, 650);
}

function finishLoading() {
  clearTimeout(window.__loadFailSafe);
  html.classList.remove('is-loading');
  if (!gsap) { html.classList.remove('js'); const l = document.getElementById('loading'); if (l) l.style.display = 'none'; }
}

addEventListener('pageshow', (e) => { if (e.persisted) { html.classList.remove('is-loading'); busy = false; } });

// 確認用（tools のスクリプトから使う）
window.__dyn = { goScene, next, get current() { return current; }, get busy() { return busy; }, get state() { return { current, step, busy, armed, acc, lastAbs, steady, ready, sinceUnlock: Math.round(performance.now() - unlockAt) }; } };
})();
