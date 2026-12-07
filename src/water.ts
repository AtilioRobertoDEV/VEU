import * as THREE from 'three';
import { WATER_Y, state } from './state';

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec4 vReflect;
  uniform float uTime;
  uniform mat4 uTexMatrix;
  void main() {
    vec3 p = position;
    float w = sin(p.x * 0.55 + uTime * 0.8) * 0.025 + sin(p.z * 0.4 - uTime * 0.6) * 0.02;
    p.y += w;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    vReflect = uTexMatrix * world;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec4 vReflect;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uNight;
  uniform sampler2D tReflect;
  uniform float uHasReflect;
  uniform vec2 uResolution;
  void main() {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (n.y < 0.0) n = -n;
    n.x += sin(vWorld.x * 1.7 + uTime) * 0.04;
    n.z += cos(vWorld.z * 1.4 - uTime * 0.8) * 0.04;
    n = normalize(n);
    vec3 view = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
    vec3 refl = reflect(-view, n);
    float skyT = smoothstep(-0.05, 0.45, refl.y);
    vec3 skyCol = mix(uFogColor, mix(vec3(0.45, 0.62, 0.82), vec3(0.15, 0.22, 0.4), uNight), skyT);
    float sunSpec = pow(clamp(dot(refl, normalize(uSunDir)), 0.0, 1.0), 180.0);
    vec2 ruv = vReflect.xy / vReflect.w;
    ruv += n.xz * 0.012;
    vec3 sceneRefl = texture2D(tReflect, clamp(ruv, 0.002, 0.998)).rgb;
    vec3 deep = mix(vec3(0.08, 0.32, 0.3), vec3(0.05, 0.1, 0.16), uNight);
    float reflAmt = mix(0.55, 0.92, fres);
    vec3 col = mix(deep, sceneRefl, reflAmt * uHasReflect);
    col = mix(col, skyCol, 0.08);
    col += uSunColor * sunSpec * (1.0 - uNight);
    float dist = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-dist * dist * 0.00055);
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.55));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createWater(scene: THREE.Scene): {
  mesh: THREE.Mesh;
  target: THREE.WebGLRenderTarget;
  camera: THREE.PerspectiveCamera;
  update: () => void;
  setSize: (w: number, h: number) => void;
} {
  const geo = new THREE.CircleGeometry(16.35, 96);
  geo.rotateX(-Math.PI / 2);
  const target = new THREE.WebGLRenderTarget(960, 540, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: state.sunDir },
      uSunColor: { value: state.sunColor },
      uFogColor: { value: state.fogColor },
      uNight: { value: 0 },
      tReflect: { value: target.texture },
      uHasReflect: { value: 1 },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uTexMatrix: { value: new THREE.Matrix4() },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_Y;
  mesh.renderOrder = 2;
  scene.add(mesh);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
  return {
    mesh,
    target,
    camera,
    update() {
      const m = mat.uniforms;
      m.uTime.value = state.time;
      m.uNight.value = state.night;
    },
    setSize(w: number, h: number) {
      target.setSize(Math.max(2, Math.floor(w * 0.6)), Math.max(2, Math.floor(h * 0.6)));
      mat.uniforms.uResolution.value.set(w, h);
    },
  };
}
