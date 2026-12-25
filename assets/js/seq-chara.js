// =========================================================
// キャラクターの画像シーケンス：sequence*.html が読む
//   <script src="assets/js/seq-chara.js" data-cast="…"> で組を選ぶ
//     kawacchi（sequence.html）/ icchy（sequence-icchy.html）/ duo（sequence-duo.html、いっちーとかわっちが1枚に入った画像）
//   - AIで作った動画を36コマに分けた画像（tools/seq-build.sh で作る。assets/img/seq/）を、スクロールに合わせてコマ送りする
//     スクロールを戻すと逆再生。止まっている間も、ゆっくり進める
//   - 画面に固定した1枚の canvas に描く。シーンが変わると、弧を描いて跳んで次の立ち位置へ移る（動かすのは transform だけ）
//   - コマの画像は、いまのシーンと前後のシーンの分だけ読み込む
//   - 立ち位置は 3D 版（mascot-gl.js）と同じ考え方：sel の要素の矩形を基準に、(ax, ay) は割合、(dx, dy) は rem。そこが足元
// =========================================================
(() => {
// h：コマの高さ（rem）/ loops：そのシーンを通る間に何回くり返すか / walk：Flow で、進み具合に合わせて ax を動かす範囲
const KAWACCHI_PC = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 57, dy: -.8, h: 23, clip: 'wave' },
  { sel: '#message', ax: 0, ay: 0, dx: 86, dy: 86, h: 21, clip: 'think' },
  { sel: '#numbers .num-list', ax: 0, ay: 0, dx: 27, dy: -2.5, h: 27, clip: 'thumbsup' },
  { sel: '#engine .eng-steps', ax: 0, ay: 0, dx: 4, dy: -2.4, h: 21, clip: 'laptop' },
  { sel: '#works', ax: 0, ay: 1, dx: 92, dy: -3, h: 19, clip: 'magnifier' },
  { sel: '#plan', ax: 0, ay: 1, dx: 113, dy: -2.2, h: 22, clip: 'idea' },
  { sel: '#flow .flow-wrap', ax: 0, ay: 0, dx: 0, dy: -.2, h: 25, clip: 'walk', walk: [.36, .86], loops: 4 },
  { sel: '#scope', ax: 0, ay: 1, dx: 117, dy: -2.2, h: 21, clip: 'magnifier' },
  { sel: '#faq', ax: 0, ay: 1, dx: 112, dy: -2.2, h: 27, clip: 'think' },
  { sel: '.ct-window', ax: 0, ay: 1, dx: 81, dy: -.2, h: 22, clip: 'wave', scroll: true },
];
const KAWACCHI_SP = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 7, dy: -.6, h: 13, clip: 'wave' },
  { sel: '#message', ax: 1, ay: 0, dx: -5, dy: 16, h: 10.5, clip: 'think' },
  { sel: '#numbers', ax: 1, ay: 0, dx: -6, dy: 16, h: 11, clip: 'thumbsup' },
  { sel: '#engine', ax: .5, ay: 1, dx: 0, dy: -12, h: 17, clip: 'laptop' },
  { sel: '#works', ax: .5, ay: 0, dx: 0, dy: 65, h: 16, clip: 'magnifier' },
  { sel: '#plan', ax: 1, ay: 0, dx: -6, dy: 16, h: 11, clip: 'idea' },
  { sel: '#flow', ax: 1, ay: 0, dx: -5, dy: 24.5, h: 10, clip: 'walk' },
  { sel: '#scope', ax: 1, ay: 0, dx: -5, dy: 16, h: 10.5, clip: 'magnifier' },
  { sel: '#faq', ax: .5, ay: 1, dx: 6, dy: -1.5, h: 20, clip: 'think' },
  { sel: '.ct-window', ax: 0, ay: 1, dx: 9, dy: -.2, h: 14, clip: 'wave', scroll: true },
];
// いっちー：立ち位置はかわっちと同じ基準。Flow と Contact は全身（案内）、ほかは胸から上の画像をそのまま置く（下が丸いので切れて見えない）
const ICCHY_PC = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 57, dy: -.8, h: 22, clip: 'icchy_smile' },
  { sel: '#message', ax: 0, ay: 0, dx: 86, dy: 86, h: 20, clip: 'icchy_think_smile' },
  { sel: '#numbers .num-list', ax: 0, ay: 0, dx: 27, dy: -2.5, h: 22, clip: 'icchy_confidence' },
  { sel: '#engine .eng-steps', ax: 0, ay: 0, dx: 4, dy: -2.4, h: 19, clip: 'icchy_motivation' },
  { sel: '#works', ax: 0, ay: 1, dx: 92, dy: -3, h: 18, clip: 'icchy_laugh' },
  { sel: '#plan', ax: 0, ay: 1, dx: 113, dy: -2.2, h: 20, clip: 'icchy_ok' },
  { sel: '#flow .flow-wrap', ax: 0, ay: 0, dx: 0, dy: .4, h: 30, clip: 'icchy_guide', walk: [.36, .86] },
  { sel: '#scope', ax: 0, ay: 1, dx: 117, dy: -2.2, h: 19, clip: 'icchy_think' },
  { sel: '#faq', ax: 0, ay: 1, dx: 112, dy: -2.2, h: 22, clip: 'icchy_ok_smile' },
  { sel: '.ct-window', ax: 0, ay: 1, dx: 62, dy: .6, h: 36, clip: 'icchy_guide', scroll: true },
];
const ICCHY_SP = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 7, dy: -.6, h: 12, clip: 'icchy_smile' },
  { sel: '#message', ax: 1, ay: 0, dx: -5, dy: 16, h: 9.5, clip: 'icchy_think_smile' },
  { sel: '#numbers', ax: 1, ay: 0, dx: -6, dy: 16, h: 10, clip: 'icchy_confidence' },
  { sel: '#engine', ax: .5, ay: 1, dx: 0, dy: -12, h: 14, clip: 'icchy_motivation' },
  { sel: '#works', ax: .5, ay: 0, dx: 0, dy: 65, h: 13, clip: 'icchy_laugh' },
  { sel: '#plan', ax: 1, ay: 0, dx: -6, dy: 16, h: 10, clip: 'icchy_ok' },
  { sel: '#flow', ax: 1, ay: 0, dx: -6, dy: 24.5, h: 15, clip: 'icchy_guide' },
  { sel: '#scope', ax: 1, ay: 0, dx: -5, dy: 16, h: 9.5, clip: 'icchy_think' },
  { sel: '#faq', ax: .5, ay: 1, dx: 6, dy: -1.5, h: 15, clip: 'icchy_ok_smile' },
  { sel: '.ct-window', ax: 1, ay: 1, dx: -8, dy: .4, h: 20, clip: 'icchy_guide', scroll: true },
];
// いっちーとかわっち：考え方はいっちーと同じ（Flow と Contact は全身の2人）
const DUO_PC = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 59, dy: -.8, h: 20, clip: 'duo_hero' },
  { sel: '#message', ax: 0, ay: 0, dx: 86, dy: 86, h: 18, clip: 'duo_guide' },
  { sel: '#numbers .num-list', ax: 0, ay: 0, dx: 29, dy: -2.5, h: 20, clip: 'duo_guts' },
  { sel: '#engine .eng-steps', ax: 0, ay: 0, dx: 8, dy: -2.4, h: 17, clip: 'duo_laptop' },
  { sel: '#works', ax: 0, ay: 1, dx: 90, dy: -3, h: 16, clip: 'duo_creative' },
  { sel: '#plan', ax: 0, ay: 1, dx: 111, dy: -2.2, h: 17, clip: 'duo_idea' },
  { sel: '#flow .flow-wrap', ax: 0, ay: 0, dx: 0, dy: .4, h: 26, clip: 'duo_guide_wave', walk: [.36, .84] },
  { sel: '#scope', ax: 0, ay: 1, dx: 114, dy: -2.2, h: 17, clip: 'duo_read' },
  { sel: '#faq', ax: 0, ay: 1, dx: 110, dy: -2.2, h: 20, clip: 'duo_consult' },
  { sel: '.ct-window', ax: 0, ay: 1, dx: 66, dy: .6, h: 30, clip: 'duo_guide_wave', scroll: true },
];
const DUO_SP = [
  { sel: '#top .lead', ax: 0, ay: 0, dx: 9, dy: -.6, h: 10, clip: 'duo_hero' },
  { sel: '#message', ax: 1, ay: 0, dx: -7, dy: 16, h: 8, clip: 'duo_guide' },
  { sel: '#numbers', ax: 1, ay: 0, dx: -8, dy: 16, h: 8, clip: 'duo_guts' },
  { sel: '#engine', ax: .5, ay: 1, dx: 0, dy: -12, h: 12, clip: 'duo_laptop' },
  { sel: '#works', ax: .5, ay: 0, dx: 0, dy: 65, h: 11, clip: 'duo_creative' },
  { sel: '#plan', ax: 1, ay: 0, dx: -8, dy: 16, h: 8, clip: 'duo_idea' },
  { sel: '#flow', ax: 1, ay: 0, dx: -9, dy: 24.5, h: 11, clip: 'duo_guide_wave' },
  { sel: '#scope', ax: 1, ay: 0, dx: -7, dy: 16, h: 8, clip: 'duo_read' },
  { sel: '#faq', ax: .5, ay: 1, dx: 6, dy: -1.5, h: 13, clip: 'duo_consult' },
  { sel: '.ct-window', ax: 1, ay: 1, dx: -11, dy: .4, h: 16, clip: 'duo_guide_wave', scroll: true },
];
const CASTS = {
  kawacchi: [KAWACCHI_PC, KAWACCHI_SP],
  icchy: [ICCHY_PC, ICCHY_SP],
  duo: [DUO_PC, DUO_SP],
};
const CAST = (document.currentScript && document.currentScript.dataset.cast) || 'kawacchi';
const IDLE = .22;   // 止まっている間に進む速さ（1秒あたりのくり返し回数）
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k) => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function attach(state) {
  const sp = matchMedia('(max-width: 1023px)').matches;
  const table = (CASTS[CAST] || CASTS.kawacchi)[sp ? 1 : 0];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'seq-chara';
  el.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas');
  el.appendChild(cv);
  document.body.appendChild(el);
  const ctx = cv.getContext('2d');

  // ---------- コマの画像 ----------
  let clips = null;
  const imgs = {};
  fetch('assets/img/seq/clips.json').then((r) => r.json()).then((j) => { clips = j; want(state.current); }).catch(() => {});
  // 画像の展開は createImageBitmap でメインの処理の外で行う（canvas に初めて描くときに展開し直して止まるのを防ぐ）
  function load(name) {
    if (!clips || !clips[name] || imgs[name]) return;
    const pack = { im: null, ready: false };
    imgs[name] = pack;
    fetch(clips[name].file).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bm) => {
      if (imgs[name] !== pack) { bm.close(); return; }
      pack.im = bm; pack.ready = true;
    }).catch(() => {});
  }
  // いまと前後のシーンの分だけ持つ（外したものはすぐメモリを返す）
  function want(i) {
    if (!clips) return;
    const keep = new Set([i - 1, i, i + 1].map((k) => table[k] && table[k].clip).filter(Boolean));
    keep.forEach(load);
    Object.keys(imgs).forEach((n) => {
      if (keep.has(n) || table[st.show] && table[st.show].clip === n) return;
      if (imgs[n].im) imgs[n].im.close();
      delete imgs[n];
    });
  }

  // ---------- 立ち位置 ----------
  let rem = 10;
  const rects = [];
  function measure() {
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
    rects.length = 0;
  }
  function rectOf(i) {
    if (rects[i]) return rects[i];
    const d = table[i], e = document.querySelector(d.sel);
    const r = e ? e.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    rects[i] = { left: r.left, top: r.top + (d.scroll ? scrollY : 0), width: r.width, height: r.height };
    return rects[i];
  }
  function target(i, p) {
    const d = table[i], r = rectOf(i);
    const ax = d.walk ? d.walk[0] + (d.walk[1] - d.walk[0]) * clamp(p * 1.15 - .05) : d.ax;
    return {
      x: r.left + ax * r.width + d.dx * rem,
      y: r.top - (d.scroll ? scrollY : 0) + d.ay * r.height + d.dy * rem,
      h: d.h * rem,
    };
  }
  measure();
  addEventListener('resize', measure);

  // ---------- 動き ----------
  const st = { x: 0, y: 0, h: 0, cur: -1, show: -1, travel: null, land: 1, t: 0, last: performance.now(), on: false, drawn: '' };
  let size = '';
  function startTravel(i, intro) {
    const to = target(i, state.progress);
    st.travel = {
      t: 0, dur: intro ? 1.1 : (reduce ? .01 : 1.0), intro,
      fx: intro ? to.x : st.x, fy: intro ? to.y - innerHeight * .5 : st.y, fh: intro ? to.h : st.h,
      hop: intro ? 0 : Math.min(innerHeight * .2, 50 + Math.hypot(to.x - st.x, to.y - st.y) * .2),
    };
    if (intro) { st.x = to.x; st.h = to.h; st.show = i; }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - st.last) / 1000, .05);
    st.last = now;
    if (!st.on) return;
    st.t += dt;
    const i = state.current;
    if (i !== st.cur) { st.cur = i; want(i); startTravel(i, false); }
    const goal = target(i, state.progress);

    // 位置：移動中は弧を描いて跳ぶ（途中で次の動きに切り替える）、着いたら目標にゆっくり寄る
    if (st.travel) {
      const tr = st.travel;
      tr.t += dt;
      const k = clamp(tr.t / tr.dur);
      if (tr.intro) {
        // 上から落ちてきて、2回はずむ
        const b = k < .55 ? 1 - Math.pow(k / .55, 2) : k < .8 ? Math.sin((k - .55) / .25 * Math.PI) * .12 : Math.sin((k - .8) / .2 * Math.PI) * .03;
        st.x = goal.x; st.y = goal.y - b * innerHeight * .5;
      } else {
        const e = ease(k);
        st.x = tr.fx + (goal.x - tr.fx) * e;
        st.y = tr.fy + (goal.y - tr.fy) * e - Math.sin(Math.PI * k) * tr.hop;
        st.h = tr.fh + (goal.h - tr.fh) * e;
        if (k > .5) st.show = i;
      }
      if (k >= 1) { st.travel = null; st.land = 0; st.show = i; }
    } else {
      const f = Math.min(1, dt * 6);
      st.x += (goal.x - st.x) * f; st.y += (goal.y - st.y) * f; st.h += (goal.h - st.h) * f;
    }

    // コマ：スクロールの進み具合＋止まっている間の進み
    const d = table[st.show] || table[i];
    const c = clips && clips[d.clip];
    const pack = c && imgs[d.clip];
    if (c && pack && pack.ready) {
      const loops = d.loops || 2;
      const pos = (state.progress * loops + (reduce ? 0 : st.t * IDLE)) % 1;
      const f = Math.min(c.frames - 1, Math.floor(pos * c.frames));
      const key = d.clip + f;
      if (cv.width !== c.cw || cv.height !== c.ch) { cv.width = c.cw; cv.height = c.ch; st.drawn = ''; }
      if (key !== st.drawn) {
        ctx.clearRect(0, 0, c.cw, c.ch);
        ctx.drawImage(pack.im, (f % c.cols) * c.cw, Math.floor(f / c.cols) * c.ch, c.cw, c.ch, 0, 0, c.cw, c.ch);
        st.drawn = key;
      }
      // 大きさ（シーンが変わったときだけ）
      const w = Math.round(st.h * c.cw / c.ch), h = Math.round(st.h);
      const sz = w + 'x' + h;
      if (sz !== size) { el.style.width = w + 'px'; el.style.height = h + 'px'; size = sz; }
    }

    // 着地でつぶれて戻る
    if (st.land < 1) st.land = Math.min(1, st.land + dt / .45);
    const sq = reduce ? 0 : Math.sin(st.land * Math.PI) * (1 - st.land) * .5;
    const w = parseFloat(el.style.width) || 0, h = parseFloat(el.style.height) || 0;
    const foot = c && c.foot ? c.foot * h : 0;   // コマの下の透明な余白の分だけ下げる
    el.style.transform = `translate3d(${(st.x - w / 2).toFixed(1)}px, ${(st.y - h + foot).toFixed(1)}px, 0) scale(${(1 + sq * .5).toFixed(3)}, ${(1 - sq).toFixed(3)})`;
  }
  requestAnimationFrame(frame);

  return {
    // オープニングのあとに、上から落ちてくる
    intro(delay = 0) {
      setTimeout(() => {
        measure();
        st.cur = state.current;
        want(st.cur);
        startTravel(st.cur, true);
        st.on = true;
        el.classList.add('is-on');
      }, delay * 1000);
    },
  };
}

window.SeqChara = { attach };
})();
