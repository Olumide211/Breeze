// scene.js — renderer, procedural studio environment (PMREM), lights, floor with contact shadow and
// a faint planar reflection. One WebGLRenderer draws two "stages" (one per solver) into scissored
// viewports of a single canvas.

import * as THREE from 'three';
import { REFLECT } from './cubies.js';

export function createRenderer(canvas, { preserveDrawingBuffer = false } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.setClearColor(0x000000, 0);
  r.autoClear = false;
  return r;
}

/**
 * Procedural studio "room": dark walls with a few emissive soft-boxes, prefiltered with PMREM.
 * Gives the clearcoat on the stickers soft, believable highlights without any image asset.
 */
export function buildEnvironment(renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x1a1b1e, side: THREE.BackSide }));
  room.position.y = 4;
  scene.add(room);
  const panel = (w, h, intensity, pos, look, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(...look); scene.add(m);
  };
  panel(9, 5, 5.0, [0, 9.8, 1], [0, 0, 0]);             // overhead soft-box
  panel(2.2, 8, 3.2, [-9.5, 4, 3], [0, 3, 0]);          // left strip
  panel(2.2, 8, 2.4, [9.5, 4, -2], [0, 3, 0], 0xf4f6ff); // right strip (slightly cool)
  panel(6, 2.5, 1.6, [2, 3, 9.6], [0, 2, 0]);            // front fill card
  panel(12, 1.2, 0.5, [0, -1.5, -9.6], [0, 0, 0]);       // low back glow (floor bounce)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.035).texture;
  pmrem.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return tex;
}

/** Radial alpha gradient texture drawn on a canvas (procedural; no image files). */
function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let AO_TEX = null;
const FLOOR_R = 7;

/**
 * Floor: dark, rough, translucent. Its alpha is computed analytically per fragment (no texture) and
 * dithered, so the fade into the page background has no 8-bit banding rings: ~0.6 under the cube
 * (the faint reflection shows through), falling smoothly to 0 at the rim.
 */
function floorMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.8, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 0.25, dithering: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vFloorP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFloorP = position.xy / ' + FLOOR_R.toFixed(1) + ';');
    sh.fragmentShader = 'varying vec2 vFloorP;\n' + sh.fragmentShader.replace('#include <alphamap_fragment>',
      `#include <alphamap_fragment>
  float fr = length(vFloorP);
  float fn = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.a *= 0.62 * (1.0 - smoothstep(0.22, 1.0, fr)) + (fn - 0.5) / 160.0;`);
  };
  m.customProgramCacheKey = () => 'floor-v1';
  return m;
}
export const FLOOR_Y = -1.74;

/** One stage: scene + camera + lights + floor; holds a CubeView group. */
export class Stage {
  constructor(envTex) {
    this.scene = new THREE.Scene();
    this.scene.environment = envTex;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    this.root = new THREE.Group();       // cube holder (mirrored for the reflection pass)
    this.scene.add(this.root);

    // Lights: warm-neutral key with soft shadows, cool fill, bright rim from behind.
    this.key = new THREE.DirectionalLight(0xfff6ec, 2.4);
    this.key.position.set(4.5, 9, 6.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    const sc = this.key.shadow.camera;
    sc.left = -3.2; sc.right = 3.2; sc.top = 3.2; sc.bottom = -3.2; sc.near = 2; sc.far = 25;
    this.key.shadow.radius = 6;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.scene.add(this.key, this.key.target);
    this.fill = new THREE.DirectionalLight(0xdfe7ff, 0.55);
    this.fill.position.set(-7, 3, 4);
    this.scene.add(this.fill);
    this.rim = new THREE.DirectionalLight(0xffffff, 1.9);
    this.rim.position.set(-3, 5, -8);
    this.scene.add(this.rim);
    // Sweep light used by the film's opening shot (off otherwise).
    this.sweep = new THREE.SpotLight(0xffffff, 0, 30, 0.35, 0.8, 1.2);
    this.sweep.position.set(-8, 4, 6);
    this.scene.add(this.sweep, this.sweep.target);

    // Floor: a dark, slightly translucent disc (the mirrored cube shows through it faintly),
    // a shadow catcher, and a soft contact-AO blob directly under the cube.
    AO_TEX ||= radialTexture([[0, 'rgba(0,0,0,0.85)'], [0.45, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']], 512);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR_R, 96), floorMaterial());
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = FLOOR_Y;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.38, transparent: true, depthWrite: false, dithering: true }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = FLOOR_Y + 0.002;
    this.shadow.receiveShadow = true;
    this.scene.add(this.shadow);
    this.ao = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.MeshBasicMaterial({ map: AO_TEX, transparent: true, depthWrite: false, toneMapped: false, dithering: true }));
    this.ao.rotation.x = -Math.PI / 2;
    this.ao.position.y = FLOOR_Y + 0.004;
    this.scene.add(this.ao);
    this.reflections = true;
  }

  setCube(view) {
    this.view = view;
    this.root.add(view.group);
  }

  /** Render into viewport (x, y, w, h in CSS pixels, y from the bottom). */
  render(renderer, x, y, w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.setScissorTest(true);
    renderer.clear(true, true, true);
    if (this.reflections) {
      // Reflection pass: the cube mirrored through the floor plane, floor hidden.
      this.root.scale.y = -1;
      this.root.position.y = 2 * FLOOR_Y;
      this.floor.visible = this.shadow.visible = this.ao.visible = false;
      REFLECT.uMirror.value = 1;
      REFLECT.uFloorY.value = FLOOR_Y;
      // (keep castShadow on: toggling it would force a shader recompile every frame)
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.render(this.scene, this.camera);
      renderer.shadowMap.autoUpdate = true;
      REFLECT.uMirror.value = 0;
      this.root.scale.y = 1;
      this.root.position.y = 0;
      this.floor.visible = this.shadow.visible = this.ao.visible = true;
      renderer.clearDepth();
    }
    renderer.shadowMap.needsUpdate = true;
    renderer.render(this.scene, this.camera);
  }
}
