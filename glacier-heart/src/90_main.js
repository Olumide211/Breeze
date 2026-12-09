// MAIN: initialisation, render-mode API (window.renderFrame), interactive loop, mode switching.

const camera = new THREE.PerspectiveCamera(55, OUT_W / OUT_H, 0.1, 9000);
scene.add(camera);
let MODE = 'cinematic';          // 'cinematic' | 'play'
let READY = false;
const STATS = { frameMs: 0 };

async function init() {
  setLoading('loading assets…');
  await Promise.all([preloadAll(), setupEnvironment(), loadFonts()]);
  setLoading('building world…');
  setupLights();
  buildWorld();
  setupPost();
  setupOverlay();
  precomputeRigs();
  // warm-up: compile every material from a few viewpoints so the first captured frame is complete
  for (const t of [3, 9, 22, 36, 44.8, 50]) { updateWorld(t, Math.round(t * 30)); renderer.compile(scene, camera); }
  READY = true;
  setLoading('');
  document.getElementById('loading').classList.add('hidden');
  window.__ready = true;
}

/** Deterministic frame render: everything is a function of T = n / 30. */
function renderAt(T, frame) {
  const t0 = performance.now();      // timing only (never feeds the image)
  updateWorld(T, frame);
  renderPost(T, frame);
  renderOverlay(T, frame);
  STATS.frameMs = performance.now() - t0;
}
window.renderFrame = (n) => { renderAt(n / TL.FPS, n); return STATS.frameMs; };
window.renderTime = (T) => { renderAt(T, Math.round(T * TL.FPS)); return STATS.frameMs; };
window.getCamera = () => camera.position.toArray();
window.getState = () => ({ mode: MODE, s: PLAY.s, lat: PLAY.lat, speed: PLAY.speed, score: PLAY.score, shards: PLAY.shards, energy: PLAY.energy, broke: PLAY.broke, finished: PLAY.finished });
window.playJump = (s) => { PLAY.s = s; };   // test hook (PLAY only)
window.getDebug = () => ({ moonDir: ENV.moonDir.toArray(), rotY: ENV.rotY, moonPx: ENV.moonPixel, moonEl: ENV.moonElevationDeg, info: renderer.info.render, programs: renderer.info.programs?.length, ms: STATS.frameMs });

// ---------------------------------------------------------------- interactive loop (not used by ?render=1)
let cineStartWall = null, cinePausedT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (!READY) return;
  if (MODE === 'play') { playStep(now); return; }
  let T;
  if (FIXED_T !== null) T = FIXED_T;
  else if (cineStartWall === null) T = 0;
  else T = ((now - cineStartWall) / 1000) % 60;
  renderAt(T, Math.floor(T * TL.FPS));
  liveAudioTick(T);
}

init().then(() => {
  if (RENDER_MODE) return;
  const startEl = document.getElementById('start');
  if (FIXED_T === null) startEl.classList.remove('hidden');
  const begin = () => {
    startEl.classList.add('hidden');
    startLiveAudio();
    cineStartWall = performance.now();
    if (START_PLAY) enterPlay();
  };
  startEl.addEventListener('click', begin, { once: true });
  addEventListener('keydown', (e) => {
    if (!startEl.classList.contains('hidden')) begin();
    if (e.code === 'KeyC') { if (MODE === 'play') exitPlay(); else enterPlay(); }
    playKey(e, true);
  });
  addEventListener('keyup', (e) => playKey(e, false));
  addEventListener('resize', () => {
    const w = innerWidth, h = innerHeight; OUT_W = w; OUT_H = h; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); resizePost(w, h); resizeOverlay(w, h);
  });
  requestAnimationFrame(loop);
}).catch((e) => { console.error(e); setLoading('ERROR: ' + e.message); window.__error = String(e.stack || e); });
