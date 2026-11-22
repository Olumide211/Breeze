// Shared GLSL: deterministic hash/value noise, fog, dusk sky gradient, lava light loop.
export const NUM_LAVA_LIGHTS = 40;

export const noiseGLSL = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise2(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3. - 2. * f);
  float a = mix(mix(hash13(i), hash13(i + vec3(1,0,0)), u.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), u.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm2(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vnoise2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s / .96875; }
float fbm3(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vnoise3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= .5; } return s / .9375; }
`;

export const fogGLSL = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
float fogFactor(float dist){ return 1.0 - exp(-pow(dist * uFogDensity, 1.6)); }
vec3 applyFog(vec3 c, float dist){ return mix(c, uFogColor, fogFactor(dist)); }
`;

// Linear HDR values chosen so the sky never crosses the bloom threshold.
export const skyGLSL = /* glsl */ `
vec3 skyColor(vec3 d){
  float e = d.y;
  vec3 top = vec3(0.075, 0.030, 0.150);
  vec3 mid = vec3(0.230, 0.060, 0.140);
  vec3 hor = vec3(0.620, 0.200, 0.060);
  vec3 haze = vec3(0.042, 0.010, 0.016);
  vec3 c = mix(hor, mid, smoothstep(0.0, 0.16, e));
  c = mix(c, top, smoothstep(0.10, 0.55, e));
  // warm afterglow where the sun went down (behind the island, slightly right)
  vec3 sunDir = normalize(vec3(0.45, 0.02, -1.0));
  float s = max(dot(normalize(vec3(d.x, max(d.y, 0.0), d.z)), sunDir), 0.0);
  c += vec3(0.55, 0.20, 0.06) * pow(s, 10.0) * (1.0 - smoothstep(0.0, 0.35, e));
  c = mix(c, haze, smoothstep(0.0, -0.06, e));
  return c;
}
`;

export const lavaLightsGLSL = /* glsl */ `
#define NUM_LAVA_LIGHTS ${NUM_LAVA_LIGHTS}
uniform vec4 uLava[NUM_LAVA_LIGHTS];      // xyz position, w intensity
uniform float uLavaRad[NUM_LAVA_LIGHTS];  // falloff radius
const vec3 LAVA_COL = vec3(1.0, 0.30, 0.06);
vec3 lavaLight(vec3 P, vec3 N){
  vec3 acc = vec3(0.0);
  for (int i = 0; i < NUM_LAVA_LIGHTS; i++){
    vec4 L = uLava[i];
    if (L.w <= 0.0) continue;
    vec3 D = L.xyz - P;
    float d2 = dot(D, D);
    float rad = uLavaRad[i];
    float att = L.w / (1.0 + d2 / (rad * rad));
    float ndl = max(dot(N, D * inversesqrt(d2 + 1e-4)) * 0.75 + 0.25, 0.0);
    acc += att * ndl;
  }
  return acc * LAVA_COL;
}
`;
