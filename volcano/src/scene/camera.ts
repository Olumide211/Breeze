import * as THREE from 'three';
import { CAMERA, DURATION, HEIGHT, WIDTH } from './config';
import type { Noise } from './noise';
import { easeInOutCubic, kick, shakeAmp } from './timeline';

export class CameraRig {
  camera: THREE.PerspectiveCamera;
  /** focal length in px (vertical) */
  focalPx: number;
  private pos0 = new THREE.Vector3(...CAMERA.pos);
  private target = new THREE.Vector3(...CAMERA.target);
  constructor(private noise: Noise, private shakePhase: [number, number]) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, WIDTH / HEIGHT, 0.5, 8000);
    this.focalPx = HEIGHT / 2 / Math.tan(THREE.MathUtils.degToRad(CAMERA.fov / 2));
  }

  /** Smooth push-in (+6 % scale) and tilt-up (60 px), ease-in-out over the shot. */
  pose(t: number, cam = this.camera) {
    const e = easeInOutCubic(t / DURATION);
    const back = this.pos0.clone().sub(this.target).divideScalar(1 + CAMERA.pushIn * e);
    cam.position.copy(this.target).add(back);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.target);
    cam.rotateX(Math.atan(CAMERA.tiltPx / this.focalPx) * e);
    cam.updateMatrixWorld(true);
  }

  /** Screen-space shake in px: smooth noise rumble plus the eruption kick. */
  shake(t: number): [number, number] {
    const a = shakeAmp(t);
    // smooth (low-frequency) value noise, well below the 15 Hz frame Nyquist
    let sx = (this.noise.s1(t * 4.5 + this.shakePhase[0]) * 0.75 + this.noise.s1(t * 7.5 + this.shakePhase[0] + 50) * 0.25) * 1.7;
    let sy = (this.noise.s1(t * 4.5 + this.shakePhase[1]) * 0.75 + this.noise.s1(t * 7.5 + this.shakePhase[1] + 50) * 0.25) * 1.7;
    const m = Math.hypot(sx, sy);
    if (m > 1) { sx /= m; sy /= m; }
    const [kx, ky] = kick(t);
    return [a * sx + kx, a * sy + ky];
  }

  apply(t: number) {
    this.pose(t);
    const [ox, oy] = this.shake(t);
    this.camera.setViewOffset(WIDTH, HEIGHT, ox, oy, WIDTH, HEIGHT);
    this.camera.updateProjectionMatrix();
  }

  /** On-screen vertical pixel distance between two world points from the pose at time t. */
  pixelHeight(t: number, a: THREE.Vector3, b: THREE.Vector3) {
    const cam = this.camera.clone();
    cam.clearViewOffset();
    this.pose(t, cam);
    cam.updateProjectionMatrix();
    const pa = a.clone().project(cam), pb = b.clone().project(cam);
    return Math.abs(pb.y - pa.y) * HEIGHT * 0.5;
  }
  /** Screen y (px from top) of a world point from the un-shaken pose at time t. */
  screenY(t: number, p: THREE.Vector3) {
    const cam = this.camera.clone();
    cam.clearViewOffset();
    this.pose(t, cam);
    cam.updateProjectionMatrix();
    const q = p.clone().project(cam);
    return (1 - (q.y * 0.5 + 0.5)) * HEIGHT;
  }
}
