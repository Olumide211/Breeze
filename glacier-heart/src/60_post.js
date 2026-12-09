// POST: HDR (half-float) chain — Render → N8AO → Bloom → GodRays (moon, exterior) → DOF (+ grade: exposure,
// ACES filmic, teal/amber split grade, vignette, grain, fade) → Chromatic aberration → SMAA.
// CA and DOF are convolution effects, so each lives in its own EffectPass.

const POST = {};

const GRADE_FRAG = /* glsl */`
uniform float uExposure, uFade, uFrame, uVignette, uGrain, uSat, uContrast;
uniform vec3 uLift, uGain, uShadowTint, uHiTint;
vec3 acesFitted( vec3 v ) {
  // Hill's ACES fit (RRT + ODT), operating in linear sRGB primaries via the AP1-ish input/output matrices
  const mat3 ACESIn = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 );
  const mat3 ACESOut = mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 );
  v = ACESIn * v;
  vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
  vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
  v = ACESOut * ( a / b );
  return clamp( v, 0.0, 1.0 );
}
float hash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  vec3 c = inputColor.rgb * uExposure * vec3( 0.93, 0.98, 1.06 );   // cool night white balance
  c = acesFitted( c * 1.15 );
  // split-tone grade: teal shadows, warm highlights (keeps the lantern amber)
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( c, c * uShadowTint, ( 1.0 - smoothstep( 0.0, 0.45, l ) ) * 0.55 );
  c = mix( c, c * uHiTint, smoothstep( 0.45, 1.0, l ) * 0.35 );
  c = uGain * ( c + uLift * ( 1.0 - c ) );
  c = mix( vec3( l ), c, uSat );
  c = clamp( ( c - 0.5 ) * uContrast + 0.5, 0.0, 1.0 );
  // vignette
  vec2 d = ( uv - 0.5 ) * vec2( 1.0, 0.82 );
  c *= mix( 1.0, smoothstep( 0.95, 0.25, length( d ) ), uVignette );
  // film grain (seeded by the frame number → deterministic), stronger in the shadows
  float g = hash12( uv * resolution + uFrame * 17.13 ) + hash12( uv * resolution * 1.37 + uFrame * 3.71 ) - 1.0;
  c += g * uGrain * ( 0.35 + 0.65 * ( 1.0 - l ) );
  outputColor = vec4( max( c, 0.0 ) * uFade, inputColor.a );
}`;

class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', GRADE_FRAG, {
      uniforms: new Map([
        ['uExposure', new THREE.Uniform(1)], ['uFade', new THREE.Uniform(1)], ['uFrame', new THREE.Uniform(0)],
        ['uVignette', new THREE.Uniform(0.55)], ['uGrain', new THREE.Uniform(0.018)], ['uSat', new THREE.Uniform(0.9)], ['uContrast', new THREE.Uniform(1.05)],
        ['uLift', new THREE.Uniform(new THREE.Vector3(0.006, 0.012, 0.02))], ['uGain', new THREE.Uniform(new THREE.Vector3(1.0, 1.0, 1.0))],
        ['uShadowTint', new THREE.Uniform(new THREE.Vector3(0.84, 1.0, 1.12))], ['uHiTint', new THREE.Uniform(new THREE.Vector3(1.06, 1.0, 0.92))],
      ]),
    });
  }
}

function setupPost() {
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0, stencilBuffer: false });
  POST.composer = composer;
  composer.addPass(new RenderPass(scene, camera));

  const ao = new N8AOPostPass(scene, camera, OUT_W, OUT_H);
  Object.assign(ao.configuration, { aoRadius: 0.7, distanceFalloff: 0.45, intensity: 1.25, halfRes: true, depthAwareUpsampling: true, aoSamples: 8, denoiseSamples: 4, denoiseRadius: 8, gammaCorrection: false, accumulate: false, color: new THREE.Color(0, 0, 0) });
  composer.addPass(ao); POST.ao = ao;

  POST.bloom = new BloomEffect({ intensity: 1.15, luminanceThreshold: 0.72, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.72, levels: 7 });
  composer.addPass(new EffectPass(camera, POST.bloom));

  POST.god = new GodRaysEffect(camera, ENV.moonMesh, { density: 0.9, decay: 0.88, weight: 0.12, exposure: 0.22, samples: 48, clampMax: 1.0, resolutionScale: 0.5, kernelSize: KernelSize.SMALL, blur: true });
  POST.godPass = new EffectPass(camera, POST.god); composer.addPass(POST.godPass);

  POST.dof = new DepthOfFieldEffect(camera, { worldFocusDistance: 6, worldFocusRange: 6, bokehScale: 2.2, resolutionScale: 0.5 });
  POST.grade = new GradeEffect();
  composer.addPass(new EffectPass(camera, POST.dof, POST.grade));

  POST.ca = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0006, 0.0004), radialModulation: true, modulationOffset: 0.25 });
  composer.addPass(new EffectPass(camera, POST.ca));

  POST.smaa = new SMAAEffect({ preset: SMAAPreset.HIGH });
  composer.addPass(new EffectPass(camera, POST.smaa));
  composer.setSize(OUT_W, OUT_H, !RENDER_MODE);
}
function resizePost(w, h) { POST.composer.setSize(w, h); }

// focus: the lantern by default, the shard racks when one is close, the ice wall while it cracks
function focusFor(T) {
  const cp = camera.position;
  let d = LIGHTS.lantern.position.distanceTo(cp), range = 6 + d * 1.2;
  if (T > 39.2 && T < 44.55) { const dw = CHAMBER.wall.impact.distanceTo(cp); const w = smoothstep(39.2, 40.0, T) * (1 - smoothstep(44.4, 44.55, T)); d = lerp(d, dw, w * 0.6); range = lerp(range, dw * 0.9, w); }
  if (T >= 44.6) range *= 1.8;            // the open lake: deep focus
  if (T >= 54) { d = lerp(d, 60, smoothstep(54, 56.6, T)); range = lerp(range, 120, smoothstep(54, 56.6, T)); }
  return [d, range];
}

const _moonNdc = new THREE.Vector3();
function renderPost(T, frame, play = false) {
  if (!play && T >= TL.EVENTS.fade[1]) { renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 1); renderer.clear(); return; }   // exactly black after the fade
  const exterior = !POSE.camInCave;
  // god rays only when the moon is on (or just off) screen: with the source behind or far outside the frame the
  // radial blur smears the whole sky and snow into a flat, bright wash
  _moonNdc.copy(ENV.moonMesh.position).project(camera);
  const onScreen = _moonNdc.z < 1 ? 1 - smoothstep(1.05, 1.5, Math.max(Math.abs(_moonNdc.x), Math.abs(_moonNdc.y))) : 0;
  POST.god.godRaysMaterial.weight = 0.12 * onScreen;
  // and only over the lake: on the glacier the moon sits behind the ice cliff, where unoccluded rays read as a wash
  POST.godPass.enabled = exterior && ENV.moonMesh.visible && onScreen > 0 && T >= TL.EVENTS.breakout - 0.001;
  if (DEBUG_FLAG === 'noao') POST.ao.enabled = false;
  if (DEBUG_FLAG === 'nogod') POST.godPass.enabled = false;
  if (DEBUG_FLAG === 'noaurora') AURORA.group.visible = false;
  if (DEBUG_FLAG === 'noribbons') AURORA.ribbons.forEach((r) => { r.visible = false; });
  if (DEBUG_FLAG === 'nohaze') AURORA.haze.visible = false;
  if (DEBUG_FLAG === 'nobloom') POST.bloom.intensity = 0;
  const [fd, fr] = focusFor(T);
  POST.dof.cocMaterial.worldFocusDistance = fd; POST.dof.cocMaterial.worldFocusRange = fr;
  POST.dof.bokehScale = T < 6.5 ? 1.0 : T < 44.6 ? 0.75 : 0.85;
  if (DEBUG_FLAG === 'nodof') POST.dof.bokehScale = 0;
  const U = POST.grade.uniforms;
  U.get('uExposure').value = TL.exposureAt(play ? Math.min(T, 56) : T);
  U.get('uFade').value = play ? 1 : TL.pictureFadeAt(T);
  U.get('uFrame').value = frame % 4096;
  // CA: subtle always, peaks at the breakout and decays by 46 s
  const kb = T - TL.EVENTS.breakout;
  const ca = 0.0005 + (kb >= 0 ? 0.0045 * Math.exp(-kb * 2.2) : 0) + (T > 44.3 && T < 44.6 ? 0.0015 * (T - 44.3) / 0.3 : 0);
  POST.ca.offset.set(ca, ca * 0.6);
  POST.bloom.intensity = 1.15 + (kb >= 0 && kb < 1.5 ? 1.2 * Math.exp(-kb * 2.5) : 0);
  POST.composer.render(1 / TL.FPS);
}
