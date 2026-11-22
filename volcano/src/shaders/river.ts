import { noiseGLSL, fogGLSL } from './common';

export const riverVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const riverFragment = /* glsl */ `
${noiseGLSL}
${fogGLSL}
uniform float uProgress;
uniform float uLength;   // world length of the path
uniform float uTime;
uniform float uSeed;
uniform vec3 uCamPos;
uniform vec3 cHot, cLava, cCrust;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  float s = vUv.x;
  float along = s * uLength;
  float front = uProgress * uLength;
  // ragged leading edge
  float edgeN = vnoise2(vec2(vUv.y * 6.2831, uSeed) * vec2(1.0, 1.0)) * 0.9;
  if (along > front - edgeN + 0.45) discard;
  if (uProgress <= 0.0) discard;
  float behind = max(front - along, 0.0);
  float heat = exp(-behind / 2.6);
  // slow scrolling flow noise
  vec2 fp = vec2(along * 0.55 - uTime * 2.2, vUv.y * 4.0 + uSeed);
  float n = fbm2(fp);
  float n2 = fbm2(fp * 2.7 + 11.0);
  float crust = smoothstep(3.0, 16.0, behind) * smoothstep(0.42, 0.68, n);
  vec3 col = mix(cLava * 2.2, cHot * 5.0, pow(heat, 1.4));
  col *= 0.75 + 0.5 * n2;
  col = mix(col, cCrust, crust * 0.92);
  // sides of the tube (facing away from viewer) a touch cooler
  vec3 V = normalize(uCamPos - vWorld);
  float facing = max(dot(normalize(vNormal), V), 0.0);
  col *= 0.55 + 0.45 * facing;
  // near the crater the lava stays bright
  col += cLava * 1.5 * (1.0 - smoothstep(0.0, 6.0, along));
  float dist = length(uCamPos - vWorld);
  gl_FragColor = vec4(applyFog(col, dist * 0.8), 1.0);
}
`;

export const craterFragment = /* glsl */ `
${noiseGLSL}
${fogGLSL}
uniform float uGlow;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 cHot, cLava;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float n = fbm2(p * 7.0 + vec2(uTime * 0.6, -uTime * 0.4));
  vec3 col = mix(cLava * 3.0, cHot * 7.0, smoothstep(0.35, 0.8, n) * (1.0 - r * 0.6));
  col *= uGlow * (1.0 - smoothstep(0.8, 1.0, r) * 0.6);
  gl_FragColor = vec4(applyFog(col, length(uCamPos - vWorld)), 1.0);
}
`;
