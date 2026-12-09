// OVERLAY: HUD "SHARDS nn / 16" (Marcellus, top-left), the title "GLACIER HEART" (Cinzel 600) and the credit
// (Marcellus). Drawn on a 2D canvas → CanvasTexture → full-screen quad composited after post-processing.

const OVL = { canvas: null, ctx: null, tex: null, scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), extra: null, lastKey: '' };

async function loadFonts() {
  const faces = [
    new FontFace('Cinzel', 'url(assets/fonts/Cinzel%5Bwght%5D.ttf)', { weight: '400 900' }),
    new FontFace('Marcellus', 'url(assets/fonts/Marcellus-Regular.ttf)'),
  ];
  for (const f of faces) { await f.load(); document.fonts.add(f); }
  await document.fonts.load('600 118px Cinzel'); await document.fonts.load('30px Marcellus');
  await document.fonts.ready;
}

function setupOverlay() {
  OVL.canvas = document.createElement('canvas'); OVL.ctx = OVL.canvas.getContext('2d');
  OVL.tex = new THREE.CanvasTexture(OVL.canvas); OVL.tex.colorSpace = THREE.SRGBColorSpace; OVL.tex.minFilter = OVL.tex.magFilter = THREE.LinearFilter; OVL.tex.generateMipmaps = false;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: OVL.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, premultipliedAlpha: false }));
  OVL.scene.add(quad);
  resizeOverlay(OUT_W, OUT_H);
}
function resizeOverlay(w, h) { OVL.canvas.width = w; OVL.canvas.height = h; OVL.lastKey = ''; }

/** Spaced text: canvas letterSpacing adds trailing space after the last glyph; compensate when centring. */
function spacedText(ctx, str, x, y, spacingPx, align = 'left') {
  ctx.letterSpacing = spacingPx + 'px';
  const w = ctx.measureText(str).width - spacingPx;
  const x0 = align === 'center' ? x - w / 2 : x;
  ctx.textAlign = 'left'; ctx.fillText(str, x0, y);
  return w;
}

function drawHUD(ctx, T, k) {
  const E = TL.EVENTS;
  const a = smoothstep(E.hudIn[0], E.hudIn[1], T) * (1 - smoothstep(E.hudOut[0], E.hudOut[1], T));
  if (a <= 0.001) return;
  const n = TL.shardsCollected(T);
  // pulse after each pickup
  let pulse = 0; for (const s of TL.SHARDS) { const d = T - s.T; if (d >= 0 && d < 0.5) pulse = Math.max(pulse, Math.exp(-d * 7) * (1 - d / 0.5)); }
  const px = 26 * k, x = 64 * k, y = 74 * k;
  ctx.save();
  ctx.font = `${px}px Marcellus`; ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = a * 0.92;
  ctx.shadowColor = 'rgba(0,10,25,0.75)'; ctx.shadowBlur = 10 * k; ctx.shadowOffsetY = 2 * k;
  ctx.fillStyle = '#e6f3ff';
  const label = 'SHARDS ';
  const wl = spacedText(ctx, label, x, y, px * 0.28) + px * 0.28;
  // the number scales on pickup (about its own centre)
  const num = String(n).padStart(2, '0');
  ctx.save();
  const sc = 1 + 0.22 * pulse; const nx = x + wl, nw = ctx.measureText(num).width;
  ctx.translate(nx + nw / 2, y - px * 0.35); ctx.scale(sc, sc); ctx.translate(-(nx + nw / 2), -(y - px * 0.35));
  if (pulse > 0) { ctx.shadowColor = `rgba(120,230,255,${0.9 * pulse})`; ctx.shadowBlur = 22 * k * pulse; ctx.shadowOffsetY = 0; ctx.fillStyle = `rgb(${230 - 60 * pulse | 0},${243 + 12 * pulse | 0},255)`; }
  const wn = spacedText(ctx, num, nx, y, px * 0.28) + px * 0.28;
  ctx.restore();
  spacedText(ctx, ' / 16', nx + wn, y, px * 0.28);
  ctx.restore();
}

function drawTitle(ctx, T, k, W, H) {
  const E = TL.EVENTS;
  if (T < E.title - 0.6) return;
  // a few very faint drifting snow motes on black (≤ 8 % opacity), deterministic
  const rng = TL.mulberry32(TL.SEED ^ 0x7171);
  ctx.save();
  const ma = smoothstep(57.0, 57.8, T);
  for (let i = 0; i < 46; i++) {
    const x0 = rng() * W, y0 = rng() * H, sp = 8 + rng() * 22, r = (1 + rng() * 2.4) * k, ph = rng() * 6.28, op = 0.025 + rng() * 0.055;
    const t = T - 56.0;
    const x = (x0 + Math.sin(t * 0.4 + ph) * 18 * k + W) % W, y = (y0 + t * sp * k) % H;
    ctx.globalAlpha = op * ma; ctx.fillStyle = '#dcecff';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // title: fade in 57.4 → 58.6 with a slow, gentle tracking-out
  const ta = easeOut(clamp((T - E.title) / (E.titleFull - E.title), 0, 1));
  if (ta > 0) {
    const px = 118 * k, cy = H * 0.5 - 6 * k;
    const spacing = px * (0.30 + 0.015 * clamp((T - E.title) / 2.6, 0, 1));
    ctx.font = `600 ${px}px Cinzel`; ctx.textBaseline = 'middle';
    // very soft aurora-tinted halo
    ctx.globalAlpha = 0.22 * ta; ctx.shadowColor = 'rgba(80,255,200,0.9)'; ctx.shadowBlur = 70 * k; ctx.fillStyle = 'rgba(120,255,215,0.10)';
    spacedText(ctx, 'GLACIER HEART', W / 2, cy, spacing, 'center');
    // icy cyan glow
    ctx.globalAlpha = 0.65 * ta; ctx.shadowColor = 'rgba(140,225,255,0.85)'; ctx.shadowBlur = 24 * k; ctx.fillStyle = '#eaf6ff';
    spacedText(ctx, 'GLACIER HEART', W / 2, cy, spacing, 'center');
    // crisp face
    ctx.globalAlpha = ta; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.fillStyle = '#eaf6ff';
    spacedText(ctx, 'GLACIER HEART', W / 2, cy, spacing, 'center');
  }
  // credit: 58.6 → 59.4, 60 % opacity
  const ca = easeOut(clamp((T - E.credit) / (E.creditFull - E.credit), 0, 1));
  if (ca > 0) {
    const px = 30 * k;
    ctx.font = `${px}px Marcellus`; ctx.textBaseline = 'middle'; ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.6 * ca; ctx.fillStyle = '#eaf6ff';
    spacedText(ctx, `Breeze × ${MODEL_LABEL}`, W / 2, H * 0.5 + 104 * k, px * 0.40, 'center');
  }
  ctx.restore();
}
function easeOut(t) { return 1 - (1 - t) * (1 - t); }

function renderOverlay(T, frame) {
  const ctx = OVL.ctx, W = OVL.canvas.width, H = OVL.canvas.height, k = H / 1080;
  ctx.clearRect(0, 0, W, H);
  if (MODE === 'play') { if (OVL.extra) OVL.extra(ctx, k, W, H); }
  else { drawHUD(ctx, T, k); drawTitle(ctx, T, k, W, H); }
  OVL.tex.needsUpdate = true;
  const ac = renderer.autoClear; renderer.autoClear = false;
  renderer.setRenderTarget(null); renderer.render(OVL.scene, OVL.cam);
  renderer.autoClear = ac;
}
