import * as THREE from 'three';
import { FOUNTAIN_MEASURE_T, FOUNTAIN_PX, HEIGHT, ISLAND, PALETTE, WIDTH } from './config';
import { createRng } from './rng';
import { Noise } from './noise';
import { Terrain } from './terrain';
import { buildRivers } from './rivers';
import { Palms } from './palms';
import { Billboards } from './billboards';
import { Eruption } from './eruption';
import { CameraRig } from './camera';
import { makeSeaNormalMap, makeSmokeTexture } from './textures';
import { craterGlow, eruptionIntensity, exposureForFrame, riverProgress } from './timeline';
import { NUM_LAVA_LIGHTS } from '../shaders/common';
import { terrainVertex, terrainFragment } from '../shaders/terrain';
import { skyVertex, skyFragment } from '../shaders/sky';
import { seaVertex, seaFragment } from '../shaders/sea';
import { riverVertex, craterFragment } from '../shaders/river';
import { createComposer } from '../fx/composer';

const lin = (hex: string) => new THREE.Color(hex);

export const createWorld = (renderer: THREE.WebGLRenderer) => {
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);

  // One seeded generator; consumers draw from it in this fixed order.
  const rng = createRng();
  const noise = new Noise(rng);
  const terrain = new Terrain(noise, rng);
  const grainSeed = Math.floor(rng() * 1000);
  const rig = new CameraRig(noise, [rng() * 100, rng() * 100]);
  const camera = rig.camera;

  const scene = new THREE.Scene();
  scene.background = lin(PALETTE.haze);

  const lava = Array.from({ length: NUM_LAVA_LIGHTS }, () => new THREE.Vector4());
  const lavaRad = new Array(NUM_LAVA_LIGHTS).fill(1);
  const shared: Record<string, THREE.IUniform> = {
    uFogColor: { value: lin(PALETTE.haze) },
    uFogDensity: { value: 0.0019 },
    uCamPos: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uLava: { value: lava },
    uLavaRad: { value: lavaRad },
    cHot: { value: lin(PALETTE.whiteHot) },
    cLava: { value: lin(PALETTE.lava) },
    cCrust: { value: new THREE.Color(0.075, 0.012, 0.006) },
  };

  // ---- sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 48, 24),
    new THREE.ShaderMaterial({ vertexShader: skyVertex, fragmentShader: skyFragment, uniforms: { uTime: shared.uTime }, side: THREE.BackSide, depthWrite: false })
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // ---- terrain
  const terrainMat = new THREE.ShaderMaterial({
    vertexShader: terrainVertex,
    fragmentShader: terrainFragment,
    uniforms: {
      ...shared,
      cBasalt: { value: lin(PALETTE.basalt) },
      cAsh: { value: lin(PALETTE.ash) },
      cMoss: { value: lin(PALETTE.moss) },
      cGreen: { value: lin(PALETTE.green) },
      cSand: { value: lin(PALETTE.sand) },
      uKeyDir: { value: new THREE.Vector3(-0.75, 0.42, 0.5).normalize() },
      uKeyCol: { value: new THREE.Color(0.95, 0.42, 0.34).multiplyScalar(1.3) },
      uSkyAmb: { value: new THREE.Color(0.30, 0.17, 0.40) },
      uGroundAmb: { value: new THREE.Color(0.07, 0.035, 0.035) },
    },
  });
  const terrainMesh = new THREE.Mesh(terrain.buildGeometry(), terrainMat);
  scene.add(terrainMesh);

  // ---- sea
  const seaUniforms: Record<string, THREE.IUniform> = {
    ...shared,
    uNormalMap: { value: makeSeaNormalMap(rng) },
    uGlow: { value: 0 },
    uIslandR: { value: ISLAND.R0 * 1.0 },
    uIslandH: { value: terrain.rimHeight() + 1 },
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: seaVertex, fragmentShader: seaFragment, uniforms: seaUniforms }));
  scene.add(sea);

  // ---- crater lava disc
  const vent = terrain.vent();
  const craterUniforms = { ...shared, uGlow: { value: 0 } };
  const crater = new THREE.Mesh(new THREE.CircleGeometry(ISLAND.RC * 0.62, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: riverVertex, fragmentShader: craterFragment, uniforms: craterUniforms }));
  crater.position.set(0, terrain.height(0, 0) + 0.55, 0);
  scene.add(crater);

  // ---- rivers
  const rivers = buildRivers(terrain, shared);
  rivers.forEach((r) => scene.add(r.mesh));

  // ---- palms
  const palms = new Palms(terrain, noise, rng, { ...shared, uGlow: { value: 0 } });
  scene.add(palms.mesh);

  // ---- particles
  const smokeTex = makeSmokeTexture(rng);
  const smoke = new Billboards(2600, 'smoke', { ...shared, uSmoke: { value: smokeTex } });
  smoke.mesh.renderOrder = 5;
  scene.add(smoke.mesh);
  const add = new Billboards(4000, 'additive', { ...shared });
  add.mesh.renderOrder = 6;
  scene.add(add.mesh);
  const eruption = new Eruption(terrain, noise, rng, rivers);

  // ---- fountain height: solve world height so the column is 340 px tall on
  // screen from the camera pose at t = 0.78 s.
  {
    let lo = 1, hi = 200;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      const px = rig.pixelHeight(FOUNTAIN_MEASURE_T, vent, vent.clone().add(new THREE.Vector3(0, mid, 0)));
      if (px < FOUNTAIN_PX) lo = mid; else hi = mid;
    }
    eruption.fountainH = (lo + hi) / 2;
  }

  const { composer, grade } = createComposer(renderer, scene, camera, WIDTH, HEIGHT);

  const info = {
    fountainH: eruption.fountainH,
    fountainPx: rig.pixelHeight(FOUNTAIN_MEASURE_T, vent, vent.clone().add(new THREE.Vector3(0, eruption.fountainH, 0))),
    ventScreenY: rig.screenY(FOUNTAIN_MEASURE_T, vent),
    palms: palms.palms.length,
    riverLengths: rivers.map((r) => r.length),
  };
  (globalThis as unknown as { __volcano: unknown }).__volcano = info;
  console.log('[volcano] world', JSON.stringify(info));

  const render = (frame: number) => {
    const t = frame / 30;
    rig.apply(t);
    shared.uTime.value = t;
    (shared.uCamPos.value as THREE.Vector3).copy(camera.position);
    rivers.forEach((r, i) => (r.uniforms.uProgress.value = riverProgress(i, t)));
    craterUniforms.uGlow.value = craterGlow(t);
    const er = eruptionIntensity(t);
    seaUniforms.uGlow.value = 0.15 * craterGlow(t) + er;
    palms.uniforms.uGlow.value = 0.2 * craterGlow(t) + er;
    palms.update(t);
    eruption.update(t, add, smoke, lava, lavaRad);
    smoke.end(camera);
    add.end();
    renderer.toneMappingExposure = 1.0 * exposureForFrame(frame);
    grade.uniforms.uSeed.value = grainSeed + frame * 1.618;
    composer.render();
  };
  return { render, info };
};
