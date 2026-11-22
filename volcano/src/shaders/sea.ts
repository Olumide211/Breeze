import { noiseGLSL, fogGLSL, skyGLSL, lavaLightsGLSL } from './common';

export const seaVertex = /* glsl */ `
varying vec3 vWorld;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const seaFragment = /* glsl */ `
${noiseGLSL}
${fogGLSL}
${skyGLSL}
${lavaLightsGLSL}
uniform sampler2D uNormalMap;
uniform float uTime;
uniform vec3 uCamPos;
uniform float uGlow;       // eruption glow under the volcano
uniform float uIslandR;    // island radius for reflection occlusion
uniform float uIslandH;    // island height for reflection occlusion
varying vec3 vWorld;

vec3 sampleN(vec2 uv){ return texture2D(uNormalMap, uv).xyz * 2.0 - 1.0; }

// Analytic test: does the reflected ray from P hit the island cone?
float islandOcclusion(vec3 P, vec3 R){
  vec2 rd = R.xz; float l = length(rd);
  if (l < 1e-4) return 0.0;
  rd /= l;
  float s = dot(-P.xz, rd);
  if (s < 0.0) return 0.0;
  vec2 closest = P.xz + rd * s;
  float rc = length(closest);
  float coneH = uIslandH * pow(max(0.0, 1.0 - rc / uIslandR), 1.4);
  float rayH = P.y + R.y * (s / l);
  return smoothstep(-1.5, 1.5, coneH - rayH);
}

void main(){
  vec3 V = uCamPos - vWorld;
  float dist = length(V);
  V /= dist;
  vec2 p = vWorld.xz;
  // two scrolling layers of seeded normal-map ripples, softened with distance
  vec3 n1 = sampleN(p * 0.045 + vec2(uTime * 0.020, uTime * 0.011));
  vec3 n2 = sampleN(p * 0.110 + vec2(-uTime * 0.031, uTime * 0.024));
  vec3 n3 = sampleN(p * 0.012 + vec2(uTime * 0.006, -uTime * 0.004));
  vec2 slope = (n1.xy * 0.55 + n2.xy * 0.35 + n3.xy * 0.6);
  float strength = mix(0.32, 0.05, smoothstep(30.0, 700.0, dist));
  vec3 N = normalize(vec3(slope.x * strength, 1.0, slope.y * strength));

  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = skyColor(R);
  float occ = islandOcclusion(vWorld, R);
  // reflected island: dark basalt silhouette lit faintly by the lava
  float islandDist = length(vWorld.xz);
  vec3 islandRefl = vec3(0.012, 0.008, 0.010) + vec3(0.30, 0.08, 0.02) * uGlow * exp(-islandDist / 60.0);
  refl = mix(refl, islandRefl, occ);

  float ndv = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 deep = vec3(0.010, 0.008, 0.018);
  vec3 col = mix(deep, refl, clamp(fres * 1.15, 0.0, 1.0));

  // warm orange glow on the water under the volcano, grows with the eruption
  float g = exp(-max(islandDist - uIslandR * 0.85, 0.0) / 26.0);
  col += vec3(1.0, 0.32, 0.07) * g * (0.04 + 0.30 * uGlow) * (0.35 + 0.65 * fres);

  // soft vertical streaks: lava lights reflected in the rippled water
  vec3 Rh = normalize(vec3(R.x, 0.0, R.z));
  for (int i = 0; i < NUM_LAVA_LIGHTS; i++){
    vec4 L = uLava[i];
    if (L.w <= 0.0) continue;
    vec3 D = L.xyz - vWorld;
    float dl = length(D);
    vec3 Dn = D / dl;
    vec3 Dh = normalize(vec3(Dn.x, 0.0, Dn.z));
    float az = 1.0 - dot(Rh, Dh);           // horizontal misalignment
    float el = R.y - Dn.y;                  // vertical misalignment
    float streak = exp(-az / 0.00035) * exp(-el * el / 0.022);
    col += vec3(1.0, 0.36, 0.08) * L.w * streak * 0.075 * (1.0 - occ * 0.5);
  }

  gl_FragColor = vec4(applyFog(col, dist), 1.0);
}
`;
