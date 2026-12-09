// ENVIRONMENT: scene, HDR skies (exterior + cave), moon direction from the HDR, lights, fog.

const scene = new THREE.Scene();
const ENV = { moonDir: new THREE.Vector3(0.5, 0.3, -0.8).normalize(), rotY: 0 };
const LIGHTS = {};
const MOON_DIST = 1800;

async function setupEnvironment() {
  const lf = new RGBELoader().setDataType(THREE.FloatType);
  const lh = new RGBELoader().setDataType(THREE.HalfFloatType);
  const [ext2k, cave2k, bg4k] = await Promise.all([
    lf.loadAsync('assets/hdri/kloppenheim_02_puresky_2k.hdr'),
    lf.loadAsync('assets/hdri/kloppenheim_07_puresky_2k.hdr'),
    lh.loadAsync('assets/hdri/kloppenheim_02_puresky_4k.hdr'),
  ]);
  // ---- moon: brightest pixel of the 2k exterior sky (upper hemisphere)
  {
    const { width: w, height: h, data } = ext2k.image;
    let best = -1, bx = 0, by = 0;
    for (let y = 0; y < h / 2; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; const L = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      if (L > best) { best = L; bx = x; by = y; }
    }
    // three's equirect convention: u = atan(z, x)/2π + 0.5, v = asin(y)/π + 0.5 ; flipY → image row 0 is v = 1
    const u = (bx + 0.5) / w, v = 1 - (by + 0.5) / h;
    const phi = (u - 0.5) * 2 * Math.PI, th = (v - 0.5) * Math.PI;
    const d0 = new THREE.Vector3(Math.cos(th) * Math.cos(phi), Math.sin(th), Math.cos(th) * Math.sin(phi));
    // rotate the sky about Y so the moon sits 35° right of the travel direction (−Z)
    const target = new THREE.Vector3(Math.sin(35 * D2R), 0, -Math.cos(35 * D2R));
    let bestA = 0, bestDot = -2; const m = new THREE.Matrix4(), tmp = new THREE.Vector3();
    for (let a = 0; a < Math.PI * 2; a += 0.0005) { tmp.copy(d0).applyMatrix4(m.makeRotationY(a)); tmp.y = 0; tmp.normalize(); const dd = tmp.dot(target); if (dd > bestDot) { bestDot = dd; bestA = a; } }
    ENV.rotY = bestA;
    ENV.moonDir.copy(d0).applyMatrix4(m.makeRotationY(bestA)).normalize();
    ENV.moonElevationDeg = th / D2R; ENV.moonPixel = [bx, by]; ENV.moonPeak = best;
  }
  // ---- cave environment: the dim overcast sky tinted blue
  {
    const d = cave2k.image.data;
    for (let i = 0; i < d.length; i += 4) { d[i] *= 0.30; d[i + 1] *= 0.62; d[i + 2] *= 1.05; }
    cave2k.needsUpdate = true;
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  ext2k.mapping = THREE.EquirectangularReflectionMapping;
  cave2k.mapping = THREE.EquirectangularReflectionMapping;
  ENV.ext = pmrem.fromEquirectangular(ext2k).texture;
  ENV.cave = pmrem.fromEquirectangular(cave2k).texture;
  pmrem.dispose();
  bg4k.mapping = THREE.EquirectangularReflectionMapping;
  ENV.bg = bg4k;
  ENV.caveBg = new THREE.Color(0x01040a);
  scene.backgroundRotation.set(0, ENV.rotY, 0);
  scene.environmentRotation.set(0, ENV.rotY, 0);
  setEnvironmentMode('exterior');
}

let ENV_MODE = '';
function setEnvironmentMode(mode) {
  if (mode === ENV_MODE) return;
  ENV_MODE = mode;
  if (mode === 'exterior') {
    scene.background = ENV.bg; scene.backgroundIntensity = 0.55;
    scene.environment = ENV.ext; scene.environmentIntensity = 0.55;
  } else {
    scene.background = scene.fog ? scene.fog.color : ENV.caveBg;   // distant culled tunnel reads as fog, never a hole
    scene.environment = ENV.cave; scene.environmentIntensity = 0.38;
  }
}

function setupLights() {
  const moon = new THREE.DirectionalLight(0xb9d4ff, 1.6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const sc = moon.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 400;
  moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04; moon.shadow.radius = 3;
  scene.add(moon, moon.target);
  LIGHTS.moon = moon;

  const lantern = new THREE.PointLight(0xffb35c, 6, 25, 2);
  lantern.castShadow = true; lantern.shadow.mapSize.set(512, 512); lantern.shadow.bias = -0.012; lantern.shadow.normalBias = 0.09;
  lantern.shadow.camera.near = 0.08; lantern.shadow.camera.far = 25; lantern.shadow.radius = 4;
  scene.add(lantern); LIGHTS.lantern = lantern;

  LIGHTS.spots = [];
  for (let i = 0; i < 2; i++) {
    const sp = new THREE.SpotLight(0xbcd8ff, 0, 60, 0.34, 0.55, 1.2);
    sp.castShadow = true; sp.shadow.mapSize.set(512, 512); sp.shadow.bias = -0.0008; sp.shadow.camera.near = 2; sp.shadow.camera.far = 60;
    scene.add(sp, sp.target); LIGHTS.spots.push(sp);
  }
  LIGHTS.pool = [];
  for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(0x4fd0ff, 0, 18, 2); scene.add(p); LIGHTS.pool.push(p); }
  LIGHTS.flash = new THREE.PointLight(0xbff4ff, 0, 14, 2); scene.add(LIGHTS.flash);

  scene.fog = new THREE.Fog(0x0a1424, 0.004, encodeFogFar(0.0, -1000));
}
