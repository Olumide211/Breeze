// BOOT: imports, URL parameters, renderer, global shader-chunk patches, asset loaders.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, GodRaysEffect, DepthOfFieldEffect, SMAAEffect, SMAAPreset,
  ChromaticAberrationEffect, Effect, BlendFunction, KernelSize, DepthCopyPass, Pass,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import * as TL from './timeline.mjs';

const MODEL_LABEL = "Opus 5.5";

// ---------------------------------------------------------------- parameters
const PARAMS = new URLSearchParams(location.search);
const RENDER_MODE = PARAMS.get('render') === '1';
const FIXED_T = PARAMS.has('t') ? parseFloat(PARAMS.get('t')) : null;
const START_PLAY = PARAMS.get('play') === '1';
const QUALITY = PARAMS.has('q') ? parseFloat(PARAMS.get('q')) : 1;      // internal-target scale (never the output)
const DEBUG = PARAMS.get('debug') === '1';
const DEBUG_FLAG = PARAMS.get('dbg') || '';   // dev-only toggles for look-development experiments
if (RENDER_MODE) document.body.classList.add('render');

let OUT_W = RENDER_MODE ? (+PARAMS.get('w') || 1920) : Math.max(320, innerWidth);   // ?w/?h only for low-res motion tests
let OUT_H = RENDER_MODE ? (+PARAMS.get('h') || 1080) : Math.max(180, innerHeight);
const D2R = Math.PI / 180;
/** Additive colour blending that leaves destination alpha untouched (alpha must stay 1 in the HDR buffer:
 *  post passes read it, and plain AdditiveBlending would accumulate it far above 1). */
function additive(mat) {
  mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = THREE.OneFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
  return mat;
}
const { clamp, lerp, smoothstep, hash } = TL;

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true, stencil: false });
renderer.setPixelRatio(1);
renderer.setSize(OUT_W, OUT_H, !RENDER_MODE);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;          // ACES Filmic + animated exposure are applied in the grade pass (HDR pipeline)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = true;
const MAX_ANISO = /^aniso\d$/.test(PARAMS.get('dbg') || '') ? +PARAMS.get('dbg').slice(5) : PARAMS.get('dbg') === 'noaniso' ? 1 : Math.min(2, renderer.capabilities.getMaxAnisotropy());   // 2×: software (SwiftShader) anisotropic filtering of grazing ground costs up to 3× the frame time at 8×, for no visible gain at 1080p

// ---------------------------------------------------------------- global uniforms (shared by patched materials)
const G = {
  uTime: { value: 0 },
  uLantern: { value: new THREE.Vector3() },
  uLanternColor: { value: new THREE.Color(0xffb35c) },
  uCaustics: { value: 0 },
  uFrost: { value: 1 },
  uFadeA: { value: 34 }, uFadeB: { value: 44 },
  uHoles: { value: [new THREE.Vector4(0, -999, 0, 0), new THREE.Vector4(0, -999, 0, 0), new THREE.Vector4(0, -999, 0, 0)] },
  uChandeliers: { value: [] },
  gFbm: { value: null }, gWorley: { value: null }, gCaust: { value: null }, gBlue: { value: null }, gRgb: { value: null },
  gSnowDiff: { value: null }, gFrostDiff: { value: null }, gFrostAlpha: { value: null },
};

// night-sky grade for the visible HDR background (cooler, deeper blue)
for (const k of ['backgroundCube', 'background']) THREE.ShaderLib[k].fragmentShader = THREE.ShaderLib[k].fragmentShader.replace('texColor.rgb *= backgroundIntensity;', '{ vec3 bc = texColor.rgb * backgroundIntensity; float bl = dot( bc, vec3( 0.2126, 0.7152, 0.0722 ) ); bc = mix( vec3( bl ), bc, 0.5 ) * vec3( 0.6, 0.76, 1.08 ); texColor.rgb = min( bc, vec3( 4.0 ) ); }');
// ---------------------------------------------------------------- fog: exp² distance fog + exponential height fog
// THREE.Fog is used as a carrier: fog.near = exp² density, fog.far = 10000·round(heightDensity·1000) + baseY.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  #ifdef USE_INSTANCING
    vFogWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  #else
    vFogWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  #endif
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  uniform float fogNear; uniform float fogFar;
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float gHk = floor( ( fogFar + 5000.0 ) / 10000.0 );
  float gHbase = fogFar - gHk * 10000.0;
  float gHdens = gHk / 1000.0;
  float gFd = 1.0 - exp( - fogNear * fogNear * vFogDepth * vFogDepth );
  float gHh = max( vFogWorld.y - gHbase, 0.0 );
  float gHf = gHdens * exp( - gHh / 9.0 ) * ( 1.0 - exp( - vFogDepth * 0.012 ) );
  float fogFactor = clamp( 1.0 - ( 1.0 - gFd ) * ( 1.0 - gHf ), 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
function encodeFogFar(heightDensity, baseY) { return 10000 * Math.round(clamp(heightDensity, 0, 0.999) * 1000) + baseY; }

// ---------------------------------------------------------------- loaders
const loadingEl = document.getElementById('loading');
const setLoading = (t) => { if (loadingEl) loadingEl.textContent = t; };
const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const TEX = new Map();     // path → loaded base Texture
const IMG = new Map();     // path → {w,h,data:Uint8ClampedArray} CPU copies
const GLB = new Map();

async function loadTexture(path) {
  if (TEX.has(path)) return TEX.get(path);
  const t = await texLoader.loadAsync(path);
  TEX.set(path, t);
  return t;
}
/** Clone of a preloaded texture (shares the GPU upload) with its own colour space / repeat. */
function tex(path, { srgb = false, repeat = null, clampWrap = false, aniso = MAX_ANISO } = {}) {
  const base = TEX.get(path);
  if (!base) throw new Error('texture not preloaded: ' + path);
  const t = base.clone();
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = clampWrap ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}
async function loadImageData(path) {
  if (IMG.has(path)) return IMG.get(path);
  const blob = await (await fetch(path)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height); const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const d = { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
  IMG.set(path, d); return d;
}
/** Bilinear, wrapped sample of a CPU image channel in [0,1]. */
function sampleImg(img, u, v, ch = 0) {
  const x = (u - Math.floor(u)) * img.w - 0.5, y = (v - Math.floor(v)) * img.h - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const px = (xx, yy) => img.data[((((yy % img.h) + img.h) % img.h) * img.w + (((xx % img.w) + img.w) % img.w)) * 4 + ch] / 255;
  return lerp(lerp(px(x0, y0), px(x0 + 1, y0), fx), lerp(px(x0, y0 + 1), px(x0 + 1, y0 + 1), fx), fy);
}
/** Builds a linear RGBA DataTexture from CPU image(s): fn(i, src[]) → [r,g,b,a] (0..255). */
function dataTextureFrom(imgs, fn) {
  const w = imgs[0].w, h = imgs[0].h, out = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const r = fn(i, imgs); out[i * 4] = r[0]; out[i * 4 + 1] = r[1]; out[i * 4 + 2] = r[2]; out[i * 4 + 3] = r[3]; }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = MAX_ANISO; t.flipY = true; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
async function loadGLB(name) {
  const g = await gltfLoader.loadAsync(`assets/models/props/${name}.glb`);
  GLB.set(name, g.scene); return g.scene;
}

// texture-set naming
const PH_RES = { brown_leather: '2k', cliff_side: '2k', coated_pine: '2k', dark_rock: '2k', dark_rock_02: '2k', snow_01: '2k', snow_02: '2k', snow_field_aerial: '2k' };
function phPaths(name) {
  const r = PH_RES[name] || '1k', b = `assets/textures/${name}/${name}`;
  return { diff: `${b}_diff_${r}.jpg`, arm: `${b}_arm_${r}.jpg`, nor: `${b}_nor_gl_${r}.jpg` };
}
function k3Paths(name) {
  const b = `assets/textures/${name}/${name}`;
  return { diff: `${b}_diff_1k.jpg`, ao: `${b}_ao_1k.jpg`, nor: `${b}_nor_1k.jpg`, spec: `${b}_spec_1k.jpg`, rough: `${b}_rough_1k.jpg`, metal: `${b}_metal_1k.jpg`, transmissive: `${b}_transmissive_1k.jpg` };
}
const PH_SETS = ['brown_leather', 'cliff_side', 'coated_pine', 'dark_rock', 'dark_rock_02', 'dark_wooden_planks', 'european_walnut_veneer_04', 'fabric_leather_02', 'gray_rocks', 'knitted_fleece', 'low_tide_rocks', 'marble_cliff_03', 'metal_plate', 'rock_face_03', 'snow_01', 'snow_02', 'snow_field_aerial', 'wool_boucle'];
const NOISE = {
  fbm: 'assets/noise/perlin_fbm_512.png', rgb: 'assets/noise/perlin_rgb_512.png', worley: 'assets/noise/worley_f1_512.png',
  caust: 'assets/noise/caustics_tile_512.png', blue: 'assets/noise/blue_noise_256.png',
};
const SPR = {
  soft: 'assets/sprites/soft_particle_128.png', glow: 'assets/sprites/glow_128.png', puff: 'assets/sprites/snow_puff_128.png',
  flake: 'assets/sprites/snowflake_256.png', glint: 'assets/sprites/glint_star_128.png', shard: 'assets/sprites/ice_shard_128.png',
};
const MODELS = ['Lantern_01', 'boulder_01', 'dead_quiver_trunk', 'dead_tree_trunk', 'dead_tree_trunk_02', 'dry_branches_medium_01', 'fir_sapling', 'fir_sapling_medium',
  'mountainside', 'namaqualand_rocks_01', 'namaqualand_stones_01', 'pine_sapling_small', 'rock_07', 'rock_09', 'rock_face_01', 'rock_face_02', 'seadogs_compass', 'tree_stump_01', 'wooden_crate_01'];
