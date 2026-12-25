// =========================================================
// シーンの切り替え
//   - .track がスクロールの長さだけを持ち、.scenes は画面に固定（sticky）
//   - スクロール量からいまのシーンとシーン内の進み具合（0〜1）を求める
//   - シーンの境目をまたいだら、次のシーンの頭まで自動で進む
// =========================================================
(() => {
const html = document.documentElement;
const gsap = window.gsap;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mqSP = matchMedia('(max-width: 1023px)');
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

if (!gsap) { finishLoading(); return; }
history.scrollRestoration = 'manual';
scrollTo(0, 0);

// ---------- 文字の準備 ----------
// 英字の見出しを1文字ずつに分ける
$$('[data-chars]').forEach((el) => {
  const text = el.textContent;
  el.setAttribute('aria-label', text);
  el.innerHTML = [...text].map((c) => `<span class="ch" aria-hidden="true">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
});
// ホバーで下から入れ替わる文字
$$('[data-roll]').forEach((el) => {
  const text = el.textContent;
  const chars = [...text].map((c, i) => `<span class="rl" style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  el.innerHTML = `<span class="rl-a">${chars}</span><span class="rl-b" aria-hidden="true">${chars}</span>`;
  el.setAttribute('aria-label', text);
});

// ---------- WebGL ----------
let gl = null;
try { gl = window.StageGL && window.StageGL.initStage($('#stage')); } catch (e) { gl = null; }
if (gl) html.classList.add('has-gl');
// かわっち：index.html は 3D（mascot-gl.js）、sequence.html は画像シーケンス（seq-chara.js）。どちらもなければ出さない
// いまのシーン番号（Contact は scenes.length）とシーン内の進み具合を、ほかのスクリプトから読めるようにしておく
const sceneState = window.SceneState = { current: 0, progress: 0 };
let mascot = null;
try {
  if (gl && window.MascotGL) mascot = window.MascotGL.attach(gl);
  else if (window.SeqChara) mascot = window.SeqChara.attach(sceneState);
} catch (e) { mascot = null; console.error(e); }

// ---------- スムーズスクロール ----------
const lenis = window.Lenis ? new window.Lenis({ lerp: .1, smoothWheel: true }) : null;
if (lenis) {
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

// ---------- シーンの長さ ----------
const track = $('#track');
const scenes = $$('.scene');
const label = $('#sceneLabel');
const progressBar = $('#sceneProgress');
let lens = [], starts = [], total = 0, vh = innerHeight, trackTop = 0;

function measure() {
  vh = innerHeight;
  const sp = mqSP.matches;
  lens = scenes.map((s) => Math.round(parseFloat(sp ? s.dataset.lenSp : s.dataset.len) * vh));
  starts = []; total = 0;
  lens.forEach((l) => { starts.push(total); total += l; });
  track.style.height = `${total + vh}px`;
  trackTop = track.getBoundingClientRect().top + scrollY;
  measureFlow();
}

// ---------- シーンの出入り ----------
let current = -1;
function enter(i, dir) {
  const el = scenes[i];
  el.classList.add('is-active');
  el.classList.remove('is-leaving');
  gsap.killTweensOf($$('.ln > span, .ch, .fx', el));
  const d = reduce ? .01 : 1;
  const ch = $$('.en-title .ch', el), ln = $$('.ln > span', el), fx = $$('.fx', el);
  if (ch.length) gsap.fromTo(ch,
    { opacity: 0, yPercent: 15, z: -50, rotationX: -115, scale: .92 },
    { opacity: 1, yPercent: 0, z: 0, rotationX: 0, scale: 1, duration: 1.5 * d, ease: 'power4.out', stagger: .035, delay: .1 * d });
  if (ln.length) gsap.fromTo(ln, { y: 0, yPercent: dir < 0 ? -110 : 110 },
    { y: 0, yPercent: 0, duration: .95 * d, ease: 'expo.out', stagger: .07, delay: .2 * d });
  if (fx.length) gsap.fromTo(fx, { opacity: 0, y: 24 },
    { opacity: 1, y: 0, duration: .9 * d, ease: 'power3.out', stagger: .06, delay: .38 * d, clearProps: 'transform' });
  if (el.id === 'numbers') countUp(el);
}
function leave(i, dir) {
  const el = scenes[i];
  el.classList.remove('is-active');
  el.classList.add('is-leaving');
  gsap.killTweensOf($$('.ln > span, .ch, .fx', el));
  const ch = $$('.en-title .ch', el), ln = $$('.ln > span', el), fx = $$('.fx', el);
  if (ch.length) gsap.to(ch, { opacity: 0, duration: .3, ease: 'power1.out', stagger: .01 });
  if (ln.length) gsap.to(ln, { y: 0, yPercent: dir > 0 ? -110 : 110, duration: .45, ease: 'power2.in', stagger: .03 });
  gsap.delayedCall(.5, () => { if (!el.classList.contains('is-active')) el.classList.remove('is-leaving'); });
  if (fx.length) gsap.to(fx, { opacity: 0, duration: .35, ease: 'power1.out' });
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
function countUp(el) {
  $$('[data-count]', el).forEach((n) => {
    const to = +n.dataset.count, o = { v: 0 };
    gsap.to(o, { v: to, duration: reduce ? .01 : 1.4, ease: 'power3.out', delay: .3,
      onUpdate: () => { const v = Math.round(o.v); n.textContent = n.hasAttribute('data-comma') ? v.toLocaleString('en-US') : v; } });
  });
}

// ---------- 自動で次のシーンへ ----------
let auto = false;
function autoMove(target) {
  if (!lenis || reduce) return;
  auto = true;
  lenis.stop();
  lenis.scrollTo(target, {
    duration: 1.25, force: true, lock: true,
    easing: (x) => 1 - Math.pow(1 - x, 4),
    onComplete: () => { lenis.start(); setTimeout(() => { auto = false; }, 120); },
  });
}

// ---------- シーン内の動き ----------
const works = $$('.work-card');
const workMeta = $$('.works-meta li');
const workNo = $('#workNo');
const engSteps = $$('.eng-steps li');
const flowItems = $$('.flow-list li');
const flowFill = $('#flowFill');
const plans = $$('.plan');
const planDots = $$('.plan-dots i');
const photos = $$('.msg-photos .ph');
const local = new Array(scenes.length).fill(0);
let wk = 0, pk = 0;

function measureFlow() {
  const list = $('.flow-list');
  if (!list) return;
  const last = flowItems[flowItems.length - 1];
  if (mqSP.matches && last) list.parentElement.style.setProperty('--flow-h', `${last.offsetTop + 8}px`);
}
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// 1枚ごとに少し止まって見えるよう、整数の近くでゆるやかにする
const stepped = (k) => { const b = Math.floor(k), f = k - b, t = clamp((f - .2) / .6); return b + t * t * (3 - 2 * t); };
const onIdx = (items, idx) => items.forEach((it, k) => it.classList.toggle('is-on', k === idx));

function sceneFrame(dt) {
  const ease = Math.min(1, dt * 7);
  // Message：写真が奥行きに合わせてずれる
  if (current === 1) photos.forEach((ph) => { ph.style.transform = `translate3d(0, ${(.5 - local[1]) * 90 * +ph.dataset.depth}px, 0)`; });
  // Engine：工程が順に光る
  if (current === 3) onIdx(engSteps, Math.min(3, Math.floor(local[3] * 4)));
  // Works：カードが奥から回り込む
  if (current === 4 || wk !== 0) {
    const target = stepped(clamp(local[4] * 1.12 - .04) * (works.length - 1));
    wk += (target - wk) * ease;
    const sp = mqSP.matches;
    works.forEach((c, i) => {
      const d = i - wk, a = Math.abs(d);
      c.style.transform = `translate3d(${d * (sp ? 78 : 64)}%, 0, ${-a * 480}px) rotateY(${clamp(d, -1.6, 1.6) * -34}deg)`;
      c.style.opacity = clamp(1.6 - a * 1.1);
      c.style.zIndex = 100 - Math.round(a * 10);
    });
    const idx = Math.round(wk);
    if (workNo && workNo.textContent !== String(idx + 1)) { workNo.textContent = idx + 1; onIdx(workMeta, idx); }
  }
  // Plan（スマホ）：1枚ずつ切り替わる
  if (mqSP.matches && (current === 5 || pk !== 0)) {
    const target = stepped(clamp(local[5] * 1.15 - .05) * (plans.length - 1));
    pk += (target - pk) * ease;
    plans.forEach((p, i) => {
      const d = i - pk, a = Math.abs(d);
      p.style.transform = `translate3d(${d * 108}%, 0, 0) scale(${1 - Math.min(a, 1) * .06})`;
    });
    onIdx(planDots, Math.round(pk));
  }
  // Flow：線が伸び、工程が順に点く
  if (current === 6) {
    const p = clamp(local[6] * 1.15);
    if (flowFill) flowFill.style.transform = mqSP.matches ? `scaleY(${p})` : `scaleX(${p})`;
    onIdx(flowItems, Math.min(3, Math.floor(p * 4 - .001 + .25)));
  }
}
// PC では Plan を元に戻す
mqSP.addEventListener('change', () => { plans.forEach((p) => { p.style.transform = ''; }); });

// ---------- スクロールごとの処理 ----------
let lastY = scrollY, dir = 1;
function update() {
  const y = (lenis ? lenis.scroll : scrollY);
  dir = y > lastY ? 1 : y < lastY ? -1 : dir;
  lastY = y;
  const pos = y - trackTop;
  let i = 0;
  while (i < scenes.length - 1 && pos >= starts[i + 1]) i++;
  scenes.forEach((s, k) => { local[k] = clamp((pos - starts[k]) / lens[k]); });
  if (progressBar) {
    const p = clamp(pos / (total - lens[lens.length - 1] * .2));
    progressBar.style.transform = mqSP.matches ? `scaleX(${p})` : `scaleY(${p})`;
  }
  html.classList.toggle('is-past-track', pos > total + vh * .2);
  html.classList.toggle('is-cue-paused', i !== 0);

  if (i !== current) {
    const prev = current;
    current = i;
    if (prev >= 0) leave(prev, i > prev ? 1 : -1);
    enter(i, i > prev ? 1 : -1);
    setLabel(scenes[i].dataset.label);
    if (gl) gl.setScene(i);
    // 境目をまたいだら、次のシーンの頭（戻るときは前のシーンの終わり）まで進める
    if (prev >= 0 && !auto && !jumping && Math.abs(i - prev) === 1) {
      autoMove(trackTop + (i > prev ? starts[i] + 2 : starts[i] + lens[i] - 2));
    }
  }
  sceneState.current = pos > total + vh * .35 ? scenes.length : current;
  sceneState.progress = pos > total ? .5 : local[current];
  // Contact に入ったら WebGL の配置を切り替える
  if (gl) {
    if (pos > total + vh * .35) gl.setScene(scenes.length);
    else if (pos > total - 2) gl.setScene(current);
    gl.setProgress(pos > total ? .5 : local[current]);
  }
}

let lastT = performance.now();
gsap.ticker.add(() => {
  const now = performance.now(), dt = Math.min((now - lastT) / 1000, .05);
  lastT = now;
  sceneFrame(dt);
});
if (lenis) lenis.on('scroll', update); else addEventListener('scroll', update, { passive: true });

// ---------- メニュー・ページ内リンク ----------
let jumping = false;
function goTo(key) {
  html.classList.remove('menu-open');
  $('#menuBtn')?.setAttribute('aria-expanded', 'false');
  const y = key === 'contact' ? $('#contact').getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle($('.site-header')).height)
    : trackTop + starts[+key] + 2;
  jumping = true;
  if (lenis) { lenis.start(); lenis.scrollTo(y, { immediate: true, force: true }); } else scrollTo(0, y);
  update();
  setTimeout(() => { jumping = false; }, 60);
}
$$('[data-goto]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goTo(a.dataset.goto); }));
$('#menuBtn')?.addEventListener('click', () => {
  const open = html.classList.toggle('menu-open');
  $('#menuBtn').setAttribute('aria-expanded', String(open));
  if (lenis) open ? lenis.stop() : lenis.start();
});

// ---------- マウス（PC のみ） ----------
if (gl && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  addEventListener('pointermove', (e) => gl.setMouse(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)), { passive: true });
}

// ---------- Contact ----------
const contact = $('#contact');
new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting || contact.classList.contains('is-in')) return;
  contact.classList.add('is-in');
  gsap.to($$('.ch', contact), { opacity: 1, yPercent: 0, z: 0, rotationX: 0, scale: 1, duration: 1.5, ease: 'power4.out', stagger: .035 });
}), { threshold: .3 }).observe(contact);

// ---------- 画面サイズ ----------
let rt;
addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => { if (Math.abs(innerHeight - vh) > 120 || !mqSP.matches) { measure(); update(); } }, 150);
});

// ---------- オープニング ----------
const ldBar = $('#ldBar');
let loadP = 0;
const setLoad = (p) => { loadP = Math.max(loadP, p); if (ldBar) ldBar.style.transform = `scaleX(${loadP})`; };
setLoad(.3);
const firstImg = $('.work-card img');
const waits = [
  document.fonts ? document.fonts.ready.then(() => setLoad(.7)) : null,
  firstImg && firstImg.decode ? firstImg.decode().catch(() => {}) : null,
  // Message の写真はトップの直後に出るので、オープニングの間にデコードしておく
  ...$$('.ph img').map((im) => (im.decode ? im.decode().catch(() => {}) : null)),
].filter(Boolean);
Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 3000))]).then(() => {
  setLoad(1);
  setTimeout(start, 350);
});

function start() {
  measure();
  if (gl) gl.start();
  finishLoading();
  const ld = $('#loading');
  gsap.to(ld, { opacity: 0, duration: .5, ease: 'power1.out', onComplete: () => { ld.style.display = 'none'; } });
  if (gl) gl.intro();
  if (mascot) mascot.intro(1.1);
  setTimeout(() => html.classList.add('is-opened'), 250);
  setTimeout(() => update(), 650);
  // Works の画像は、手が空いたときに先にデコードしておく（カードが出た瞬間につまらないように）
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  idle(() => $$('.work-card img, .lp-chara img').forEach((im) => im.decode && im.decode().catch(() => {})));
}

function finishLoading() {
  clearTimeout(window.__loadFailSafe);
  html.classList.remove('is-loading');
  if (!gsap) { html.classList.remove('js'); const l = document.getElementById('loading'); if (l) l.style.display = 'none'; }
}

// 戻るボタンで戻ってきたとき、途中の状態のまま止まらないようにする
addEventListener('pageshow', (e) => { if (e.persisted) { html.classList.remove('is-loading'); lenis?.start(); update(); } });
})();
