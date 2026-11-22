import { fogGLSL } from './common';
export const MAX_PALMS = 40;
export const palmVertex = /* glsl */ `
#define MAX_PALMS ${MAX_PALMS}
attribute float aPalm;
attribute float aH;      // 0 at trunk base -> 1 at crown (fronds > 1 flex extra)
attribute float aKind;   // 0 trunk, 1 frond
uniform vec3 uBend[MAX_PALMS];
varying vec2 vUv;
varying float vKind;
varying vec3 vWorld;
varying float vH;
void main(){
  vec3 b = uBend[int(aPalm + 0.5)];
  float k = aH * aH;
  vec3 p = position + b * k;
  p.y -= dot(b, b) * k * 0.08;
  vUv = uv;
  vKind = aKind;
  vH = aH;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const palmFragment = /* glsl */ `
${fogGLSL}
uniform sampler2D uFrond;
uniform vec3 uCamPos;
uniform float uGlow;
varying vec2 vUv;
varying float vKind;
varying vec3 vWorld;
varying float vH;
void main(){
  if (vKind > 0.5) {
    float a = texture2D(uFrond, vUv).r;
    if (a < 0.5) discard;
  }
  // silhouette, faint warm rim from the lava glow, a hint of violet sky bounce
  vec3 c = vec3(0.010, 0.007, 0.010) + vec3(0.016, 0.008, 0.024) * vH;
  c += vec3(0.05, 0.014, 0.004) * uGlow * (0.4 + 0.6 * clamp(vH, 0.0, 1.0));
  gl_FragColor = vec4(applyFog(c, length(uCamPos - vWorld)), 1.0);
}
`;
