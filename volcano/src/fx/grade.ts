// Final pass: gentle vignette + very subtle film grain, seeded per frame.
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSeed: { value: 0 },
    uRes: { value: [1080, 1920] },
    uVignette: { value: 0.38 },
    uGrain: { value: 0.022 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSeed, uVignette, uGrain;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float r = length(p * vec2(1.25, 1.0));
      float v = smoothstep(0.78, 0.18, r);
      c.rgb *= mix(1.0 - uVignette, 1.0, v);
      float g = hash12(floor(vUv * uRes) + vec2(uSeed * 13.17, uSeed * 7.31)) - 0.5;
      // grain weighted toward mid-tones so blacks stay clean
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb += g * uGrain * (0.35 + 0.65 * smoothstep(0.02, 0.4, lum));
      gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), 1.0);
    }
  `,
};
