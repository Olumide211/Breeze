import { skyGLSL, noiseGLSL } from './common';
export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;
export const skyFragment = /* glsl */ `
${noiseGLSL}
${skyGLSL}
uniform float uTime;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 c = skyColor(d);
  if (d.y > 0.0) {
    // thin dusk cloud streaks, stretched horizontally, drifting slowly
    vec2 p = d.xz / (d.y + 0.12);
    float n = fbm2(p * vec2(0.9, 3.2) + vec2(uTime * 0.03, 0.0));
    float band = smoothstep(0.02, 0.10, d.y) * (1.0 - smoothstep(0.30, 0.65, d.y));
    float cloud = smoothstep(0.52, 0.78, n) * band;
    // undersides catch the orange afterglow, tops fade into violet
    vec3 cc = mix(vec3(0.42, 0.13, 0.08), vec3(0.16, 0.06, 0.13), smoothstep(0.05, 0.4, d.y));
    c = mix(c, cc, cloud * 0.65);
    // a few faint early stars high up
    vec2 sp = floor(vec2(atan(d.x, d.z), d.y) * vec2(260.0, 260.0));
    float st = step(0.9965, hash12(sp)) * smoothstep(0.35, 0.8, d.y);
    c += vec3(0.30, 0.26, 0.34) * st * (0.6 + 0.4 * hash12(sp + 7.0));
  }
  gl_FragColor = vec4(c, 1.0);
}
`;
