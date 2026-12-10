// cubies.js — the 26 cubies of one cube: rounded matte-black bodies plus separate, slightly raised,
// rounded sticker tiles with a subtle clearcoat. Geometry and materials are shared by both cubes.

import * as THREE from 'three';
import { FACELET_GEO } from '../geometry.js';
import { FACES } from '../geometry.js';

// Sticker colours (sRGB). Western scheme; tuned so ACES keeps them saturated but not neon.
export const STICKER_HEX = {
  U: 0xf2f1ea, // white
  R: 0xc8102e, // red
  F: 0x00a05a, // green
  D: 0xffd200, // yellow
  L: 0xff6a13, // orange
  B: 0x0b55c8, // blue
};

const BODY = 0.965;     // cubie body size (1.0 pitch → thin black gaps)
const BODY_R = 0.105;   // body corner radius
const STICKER = 0.80;   // sticker tile size
const STICKER_R = 0.115;

/** Rounded box: subdivided box whose margin vertices are projected onto rounded corners. */
function roundedBox(size, radius, k = 4) {
  const seg = 2 * k + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const pos = g.attributes.position, nrm = g.attributes.normal;
  const h = size / 2, inner = h - radius;
  const remap = (t) => {
    // t in [-0.5, 0.5] on a uniform grid of `seg` steps → margin steps span `radius`
    const i = Math.round((t + 0.5) * seg);
    if (i <= k) return -h + (radius * i) / k;
    if (i >= seg - k) return h - (radius * (seg - i)) / k;
    return 0; // the single middle segment collapses to its ends (never hit for vertices)
  };
  const p = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.set(remap(pos.getX(i)), remap(pos.getY(i)), remap(pos.getZ(i)));
    c.set(THREE.MathUtils.clamp(p.x, -inner, inner), THREE.MathUtils.clamp(p.y, -inner, inner), THREE.MathUtils.clamp(p.z, -inner, inner));
    d.subVectors(p, c);
    if (d.lengthSq() < 1e-12) d.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    d.normalize();
    pos.setXYZ(i, c.x + d.x * radius, c.y + d.y * radius, c.z + d.z * radius);
    nrm.setXYZ(i, d.x, d.y, d.z);
  }
  g.computeBoundingSphere();
  return g;
}

function stickerGeometry() {
  const s = STICKER / 2 - STICKER_R, r = STICKER_R;
  const shape = new THREE.Shape();
  shape.moveTo(-s, -s - r);
  shape.lineTo(s, -s - r);
  shape.quadraticCurveTo(s + r, -s - r, s + r, -s);
  shape.lineTo(s + r, s);
  shape.quadraticCurveTo(s + r, s + r, s, s + r);
  shape.lineTo(-s, s + r);
  shape.quadraticCurveTo(-s - r, s + r, -s - r, s);
  shape.lineTo(-s - r, -s);
  shape.quadraticCurveTo(-s - r, -s - r, -s, -s - r);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 3, curveSegments: 8,
  });
  g.translate(0, 0, -0.008 / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * Planar-reflection support: during the mirrored pass (uMirror = 1) cube fragments fade to fully
 * transparent with their depth below the floor, so the reflection is faint at the contact point and
 * vanishes quickly — independent of the floor's extent. Uniform objects are shared, so switching
 * passes never recompiles a shader.
 */
export const REFLECT = { uMirror: { value: 0 }, uFloorY: { value: -1.74 }, uStrength: { value: 0.34 } };
function patchReflect(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uMirror = REFLECT.uMirror;
    sh.uniforms.uFloorY = REFLECT.uFloorY;
    sh.uniforms.uStrength = REFLECT.uStrength;
    sh.vertexShader = 'varying float vWorldY;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'varying float vWorldY;\nuniform float uMirror;\nuniform float uFloorY;\nuniform float uStrength;\n' +
      sh.fragmentShader.replace('#include <dithering_fragment>',
        '#include <dithering_fragment>\n  if (uMirror > 0.5) { gl_FragColor *= uStrength * exp(-max(uFloorY - vWorldY, 0.0) * 1.35); }');
  };
  mat.customProgramCacheKey = () => 'reflect-v1';
}

let SHARED = null;
/** Geometry + materials shared by every cube (built once). */
export function sharedAssets() {
  if (SHARED) return SHARED;
  const body = roundedBox(BODY, BODY_R, 4);
  const sticker = stickerGeometry();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.55 });
  const stickerMats = {};
  for (const f of FACES) {
    stickerMats[f] = new THREE.MeshPhysicalMaterial({
      color: STICKER_HEX[f], roughness: 0.38, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22,
      envMapIntensity: 0.9,
    });
    stickerMats[f].userData.face = f;
  }
  patchReflect(bodyMat);
  for (const f of FACES) patchReflect(stickerMats[f]);
  SHARED = { body, sticker, bodyMat, stickerMats };
  return SHARED;
}

const Z = new THREE.Vector3(0, 0, 1);

/**
 * Build one cube: returns { group, cubies }. Each cubie is a THREE.Group positioned on the integer
 * grid with a body mesh and sticker meshes (sticker.userData.face = colour letter).
 */
export function buildCube() {
  const S = sharedAssets();
  const group = new THREE.Group();
  const byPos = new Map();
  const cubies = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const body = new THREE.Mesh(S.body, S.bodyMat);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    g.userData.stickers = [];
    group.add(g);
    cubies.push(g);
    byPos.set(`${x},${y},${z}`, g);
  }
  FACELET_GEO.forEach((geo, i) => {
    const face = FACES[Math.floor(i / 9)];
    const m = new THREE.Mesh(S.sticker, S.stickerMats[face]);
    const n = new THREE.Vector3(...geo.normal);
    m.position.copy(n).multiplyScalar(BODY / 2 + 0.006);
    m.quaternion.setFromUnitVectors(Z, n);
    m.castShadow = false; m.receiveShadow = true;
    m.userData.face = face;
    const cubie = byPos.get(geo.pos.join(','));
    cubie.add(m);
    cubie.userData.stickers.push(m);
  });
  return { group, cubies };
}

/** Recolour every sticker to match a solved cube (used by reset). */
export function resetColours(cube) {
  const S = sharedAssets();
  for (const c of cube.cubies) for (const s of c.userData.stickers) { s.material = S.stickerMats[s.userData.homeFace || s.userData.face]; }
}
