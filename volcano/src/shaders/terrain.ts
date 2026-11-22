import { noiseGLSL, fogGLSL, lavaLightsGLSL } from './common';

export const terrainVertex = /* glsl */ `
attribute float aCarve;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vCarve;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vCarve = aCarve;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const terrainFragment = /* glsl */ `
${noiseGLSL}
${fogGLSL}
${lavaLightsGLSL}
uniform vec3 uCamPos;
uniform vec3 cBasalt, cAsh, cMoss, cGreen, cSand;
uniform vec3 uKeyDir, uKeyCol, uSkyAmb, uGroundAmb;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vCarve;
void main(){
  vec3 N = normalize(vNormal);
  float slope = 1.0 - N.y;
  float n1 = fbm2(vWorld.xz * 0.12);
  float n2 = vnoise2(vWorld.xz * 0.9);
  // height perturbed by noise so the bands blend softly and irregularly
  float y = vWorld.y + (n1 - 0.5) * 3.2 + slope * 4.0 + vCarve * 2.0;
  vec3 c = cSand;
  c = mix(c, cGreen, smoothstep(1.3, 2.6, y));
  c = mix(c, cMoss, smoothstep(6.0, 9.5, y));
  c = mix(c, cAsh, smoothstep(11.0, 16.0, y));
  c = mix(c, cBasalt, smoothstep(19.0, 25.0, y));
  // keep the vegetation bands deep and dusky rather than neon
  c *= mix(1.0, 0.62, smoothstep(1.6, 3.0, y) * (1.0 - smoothstep(10.0, 15.0, y)));
  // wet sand darkening right at the waterline
  c *= mix(0.55, 1.0, smoothstep(0.05, 0.6, vWorld.y));
  // gullies a little darker, ridges a little lighter; fine grain variation
  c *= (1.0 - 0.35 * vCarve) * (0.82 + 0.36 * n2);

  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = mix(uGroundAmb, uSkyAmb, hemi);
  float key = max(dot(N, uKeyDir), 0.0);
  vec3 light = amb + uKeyCol * key + lavaLight(vWorld, N);
  vec3 col = c * light;
  float dist = length(uCamPos - vWorld);
  gl_FragColor = vec4(applyFog(col, dist), 1.0);
}
`;
