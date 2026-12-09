// MATERIALS: preloading, PBR factory, shader patches (snow, caustics, crossfade, sparkle, holes, ice body).

async function preloadAll() {
  const paths = [];
  for (const n of PH_SETS) { const p = phPaths(n); paths.push(p.diff, p.arm, p.nor); }
  for (const n of ['ice_001', 'ice_002']) { const p = k3Paths(n); paths.push(p.diff, p.ao, p.nor, p.spec); }
  { const p = k3Paths('glass_frosted_003'); paths.push(p.diff, p.ao, p.nor, p.rough, p.transmissive); }
  { const p = k3Paths('metal_weathered_light_brass_001'); paths.push(p.diff, p.ao, p.rough); }
  paths.push(...Object.values(NOISE), ...Object.values(SPR));
  for (let i = 0; i < 16; i++) paths.push(`assets/noise/caustics_frames/caustics_${String(i).padStart(2, '0')}.png`);
  let done = 0; const total = paths.length + MODELS.length;
  const tick = () => setLoading(`loading ${++done}/${total}`);
  await Promise.all([
    ...paths.map((p) => loadTexture(p).then(tick)),
    ...MODELS.map((m) => loadGLB(m).then(tick)),
    loadImageData(NOISE.fbm), loadImageData(NOISE.worley), loadImageData(NOISE.caust), loadImageData(NOISE.rgb),
    loadImageData(k3Paths('ice_001').spec), loadImageData(k3Paths('ice_002').spec),
  ]);
  G.gFbm.value = tex(NOISE.fbm); G.gWorley.value = tex(NOISE.worley); G.gCaust.value = tex(NOISE.caust);
  G.gBlue.value = tex(NOISE.blue); G.gBlue.value.minFilter = G.gBlue.value.magFilter = THREE.NearestFilter; G.gBlue.value.generateMipmaps = false;
  G.gRgb.value = tex(NOISE.rgb);
  G.gSnowDiff.value = tex(phPaths('snow_02').diff, { srgb: true });
  G.gFrostDiff.value = tex(k3Paths('glass_frosted_003').diff, { srgb: true });
  G.gFrostAlpha.value = tex(NOISE.fbm); // the set's _transmissive map is flat white, so frost coverage comes from fbm
}

// ---------------------------------------------------------------- PBR factory
const ROCK_TINT = new THREE.Color(0x8fa4b8).multiplyScalar(0.82);
const MATS = {};
/** Poly Haven set → MeshStandard/Physical material (diffuse sRGB, ARM linear, OpenGL normal). */
function pbr(name, o = {}) {
  const p = phPaths(name), rep = o.repeat || [1, 1];
  const arm = tex(p.arm, { repeat: rep });
  const M = o.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new M({
    map: tex(p.diff, { srgb: true, repeat: rep }), normalMap: tex(p.nor, { repeat: rep }),
    aoMap: arm, roughnessMap: arm, metalnessMap: arm, aoMapIntensity: o.ao ?? 1,
    color: o.tint !== undefined ? new THREE.Color(o.tint) : new THREE.Color(1, 1, 1),
    roughness: o.roughness ?? 1, metalness: o.metalness ?? 1,
    normalScale: new THREE.Vector2(o.normalScale ?? 1, o.normalScale ?? 1),
    envMapIntensity: o.env ?? 1, side: o.side ?? THREE.FrontSide,
  });
  if (o.clearcoat) { m.clearcoat = o.clearcoat; m.clearcoatRoughness = o.clearcoatRoughness ?? 0.15; }
  m.name = name;
  return m;
}
/** Brass from the 3dtextures set (its normal & metal maps are flat: detail from diff/rough/ao). */
function brassMaterial(rep = [1, 1]) {
  const p = k3Paths('metal_weathered_light_brass_001');
  return new THREE.MeshStandardMaterial({
    map: tex(p.diff, { srgb: true, repeat: rep }), roughnessMap: tex(p.rough, { repeat: rep }), aoMap: tex(p.ao, { repeat: rep }),
    color: new THREE.Color(1.0, 0.86, 0.62), metalness: 0.9, roughness: 0.85, envMapIntensity: 1.2, name: 'brass',
  });
}
/** Inverted/remapped spec of an ice set → DataTexture: G = roughness (from inverted spec), A = spec (for specularIntensityMap). */
const ICE_AUX = {};
function iceAux(name) {
  if (ICE_AUX[name]) return ICE_AUX[name];
  const img = IMG.get(k3Paths(name).spec);
  const t = dataTextureFrom([img], (i, [a]) => { const s = a.data[i * 4]; const r = 255 - s; return [r, Math.round(20 + r * 0.55), 0, Math.round(110 + s * 0.57)]; });
  ICE_AUX[name] = t; return t;
}
function iceAuxClone(name, rep) { const t = iceAux(name).clone(); t.repeat.set(rep[0], rep[1]); t.needsUpdate = true; return t; }

// ---------------------------------------------------------------- shader patch system
/**
 * Adds world-space features to a built-in material through onBeforeCompile.
 * features: snow {amount, th, scale}, caustics {strength}, fade 'near'|'far', sparkle (strength), holes (bool),
 *           iceBody {map, mix, gain}, frostRim (strength), tintFbm {color, amount}, crackRidge {scale, th}, emissiveFbm {scale, amount}
 */
function patchMaterial(mat, f) {
  const key = JSON.stringify(Object.keys(f).sort()) + (f.fade || '') + (f.key || '');
  mat.customProgramCacheKey = () => 'gh:' + key;
  // re-patching replaces the previous patch (never stacks two)
  if (!('patchPrev' in mat.userData)) mat.userData.patchPrev = mat.onBeforeCompile;
  const prev = mat.userData.patchPrev;
  mat.userData.patch = f;
  if (f.crackRidge) mat.defines = Object.assign(mat.defines || {}, { USE_UV: '' });
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, {
      uTime: G.uTime, gFbm: G.gFbm, gWorley: G.gWorley, gCaust: G.gCaust, gBlue: G.gBlue, gRgb: G.gRgb, gSnowDiff: G.gSnowDiff,
      gFrostDiff: G.gFrostDiff, gFrostAlpha: G.gFrostAlpha, uLantern: G.uLantern, uLanternColor: G.uLanternColor,
      uCaustics: G.uCaustics, uFrost: G.uFrost, uFadeA: G.uFadeA, uFadeB: G.uFadeB, uHoles: G.uHoles,
      uSnowAmount: { value: f.snow?.amount ?? 0 }, uSnowTh: { value: f.snow?.th ?? 0.55 }, uSnowScale: { value: f.snow?.scale ?? 0.25 },
      uCausticStrength: { value: f.caustics?.strength ?? 0 }, uSparkle: { value: f.sparkle ?? 0 },
      uIceMap: { value: f.iceBody?.map ?? null }, uIceMix: { value: f.iceBody?.mix ?? 0 }, uIceGain: { value: f.iceBody?.gain ?? 1 },
      uFrostRim: { value: f.frostRim ?? 0 }, uTintFbmColor: { value: new THREE.Color(f.tintFbm?.color ?? 0xffffff) }, uTintFbmAmt: { value: f.tintFbm?.amount ?? 0 },
      uCrackScale: { value: f.crackRidge?.scale ?? 0.25 }, uCrackTh: { value: f.crackRidge?.th ?? 0.55 },
      uEmFbmScale: { value: f.emissiveFbm?.scale ?? 0.1 }, uEmFbmAmt: { value: f.emissiveFbm?.amount ?? 0 },
    });
    if (f.uniforms) Object.assign(sh.uniforms, f.uniforms);
    mat.userData.shader = sh;
    const defs = [];
    if (f.snow) defs.push('#define GH_SNOW');
    if (f.caustics) defs.push('#define GH_CAUSTICS');
    if (f.fade === 'near') defs.push('#define GH_FADE_NEAR');
    if (f.fade === 'far') defs.push('#define GH_FADE_FAR');
    if (f.sparkle) defs.push('#define GH_SPARKLE');
    if (f.holes) defs.push('#define GH_HOLES');
    if (f.iceBody) defs.push('#define GH_ICEBODY');
    if (f.frostRim) defs.push('#define GH_FROSTRIM');
    if (f.tintFbm) defs.push('#define GH_TINTFBM');
    if (f.crackRidge) defs.push('#define GH_CRACK');
    if (f.emissiveFbm) defs.push('#define GH_EMFBM');
    if (f.antiTile) defs.push('#define GH_ANTITILE');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vWN;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 gwp = vec4( transformed, 1.0 ); vec3 gwn = objectNormal;
          #ifdef USE_INSTANCING
            gwp = instanceMatrix * gwp; gwn = mat3( instanceMatrix ) * gwn;
          #endif
          vWP = ( modelMatrix * gwp ).xyz; vWN = normalize( mat3( modelMatrix ) * gwn ); }`);
    sh.fragmentShader = defs.join('\n') + '\n' + sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vWN;
        uniform float uTime; uniform sampler2D gFbm, gWorley, gCaust, gBlue, gRgb, gSnowDiff, gFrostDiff, gFrostAlpha;
        uniform vec3 uLantern; uniform vec3 uLanternColor; uniform float uCaustics, uFrost, uFadeA, uFadeB; uniform vec4 uHoles[3];
        uniform float uSnowAmount, uSnowTh, uSnowScale, uCausticStrength, uSparkle, uIceMix, uIceGain, uFrostRim, uTintFbmAmt;
        uniform float uCrackScale, uCrackTh, uEmFbmScale, uEmFbmAmt;
        uniform sampler2D uIceMap; uniform vec3 uTintFbmColor;
        float ghHash3( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
        vec3 ghTri( sampler2D t, vec3 p, vec3 n, float sc ) {
          vec3 w = pow( abs( n ), vec3( 4.0 ) ); w /= ( w.x + w.y + w.z + 1e-4 );
          return texture2D( t, p.zy * sc ).rgb * w.x + texture2D( t, p.xz * sc ).rgb * w.y + texture2D( t, p.xy * sc ).rgb * w.z;
        }
        float ghSnowAmt = 0.0;
        // anti-tiling: blend the tile with a rotated, rescaled copy using a world-space fbm mask
        // + per-tile random offset across the tile (cross-faded, explicit gradients → no seams) so the rows of
        // features never line up into rings along the tunnel
        vec2 ghH2( vec2 c ) { return fract( sin( vec2( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); }
        vec4 ghAT( sampler2D t, vec2 uv ) {
          // per-CELL (2D) random offsets: the texture no longer repeats around the tube's circumference, which is
          // what lined identical features up into concentric rings down the tunnel
          vec2 gx = dFdx( uv ), gy = dFdy( uv );
          vec2 c = floor( uv ), f = fract( uv );
          float wx = smoothstep( 0.62, 1.0, f.x ), wy = smoothstep( 0.62, 1.0, f.y );
          vec4 a = textureGrad( t, uv + ghH2( c ), gx, gy );
          if ( wx > 0.0 ) a = mix( a, textureGrad( t, uv + ghH2( c + vec2( 1.0, 0.0 ) ), gx, gy ), wx );
          if ( wy > 0.0 ) {
            vec4 a1 = textureGrad( t, uv + ghH2( c + vec2( 0.0, 1.0 ) ), gx, gy );
            if ( wx > 0.0 ) a1 = mix( a1, textureGrad( t, uv + ghH2( c + vec2( 1.0, 1.0 ) ), gx, gy ), wx );
            a = mix( a, a1, wy );
          }
          float n = ghTri( gFbm, vWP + vec3( 0.0, 7.3, 0.0 ), normalize( vWN ), 0.021 ).r; // triplanar: a top-down xz lookup smears into rings on tunnel walls
          mat2 R = mat2( 0.8, -0.6, 0.6, 0.8 );
          vec4 b = textureGrad( t, R * uv * 0.63 + ghH2( floor( R * uv * 0.63 ) ), R * gx * 0.63, R * gy * 0.63 );
          return mix( a, b, smoothstep( 0.38, 0.62, n ) );
        }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        #if defined( GH_FADE_NEAR ) || defined( GH_FADE_FAR )
          { float gd = distance( vWP, cameraPosition ); float dth = texture2D( gBlue, gl_FragCoord.xy / 256.0 ).r;
            float th = mix( uFadeA, uFadeB, dth );
            #ifdef GH_FADE_NEAR
              if ( gd > th ) discard;
            #else
              if ( gd <= th ) discard;
            #endif
          }
        #endif
        #ifdef GH_HOLES
          for ( int i = 0; i < 3; i ++ ) { vec4 h = uHoles[ i ]; if ( vWP.y > h.y - 4.0 && length( vWP.xz - h.xz ) < h.w ) discard; }
        #endif
        #ifdef GH_CRACK
          { vec2 cuv = vUv * uCrackScale + vec2( 0.37, 0.11 ) * floor( vWP.x * 0.13 + vWP.z * 0.07 );
            // crack network = thresholded Worley cell edges (caustics_tile is the Worley edge-distance web);
            // a second, finer layer from the worley_f1 valleys where blobs meet
            float web = texture2D( gCaust, cuv ).r;
            float wv = texture2D( gWorley, cuv * 1.7 ).r; float e = 1.5 / 512.0;
            float lap = 0.25 * ( texture2D( gWorley, cuv * 1.7 + vec2( e, 0.0 ) ).r + texture2D( gWorley, cuv * 1.7 - vec2( e, 0.0 ) ).r + texture2D( gWorley, cuv * 1.7 + vec2( 0.0, e ) ).r + texture2D( gWorley, cuv * 1.7 - vec2( 0.0, e ) ).r ) - wv;
            float edgeFade = smoothstep( 0.5, 0.3, length( vUv - 0.5 ) );
            float crack = max( web - uCrackTh, ( wv > 0.12 ? lap * 6.0 : 0.0 ) - 0.06 );
            if ( crack * edgeFade <= 0.0 ) discard; }
        #endif`)
      .replace('#include <map_fragment>', (f.antiTile ? THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'mix( ghAT( map, vMapUv ), vec4( 0.62, 0.62, 0.62, 1.0 ), 0.3 )') : '#include <map_fragment>') + `
        #ifdef GH_ICEBODY
          { vec3 ic = ghAT( uIceMap, vNormalMapUv ).rgb; diffuseColor.rgb *= mix( vec3( 1.0 ), ic * uIceGain, uIceMix ); }
        #endif
        #ifdef GH_TINTFBM
          { float f = texture2D( gFbm, vWP.xz * 0.013 + vWP.y * 0.004 ).r; diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * uTintFbmColor, uTintFbmAmt * smoothstep( 0.35, 0.75, f ) ); }
        #endif
        #ifdef GH_SNOW
          { float nz = texture2D( gFbm, vWP.xz * 0.045 ).r - 0.5;
            ghSnowAmt = smoothstep( uSnowTh, uSnowTh + 0.22, vWN.y + nz * 0.55 ) * uSnowAmount;
            vec3 sc = texture2D( gSnowDiff, vWP.xz * uSnowScale ).rgb * vec3( 0.92, 0.97, 1.05 );
            diffuseColor.rgb = mix( diffuseColor.rgb, sc, ghSnowAmt ); }
        #endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef GH_SNOW
          roughnessFactor = mix( roughnessFactor, 0.82, ghSnowAmt );
        #endif`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        #ifdef GH_SNOW
          metalnessFactor = mix( metalnessFactor, 0.0, ghSnowAmt );
        #endif`)
      .replace('#include <normal_fragment_maps>', (f.antiTile ? THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv )', 'ghAT( normalMap, vNormalMapUv )') : '#include <normal_fragment_maps>') + `
        #ifdef GH_SNOW
          { vec3 upv = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ); normal = normalize( mix( normal, upv, ghSnowAmt * 0.55 ) ); }
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef GH_EMFBM
          { float f = ghTri( gFbm, vWP, normalize( vWN ), uEmFbmScale ).r;
            // blotch contrast fades with distance: far down a tube, low-frequency blotches compress into concentric bands
            float ga = uEmFbmAmt * mix( 1.0, 0.12, smoothstep( 10.0, 34.0, distance( vWP, cameraPosition ) ) );
            totalEmissiveRadiance *= mix( 1.0, 0.3 + smoothstep( 0.25, 0.85, f ) * 1.4, ga ); }
        #endif
        #ifdef GH_CAUSTICS
          { vec3 n = normalize( vWN ); vec3 p = vWP;
            float sc1 = 0.18, sc2 = 0.27;
            vec3 o1 = vec3( 0.35, 0.0, 0.12 ) * uTime, o2 = vec3( -0.25, 0.0, 0.19 ) * uTime;
            float a = ghTri( gCaust, p + o1, n, sc1 ).r;
            float b = ghTri( gCaust, p + o2 + vec3( 0.0, o2.x, 0.0 ), n, sc2 ).r;
            float c = pow( min( a, b ), 1.4 ) * 1.6 + a * b * 0.6;
            float low = 1.0 - smoothstep( 1.5, 5.0, vWP.y - uCausticStrength );
            totalEmissiveRadiance += vec3( 0.55, 0.95, 1.0 ) * c * uCaustics * low; }
        #endif
        #ifdef GH_FROSTRIM
          { vec3 V = normalize( cameraPosition - vWP ); float fr = pow( 1.0 - abs( dot( normalize( vWN ), V ) ), 3.0 );
            float fa = smoothstep( 0.45, 0.75, texture2D( gFrostAlpha, vWP.xz * 0.11 + vWP.y * 0.09 ).r ) * ( 0.6 + 0.8 * texture2D( gCaust, vWP.zy * 0.9 ).r );
            vec3 fc = texture2D( gFrostDiff, vWP.zy * 0.33 ).rgb;
            float ld = length( uLantern - vWP ); float lit = 0.25 + 3.0 / ( 1.0 + ld * ld * 0.08 );
            totalEmissiveRadiance += fc * vec3( 0.55, 0.75, 1.0 ) * fr * fa * uFrostRim * uFrost * lit; }
        #endif
        #ifdef GH_SPARKLE
          { vec3 cell = floor( vWP * 90.0 ); float h = ghHash3( cell );
            if ( h > 0.9965 ) {
              vec3 V = normalize( cameraPosition - vWP ); vec3 L = normalize( uLantern - vWP ); vec3 Hh = normalize( V + L );
              vec3 rn = normalize( vec3( ghHash3( cell + 1.7 ), ghHash3( cell + 3.1 ), ghHash3( cell + 5.3 ) ) - 0.5 + normalize( vWN ) * 0.6 );
              float spec = pow( max( dot( rn, Hh ), 0.0 ), 60.0 );
              float tw = 0.5 + 0.5 * sin( uTime * ( 3.0 + h * 900.0 ) + h * 6283.0 );
              float ld = length( uLantern - vWP ); float lit = 1.0 + 30.0 / ( 1.0 + ld * ld * 0.15 );
              totalEmissiveRadiance += vec3( 0.8, 0.92, 1.0 ) * spec * tw * uSparkle * lit; } }
        #endif`);
    if (f.antiTile) {
      // every remaining UV-mapped lookup (roughness, specular, clearcoat, thickness, emissive maps) goes through ghAT too
      for (const name of ['roughnessmap_fragment', 'metalnessmap_fragment', 'lights_physical_fragment', 'transmission_fragment', 'emissivemap_fragment', 'clearcoat_normal_fragment_maps', 'aomap_fragment']) {
        sh.fragmentShader = sh.fragmentShader.replace(`#include <${name}>`, THREE.ShaderChunk[name].replace(/texture2D\( (\w+), (v\w+Uv) \)/g, 'ghAT( $1, $2 )'));
      }
    }
  };
  mat.needsUpdate = true;
  return mat;
}

// ---------------------------------------------------------------- ice materials
/** The hero transmissive ice shell (near). */
function iceShellMaterial(set = 'ice_001', o = {}) {
  const p = k3Paths(set), rep = o.repeat || [1, 1];
  const aux = iceAuxClone(set, rep);
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(o.color ?? 0xe4f4ff), transmission: 1, thickness: o.thickness ?? 2.4,
    thicknessMap: (DEBUG_FLAG === 'nothick' || DEBUG_FLAG === 'noboth') ? null : (() => { const t = tex(NOISE.fbm, { repeat: [rep[0] * 0.21, rep[1] * 0.17] }); return t; })(),
    ior: 1.31, attenuationColor: new THREE.Color(o.attenuationColor ?? 0x2f7fe0), attenuationDistance: o.attenuationDistance ?? 3.0,
    roughness: o.roughness ?? 1.0, roughnessMap: aux, metalness: 0,
    specularIntensity: 1, specularIntensityMap: aux, specularColor: new THREE.Color(1, 1, 1),
    clearcoat: o.clearcoat ?? 0.65, clearcoatRoughness: 0.12,
    normalMap: tex(p.nor, { repeat: rep }), normalScale: new THREE.Vector2(o.normalScale ?? 0.85, (o.normalScale ?? 0.85) * (o.flipY ? -1 : 1)),
    emissive: new THREE.Color(o.emissive ?? 0x0b2e5c), emissiveIntensity: o.emissiveIntensity ?? 0.12,
    envMapIntensity: o.env ?? 1.0, side: THREE.FrontSide,
  });
  m.name = 'iceShell';
  return patchMaterial(m, { iceBody: { map: tex(p.diff, { srgb: true, repeat: rep }), mix: 0.35, gain: 4.2 }, antiTile: true, fade: o.fade || 'near', frostRim: o.frostRim ?? 0.5, sparkle: o.sparkle ?? 1.2, holes: !!o.holes, key: set });
}
/** Cheaper far twin of the shell: same maps, MeshStandard with a blue emissive. */
function iceFarMaterial(set = 'ice_001', o = {}) {
  const p = k3Paths(set), rep = o.repeat || [1, 1];
  const aux = iceAuxClone(set, rep);
  const m = new THREE.MeshStandardMaterial({
    map: tex(p.diff, { srgb: true, repeat: rep }), color: new THREE.Color(o.farColor ?? 0x6aaed8),
    roughnessMap: aux, roughness: 0.6, metalness: 0, normalMap: tex(p.nor, { repeat: rep }), normalScale: new THREE.Vector2(0.8, o.flipY ? -0.8 : 0.8),
    emissive: new THREE.Color(o.farEmissive ?? 0x1c6498), emissiveIntensity: o.farEmissiveIntensity ?? 0.42, envMapIntensity: 1.0,
  });
  m.name = 'iceFar';
  return patchMaterial(m, { antiTile: true, fade: 'far', emissiveFbm: { scale: 0.05, amount: 0.8 }, holes: !!o.holes, key: set + 'far' });
}
/** Opaque inner shell behind the transmissive surface: darker ice with fbm subsurface glow. */
function iceInnerMaterial(o = {}) {
  const p = k3Paths('ice_001'), rep = o.repeat || [1, 1];
  const m = new THREE.MeshStandardMaterial({
    map: tex(p.diff, { srgb: true, repeat: rep }), color: new THREE.Color(o.color ?? 0x3f7fc8),
    roughness: 0.55, metalness: 0, normalMap: tex(p.nor, { repeat: rep }),
    emissive: new THREE.Color(o.emissive ?? 0x2a78e0), emissiveIntensity: o.emissiveIntensity ?? 1.0,
    emissiveMap: (DEBUG_FLAG === 'noemap' || DEBUG_FLAG === 'noboth') ? null : tex(NOISE.fbm, { repeat: [rep[0] * 0.3, rep[1] * 0.3] }), envMapIntensity: 0.4,
  });
  m.name = 'iceInner';
  return patchMaterial(m, { antiTile: true, emissiveFbm: { scale: 0.035, amount: 0.7 }, holes: !!o.holes, key: 'inner' });
}
