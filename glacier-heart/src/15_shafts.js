// MOULIN LIGHT SHAFTS: three ceiling holes in the hall, ice columns up to the sky, volumetric cones with
// animated fbm dust (soft against the floor), floating dust motes, two proximity-swapped shadowing spot lights.

const SHAFTS = { list: [], uShaft: { value: 1 } };

function buildShafts() {
  const rng = TL.mulberry32(TL.SEED ^ 0x5AF7);
  const lateral = [0.0, 0.8, -0.6], radii = [1.5, 1.3, 1.7];
  const colMat = new THREE.MeshStandardMaterial({ map: tex(k3Paths('ice_001').diff, { srgb: true, repeat: [2, 4] }), color: 0x8fc4f0, normalMap: tex(k3Paths('ice_001').nor, { repeat: [2, 4] }), roughness: 0.4, emissive: 0x2a6ab8, emissiveIntensity: 0.6, side: THREE.BackSide });
  const skyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 0.62, 0.95).multiplyScalar(1.6), fog: false });
  const snowPool = pbr('snow_02', { repeat: [1, 1], tint: new THREE.Color(0.62, 0.7, 0.82) }); snowPool.transparent = true; snowPool.alphaMap = tex(SPR.glow, { clampWrap: true }); snowPool.depthWrite = false; snowPool.polygonOffset = true; snowPool.polygonOffsetFactor = -2;
  TL.PLACES.moulins.forEach((s, i) => {
    const r = radii[i];
    const top = ceilingAt(s, lateral[i]);
    const fr = caveFrame(s);
    const floorP = new THREE.Vector3(fr.p[0] + fr.r[0] * lateral[i], fr.p[1], fr.p[2] + fr.r[2] * lateral[i]);
    const holeY = top.y;
    G.uHoles.value[i].set(top.x, holeY - 1.2, top.z, r);
    // ice column above the hole, open to a moonlit sky disc
    const col = new THREE.Mesh(new THREE.CylinderGeometry(r + 1.4, r + 0.05, 26, 28, 6, true), colMat);
    col.position.set(top.x, holeY + 12.2, top.z); CAVE.all.add(col);
    const sky = new THREE.Mesh(new THREE.CircleGeometry(r + 1.4, 28), skyMat); sky.rotation.x = Math.PI / 2; sky.position.set(top.x, holeY + 25, top.z); CAVE.all.add(sky);
    // volumetric cone (slightly tilted toward the moon side)
    const h = holeY - floorP.y + 0.4;
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 1.75, h, 40, 24, true), new THREE.ShaderMaterial({
      uniforms: { uTime: G.uTime, gFbm: G.gFbm, uFloorY: { value: floorP.y }, uTopY: { value: holeY }, uI: { value: 0 }, uCol: { value: new THREE.Color(0xbcd8ff) }, uSeed: { value: i * 3.1 } },
      vertexShader: `varying vec3 vWP; varying vec3 vN; void main() { vec4 wp = modelMatrix * vec4( position, 1.0 ); vWP = wp.xyz; vN = normalize( mat3( modelMatrix ) * normal ); gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform float uTime, uFloorY, uTopY, uI, uSeed; uniform vec3 uCol; uniform sampler2D gFbm; varying vec3 vWP; varying vec3 vN;
        void main() {
          vec3 V = normalize( cameraPosition - vWP );
          float fres = pow( abs( dot( normalize( vN ), V ) ), 1.6 );                        // edges fade
          float hgt = ( vWP.y - uFloorY ) / ( uTopY - uFloorY );
          float soft = smoothstep( 0.0, 0.14, hgt ) * smoothstep( 1.02, 0.85, hgt );      // soft floor / ceiling intersections
          float d1 = texture2D( gFbm, vec2( vWP.x * 0.13 + vWP.z * 0.07 + uSeed, vWP.y * 0.05 - uTime * 0.02 ) ).r;
          float d2 = texture2D( gFbm, vec2( vWP.z * 0.21 - uTime * 0.01, vWP.y * 0.11 + vWP.x * 0.05 + uTime * 0.015 ) ).r;
          float dust = 0.45 + 0.9 * d1 * d2;
          float near = smoothstep( 0.4, 2.5, length( cameraPosition - vWP ) );
          float I = fres * soft * dust * uI * near * ( 0.55 + 0.45 * hgt );
          gl_FragColor = vec4( uCol * I * 0.2, 1.0 ); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide, fog: false,
    }));
    cone.position.set((top.x + floorP.x) / 2, (holeY + floorP.y) / 2 - 0.2, (top.z + floorP.z) / 2);
    cone.renderOrder = 5; CAVE.all.add(cone);
    // pool of moonlight on the floor: snow patch
    // (a grid conforming to the curved floor, alpha-faded at the rim)
    const PR = r * 2.4, NG = 18, pg = new THREE.PlaneGeometry(1, 1, NG, NG), pp = pg.attributes.position;
    for (let k = 0; k < pp.count; k++) {
      const u = pp.getX(k) * 2 * PR, v = pp.getY(k) * 2 * PR;               // u lateral, v along the track
      const ss = s - v, f2 = caveFrame(ss), pr2 = TL.caveProfile(ss), la = lateral[i] + u, fh = TL.floorHeightAt(pr2, la) + 0.015;
      pp.setXYZ(k, f2.p[0] + f2.r[0] * la + f2.u[0] * fh, f2.p[1] + f2.r[1] * la + f2.u[1] * fh, f2.p[2] + f2.r[2] * la + f2.u[2] * fh);
    }
    pg.computeVertexNormals();
    const pool = new THREE.Mesh(pg, snowPool); pool.receiveShadow = true; pool.renderOrder = 2; CAVE.all.add(pool);
    // dust motes drifting in the shaft (closed form, soft_particle sprite)
    const N = 420, pos = new Float32Array(N * 3), seed = new Float32Array(N * 4);
    for (let k = 0; k < N; k++) { seed[k * 4] = rng(); seed[k * 4 + 1] = rng(); seed[k * 4 + 2] = rng(); seed[k * 4 + 3] = rng(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const motes = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: G.uTime, uC: { value: new THREE.Vector3(floorP.x, floorP.y, floorP.z) }, uH: { value: h }, uR: { value: r * 1.3 }, uI: { value: 0 }, uMap: { value: tex(SPR.soft, { clampWrap: true }) }, uScale: { value: OUT_H / 2 } },
      vertexShader: `attribute vec4 seed; uniform float uTime, uH, uR, uScale; uniform vec3 uC; varying float vA;
        void main() {
          float y = fract( seed.y - uTime * ( 0.006 + seed.w * 0.01 ) ) * uH;
          float a = seed.x * 6.2831 + uTime * ( 0.05 + seed.z * 0.1 ) + sin( uTime * 0.3 + seed.w * 6.0 ) * 0.4;
          float rr = sqrt( seed.z ) * uR * ( 0.75 + 0.35 * y / uH );
          vec3 p = uC + vec3( cos( a ) * rr, y, sin( a ) * rr );
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          vA = smoothstep( 0.0, 0.1, y / uH ) * smoothstep( 1.0, 0.8, y / uH ) * ( 0.4 + 0.6 * fract( seed.w * 13.7 ) );
          gl_PointSize = clamp( ( 0.025 + seed.w * 0.03 ) * uScale * projectionMatrix[1][1] / -mv.z, 1.0, 64.0 );
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uI; varying float vA; void main() { float m = texture2D( uMap, gl_PointCoord ).a; gl_FragColor = vec4( vec3( 0.75, 0.86, 1.0 ) * m * vA * uI * 1.6, 1.0 ); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false,
    }));
    motes.frustumCulled = false; CAVE.all.add(motes);
    SHAFTS.list.push({ s, top, floor: floorP, r, cone, motes, holeY });
  });
}

function updateShafts(T, pose, camS) {
  const inside = CAVE.all.visible;
  // two shadowing spots follow the nearest moulins (only those within reach are lit, the rest stay dark → no pops)
  const order = SHAFTS.list.map((m) => [Math.abs(m.s - camS), m]).sort((a, b) => a[0] - b[0]);
  SHAFTS.list.forEach((m) => {
    const d = Math.abs(m.s - camS);
    const I = inside ? smoothstep(140, 60, d) : 0;
    m.cone.material.uniforms.uI.value = I; m.motes.material.uniforms.uI.value = I;
    m.cone.visible = m.motes.visible = I > 0.001;
  });
  for (let i = 0; i < 2; i++) {
    const sp = LIGHTS.spots[i], e = order[i];
    if (!inside || !e) { sp.intensity = 0; continue; }
    const m = e[1];
    sp.position.set(m.top.x, m.holeY + 10, m.top.z); sp.target.position.copy(m.floor);
    const w = i === 0 ? 1 : smoothstep(order[2] ? order[2][0] : 200, (order[2] ? order[2][0] : 200) - 25, e[0]);
    sp.intensity = 650 * w * smoothstep(150, 70, e[0]);
  }
}
