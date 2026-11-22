import { fogGLSL } from './common';

// Camera-facing instanced quads. Attributes are rewritten every frame from t.
export const billboardVertex = /* glsl */ `
attribute vec3 iPos;
attribute float iSize;
attribute vec4 iColor;
attribute float iRot;
varying vec2 vUv;
varying vec4 vColor;
varying float vDist;
void main(){
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  float c = cos(iRot), s = sin(iRot);
  vec2 q = mat2(c, -s, s, c) * position.xy;
  mv.xy += q * iSize;
  vUv = position.xy + 0.5;
  vColor = iColor;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const additiveFragment = /* glsl */ `
${fogGLSL}
varying vec2 vUv;
varying vec4 vColor;
varying float vDist;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float m = exp(-r2 * 4.5) * (1.0 - r2);
  float f = 1.0 - fogFactor(vDist) * 0.85;
  gl_FragColor = vec4(vColor.rgb * vColor.a * m * f, 1.0);
}
`;

export const smokeFragment = /* glsl */ `
${fogGLSL}
uniform sampler2D uSmoke;
varying vec2 vUv;
varying vec4 vColor;
varying float vDist;
void main(){
  vec4 t = texture2D(uSmoke, vUv);
  float a = t.r * vColor.a;
  if (a < 0.003) discard;
  // t.g: self-shadowing term baked from the noise (lit from above)
  vec3 c = vColor.rgb * mix(0.62, 1.18, t.g);
  c = applyFog(c, vDist);
  gl_FragColor = vec4(c * a, a);
}
`;
