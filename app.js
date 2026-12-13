(() => {
  'use strict';

  // ---------- settings (edit freely) ----------
  const params = new URLSearchParams(location.search);
  const SECONDS = Math.max(2, parseFloat(params.get('t')) || 7); // seconds per photo; override with ?t=5
  const FADE_MS = 1600;                                          // keep in step with --fade in style.css

  const TITLE_CARD = {
    type: 'card', seconds: 6,
    html: '<p class="eyebrow">2008 &ndash; 2026</p><h2>Harry</h2><p class="sub">Eighteen years</p>',
  };
  const END_CARD = {
    type: 'card', seconds: 14,
    html: '<p class="eyebrow">Happy Birthday</p><div class="big18">18</div><p class="sub">Harry</p>',
  };

  // ---------- elements & state ----------
  const stage = document.getElementById('stage');
  const intro = document.getElementById('intro');
  const startBtn = document.getElementById('start');
  const statusEl = document.getElementById('status');
  const controls = document.getElementById('controls');
  const countEl = document.getElementById('count');
  const progress = document.getElementById('progress');
  const bar = document.getElementById('bar');

  const videoEl = document.createElement('video');
  videoEl.className = 'media';
  videoEl.playsInline = true;
  videoEl.setAttribute('playsinline', '');
  videoEl.setAttribute('webkit-playsinline', '');
  videoEl.preload = 'auto';

  const musicEl = new Audio();
  musicEl.preload = 'auto';

  let slides = [];
  let music = [];
  let musicIdx = 0;
  let index = -1;
  let seq = 0;
  let timer = null;
  let paused = false;
  let started = false;
  let slideStart = 0;
  let slideLeft = 0;
  let kbFlip = false;
  let wakeLock = null;
  let unlocking = false;
  const cache = new Map();

  // ---------- loading ----------
  function loadImage(src) {
    if (!cache.has(src)) {
      const img = new Image();
      img.decoding = 'async';
      const p = new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not load ' + src));
      }).then(() => (img.decode ? img.decode().catch(() => {}) : null)).then(() => img);
      img.src = src;
      cache.set(src, p);
      p.catch(() => cache.delete(src));
    }
    return cache.get(src);
  }

  function withTimeout(p, ms) {
    return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  }

  function preloadAround(i) {
    const keep = new Set();
    for (let k = -1; k <= 2; k++) {
      const s = slides[(i + k + slides.length) % slides.length];
      if (s && s.type === 'image') {
        keep.add(s.src);
        if (k > 0) loadImage(s.src).catch(() => {});
      }
    }
    // free memory on the iPad: forget decoded images we are not near
    for (const src of cache.keys()) if (!keep.has(src)) cache.delete(src);
  }

  async function init() {
    try {
      const res = await fetch('manifest.json', { cache: 'no-store' });
      const m = await res.json();
      slides = [TITLE_CARD, ...(m.slides || []), END_CARD];
      music = m.music || [];
      const photos = (m.slides || []).length;
      statusEl.textContent = photos + ' photos' + (music.length ? ' · with music' : '');
      startBtn.disabled = false;
      const first = slides.find(s => s.type === 'image');
      if (first) loadImage(first.src).catch(() => {});
    } catch (e) {
      statusEl.textContent = 'Could not load the photo list. Check your connection and reload.';
    }
  }

  // ---------- showing slides ----------
  function buildSlide(s, img) {
    const el = document.createElement('div');
    el.className = 'slide';

    if (s.type === 'card') {
      el.classList.add('card');
      const inner = document.createElement('div');
      inner.className = 'card-inner';
      inner.innerHTML = s.html;
      el.appendChild(inner);
      return el;
    }

    if (s.type === 'image') {
      const bg = img.cloneNode();
      bg.className = 'bg';
      bg.alt = '';
      img.className = 'media kb';
      img.alt = s.year ? 'Harry, ' + s.year : 'Harry';
      kbFlip = !kbFlip;
      const zoomIn = kbFlip;
      img.style.setProperty('--s0', zoomIn ? '1' : '1.07');
      img.style.setProperty('--s1', zoomIn ? '1.07' : '1');
      img.style.setProperty('--ox', (35 + Math.random() * 30).toFixed(0) + '%');
      img.style.setProperty('--oy', (30 + Math.random() * 30).toFixed(0) + '%');
      img.style.setProperty('--life', (SECONDS + (FADE_MS * 2) / 1000) + 's');
      el.append(bg, img);
    } else {
      el.appendChild(videoEl);
    }

    if (s.year) {
      const y = document.createElement('div');
      y.className = 'year';
      y.textContent = s.year;
      el.appendChild(y);
    }
    return el;
  }

  async function go(n) {
    if (!slides.length) return;
    const i = ((n % slides.length) + slides.length) % slides.length;
    const token = ++seq;
    clearTimeout(timer);
    stopVideo();

    const s = slides[i];
    let img = null;
    if (s.type === 'image') {
      try {
        img = await withTimeout(loadImage(s.src), 20000);
        // an <img> can only be in one place; take a fresh one if it is still on screen
        if (img.isConnected) img = img.cloneNode();
      } catch (e) {
        console.warn(e);
        if (token === seq) go(i + 1);
        return;
      }
    } else if (s.type === 'video') {
      videoEl.src = s.src;
    }
    if (token !== seq) return; // user moved on while we were loading

    index = i;
    const el = buildSlide(s, img);
    stage.appendChild(el);
    void el.offsetWidth; // commit initial state so the fade runs
    el.classList.add('in');
    for (const old of [...stage.children]) {
      if (old !== el && !old.dataset.leaving) {
        old.dataset.leaving = '1';
        old.classList.remove('in');
        setTimeout(() => old.remove(), FADE_MS + 200);
      }
    }
    bar.style.width = (slides.length > 1 ? (i / (slides.length - 1)) * 100 : 100) + '%';
    countEl.textContent = (i + 1) + ' / ' + slides.length;
    preloadAround(i);

    if (s.type === 'video') {
      playVideo(token);
    } else {
      schedule((s.seconds || SECONDS) * 1000);
      resumeMusic();
    }
    if (paused) el.classList.add('paused');
  }

  function schedule(ms) {
    clearTimeout(timer);
    slideStart = performance.now();
    slideLeft = ms;
    if (!paused) timer = setTimeout(() => go(index + 1), ms);
  }

  function playVideo(token) {
    pauseMusic();
    videoEl.onended = () => { if (token === seq) go(index + 1); };
    videoEl.onerror = () => { if (token === seq) go(index + 1); };
    if (paused) return;
    // watchdog: if the video stalls and never fires 'ended', move on anyway so the loop never stops
    clearTimeout(timer);
    const left = isFinite(videoEl.duration) && videoEl.duration > 0
      ? (videoEl.duration - videoEl.currentTime) * 1000 + 4000 : 60000;
    timer = setTimeout(() => { if (token === seq) go(index + 1); }, left);
    videoEl.muted = false;
    const p = videoEl.play();
    if (p && p.catch) {
      p.catch(() => { // sound not allowed: play silently rather than stall
        videoEl.muted = true;
        videoEl.play().catch(() => { if (token === seq) schedule(SECONDS * 1000); });
      });
    }
  }

  function stopVideo() {
    videoEl.onended = videoEl.onerror = null;
    if (!videoEl.paused && !unlocking) videoEl.pause();
  }

  // ---------- music (optional: drop audio files in music/) ----------
  function startMusic() {
    if (!music.length) return;
    musicEl.src = music[musicIdx % music.length];
    musicEl.onended = () => { musicIdx++; startMusic(); };
    musicEl.play().catch(() => {});
  }
  function pauseMusic() { if (music.length && !musicEl.paused) musicEl.pause(); }
  function resumeMusic() { if (music.length && !paused && musicEl.paused && musicEl.src) musicEl.play().catch(() => {}); }

  // ---------- controls ----------
  function setPaused(p) {
    paused = p;
    const cur = stage.lastElementChild;
    const s = slides[index];
    if (paused) {
      clearTimeout(timer);
      slideLeft = Math.max(0, slideLeft - (performance.now() - slideStart));
      if (cur) cur.classList.add('paused');
      if (s && s.type === 'video') videoEl.pause();
      pauseMusic();
    } else {
      if (cur) cur.classList.remove('paused');
      if (s && s.type === 'video') { playVideo(seq); } else { schedule(Math.max(1500, slideLeft)); resumeMusic(); }
    }
    controls.classList.toggle('is-paused', paused);
  }

  // Controls stay hidden; a tap reveals them and they fade away again on their own.
  // While paused they stay up, so it is obvious how to carry on.
  let controlsTimer = null;
  function showControls() {
    controls.classList.add('show');
    progress.classList.add('show');
    clearTimeout(controlsTimer);
    controlsTimer = setTimeout(hideControls, 3500);
  }
  function hideControls() {
    clearTimeout(controlsTimer);
    if (paused) return;
    controls.classList.remove('show');
    progress.classList.remove('show');
  }

  function next() { go(index + 1); }
  function prev() { go(index - 1); }

  controls.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'prev') prev();
    else if (act === 'next') next();
    else if (act === 'restart') go(0);
    else if (act === 'toggle') setPaused(!paused);
    showControls();
  });

  // Swipe left/right anywhere to move; a plain tap shows or hides the controls.
  let down = null;
  stage.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  stage.addEventListener('pointerup', e => {
    if (!down || !started) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    down = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { dx < 0 ? next() : prev(); return; }
    if (Math.abs(dx) > 20 || Math.abs(dy) > 20) return;
    if (controls.classList.contains('show') && !paused) hideControls(); else showControls();
  });

  document.addEventListener('keydown', e => {
    if (!started) { if (e.key === 'Enter' || e.key === ' ') start(); return; }
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') prev();
    else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); showControls(); }
    else if (e.key === 'f') fullscreen();
  });

  // ---------- starting ----------
  function fullscreen() {
    const d = document.documentElement;
    const req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (req && !(document.fullscreenElement || document.webkitFullscreenElement)) {
      try { const r = req.call(d); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not supported */ }
    }
  }

  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) { /* not supported */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && started) keepAwake();
  });

  function start() {
    if (started || !slides.length) return;
    started = true;
    fullscreen();
    keepAwake();
    // iOS only lets media play with sound if it was started from a tap: unlock the video now
    const firstVideo = slides.find(s => s.type === 'video');
    if (firstVideo) {
      unlocking = true;
      videoEl.src = firstVideo.src;
      videoEl.muted = false;
      const p = videoEl.play();
      const done = () => { unlocking = false; if (slides[index] && slides[index].type !== 'video') videoEl.pause(); };
      if (p && p.then) p.then(done, done); else done();
    }
    startMusic();
    intro.classList.add('gone');
    go(0);
  }

  startBtn.addEventListener('click', start);
  init().then(() => { if (params.has('autostart')) start(); });
})();
