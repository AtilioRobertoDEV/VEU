import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GRADE = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform float uPhoto;
  varying vec2 vUv;
  void main() {
    vec2 q = vUv * 2.0 - 1.0;
    float aberr = 0.00045 + uPhoto * 0.0004;
    float r = texture2D(tDiffuse, vUv + vec2(aberr, aberr * 0.4)).r;
    float g = texture2D(tDiffuse, vUv).g;
    float b = texture2D(tDiffuse, vUv - vec2(aberr, aberr * 0.2)).b;
    vec3 col = vec3(r, g, b);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col * vec3(0.45, 0.85, 0.95), col * vec3(1.15, 0.62, 0.95), smoothstep(0.08, 0.55, luma));
    col = pow(max(col, 0.0), vec3(1.12)) * 0.92;
    vec2 p = gl_FragCoord.xy;
    float grain = fract(sin(dot(p + uTime, vec2(12.9898, 78.233))) * 43758.5453);
    col += (grain - 0.5) * 0.045;
    float vig = smoothstep(1.2, 0.2, length(q * vec2(1.05, 1.0)));
    col *= mix(0.55, 1.0, vig);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.35, 1.05);
  composer.addPass(bloom);
  const bokeh = new BokehPass(scene, camera, { focus: 7.5, aperture: 0.00018, maxblur: 0.01 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uPhoto: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GRADE,
  });
  composer.addPass(grade);
  const smaa = new SMAAPass(1, 1);
  composer.addPass(smaa);
  composer.addPass(new OutputPass());
  return {
    composer,
    bloom,
    bokeh,
    grade,
    setSize(w: number, h: number, pr: number) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloom.resolution.set(w * pr, h * pr);
      smaa.setSize(w * pr, h * pr);
    },
  };
}
