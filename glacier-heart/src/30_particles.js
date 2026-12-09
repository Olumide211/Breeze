// PARTICLES: every system is closed form in T (no integration state), so any frame can be rendered alone.
//  • falling snow (16k, vertex shader, camera-wrapped) with near-lens bokeh flakes
//  • lake drift streaks (12k instanced velocity-aligned quads)
//  • cave motes (3k) and view-dependent frost glints on cave walls / glacier snow / lake ice
//  • runner spray (≥ 4.5k live, CPU closed form on a fixed spawn grid, outside-runner flare at the bank peaks)
//  • icicle shatter bursts (F1/F2) and the breakout (3200 ice shards + 2400 powder puffs)

const PART = {};
const SPRAY_DT = 1 / 4200, SPRAY_LIFE = 1.35;
const BREAK_N = 3200, BREAK_POWDER = 2400, SHATTER_N = 320;

function pointsMaterial(vs, fs, uniforms, blending = THREE.AdditiveBlending) {
  const m = new THREE.ShaderMaterial({ uniforms: Object.assign({ uTime: G.uTime, uScale: { value: OUT_H / 2 } }, uniforms), vertexShader: vs, fragmentShader: fs,
    transparent: true, depthWrite: false, blending, fog: false });
  return blending === THREE.AdditiveBlending ? additive(m) : m;
}
function seedAttr(n, rng, k = 4) { const a = new Float32Array(n * k); for (let i = 0; i < a.length; i++) a[i] = rng(); return a; }
function pointsGeo(n, attrs) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  for (const k in attrs) g.setAttribute(k, new THREE.BufferAttribute(attrs[k][0], attrs[k][1]));
  return g;
}
const FOG_GLSL = `uniform vec3 uFogC; uniform float uFogD; float fogF( float d ) { return 1.0 - exp( -uFogD * uFogD * d * d ); }`;

function buildParticles() {
  const rng = TL.mulberry32(TL.SEED ^ 0xBA11);
  const fogU = () => ({ uFogC: { value: new THREE.Color() }, uFogD: { value: 0.002 } });
  PART.fogged = [];

  // ---------------- falling snow + bokeh
  {
    const N = 16000;
    const u = Object.assign({ uCam: { value: new THREE.Vector3() }, uB: { value: 36 }, uFlake: { value: tex(SPR.flake, { clampWrap: true }) }, uSoft: { value: tex(SPR.soft, { clampWrap: true }) }, uI: { value: 1 }, uMoon: { value: new THREE.Color(0xcfe0ff) } }, fogU());
    const m = new THREE.Points(pointsGeo(N, { seed: [seedAttr(N, rng), 4] }), pointsMaterial(
      `attribute vec4 seed; uniform vec3 uCam; uniform float uB, uTime, uScale; varying float vA; varying float vBokeh; varying float vRot; varying float vD;
       void main() {
         vec3 drift = vec3( -0.9, -( 0.55 + seed.w * 0.7 ), 0.45 ) * uTime + vec3( sin( uTime * 0.7 + seed.x * 40.0 ), 0.0, cos( uTime * 0.53 + seed.y * 40.0 ) ) * 0.35;
         vec3 q = seed.xyz * uB + drift;
         q = mod( q - uCam + 0.5 * uB, uB ) - 0.5 * uB + uCam;
         vec4 mv = viewMatrix * vec4( q, 1.0 );
         float z = -mv.z; vD = z;
         float sz = 0.010 + 0.016 * seed.w;
         float coc = clamp( ( 1.6 - z ) / 1.2, 0.0, 1.0 );                       // flakes right at the lens defocus into soft discs
         vBokeh = coc; sz *= 1.0 + coc * 4.0;
         vA = ( 0.55 + 0.45 * seed.z ) * smoothstep( 0.12, 0.5, z ) * ( 1.0 - 0.75 * coc ) * smoothstep( 0.5 * uB, 0.38 * uB, length( q - uCam ) );
         vRot = seed.x * 6.28 + uTime * ( seed.y - 0.5 ) * 2.0;
         gl_PointSize = clamp( sz * uScale * projectionMatrix[1][1] / max( z, 0.05 ), 0.0, 44.0 );
         if ( gl_PointSize < 0.6 ) vA *= gl_PointSize / 0.6;
         gl_Position = projectionMatrix * mv; }`,
      `uniform sampler2D uFlake, uSoft; uniform float uI; uniform vec3 uMoon; varying float vA; varying float vBokeh; varying float vRot; varying float vD; ${FOG_GLSL}
       void main() { vec2 c = gl_PointCoord - 0.5; float cs = cos( vRot ), sn = sin( vRot ); c = mat2( cs, -sn, sn, cs ) * c;
         float f = mix( texture2D( uFlake, c + 0.5 ).a, texture2D( uSoft, gl_PointCoord ).a * 0.8, vBokeh );
         float a = f * vA * uI * ( 1.0 - fogF( vD ) );
         gl_FragColor = vec4( uMoon * a * 0.85, 1.0 ); }`, u));
    m.frustumCulled = false; m.renderOrder = 8; scene.add(m); PART.snow = m; PART.fogged.push(m);
  }

  // ---------------- lake drift streaks (instanced velocity-aligned quads)
  {
    const N = 12000;
    const g = new THREE.InstancedBufferGeometry(); const pl = new THREE.PlaneGeometry(1, 1);
    g.index = pl.index; g.setAttribute('position', pl.attributes.position); g.setAttribute('uv', pl.attributes.uv);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seedAttr(N, rng), 4)); g.instanceCount = N;
    const u = Object.assign({ uCam: { value: new THREE.Vector3() }, uB: { value: 110 }, uI: { value: 0 }, gFbm: G.gFbm, uMoon: { value: new THREE.Color(0xcfe0ff) } }, fogU());
    const m = new THREE.Mesh(g, pointsMaterial(
      `attribute vec4 seed; uniform vec3 uCam; uniform float uB, uTime; uniform sampler2D gFbm; varying vec2 vUv2; varying float vA; varying float vD;
       void main() {
         vec3 w = normalize( vec3( 0.93, 0.0, 0.36 ) ) * ( 6.5 + 5.0 * seed.w );
         vec3 c = vec3( seed.x * uB, 0.0, seed.y * uB ) + w * uTime;
         c.xz = mod( c.xz - uCam.xz + 0.5 * uB, uB ) - 0.5 * uB + uCam.xz;
         c.y = 0.03 + pow( seed.z, 2.6 ) * 1.4 + 0.08 * sin( uTime * 3.0 + seed.x * 50.0 );
         float gust = texture2D( gFbm, c.xz * 0.006 - vec2( uTime * 0.04, uTime * 0.012 ) ).r;
         float L = 0.25 + 0.9 * seed.w, Wd = 0.008 + 0.012 * seed.y;
         vec3 A = normalize( w ); vec3 V = normalize( cameraPosition - c ); vec3 B = normalize( cross( A, V ) );
         vec3 p = c + A * position.x * L + B * position.y * Wd * ( 1.0 + 0.02 * length( cameraPosition - c ) );
         vec4 mv = viewMatrix * vec4( p, 1.0 ); vD = -mv.z;
         vA = smoothstep( 0.42, 0.68, gust ) * ( 0.35 + 0.65 * seed.z ) * smoothstep( 0.5 * uB, 0.3 * uB, length( c.xz - uCam.xz ) ) * smoothstep( 0.6, 2.0, vD ) * smoothstep( -772.0, -790.0, c.z );
         vUv2 = uv; gl_Position = projectionMatrix * mv; }`,
      `uniform float uI; uniform vec3 uMoon; varying vec2 vUv2; varying float vA; varying float vD; ${FOG_GLSL}
       void main() { float a = pow( 1.0 - abs( vUv2.x * 2.0 - 1.0 ), 1.4 ) * ( 1.0 - pow( abs( vUv2.y * 2.0 - 1.0 ), 2.0 ) );
         gl_FragColor = vec4( uMoon * a * vA * uI * 0.55 * ( 1.0 - fogF( vD ) ), 1.0 ); }`, u));
    m.material.side = THREE.DoubleSide; m.frustumCulled = false; m.renderOrder = 7; scene.add(m); PART.streaks = m; PART.fogged.push(m);
  }

  // ---------------- cave motes
  {
    const N = 3000;
    const u = Object.assign({ uCam: { value: new THREE.Vector3() }, uB: { value: 18 }, uI: { value: 1 }, uMap: { value: tex(SPR.soft, { clampWrap: true }) }, uLantern: G.uLantern }, fogU());
    const m = new THREE.Points(pointsGeo(N, { seed: [seedAttr(N, rng), 4] }), pointsMaterial(
      `attribute vec4 seed; uniform vec3 uCam, uLantern; uniform float uB, uTime, uScale; varying float vA; varying float vWarm; varying float vD;
       void main() {
         vec3 q = seed.xyz * uB + vec3( sin( uTime * 0.21 + seed.w * 30.0 ), -0.12 - 0.1 * seed.w, cos( uTime * 0.17 + seed.x * 30.0 ) ) * vec3( 0.6, uTime, 0.6 );
         q = mod( q - uCam + 0.5 * uB, uB ) - 0.5 * uB + uCam;
         vec4 mv = viewMatrix * vec4( q, 1.0 ); vD = -mv.z;
         float dl = length( q - uLantern ); vWarm = 1.0 / ( 1.0 + dl * dl * 0.25 );
         vA = ( 0.25 + 0.75 * seed.z ) * smoothstep( 0.3, 1.0, vD ) * smoothstep( 0.5 * uB, 0.3 * uB, length( q - uCam ) );
         gl_PointSize = clamp( ( 0.008 + 0.012 * seed.w ) * uScale * projectionMatrix[1][1] / max( vD, 0.05 ), 0.0, 16.0 );
         gl_Position = projectionMatrix * mv; }`,
      `uniform sampler2D uMap; uniform float uI; varying float vA; varying float vWarm; varying float vD; ${FOG_GLSL}
       void main() { float m = texture2D( uMap, gl_PointCoord ).a; vec3 col = mix( vec3( 0.35, 0.75, 1.0 ) * 0.35, vec3( 1.0, 0.7, 0.4 ) * 2.5, clamp( vWarm, 0.0, 1.0 ) );
         gl_FragColor = vec4( col * m * vA * uI * ( 1.0 - fogF( vD ) ), 1.0 ); }`, u));
    m.frustumCulled = false; scene.add(m); PART.motes = m; PART.fogged.push(m);
  }

  // ---------------- frost glints (view-dependent: they sparkle as the lantern / camera move)
  const glintPoints = (pos, nrm, name) => {
    const N = pos.length / 3;
    const g = pointsGeo(N, { nrm: [new Float32Array(nrm), 3], seed: [seedAttr(N, rng), 4] }); g.attributes.position.array.set(pos);
    g.computeBoundingSphere();
    const u = Object.assign({ uMap: { value: tex(SPR.glint, { clampWrap: true }) }, uLantern: G.uLantern, uMoonDir: { value: ENV.moonDir.clone() }, uMoonI: { value: 1 }, uLanI: { value: 1 }, uI: { value: 1 } }, fogU());
    const m = new THREE.Points(g, pointsMaterial(
      `attribute vec3 nrm; attribute vec4 seed; uniform vec3 uLantern, uMoonDir; uniform float uMoonI, uLanI, uScale, uTime; varying float vI; varying vec3 vC; varying float vD;
       void main() {
         vec3 N = normalize( nrm + ( seed.xyz - 0.5 ) * 0.9 );
         vec3 V = normalize( cameraPosition - position );
         vec3 Ll = uLantern - position; float dl = length( Ll ); Ll /= dl;
         float sm = pow( max( dot( N, normalize( uMoonDir + V ) ), 0.0 ), 260.0 ) * uMoonI;
         float sl = pow( max( dot( N, normalize( Ll + V ) ), 0.0 ), 200.0 ) * uLanI * 30.0 / ( 1.0 + dl * dl );
         vI = sm + sl; vC = mix( vec3( 0.75, 0.88, 1.0 ), vec3( 1.0, 0.78, 0.5 ), sl / ( sm + sl + 1e-4 ) );
         vec4 mv = viewMatrix * vec4( position, 1.0 ); vD = -mv.z;
         gl_PointSize = vI > 0.02 ? clamp( ( 0.03 + 0.045 * seed.w ) * uScale * projectionMatrix[1][1] / max( vD, 0.1 ) * ( 0.6 + 0.4 * min( vI, 2.0 ) ), 0.0, 32.0 ) : 0.0;
         gl_Position = projectionMatrix * mv; }`,
      `uniform sampler2D uMap; uniform float uI; varying float vI; varying vec3 vC; varying float vD; ${FOG_GLSL}
       void main() { float m = texture2D( uMap, gl_PointCoord ).a; gl_FragColor = vec4( vC * m * min( vI, 3.0 ) * uI * 4.0 * ( 1.0 - fogF( vD ) ), 1.0 ); }   // star shape lives in alpha`, u));
    m.name = name; m.renderOrder = 6; PART.fogged.push(m);
    return m;
  };
  {
    // cave: walls, ceiling and floor
    const pos = [], nrm = [], P = TL.PLACES;
    for (let k = 0; k < 9000; k++) {
      const s = P.mouth + 2 + rng() * (P.wall - P.mouth - 4);
      const fr = caveFrame(s), prof = TL.caveProfile(s);
      let a = -Math.PI / 2 + rng() * 2 * Math.PI;
      const w = profileWorld(s, a, fr, prof);
      const floorDist = Math.min(Math.abs(a + Math.PI / 2), Math.abs(a - 3 * Math.PI / 2));
      const d = floorDist < FLOOR_A ? 0.01 : wallDisp(w.P, s, a, 0) - 0.04;
      pos.push(w.P[0] + w.N[0] * d, w.P[1] + w.N[1] * d, w.P[2] + w.N[2] * d); nrm.push(-w.N[0], -w.N[1], -w.N[2]);
    }
    PART.glintCave = glintPoints(pos, nrm, 'glintCave'); CAVE.all.add(PART.glintCave);
  }
  {
    // glacier snow near the track
    const pos = [], nrm = [];
    for (let k = 0; k < 5000; k++) {
      const s = -40 + rng() * (TL.PLACES.mouth + 38), p = TL.TRACK.point(s), r = TL.TRACK.rightV(s);
      const lat = (rng() - 0.5) * 2 * (3 + 22 * rng());
      const x = p[0] + r[0] * lat, z = p[2] + r[2] * lat;
      const y = Math.abs(lat) < 4 ? p[1] + 0.02 : terrainHeight(x, z) + 0.02;
      pos.push(x, y, z); nrm.push(0, 1, 0);
    }
    PART.glintGlacier = glintPoints(pos, nrm, 'glintGlacier'); WORLD.glacierGroup.add(PART.glintGlacier);
  }
  {
    // lake ice + snow patches
    const pos = [], nrm = [];
    for (let k = 0; k < 1800; k++) {
      const s = TL.PLACES.rampFoot + rng() * (TL.TRACK.sMax - TL.PLACES.rampFoot), p = TL.TRACK.point(s), r = TL.TRACK.rightV(s);
      const lat = (rng() - 0.5) * 2 * (2 + 45 * rng() * rng());
      pos.push(p[0] + r[0] * lat, 0.012, p[2] + r[2] * lat); nrm.push(0, 1, 0);
    }
    PART.glintLake = glintPoints(pos, nrm, 'glintLake'); WORLD.lakeGroup.add(PART.glintLake);
  }

  // ---------------- runner spray (CPU closed form)
  {
    const N = Math.ceil(SPRAY_LIFE / SPRAY_DT) + 8;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('info', new THREE.BufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const u = Object.assign({ uMap: { value: tex(SPR.puff, { clampWrap: true }) }, uLantern: G.uLantern, uAmb: { value: new THREE.Color(0x6f8fb8) } }, fogU());
    const m = new THREE.Points(g, pointsMaterial(
      `attribute vec4 info; uniform vec3 uLantern; uniform float uScale; varying float vA; varying float vWarm; varying float vRot; varying float vD;
       void main() {
         vec4 mv = viewMatrix * vec4( position, 1.0 ); vD = -mv.z;
         float dl = length( position - uLantern ); vWarm = clamp( 2.2 / ( 1.0 + dl * dl * 0.35 ), 0.0, 1.5 );
         vA = info.y; vRot = info.w;
         gl_PointSize = info.y > 0.0 ? clamp( info.x * uScale * projectionMatrix[1][1] / max( vD, 0.05 ), 0.0, 90.0 ) : 0.0;
         gl_Position = projectionMatrix * mv; }`,
      `uniform sampler2D uMap; uniform vec3 uAmb; varying float vA; varying float vWarm; varying float vRot; varying float vD; ${FOG_GLSL}
       void main() { vec2 c = gl_PointCoord - 0.5; float cs = cos( vRot ), sn = sin( vRot ); c = mat2( cs, -sn, sn, cs ) * c;
         float m = texture2D( uMap, c + 0.5 ).a; vec3 col = uAmb * 0.55 + vec3( 1.0, 0.72, 0.45 ) * vWarm;
         float a = m * vA; gl_FragColor = vec4( mix( col, uFogC, fogF( vD ) ), a ); }`, u, THREE.NormalBlending));
    m.frustumCulled = false; m.renderOrder = 9; scene.add(m); PART.spray = m; PART.sprayN = N; PART.fogged.push(m);
    PART.sprayCache = new Map();
  }

  // ---------------- shatter / breakout fragments (instanced ice shards) + powder
  {
    const geo = new THREE.TetrahedronGeometry(1, 0); geo.scale(0.6, 1.4, 0.35); geo.computeVertexNormals();
    const p = k3Paths('ice_002');
    const mat = new THREE.MeshStandardMaterial({ map: tex(p.diff, { srgb: true }), color: 0xbfe6ff, roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.7,
      emissive: 0x1d5f90, emissiveIntensity: 0.35, envMapIntensity: 2.6 });
    const total = BREAK_N + SHATTER_N * 2;
    const im = new THREE.InstancedMesh(geo, mat, total); im.frustumCulled = false; im.count = 0; scene.add(im); PART.frag = im;
    // fragment table: [t0, px,py,pz, vx,vy,vz, size, ax,ay,az, spin, floorKind, floorY]
    PART.frags = [];
    const W = WORLD.wallFrame, prof = W.prof, imp = CHAMBER.wall.impact;
    const t = new THREE.Vector3(W.t[0], 0, W.t[2]).normalize(), r = new THREE.Vector3(W.r[0], 0, W.r[2]).normalize();
    for (let i = 0; i < BREAK_N; i++) {
      // sampled over the wall disc, denser around the impact
      const rr = Math.pow(rng(), 0.7), a = rng() * Math.PI * 2;
      const lx = Math.cos(a) * rr * prof.W * 0.95, ly = Math.max(0.05, prof.Yc + Math.sin(a) * rr * (prof.H - prof.Yc) * 0.95 + 0.4);
      const P0 = new THREE.Vector3(W.p[0] + r.x * lx, W.p[1] + ly, W.p[2] + r.z * lx).addScaledVector(t, -0.2 + rng() * 0.4);
      const d = P0.clone().sub(imp); const dl = d.length() + 0.3;
      const fwd = (18 + rng() * 16) * (1.2 - 0.5 * Math.min(1, dl / 5));
      const V = t.clone().multiplyScalar(fwd).addScaledVector(d.normalize(), 3 + rng() * 9).add(new THREE.Vector3(0, 1.5 + rng() * 3.5, 0));
      const size = 0.018 + Math.pow(rng(), 3.5) * 0.17;
      PART.frags.push({ t0: TL.EVENTS.breakout + rng() * 0.05, P0, V, size, ax: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), spin: 4 + rng() * 14, drag: 0.35 + 0.6 * (0.35 - size), life: 8, floor: 'ramp' });
    }
    for (const f of CHAMBER.falls) {
      for (let i = 0; i < SHATTER_N; i++) {
        const a = rng() * Math.PI * 2, sp = 1 + rng() * 4.5;
        const P0 = f.floor.clone().add(new THREE.Vector3((rng() - 0.5) * 0.3, 0.05 + rng() * 0.6, (rng() - 0.5) * 0.3));
        const V = new THREE.Vector3(Math.cos(a) * sp, 1.0 + rng() * 3.8, Math.sin(a) * sp);
        PART.frags.push({ t0: f.hit, P0, V, size: 0.02 + Math.pow(rng(), 2.5) * 0.12, ax: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), spin: 6 + rng() * 12, drag: 0.6, life: 3.0, floor: f.floor.y });
      }
    }
    // powder puffs for the breakout and both shatters
    const NP = BREAK_POWDER + 2 * 300;
    const seeds = seedAttr(NP, rng), base = new Float32Array(NP * 3), vel = new Float32Array(NP * 3), t0 = new Float32Array(NP);
    let k = 0;
    for (let i = 0; i < BREAK_POWDER; i++, k++) {
      const rr = Math.sqrt(rng()), a = rng() * Math.PI * 2;
      const lx = Math.cos(a) * rr * prof.W, ly = prof.Yc + Math.sin(a) * rr * (prof.H - prof.Yc) + 0.6;
      base.set([W.p[0] + r.x * lx, W.p[1] + Math.max(0.1, ly), W.p[2] + r.z * lx], k * 3);
      const fw = 3 + rng() * 14; vel.set([t.x * fw + (rng() - 0.5) * 5, (rng() - 0.3) * 3, t.z * fw + (rng() - 0.5) * 5], k * 3);
      t0[k] = TL.EVENTS.breakout + rng() * 0.15;
    }
    for (const f of CHAMBER.falls) for (let i = 0; i < 300; i++, k++) {
      base.set([f.floor.x + (rng() - 0.5) * 0.4, f.floor.y + 0.1 + rng() * 0.4, f.floor.z + (rng() - 0.5) * 0.4], k * 3);
      const a = rng() * Math.PI * 2, sp = 0.6 + rng() * 2.8; vel.set([Math.cos(a) * sp, 0.4 + rng() * 1.6, Math.sin(a) * sp], k * 3);
      t0[k] = f.hit + rng() * 0.08;
    }
    const g = pointsGeo(NP, { seed: [seeds, 4], vel: [vel, 3], t0: [t0, 1] }); g.attributes.position.array.set(base);
    const u = Object.assign({ uMap: { value: tex(SPR.puff, { clampWrap: true }) }, uLantern: G.uLantern, uAmb: { value: new THREE.Color(0x9fb8dc) }, uI: { value: 1 } }, fogU());
    const m = new THREE.Points(g, pointsMaterial(
      `attribute vec4 seed; attribute vec3 vel; attribute float t0; uniform float uTime, uScale; uniform vec3 uLantern; varying float vA; varying float vRot; varying float vWarm; varying float vD;
       void main() {
         float age = uTime - t0; float life = 1.6 + seed.x * 2.2;
         if ( age < 0.0 || age > life ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); gl_PointSize = 0.0; vA = 0.0; return; }
         float k = 1.3 + seed.y; float dr = ( 1.0 - exp( -k * age ) ) / k;
         vec3 p = position + vel * dr + vec3( 0.0, -0.35 * age * age, 0.0 );
         vec4 mv = viewMatrix * vec4( p, 1.0 ); vD = -mv.z;
         float u = age / life; vA = smoothstep( 0.0, 0.06, age ) * ( 1.0 - u ) * ( 1.0 - u ) * ( 0.035 + 0.05 * seed.z ) * smoothstep( 0.6, 3.0, vD ); vRot = seed.w * 6.28 + age * ( seed.z - 0.5 );
         float dl = length( p - uLantern ); vWarm = clamp( 2.0 / ( 1.0 + dl * dl * 0.3 ), 0.0, 1.0 );
         gl_PointSize = clamp( ( 0.16 + 0.34 * seed.w + age * 0.55 ) * uScale * projectionMatrix[1][1] / max( vD, 0.1 ), 0.0, 220.0 );
         gl_Position = projectionMatrix * mv; }`,
      `uniform sampler2D uMap; uniform vec3 uAmb; uniform float uI; varying float vA; varying float vRot; varying float vWarm; varying float vD; ${FOG_GLSL}
       void main() { vec2 c = gl_PointCoord - 0.5; float cs = cos( vRot ), sn = sin( vRot ); c = mat2( cs, -sn, sn, cs ) * c;
         float m = texture2D( uMap, c + 0.5 ).a; vec3 col = uAmb * 0.8 + vec3( 1.0, 0.75, 0.5 ) * vWarm;
         gl_FragColor = vec4( mix( col, uFogC, fogF( vD ) ), m * vA * uI ); }`, u, THREE.NormalBlending));
    m.frustumCulled = false; m.renderOrder = 9; scene.add(m); PART.powder = m; PART.fogged.push(m);
  }
}

// ---- runner spray -----------------------------------------------------------------------------------------
function sprayPose(i) {
  let e = PART.sprayCache.get(i);
  if (e) return e;
  const Ti = i * SPRAY_DT, pose = TL.sledPose(Ti);
  const rng = TL.mulberry32((TL.SEED ^ (i * 2654435761)) >>> 0);
  const side = (i & 1) ? 1 : -1;                                         // right / left runner
  const s = pose.s, P = TL.PLACES;
  const surface = s < P.mouth ? 'snow' : (s < P.wall ? 'ice' : (s < P.rampFoot ? 'snow' : 'lake'));
  const bankDeg = pose.bank * 180 / Math.PI;
  // outside runner flare: positive bank = right side down → turn to the right → the left runner is outside
  const outside = side === (bankDeg > 0 ? -1 : 1);
  const flare = outside ? smoothstep(12, 22, Math.abs(bankDeg)) : 0;
  const v = pose.speed;
  const R = pose.right, U = pose.up, F = pose.fwd;
  const back = -0.55 - rng() * 0.3;
  const p0 = [pose.pos[0] + R[0] * side * 0.31 + F[0] * back, pose.pos[1] + R[1] * side * 0.31 + F[1] * back + 0.02, pose.pos[2] + R[2] * side * 0.31 + F[2] * back];
  const kick = (surface === 'snow' ? 1.0 : surface === 'lake' ? 0.7 : 0.55) * clamp(v / 22, 0.1, 1.4);
  const lat = side * (0.4 + rng() * 1.6 + flare * (2.5 + rng() * 3.5)) * kick;
  const up = (0.5 + rng() * 2.2 + flare * (1.5 + rng() * 2.5)) * kick;
  const fw = v * (0.12 + rng() * 0.3);                                   // spray lags behind the sled in the world frame
  const vel = [F[0] * fw + R[0] * lat + U[0] * up, F[1] * fw + R[1] * lat + U[1] * up, F[2] * fw + R[2] * lat + U[2] * up];
  const life = (surface === 'lake' ? 1.35 : 0.85) * (0.6 + 0.4 * rng());
  const size = (surface === 'snow' ? 0.09 : surface === 'lake' ? 0.07 : 0.05) * (0.6 + 0.8 * rng()) * (1 + flare * 0.8);
  const alpha = (surface === 'snow' ? 0.55 : surface === 'lake' ? 0.42 : 0.32) * clamp(v / 18, 0, 1) * (0.5 + 0.5 * rng()) * (1 + flare * 0.6);
  e = { Ti, p0, vel, U: [U[0], U[1], U[2]], life, size, alpha, rot: rng() * 6.28, spin: (rng() - 0.5) * 3, drag: surface === 'lake' ? 2.4 : 1.6 };
  PART.sprayCache.set(i, e);
  return e;
}
function updateSpray(T) {
  const g = PART.spray.geometry, pos = g.attributes.position.array, info = g.attributes.info.array;
  const i1 = Math.floor(Math.min(T, 56.9) / SPRAY_DT), i0 = Math.max(0, Math.ceil((T - SPRAY_LIFE) / SPRAY_DT));
  let n = 0;
  for (let i = i0; i <= i1 && n < PART.sprayN; i++) {
    const e = sprayPose(i);
    const a = T - e.Ti; if (a < 0 || a > e.life || e.alpha <= 0.001) continue;
    const k = e.drag, dr = (1 - Math.exp(-k * a)) / k, gy = 9.81 * (a / k - dr / k);
    let x = e.p0[0] + e.vel[0] * dr, y = e.p0[1] + e.vel[1] * dr - gy, z = e.p0[2] + e.vel[2] * dr;
    // never below the surface it was kicked from (measured along the banked up vector)
    const h = (x - e.p0[0]) * e.U[0] + (y - e.p0[1]) * e.U[1] + (z - e.p0[2]) * e.U[2];
    if (h < 0) { x -= e.U[0] * h; y -= e.U[1] * h; z -= e.U[2] * h; }
    const u = a / e.life;
    pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
    info[n * 4] = e.size * (1 + a * 2.2); info[n * 4 + 1] = e.alpha * smoothstep(0, 0.05, a) * (1 - u) * (1 - u); info[n * 4 + 2] = 0; info[n * 4 + 3] = e.rot + e.spin * a;
    n++;
  }
  g.setDrawRange(0, n); g.attributes.position.needsUpdate = true; g.attributes.info.needsUpdate = true;
  // drop stale cache entries
  if (PART.sprayCache.size > 40000) for (const key of PART.sprayCache.keys()) if (key < i0 - 10 || key > i1 + 10) PART.sprayCache.delete(key);
  PART.sprayLive = n;
}

// ---- fragments ---------------------------------------------------------------------------------------------
const _fm = new THREE.Matrix4(), _fq = new THREE.Quaternion(), _fs = new THREE.Vector3(), _fp = new THREE.Vector3();
function rampFloorY(x, z) { if (z < -760) return 0.0; const tp = trackAtZ(z); return tp[1]; }
function updateFrags(T) {
  let n = 0;
  for (const f of PART.frags) {
    const a = T - f.t0; if (a < 0 || a > f.life) continue;
    const k = Math.max(0.15, f.drag), dr = (1 - Math.exp(-k * a)) / k, gy = 9.81 * (a / k - dr / k);
    _fp.set(f.P0.x + f.V.x * dr, f.P0.y + f.V.y * dr - gy, f.P0.z + f.V.z * dr);
    const fy = f.floor === 'ramp' ? rampFloorY(_fp.x, _fp.z) : f.floor;
    let rest = 0;
    if (_fp.y < fy + f.size * 0.3) { rest = 1; _fp.y = fy + f.size * 0.3 + Math.abs(Math.sin(a * 5 + f.spin)) * 0.04 * Math.exp(-a); }
    const ang = f.spin * (rest ? Math.min(a, 0.9) : a);
    _fq.setFromAxisAngle(f.ax, ang); _fs.setScalar(f.size * (a > f.life - 0.6 ? (f.life - a) / 0.6 : 1));
    _fm.compose(_fp, _fq, _fs); PART.frag.setMatrixAt(n++, _fm);
  }
  PART.frag.count = n; PART.frag.instanceMatrix.needsUpdate = true;
}

function updateParticles(T, pose, frame, play = false) {
  const cp = camera.position, ext = !POSE.camInCave;
  const fogC = scene.fog.color, fogD = scene.fog.near;
  for (const m of PART.fogged) { m.material.uniforms.uFogC.value.copy(fogC); m.material.uniforms.uFogD.value = fogD; }
  // snow: outside only (before the mouth and on the lake), heavier at the start
  PART.snow.visible = ext;
  PART.snow.material.uniforms.uCam.value.copy(cp);
  PART.snow.material.uniforms.uI.value = T < 8.5 ? 0.85 : 0.7 + 0.3 * smoothstep(44.6, 47, T);
  PART.streaks.visible = T >= TL.EVENTS.breakout - 0.001;
  PART.streaks.material.uniforms.uCam.value.copy(cp);
  PART.streaks.material.uniforms.uI.value = smoothstep(44.6, 46.0, T);
  PART.motes.visible = !ext && CAVE.all.visible;
  PART.motes.material.uniforms.uCam.value.copy(cp);
  for (const gp of [PART.glintCave, PART.glintGlacier, PART.glintLake]) {
    const u = gp.material.uniforms; u.uMoonDir.value.copy(ENV.moonDir); u.uMoonI.value = gp === PART.glintCave ? 0 : 1.0; u.uLanI.value = SLED.flicker || 1;
  }
  if (!play) updateSpray(T);
  updateFrags(T);
  PART.powder.visible = (T > 35.8 && T < 40) || (T > 40.9 && T < 45) || T >= 44.55;
  // breakout flash at the wall (overrides the shard flash when brighter)
  const kb = T - TL.EVENTS.breakout;
  if (kb >= 0 && kb < 1.2) {
    const f = Math.exp(-kb * 4.5) * 60;
    if (f > LIGHTS.flash.intensity) { LIGHTS.flash.position.copy(CHAMBER.wall.impact).add(new THREE.Vector3(0, 1.2, 0)); LIGHTS.flash.intensity = f; LIGHTS.flash.distance = 30; LIGHTS.flash.color.setHex(0xcff2ff); }
  } else LIGHTS.flash.distance = 14;
}
