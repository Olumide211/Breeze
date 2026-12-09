// LAKE + AURORA + SKY: Reflector-based mirror ice with a custom shader, rock islets and ice plates,
// aurora curtain ribbons, aurora haze on the sky dome, moon disc for god rays.

const LAKE = {};
const AURORA = { uAurora: { value: 0 }, uHaze: { value: 0 }, ribbons: [] };

function buildLake() {
  const geo = new THREE.CircleGeometry(2300, 128); geo.rotateX(-Math.PI / 2);
  const RT = Math.round(1024 * Math.min(2, Math.max(0.5, QUALITY)));
  const refl = new Reflector(geo, { textureWidth: RT, textureHeight: RT, clipBias: 0.002, color: 0xffffff, multisample: 0 });
  refl.position.set(LAKE_C.x, 0, LAKE_C.z);
  const texMatrix = refl.material.uniforms.textureMatrix.value, rtTex = refl.material.uniforms.tDiffuse.value;
  const nor = tex(k3Paths('ice_002').nor), spec = tex(k3Paths('ice_002').spec);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: rtTex }, textureMatrix: { value: texMatrix }, tNor: { value: nor }, tSpec: { value: spec },
      gFbm: G.gFbm, gWorley: G.gWorley, gCaust: G.gCaust, gSnowDiff: G.gSnowDiff, uTime: G.uTime,
      uLantern: G.uLantern, uLanternColor: G.uLanternColor, uLanternPower: { value: 1 },
      uMoonDir: { value: ENV.moonDir }, uMoonColor: { value: new THREE.Color(0xb9d4ff) },
      uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.002 }, uTexel: { value: 1 / RT }, uAurora: AURORA.uAurora,
    },
    vertexShader: /* glsl */`
      uniform mat4 textureMatrix; varying vec4 vUvR; varying vec3 vWP;
      void main() { vec4 wp = modelMatrix * vec4( position, 1.0 ); vWP = wp.xyz; vUvR = textureMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse, tNor, tSpec, gFbm, gWorley, gCaust, gSnowDiff; uniform float uTime, uLanternPower, uFogDensity, uTexel, uAurora;
      uniform vec3 uLantern, uLanternColor, uMoonDir, uMoonColor, uFogColor;
      varying vec4 vUvR; varying vec3 vWP;
      const vec2 PD[12] = vec2[12]( vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480),
                                    vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598) );
      void main() {
        vec3 V = normalize( cameraPosition - vWP ); float dist = length( cameraPosition - vWP );
        vec2 w = vWP.xz;
        vec3 n1 = texture2D( tNor, w * 0.31 ).xyz * 2.0 - 1.0, n2 = texture2D( tNor, w * 0.071 + 0.37 ).xyz * 2.0 - 1.0;
        float f1 = texture2D( gFbm, w * 0.011 ).r, f2 = texture2D( gFbm, w * 0.043 + 0.5 ).r;
        float specv = texture2D( tSpec, w * 0.2 ).r;
        // roughness: patchy, grows with distance (roughness blur)
        float rough = mix( 0.002, 0.022, smoothstep( 0.35, 0.8, f1 ) ) + ( 1.0 - specv ) * 0.004 + dist * 0.000012;
        vec2 pert = ( n1.xy * 0.55 + n2.xy * 0.45 ) * ( 0.0025 + rough * 0.08 );
        vec2 ruv = vUvR.xy / vUvR.w + pert;
        vec3 refl = vec3( 0.0 ); float rad = rough * 0.28 + uTexel * 1.2;
        float ang = 0.61;   // fixed Poisson rotation: smooth blur, no per-pixel noise
        mat2 rot = mat2( cos( ang ), sin( ang ), -sin( ang ), cos( ang ) );
        for ( int i = 0; i < 12; i ++ ) refl += texture2D( tDiffuse, ruv + rot * PD[ i ] * rad ).rgb;
        refl /= 12.0;
        // Fresnel (ice F0 ≈ 0.02) with a slight polished boost
        float cosT = clamp( V.y, 0.0, 1.0 );
        float F = 0.035 + 0.965 * pow( 1.0 - cosT, 5.0 );
        // ice body: deep blue-black with parallax crack and bubble layers
        vec3 body = vec3( 0.002, 0.008, 0.022 );
        vec2 par = -V.xz / max( V.y, 0.08 );
        for ( int k = 0; k < 3; k ++ ) {
          float d = 0.25 + float( k ) * 0.55;
          vec2 q = w + par * d;
          float web = texture2D( gCaust, q * ( 0.11 + float( k ) * 0.07 ) ).r;
          float crack = smoothstep( 0.6, 0.85, web ) * smoothstep( 0.45, 0.7, texture2D( gFbm, q * 0.02 + float( k ) ).r );
          float bub = smoothstep( 0.82, 0.95, texture2D( gWorley, q * ( 0.9 + float( k ) * 0.6 ) ).r ) * 0.6;
          float ldst = length( uLantern.xz - q ); float lantern = uLanternPower * 2.5 / ( 1.0 + ldst * ldst * 0.18 );
          vec3 light = uMoonColor * 0.05 + uLanternColor * lantern * 0.35 + vec3( 0.1, 0.9, 0.6 ) * uAurora * 0.03;
          body += ( crack * vec3( 0.35, 0.6, 0.85 ) + bub * vec3( 0.5, 0.7, 0.9 ) ) * light * ( 1.0 - float( k ) * 0.25 );
        }
        // scratches
        float sc = texture2D( gFbm, vec2( dot( w, vec2( 0.8, 0.6 ) ) * 0.9, dot( w, vec2( -0.6, 0.8 ) ) * 0.02 ) ).r;
        float scratch = smoothstep( 0.78, 0.86, sc ) * 0.25;
        vec3 col = mix( body, refl * 1.05, F ) + scratch * F * 0.05;
        // lantern pool on the ice surface
        float ld = length( uLantern - vWP ); col += uLanternColor * uLanternPower * 0.55 / ( 1.0 + ld * ld * 0.55 ) * ( 0.05 + 0.25 * scratch );
        // thin snow dusting patches (kill the reflection there)
        float sm = smoothstep( 0.71, 0.78, f1 * 0.7 + f2 * 0.45 );
        if ( sm > 0.0 ) {
          vec3 sd = texture2D( gSnowDiff, w * 0.25 ).rgb;
          float ndl = max( uMoonDir.y, 0.0 );
          vec3 sl = sd * ( uMoonColor * ndl * 0.9 + vec3( 0.05, 0.08, 0.14 ) ) + sd * uLanternColor * uLanternPower * 1.6 / ( 1.0 + ld * ld * 1.4 );
          col = mix( col, sl, sm * 0.92 );
        }
        float fog = 1.0 - exp( - uFogDensity * uFogDensity * dist * dist );
        col = mix( col, uFogColor, fog );
        gl_FragColor = vec4( col, 1.0 );
      }`,
  });
  refl.material = mat;
  // the reflection render reuses the main pass's shadow maps (never re-renders them)
  const ob = refl.onBeforeRender.bind(refl);
  refl.onBeforeRender = (r, s, c) => { const au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; LAKE.rendering = true; ob(r, s, c); LAKE.rendering = false; r.shadowMap.autoUpdate = au; };
  LAKE.mesh = refl; LAKE.mat = mat;
  WORLD.lakeGroup.add(refl);

  // ---- rock islets and snow-dusted ice plates (clear of the sled's path)
  const rng = TL.mulberry32(TL.SEED ^ 0x1A4E);
  const rocks = { rock_face_01: [], rock_face_02: [], boulder_01: [] };
  const clearOfTrack = (x, z, m) => { const tp = trackAtZ(z); return Math.abs(x - tp[0]) > m; };
  for (let i = 0; i < 22; i++) {
    let x, z, k = 0; do { x = -500 + rng() * 1000; z = -800 - rng() * 1200; k++; } while ((!clearOfTrack(x, z, 45) || z > -790) && k < 50);
    const key = ['rock_face_01', 'rock_face_02', 'boulder_01'][i % 3];
    rocks[key].push(trs(x, -0.6 - rng() * 0.5, z, rng() * 6.28, (key === 'boulder_01' ? 3 : 2) + rng() * 4));
  }
  for (const k in rocks) instanceModel(k, rocks[k], { tint: ROCK_TINT, snow: { amount: 1, th: 0.4, scale: 0.25 }, parent: WORLD.lakeGroup });
  // ice plates: flat irregular slabs
  const plateMat = pbr('snow_01', { repeat: [1, 1], tint: 0xe8f2ff }); patchMaterial(plateMat, { sparkle: 0.5, key: 'plate' });
  for (let i = 0; i < 18; i++) {
    let x, z, k = 0; do { x = -300 + rng() * 600; z = -820 - rng() * 600; k++; } while (!clearOfTrack(x, z, 14) && k < 50);
    const sh = new THREE.Shape(); const N = 9, R = 2 + rng() * 5;
    for (let j = 0; j < N; j++) { const a = j / N * Math.PI * 2, r = R * (0.6 + rng() * 0.6); if (j === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.12 + rng() * 0.2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.12, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) / 4, uv.getY(j) / 4);
    const m = new THREE.Mesh(g, plateMat); m.position.set(x, -0.05, z); m.rotation.y = rng() * 6.28; m.receiveShadow = true;
    WORLD.lakeGroup.add(m);
  }
}

function buildAurora() {
  const rng = TL.mulberry32(TL.SEED ^ 0xA0A0);
  const group = new THREE.Group(); group.name = 'aurora';
  const ribbonMat = (seed) => new THREE.ShaderMaterial({
    uniforms: { uTime: G.uTime, uAurora: AURORA.uAurora, gFbm: G.gFbm, gRgb: G.gRgb, uSeed: { value: seed }, uL: { value: 0 }, uH: { value: 0 }, uC: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector2() }, uBright: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uSeed, uL, uH; uniform vec3 uC; uniform vec2 uDir; uniform sampler2D gFbm, gRgb;
      varying vec2 vUv; varying float vPulse;
      void main() {
        vUv = uv; float t = uv.x, h = uv.y;
        vec2 along = uDir, side = vec2( -uDir.y, uDir.x );
        // animated fbm waves travelling along the ribbon
        // coarse mip: only the low octaves, so the curtain's lower edge sweeps smoothly instead of reading as a jagged ridge
        float w1 = textureLod( gFbm, vec2( t * 1.3 - uTime * 0.018 + uSeed, uSeed * 0.37 + uTime * 0.004 ), 4.5 ).r - 0.5;
        float w2 = textureLod( gRgb, vec2( t * 3.1 + uTime * 0.025, uSeed ), 3.5 ).g - 0.5;
        float fold = sin( t * 9.0 + uSeed * 4.0 - uTime * 0.35 ) * 26.0 + w1 * 180.0 + w2 * 40.0;
        float base = w1 * 70.0 + sin( t * 5.0 + uTime * 0.2 + uSeed ) * 12.0;
        vec2 xz = uC.xz + along * ( t - 0.5 ) * uL + side * fold;
        vec3 p = vec3( xz.x, uC.y + base + h * uH * ( 0.8 + 0.4 * ( w2 + 0.5 ) ), xz.y );
        vPulse = texture2D( gFbm, vec2( t * 1.7 - uTime * 0.03, uSeed + uTime * 0.012 ) ).r;
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAurora, uSeed, uBright; uniform sampler2D gFbm, gRgb; varying vec2 vUv; varying float vPulse;
      void main() {
        float h = vUv.y, t = vUv.x;
        float edge = smoothstep( 0.0, 0.025, h );                       // sharp, bright lower edge
        float fade = pow( 1.0 - h, 2.6 );                               // soft upper fade
        vec3 emerald = vec3( 0.21, 1.0, 0.61 ), teal = vec3( 0.1, 0.85, 0.8 ), violet = vec3( 0.6, 0.36, 1.0 ), magenta = vec3( 1.0, 0.31, 0.85 );
        vec3 col = mix( emerald, teal, smoothstep( 0.08, 0.4, h ) );
        col = mix( col, violet, smoothstep( 0.4, 0.78, h ) );
        col = mix( col, magenta, smoothstep( 0.72, 1.0, h ) * 0.5 );
        // vertical ray streaks: high-frequency noise stretched in Y, scrolling slowly
        float rays = texture2D( gFbm, vec2( t * 23.0 + uSeed + uTime * 0.012, h * 0.08 - uTime * 0.01 ) ).r;
        rays = pow( smoothstep( 0.25, 0.85, rays ), 1.6 ) * 1.8 + 0.15;
        float rays2 = texture2D( gRgb, vec2( t * 61.0 - uTime * 0.02, h * 0.05 + uSeed ) ).b;
        rays *= 0.6 + 0.8 * rays2;
        float lower = exp( - h * 22.0 ) * 2.2;
        float ends = smoothstep( 0.0, 0.12, t ) * smoothstep( 1.0, 0.88, t );
        float pulse = 0.45 + 1.1 * smoothstep( 0.25, 0.8, vPulse );
        float I = ( edge * fade * rays + lower * edge ) * ends * pulse * uAurora * uBright;
        gl_FragColor = vec4( col * ( 1.0 - exp( -I * 0.35 ) ) * 0.42, 1.0 );   // soft-capped so overlapping folds never wash out
      }`,
    // part of the sky: drawn in the opaque list right after the background (renderOrder −5), no depth test or write,
    // so every ridge and the lake paint over it — the curtains read as infinitely far behind the mountains
    transparent: false, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide, fog: false,
  });
  const N = 6;
  for (let i = 0; i < N; i++) {
    const g = new THREE.PlaneGeometry(1, 1, 220, 12);
    const m = new THREE.Mesh(g, ribbonMat(i * 1.37 + 0.2));
    const dist = 620 + i * 55 + rng() * 60;
    const ax = (rng() - 0.5) * 500;
    const u = m.material.uniforms;
    u.uC.value.set(ax * 0.8, 175 + rng() * 50, -1100 - dist * 0.7);   // 500–800 m beyond the lake run's end (z ≈ −1015)
    const ang = (rng() - 0.5) * 0.6; u.uDir.value.set(Math.cos(ang), Math.sin(ang));
    u.uL.value = 800 + rng() * 300; u.uH.value = 190 + rng() * 140; u.uBright.value = 0.7 + rng() * 0.6;
    m.frustumCulled = false; m.renderOrder = -5;
    group.add(m); AURORA.ribbons.push(m);
  }
  // aurora haze on the sky dome
  const haze = new THREE.Mesh(new THREE.SphereGeometry(3400, 48, 24), new THREE.ShaderMaterial({
    uniforms: { uHaze: AURORA.uHaze, gFbm: G.gFbm, uTime: G.uTime },
    vertexShader: `varying vec3 vDir; void main() { vec4 wp = modelMatrix * vec4( position, 1.0 ); vDir = normalize( wp.xyz - cameraPosition ); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uHaze, uTime; uniform sampler2D gFbm; varying vec3 vDir;
      void main() { float el = vDir.y; float az = atan( vDir.x, -vDir.z );
        float band = exp( - max( el - 0.03, 0.0 ) * 7.0 ) * smoothstep( -0.05, 0.04, el );
        float sector = exp( - az * az * 1.1 );
        float n = texture2D( gFbm, vec2( az * 0.6 + uTime * 0.004, el * 2.0 ) ).r;
        vec3 c = mix( vec3( 0.12, 0.9, 0.55 ), vec3( 0.35, 0.3, 0.9 ), smoothstep( 0.05, 0.35, el ) );
        gl_FragColor = vec4( c * band * sector * ( 0.5 + n ) * uHaze * 0.03, 1.0 ); }`,
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false,
  }));
  haze.renderOrder = -10; haze.frustumCulled = false;
  group.add(haze); AURORA.haze = haze;
  AURORA.group = group;
  scene.add(group);
  // moon disc (light source for the god-rays pass; drawn faintly over the HDR moon)
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 1.04, 1.12).multiplyScalar(1.5), transparent: true, depthWrite: false, fog: false }));
  moon.frustumCulled = false;
  ENV.moonMesh = moon; scene.add(moon);
}
