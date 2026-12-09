// SLED + LANTERN: procedural brass-and-wood sled at real scale (1.9 m × 0.7 m, deck 0.28 m) built from the
// wood/brass/leather sets, cargo crate, rope, compass, Lantern_01 ×1.6 with a procedural flame and warm light.

const SLED = { group: new THREE.Group(), lanternPivot: new THREE.Group(), flame: null, glow: null };

function ropeTextures() {
  // canvas-generated twisted-rope diffuse + normal (the only generated texture besides the supplied noise)
  const W = 256, H = 64;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const g = hc.getContext('2d');
  const height = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ph = (x / W * 8 + y / H * 3) % 1;                         // three strands twisting along the rope
    const strand = Math.pow(Math.sin(ph * Math.PI), 0.7);
    const fib = 0.15 * Math.sin((x / W * 160 + y / H * 20) * Math.PI) ;
    height[y * W + x] = strand * 0.85 + fib * strand;
  }
  const dimg = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { const h = height[i]; dimg.data[i * 4] = 70 + 110 * h; dimg.data[i * 4 + 1] = 52 + 86 * h; dimg.data[i * 4 + 2] = 32 + 52 * h; dimg.data[i * 4 + 3] = 255; }
  g.putImageData(dimg, 0, 0);
  const nc = document.createElement('canvas'); nc.width = W; nc.height = H; const gn = nc.getContext('2d'); const nimg = gn.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hx = height[y * W + ((x + 1) % W)] - height[y * W + ((x - 1 + W) % W)];
    const hy = height[((y + 1) % H) * W + x] - height[((y - 1 + H) % H) * W + x];
    const n = new THREE.Vector3(-hx * 3, -hy * 3, 1).normalize(); const i = (y * W + x) * 4;
    nimg.data[i] = (n.x * 0.5 + 0.5) * 255; nimg.data[i + 1] = (n.y * 0.5 + 0.5) * 255; nimg.data[i + 2] = (n.z * 0.5 + 0.5) * 255; nimg.data[i + 3] = 255;
  }
  gn.putImageData(nimg, 0, 0);
  const d = new THREE.CanvasTexture(hc); d.colorSpace = THREE.SRGBColorSpace; d.wrapS = d.wrapT = THREE.RepeatWrapping;
  const n = new THREE.CanvasTexture(nc); n.colorSpace = THREE.NoColorSpace; n.wrapS = n.wrapT = THREE.RepeatWrapping;
  return { d, n };
}

function buildSled() {
  const S = SLED.group; S.name = 'sled';
  const M = {
    iron: pbr('metal_plate', { repeat: [3, 0.3], roughness: 0.9, env: 1.2 }),
    brass: brassMaterial([1, 1]),
    pine: pbr('coated_pine', { repeat: [0.6, 0.6], physical: true, clearcoat: 0.55, clearcoatRoughness: 0.18 }),
    walnut: pbr('european_walnut_veneer_04', { repeat: [0.5, 0.5], tint: 0x5c4030, physical: true, clearcoat: 0.6, clearcoatRoughness: 0.12 }),
    planks: pbr('dark_wooden_planks', { repeat: [1, 1] }),
    leather: pbr('brown_leather', { repeat: [1, 1] }),
    strap: pbr('fabric_leather_02', { repeat: [2, 0.25] }),
    blanket: pbr('knitted_fleece', { repeat: [1.5, 1.5], tint: 0xa85848 }),
    wool: pbr('wool_boucle', { repeat: [1, 1], tint: 0xb8b0a8 }),
  };
  const rt = ropeTextures();
  const ropeMat = (len) => { const m = new THREE.MeshStandardMaterial({ map: rt.d.clone(), normalMap: rt.n.clone(), roughness: 0.92, metalness: 0 }); m.map.repeat.set(len / 0.06, 1); m.normalMap.repeat.set(len / 0.06, 1); m.map.needsUpdate = m.normalMap.needsUpdate = true; return m; };
  SLED.mats = M;
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = true; S.add(m); return m; };
  const box = (w, h, d, r = 0.006) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));

  // runners: curved flat bars upturned at both ends, dark iron with brass shoes
  const runnerPts = [[0.98, 0.24], [0.95, 0.12], [0.88, 0.035], [0.76, 0.006], [0.4, 0.0], [0, 0], [-0.4, 0.0], [-0.7, 0.004], [-0.84, 0.03], [-0.95, 0.11], [-1.0, 0.24], [-0.98, 0.36], [-0.9, 0.41], [-0.83, 0.37], [-0.84, 0.31]];
  const runnerCurve = new THREE.CatmullRomCurve3(runnerPts.map(([z, y]) => new THREE.Vector3(0, y + 0.014, z)), false, 'centripetal');
  const shoeCurve = new THREE.CatmullRomCurve3(runnerPts.slice(2, 9).map(([z, y]) => new THREE.Vector3(0, y + 0.004, z)), false, 'centripetal');
  for (const sx of [-0.3, 0.3]) {
    const g = new THREE.TubeGeometry(runnerCurve, 120, 0.016, 10, false); g.scale(0.62, 1, 1); g.translate(sx, 0, 0);
    add(g, M.iron);
    const gs = new THREE.TubeGeometry(shoeCurve, 80, 0.0075, 8, false); gs.scale(1.6, 0.8, 1); gs.translate(sx, 0, 0);
    add(gs, M.brass);
    // brass caps on the curls
    add(new THREE.SphereGeometry(0.022, 16, 12), M.brass, sx, 0.33, -0.845);
    add(new THREE.SphereGeometry(0.02, 16, 12), M.brass, sx, 0.25, 0.985);
  }
  // stanchions + cross-bars (varnished pine) with brass bolts
  const boltPos = [];
  for (const z of [-0.6, -0.2, 0.22, 0.62]) {
    for (const sx of [-0.3, 0.3]) { add(box(0.034, 0.25, 0.046, 0.008), M.pine, sx, 0.15, z); boltPos.push([sx * 1.07, 0.24, z], [sx * 1.07, 0.06, z]); }
    add(box(0.68, 0.03, 0.04, 0.008), M.pine, 0, 0.245, z);
  }
  // deck planks
  for (let i = 0; i < 7; i++) {
    const x = -0.282 + i * 0.094; const g = box(0.088, 0.022, 1.5, 0.005);
    const m = add(g, M.planks, x, 0.27, -0.03);
    m.material = M.planks;
    boltPos.push([x, 0.283, -0.6], [x, 0.283, 0.62]);
  }
  // side rails with walnut trim
  for (const sx of [-0.335, 0.335]) {
    add(box(0.034, 0.052, 1.44, 0.01), M.pine, sx, 0.345, -0.03);
    add(box(0.05, 0.012, 1.44, 0.005), M.walnut, sx, 0.377, -0.03);
    for (const z of [-0.62, -0.2, 0.22, 0.62]) { add(box(0.028, 0.06, 0.03, 0.006), M.pine, sx, 0.31, z); boltPos.push([sx * 1.06, 0.345, z]); }
  }
  // scroll prow (lathed/extruded curl) with brass bands and cap
  const prowCurve = new THREE.CatmullRomCurve3([[0, 0.285, -0.76], [0, 0.33, -0.86], [0, 0.42, -0.95], [0, 0.53, -0.985], [0, 0.6, -0.93], [0, 0.6, -0.86], [0, 0.55, -0.83], [0, 0.51, -0.87], [0, 0.53, -0.91]].map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const pg = new THREE.TubeGeometry(prowCurve, 90, 0.028, 12, false); pg.scale(1.6, 1, 1);
  add(pg, M.pine);
  for (const t of [0.12, 0.3]) { const p = prowCurve.getPointAt(t), tg = prowCurve.getTangentAt(t); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.006, 8, 20), M.brass); ring.scale.set(1.6, 1, 1); ring.position.copy(p); ring.lookAt(p.clone().add(tg)); ring.castShadow = true; S.add(ring); }
  add(new THREE.SphereGeometry(0.03, 16, 12), M.brass, 0, 0.53, -0.91);
  // dash board + compass ×1.5
  add(box(0.62, 0.15, 0.03, 0.008), M.walnut, 0, 0.36, -0.735);
  add(box(0.2, 0.02, 0.14, 0.005), M.walnut, 0.16, 0.44, -0.7);
  {
    const c = GLB.get('seadogs_compass').clone(true); c.scale.setScalar(1.5); c.position.set(0.16, 0.45, -0.7); c.rotation.y = Math.PI;
    c.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); S.add(c);
  }
  // seat: leather cushion + backrest on a pine frame, wool blanket, straps
  add(box(0.58, 0.1, 0.42, 0.04), M.leather, 0, 0.335, 0.45);
  const back = add(box(0.58, 0.36, 0.06, 0.03), M.leather, 0, 0.55, 0.7, -0.22);
  for (const sx of [-0.27, 0.27]) add(box(0.035, 0.42, 0.035, 0.008), M.pine, sx, 0.5, 0.715, -0.22);
  {
    const g = new RoundedBoxGeometry(0.46, 0.08, 0.3, 4, 0.035); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setY(i, y + 0.012 * TL.noise2(x * 18, z * 18, 3) + (x > 0.1 ? -0.02 * (x - 0.1) / 0.13 : 0)); }
    g.computeVertexNormals(); add(g, M.blanket, -0.03, 0.42, 0.46, 0, 0.12);
    // blanket drape over the left rail
    const d = new THREE.PlaneGeometry(0.42, 0.34, 16, 14); const q = d.attributes.position;
    for (let i = 0; i < q.count; i++) { const u = q.getX(i), v = q.getY(i); const t = (v + 0.17) / 0.34; const ang = t * 1.9; q.setXYZ(i, -0.335 - Math.sin(ang) * 0.09 * (1 - 0.3 * t) + 0.004 * TL.noise2(u * 30, v * 30, 5), 0.38 + Math.cos(ang) * 0.1 - t * 0.12, 0.38 + u); }
    d.computeVertexNormals(); const dm = add(d, M.blanket); dm.material = M.blanket.clone(); dm.material.side = THREE.DoubleSide;
  }
  for (const z of [0.36, 0.56]) add(box(0.6, 0.006, 0.035, 0.002), M.strap, 0, 0.392, z);
  // cargo: crate strapped down with rope, coiled rope
  {
    const c = GLB.get('wooden_crate_01').clone(true); c.rotation.y = Math.PI / 2; c.position.set(0, 0.281, -0.3);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); S.add(c);
    // rope lashings around the crate (crate footprint after rotation: x ±0.205, z −0.3 ± 0.41, top 0.63)
    for (const z of [-0.5, -0.12]) {
      const pts = [[-0.335, 0.35], [-0.24, 0.42], [-0.215, 0.6], [-0.17, 0.64], [0, 0.645], [0.17, 0.64], [0.215, 0.6], [0.24, 0.42], [0.335, 0.35]].map(([x, y]) => new THREE.Vector3(x, y, z + x * 0.02));
      const cv = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); const L = cv.getLength();
      add(new THREE.TubeGeometry(cv, 80, 0.007, 8, false), ropeMat(L));
    }
    // a leather strap along the crate
    add(box(0.035, 0.006, 0.86, 0.002), M.strap, 0.09, 0.634, -0.3);
    // coiled rope on the deck by the seat
    const coil = []; for (let i = 0; i <= 220; i++) { const t = i / 220, a = t * Math.PI * 2 * 4.2, r = 0.05 + 0.055 * t; coil.push(new THREE.Vector3(0.19 + Math.cos(a) * r, 0.291 + 0.012 * Math.sin(a * 0.5) + 0.004 * t, 0.17 + Math.sin(a) * r)); }
    const cv = new THREE.CatmullRomCurve3(coil); add(new THREE.TubeGeometry(cv, 400, 0.0065, 8, false), ropeMat(cv.getLength()));
  }
  // lantern post (brass tube) with a forward arm
  const postCurve = new THREE.CatmullRomCurve3([[0.0, 0.29, -0.7], [0.0, 0.7, -0.72], [0.0, 1.06, -0.76], [0, 1.16, -0.86], [0, 1.15, -1.02], [0, 1.12, -1.13]].map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  add(new THREE.TubeGeometry(postCurve, 60, 0.012, 10, false), M.brass);
  add(new THREE.SphereGeometry(0.018, 12, 10), M.brass, 0, 1.12, -1.13);
  // bolts (instanced brass)
  {
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 10, 8), M.brass, boltPos.length);
    boltPos.forEach((p, i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p[0], p[1], p[2])));
    im.castShadow = true; S.add(im);
  }
  // ---- lantern on a short chain (pivot at the arm end; swings from the pendulum table)
  const pivot = SLED.lanternPivot; pivot.position.set(0, 1.105, -1.13); S.add(pivot);
  const chainMat = M.brass;
  for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0028, 6, 14), chainMat); l.position.set(0, -0.012 - i * 0.02, 0); l.rotation.y = i % 2 ? Math.PI / 2 : 0; l.scale.set(1, 1.5, 1); pivot.add(l); }
  const lantern = GLB.get('Lantern_01').clone(true); lantern.scale.setScalar(1.6);
  const bb = new THREE.Box3().setFromObject(lantern); lantern.position.set(0, -0.11 - bb.max.y, 0);
  lantern.traverse((o) => {
    if (!o.isMesh) return; o.castShadow = false; o.receiveShadow = false;
    const m = o.material = o.material.clone();
    if (m.transmission) { m.transmission = 0; }
    if (/glass/i.test(m.name)) { m.transparent = true; m.opacity = 0.28; m.depthWrite = false; m.roughness = 0.08; m.envMapIntensity = 1.4; m.emissive = new THREE.Color(0xffa040); m.emissiveIntensity = 0.12; }
    else { m.metalness = Math.max(m.metalness, 0.9); m.envMapIntensity = 1.2; }
  });
  pivot.add(lantern);
  const lanternBase = lantern.position.y; const flameY = lanternBase + 0.12 * 1.6;
  SLED.flameLocal = new THREE.Vector3(0, flameY, 0);
  // procedural flame: two crossed cards with a noise-driven flicker shader + emissive core + glow sprite
  const flameMat = new THREE.ShaderMaterial({
    uniforms: { uTime: G.uTime, uFlicker: { value: 1 }, gFbm: G.gFbm },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: `uniform float uTime, uFlicker; uniform sampler2D gFbm; varying vec2 vUv;
      void main() { vec2 p = vUv - vec2( 0.5, 0.18 );
        float n = texture2D( gFbm, vec2( vUv.x * 0.6 + 0.3, vUv.y * 0.5 - uTime * 0.9 ) ).r - 0.5;
        p.x += n * 0.16 * vUv.y;
        float w = 0.22 * ( 1.0 - smoothstep( 0.0, 0.8, p.y ) ) * ( 0.8 + 0.2 * uFlicker ) + 0.02;
        float d = abs( p.x ) / w; float shape = smoothstep( 1.0, 0.2, d ) * smoothstep( -0.18, 0.02, p.y ) * smoothstep( 0.82 * uFlicker, 0.1, p.y );
        float tcore = clamp( 1.0 - d * 0.8 - p.y * 0.9, 0.0, 1.0 );
        vec3 col = mix( vec3( 0.9, 0.18, 0.02 ), vec3( 1.0, 0.55, 0.12 ), smoothstep( 0.0, 0.5, tcore ) );
        col = mix( col, vec3( 1.0, 0.92, 0.7 ), smoothstep( 0.55, 0.95, tcore ) );
        float blue = smoothstep( 0.0, -0.12, p.y ) * smoothstep( 1.0, 0.3, d );
        col = mix( col, vec3( 0.25, 0.4, 1.0 ), blue * 0.6 );
        gl_FragColor = vec4( col * shape * 9.0, shape ); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide, fog: false,
  });
  const flame = new THREE.Group(); flame.position.copy(SLED.flameLocal);
  for (const r of [0, Math.PI / 2]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.085), flameMat); c.position.y = 0.025; c.rotation.y = r; flame.add(c); }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.4).multiplyScalar(14), fog: false }));
  core.position.y = 0.012; flame.add(core);
  pivot.add(flame); SLED.flame = flame; SLED.flameMat = flameMat;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(SPR.glow, { clampWrap: true }), color: new THREE.Color(1.0, 0.62, 0.3).multiplyScalar(2.2), blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, transparent: true, fog: false }));
  glow.scale.set(0.55, 0.55, 1); glow.position.copy(SLED.flameLocal).add(new THREE.Vector3(0, 0.02, 0)); pivot.add(glow); SLED.glow = glow;
  S.traverse((o) => { if (o.isMesh && o.material && !o.material.isShaderMaterial) o.material.envMapIntensity = o.material.envMapIntensity ?? 1; });
  scene.add(S);
}

const _sm = new THREE.Matrix4(), _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sz = new THREE.Vector3(), _sq = new THREE.Quaternion();
/** Places the sled from a pose (position on the floor, banked basis) + suspension, swings the lantern. */
function placeSled(pose, T, pend) {
  _sz.set(-pose.fwd[0], -pose.fwd[1], -pose.fwd[2]);
  _sy.set(pose.up[0], pose.up[1], pose.up[2]);
  _sx.crossVectors(_sy, _sz).normalize(); _sy.crossVectors(_sz, _sx).normalize();
  _sm.makeBasis(_sx, _sy, _sz);
  SLED.group.quaternion.setFromRotationMatrix(_sm);
  SLED.group.rotateY(-pose.yaw); SLED.group.rotateX(pose.susPitch); SLED.group.rotateZ(pose.susRoll);
  // the bounce lifts the sled by at most a few millimetres so the runners stay on the ice
  const bounce = 0.004 * Math.max(0, TL.noise1(pose.s * 2.3, 17)) * clamp(pose.speed / 25, 0, 1);
  SLED.group.position.set(pose.pos[0] + pose.up[0] * bounce, pose.pos[1] + pose.up[1] * bounce, pose.pos[2] + pose.up[2] * bounce);
  SLED.group.updateMatrixWorld(true);
  // lantern pendulum: angles are relative to world vertical → remove the sled's own bank/pitch
  const sledRoll = pose.bank + pose.susRoll, sledPitch = pose.susPitch + Math.asin(clamp(pose.fwd[1], -1, 1));
  SLED.lanternPivot.rotation.set(pend[0] - sledPitch, 0, -(pend[1]) + sledRoll * 0.92);
  SLED.lanternPivot.updateMatrixWorld(true);
  // flicker (deterministic noise of T)
  const fl = 0.82 + 0.12 * TL.noise1(T * 9.0, 201) + 0.06 * TL.noise1(T * 23.0, 202);
  SLED.flameMat.uniforms.uFlicker.value = fl;
  SLED.flicker = fl;
  const fw = SLED.flame.getWorldPosition(new THREE.Vector3());
  SLED.flameWorld = fw;
  return fw;
}
