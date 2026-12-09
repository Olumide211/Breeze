// SHARDS: the 16 glowing heart-shards on the track (plus PLAY-mode spares). Each one floats 0.75 m above the
// ice at the point the sled passes at its pickup time, spins and bobs, and bursts into sparks when collected.
// Everything is a closed-form function of T.

const SHARDS = { list: [], group: new THREE.Group(), sparks: null, geo: null, mat: null, coreMat: null, glowTex: null };
const SHARD_SPARKS = 48;

function shardGeometry() {
  // elongated bi-pyramid with a twisted girdle: reads as a cut crystal from any angle
  const g = new THREE.OctahedronGeometry(1, 0); g.scale(0.11, 0.24, 0.11);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (Math.abs(y) < 1e-3) { const x = pos.getX(i), z = pos.getZ(i); pos.setXYZ(i, x * 0.9 - z * 0.35, y, z * 0.9 + x * 0.35); } }
  g.computeVertexNormals(); return g;
}

function makeShard(parent) {
  const grp = new THREE.Group();
  const outer = new THREE.Mesh(SHARDS.geo, SHARDS.mat); grp.add(outer);
  const core = new THREE.Mesh(SHARDS.geo, SHARDS.coreMat); core.scale.setScalar(0.5); grp.add(core);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SHARDS.glowTex, color: 0x6fe6ff, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, opacity: 0.9, fog: false }));
  glow.scale.set(1.25, 1.25, 1); grp.add(glow);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: SHARDS.glowTex, color: 0x2a7fff, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, opacity: 0.35, fog: false }));
  halo.scale.set(3.2, 3.2, 1); grp.add(halo);
  grp.userData = { outer, core, glow, halo };
  parent.add(grp);
  return grp;
}

function buildShards() {
  SHARDS.geo = shardGeometry();
  const p = k3Paths('ice_002');
  SHARDS.mat = new THREE.MeshPhysicalMaterial({ color: 0xcff6ff, roughness: 0.08, metalness: 0, transmission: 0.0, transparent: true, opacity: 0.72,
    normalMap: tex(p.nor), normalScale: new THREE.Vector2(0.3, 0.3), emissive: new THREE.Color(0x48d6ff), emissiveIntensity: 2.4, clearcoat: 1, envMapIntensity: 2.0 });
  SHARDS.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd8ffff).multiplyScalar(6), fog: false });
  SHARDS.glowTex = tex(SPR.glow, { clampWrap: true });
  SHARDS.group.name = 'shards'; scene.add(SHARDS.group);
  for (const sh of TL.SHARDS) {
    const pose = TL.sledPose(sh.T);
    const P = new THREE.Vector3(pose.pos[0] + pose.up[0] * 0.78, pose.pos[1] + pose.up[1] * 0.78, pose.pos[2] + pose.up[2] * 0.78);
    const grp = makeShard(SHARDS.group); grp.position.copy(P);
    SHARDS.list.push({ ...sh, P, up: new THREE.Vector3(...pose.up), fwd: new THREE.Vector3(...pose.fwd), speed: pose.speed, grp });
  }
  // pickup sparks: one Points cloud for all 16 shards, closed form (age from the pickup time)
  const N = TL.SHARDS.length * SHARD_SPARKS, seed = new Float32Array(N * 4), base = new Float32Array(N * 3), dir = new Float32Array(N * 3), t0 = new Float32Array(N);
  const rng = TL.mulberry32(TL.SEED ^ 0x5A4D);
  SHARDS.list.forEach((sh, k) => {
    for (let j = 0; j < SHARD_SPARKS; j++) {
      const i = k * SHARD_SPARKS + j;
      base[i * 3] = sh.P.x; base[i * 3 + 1] = sh.P.y; base[i * 3 + 2] = sh.P.z;
      const u = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - u * u), sp = 1.2 + rng() * 3.2;
      // sparks inherit some of the sled's forward speed so they stream past the camera
      dir[i * 3] = r * Math.cos(a) * sp + sh.fwd.x * sh.speed * 0.55; dir[i * 3 + 1] = Math.abs(u) * sp * 0.8 + 0.6 + sh.fwd.y * sh.speed * 0.55; dir[i * 3 + 2] = r * Math.sin(a) * sp + sh.fwd.z * sh.speed * 0.55;
      t0[i] = sh.T; seed[i * 4] = rng(); seed[i * 4 + 1] = rng(); seed[i * 4 + 2] = rng(); seed[i * 4 + 3] = rng();
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
  g.setAttribute('t0', new THREE.BufferAttribute(t0, 1)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  SHARDS.sparks = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: G.uTime, uMap: { value: tex(SPR.glint, { clampWrap: true }) }, uScale: { value: OUT_H / 2 } },
    vertexShader: `attribute vec3 dir; attribute float t0; attribute vec4 seed; uniform float uTime, uScale; varying float vA; varying float vRot;
      void main() {
        float age = uTime - t0; float life = 0.55 + seed.x * 0.6;
        if ( age < 0.0 || age > life ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); gl_PointSize = 0.0; vA = 0.0; return; }
        float dr = ( 1.0 - exp( -2.2 * age ) ) / 2.2;                                    // linear drag, closed form
        vec3 p = position + dir * dr + vec3( 0.0, -2.2 * age * age, 0.0 );
        vec4 mv = viewMatrix * vec4( p, 1.0 );
        float k = age / life; vA = ( 1.0 - k ) * ( 1.0 - k ) * ( 0.6 + 0.4 * seed.y ); vRot = seed.z * 6.28 + age * 6.0;
        gl_PointSize = clamp( ( 0.08 + 0.1 * seed.w ) * uScale * projectionMatrix[1][1] / -mv.z, 3.0, 64.0 );
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA; varying float vRot;
      void main() { vec2 c = gl_PointCoord - 0.5; float cs = cos( vRot ), sn = sin( vRot ); c = mat2( cs, -sn, sn, cs ) * c;
        float m = texture2D( uMap, c + 0.5 ).a; gl_FragColor = vec4( vec3( 0.55, 0.95, 1.0 ) * m * vA * 6.0, 1.0 ); }   // sprites are white RGB, shape in alpha`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false,
  }));
  SHARDS.sparks.frustumCulled = false; SHARDS.group.add(SHARDS.sparks);
}

/** Animates one shard group (spin / bob / pickup pop). k = time since pickup (negative before). */
function animateShard(grp, T, phase, k) {
  const ud = grp.userData;
  const bob = 0.06 * Math.sin(T * 2.4 + phase);
  ud.outer.position.y = ud.core.position.y = bob;
  ud.outer.rotation.set(0.25 * Math.sin(T * 0.9 + phase), T * 2.1 + phase, 0.18);
  ud.core.rotation.copy(ud.outer.rotation);
  const pulse = 0.85 + 0.15 * Math.sin(T * 5.0 + phase * 2.0);
  let sc = 1, gl = pulse;
  if (k >= 0) { sc = Math.max(0, 1 - k / 0.12) * (1 + k * 6); gl = pulse * Math.max(0, 1 - k / 0.35) * (1 + 3 * Math.max(0, 1 - k / 0.1)); }
  grp.visible = k < 0.4;
  ud.outer.scale.setScalar(sc); ud.core.scale.setScalar(sc * 0.5);
  ud.glow.material.opacity = 0.9 * gl; ud.halo.material.opacity = 0.35 * gl;
  ud.glow.position.y = ud.halo.position.y = bob;
  const gs = 1.25 * (k >= 0 ? 1 + k * 4 : 1); ud.glow.scale.set(gs, gs, 1);
}

function updateShards(T, pose) {
  let flash = 0, fp = null;
  SHARDS.list.forEach((sh, i) => {
    const k = T - sh.T;
    // far-ahead shards are hidden (they would shine through cave walls)
    const ahead = sh.T - T;
    const vis = ahead < 4.5 && k < 0.4 && ((sh.T > 44.6) === (T >= 44.5) || ahead < 0.6);
    sh.grp.visible = vis;
    if (!vis) return;
    animateShard(sh.grp, T, i * 1.7, k);
    if (k >= 0 && k < 0.45) { const f = Math.exp(-k * 9); if (f > flash) { flash = f; fp = sh.P; } }
  });
  // pickup flash light (one shared point light → no recompiles)
  if (fp) { LIGHTS.flash.position.copy(fp); LIGHTS.flash.intensity = 22 * flash; LIGHTS.flash.color.setHex(0xbff4ff); }
  else LIGHTS.flash.intensity = 0;
  SHARDS.sparks.visible = true;
}
