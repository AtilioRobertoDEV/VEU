import * as THREE from 'three';
import { grade, wind } from './atmos';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tAscii;
  uniform vec2 uResolution;
  uniform float uCell;
  uniform float uGlyphCount;
  uniform float uAscii;
  uniform float uTime;
  uniform vec2 uRiftCenter;
  uniform float uRiftRadius;
  uniform float uSat;
  uniform float uContrast;
  uniform vec3 uTint;
  uniform vec3 uLift;
  uniform float uFloor;
  uniform float uGamma;
  uniform sampler2D tHistory;
  uniform float uHistory;
  uniform vec2 uSunUv;
  uniform float uGod;

  float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  vec3 gradeColor(vec3 c) {
    float l = luma(c);
    c = mix(vec3(l), c, uSat);
    c = (c - 0.5) * uContrast + 0.5;
    c = c * uTint + uLift;
    return clamp(c, 0.0, 1.0);
  }

  float glyphAt(float index, vec2 guv) {
    float u = (clamp(index, 0.0, uGlyphCount - 1.0) + guv.x) / uGlyphCount;
    return texture2D(tAscii, vec2(u, guv.y)).r;
  }

  vec2 rot(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  float slash(vec2 p, float height, float width) {
    if (height < 3.0) return 900.0;
    p.x += sin(p.y * 0.03 + uTime * 1.4) * 4.0 + sin(p.y * 0.08 - uTime) * 2.0;
    float ny = clamp(p.y / height, -1.0, 1.0);
    float halfW = width * pow(max(1.0 - ny * ny, 0.0), 0.95);
    halfW *= 0.84 + 0.16 * sin(ny * 9.0 + uTime * 1.7);
    return abs(p.x) - halfW;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uResolution;
    vec2 cell = floor(gl_FragCoord.xy / uCell);
    vec2 centerUV = (cell + 0.5) * uCell / uResolution;

    vec3 sceneFull = texture2D(tScene, uv).rgb;
    vec3 sceneCell = texture2D(tScene, centerUV).rgb;
    vec2 texel = uCell / uResolution;
    float lC = luma(gradeColor(aces(sceneCell)));
    float lX = luma(gradeColor(aces(texture2D(tScene, centerUV + vec2(texel.x, 0.0)).rgb)));
    float lY = luma(gradeColor(aces(texture2D(tScene, centerUV + vec2(0.0, texel.y)).rgb)));
    float lumNow = clamp((lC * 2.0 + lX + lY) / 4.0, 0.0, 1.0);
    float histL = luma(texture2D(tHistory, centerUV).rgb);
    float lum = pow(mix(lumNow, histL, uHistory), uGamma);

    vec2 guv = fract(gl_FragCoord.xy / uCell);
    float pad = 2.0 / 64.0;
    guv = guv * (1.0 - 2.0 * pad) + pad;
    float scaled = lum * (uGlyphCount - 1.0);
    float i0 = floor(scaled);
    float f = scaled - i0;
    float g = mix(glyphAt(i0, guv), glyphAt(i0 + 1.0, guv), f);

    vec3 gradedCell = gradeColor(aces(sceneCell));
    vec3 gradedFull = gradeColor(aces(sceneFull));
    vec3 ascii = gradedCell * mix(uFloor, 1.0, g);
    float punch = smoothstep(2.15, 3.5, luma(sceneFull));
    vec3 veiled = mix(ascii, gradedFull, punch);
    vec3 col = mix(gradedFull, veiled, uAscii);

    vec2 p = gl_FragCoord.xy - uRiftCenter;
    float d = slash(rot(p, sin(uTime * 0.35) * 0.08), uRiftRadius, uRiftRadius * 0.7);
    float inside = smoothstep(2.0, -2.0, d);
    vec2 refr = normalize(p + vec2(0.001)) * (1.0 - smoothstep(0.0, 26.0, abs(d))) * 7.0 * inside;
    vec3 revealed = gradeColor(aces(texture2D(tScene, uv + refr / uResolution).rgb));
    float rl = luma(revealed);
    revealed = clamp(mix(vec3(rl), revealed, 1.16) * vec3(1.03, 1.02, 0.98), 0.0, 1.0);
    col = mix(col, revealed, inside);

    float rim = smoothstep(14.0, 0.0, abs(d));
    float aura = exp(-max(d, 0.0) * 0.06);
    float riftAmt = smoothstep(4.0, 18.0, uRiftRadius);
    vec3 glow = vec3(1.0, 0.62, 0.28);
    col += glow * rim * 0.42 * riftAmt;
    col += glow * aura * 0.18 * riftAmt;
    col += vec3(1.0, 0.94, 0.8) * smoothstep(1.6, 0.0, abs(d)) * 0.35 * riftAmt;

    if (uGod > 0.001) {
      vec2 toSun = uSunUv - uv;
      float distS = length(toSun);
      vec2 ray = toSun / 8.0;
      vec2 sp = uv;
      float acc = 0.0;
      for (int i = 0; i < 8; i++) {
        sp += ray;
        acc += luma(texture2D(tScene, sp).rgb);
      }
      acc = clamp(acc * 0.04, 0.0, 1.2);
      col += vec3(1.05, 0.72, 0.4) * acc * smoothstep(0.85, 0.0, distS) * uGod * 0.22;
    }

    vec2 q = uv * 2.0 - 1.0;
    q.x *= uResolution.x / uResolution.y;
    float vig = mix(0.68, 1.0, smoothstep(1.28, 0.18, length(q)));
    vig = mix(vig, 1.0, inside * 0.8);
    col *= vig;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export type Post = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  uniforms: { [key: string]: THREE.IUniform };
};

export function createPost(atlas: THREE.Texture, glyphCount: number): Post {
  const uniforms: { [key: string]: THREE.IUniform } = {
    tScene: { value: null },
    tAscii: { value: atlas },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uCell: { value: 12 },
    uGlyphCount: { value: glyphCount },
    uAscii: { value: 1 },
    uTime: wind.uTime,
    uRiftCenter: { value: new THREE.Vector2(0, 0) },
    uRiftRadius: { value: 0 },
    uSat: grade.sat,
    uContrast: grade.contrast,
    uTint: grade.tint,
    uLift: grade.lift,
    uFloor: grade.floor,
    uGamma: { value: 0.72 },
    tHistory: { value: null },
    uHistory: { value: 0 },
    uSunUv: { value: new THREE.Vector2(0.5, 0.7) },
    uGod: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return { scene, camera, uniforms };
}
