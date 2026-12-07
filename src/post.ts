import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uAscii;
  uniform float uVignette;
  uniform float uTime;
  uniform float uRift;
  uniform vec2 uRiftCenter;
  varying vec2 vUv;
  float glyph(float lum, vec2 cell) {
    float bands = fract(sin(floor(lum * 8.0) * 91.7) * 13.2);
    float row = step(0.5, fract(cell.y * (2.0 + floor(lum * 6.0))));
    float col = step(0.35 + bands * 0.4, fract(cell.x * 3.0));
    return mix(0.55, 1.0, row * col);
  }
  void main() {
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    vec2 px = gl_FragCoord.xy;
    float cell = 5.0;
    vec2 c = floor(px / cell);
    vec2 center = (c + 0.5) * cell / vec2(textureSize(tDiffuse, 0));
    vec3 sampleC = texture2D(tDiffuse, center).rgb;
    float lum = dot(sampleC, vec3(0.2126, 0.7152, 0.0722));
    float g = glyph(lum, fract(px / cell));
    vec3 ascii = sampleC * mix(0.62, 1.0, g);
    vec2 p = px - uRiftCenter;
    float h = 180.0 * uRift;
    float ny = clamp(p.y / max(h, 1.0), -1.0, 1.0);
    float halfW = h * 0.55 * pow(max(1.0 - ny * ny, 0.0), 0.8);
    float d = abs(p.x) - halfW;
    float inside = uRift > 0.02 ? smoothstep(2.0, -2.0, d) : 0.0;
    vec3 stylized = mix(col, ascii, uAscii);
    vec3 revealed = col * vec3(1.04, 1.02, 0.98);
    col = mix(stylized, revealed, inside);
    float rim = exp(-abs(d) * 0.08) * smoothstep(0.0, 0.2, uRift);
    col += vec3(1.0, 0.72, 0.35) * rim * 0.35;
    vec2 q = vUv * 2.0 - 1.0;
    q.x *= 1.15;
    float vig = mix(0.78, 1.0, smoothstep(1.25, 0.2, length(q)));
    col *= mix(1.0, vig, uVignette);
    float grain = fract(sin(dot(px + uTime, vec2(12.9898, 78.233))) * 43758.5453);
    col += (grain - 0.5) * 0.018;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.14, 0.42, 0.86);
  composer.addPass(bloom);
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uAscii: { value: 0 },
      uVignette: { value: 1 },
      uTime: { value: 0 },
      uRift: { value: 0 },
      uRiftCenter: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: FRAG,
  });
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer,
    bloom,
    grade,
    setSize(w: number, h: number, pr: number) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloom.resolution.set(w * pr, h * pr);
    },
  };
}
