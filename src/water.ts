import * as THREE from 'three';
import { WATER_Y, state } from './state';

const SHORE = 16.6;

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec4 vReflect;
  uniform float uTime;
  uniform mat4 uTexMatrix;
  void main() {
    vec3 p = position;
    float n1 = sin(p.x * 0.45 + uTime * 0.65) * sin(p.z * 0.38 - uTime * 0.5);
    float n2 = sin(p.x * 1.15 - uTime * 0.9 + n1) * cos(p.z * 1.05 + uTime * 0.7);
    p.y += n1 * 0.035 + n2 * 0.015;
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
  uniform vec2 uPlayer;
  uniform float uWake;
  uniform float uShore;
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  void main() {
    vec2 xz = vWorld.xz;
    float r = length(xz);
    float n1 = noise(xz * 0.35 + vec2(uTime * 0.07, -uTime * 0.05));
    float n2 = noise(xz * 0.9 + vec2(-uTime * 0.11, uTime * 0.08));
    float n3 = noise(xz * 2.4 + vec2(uTime * 0.16, uTime * 0.12));
    vec3 n = vec3(0.0, 1.0, 0.0);
    n.x += (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.38 + (n3 - 0.5) * 0.16;
    n.z += (noise(xz.yx * 0.35 + uTime * 0.06) - 0.5) * 0.7;
    n.z += (n2 - 0.5) * 0.32 + (n3 - 0.5) * 0.14;
    vec2 toP = xz - uPlayer;
    float pr = length(toP);
    float wake = sin(pr * 10.0 - uTime * 8.0) * exp(-pr * 0.62) * uWake;
    n.x += wake * toP.x / max(pr, 0.001) * 0.55;
    n.z += wake * toP.y / max(pr, 0.001) * 0.55;
    n = normalize(n);
    vec3 view = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.4);
    vec3 refl = reflect(-view, n);
    float skyT = smoothstep(-0.05, 0.5, refl.y);
    vec3 skyCol = mix(uFogColor, mix(vec3(0.55, 0.72, 0.9), vec3(0.12, 0.18, 0.34), uNight), skyT);
    float sunSpec = pow(clamp(dot(refl, normalize(uSunDir)), 0.0, 1.0), 90.0);
    float glint = pow(clamp(dot(refl, normalize(uSunDir)), 0.0, 1.0), 420.0);
    vec2 ruv = vReflect.xy / max(vReflect.w, 0.0001);
    ruv += n.xz * 0.035;
    vec3 sceneRefl = texture2D(tReflect, clamp(ruv, 0.002, 0.998)).rgb;
    float depth = smoothstep(uShore - 0.2, uShore - 10.0, r);
    vec3 shallow = mix(vec3(0.55, 0.58, 0.36), vec3(0.18, 0.26, 0.22), uNight);
    vec3 deep = mix(vec3(0.03, 0.2, 0.22), vec3(0.04, 0.08, 0.12), uNight);
    deep = mix(deep, vec3(0.16, 0.1, 0.06), 0.35);
    vec3 waterCol = mix(shallow, deep, depth);
    float reflAmt = mix(0.2, 0.62, fres);
    vec3 col = mix(waterCol, sceneRefl, reflAmt * uHasReflect);
    col = mix(col, skyCol, fres * 0.08);
    col += uSunColor * (sunSpec * 0.45 + glint * 1.15) * (1.0 - uNight);
    float shoreBand = smoothstep(uShore - 3.2, uShore - 0.8, r) * (1.0 - smoothstep(uShore - 0.2, uShore + 1.6, r));
    float foamN = noise(xz * 1.3 + vec2(uTime * 0.22, -uTime * 0.16));
    float foam = shoreBand * smoothstep(0.28, 0.66, foamN);
    col = mix(col, vec3(0.96, 0.94, 0.88), foam * 0.85 * (1.0 - uNight * 0.4));
    float fade = 1.0 - smoothstep(uShore - 1.4, uShore + 2.3, r);
    float wet = smoothstep(uShore + 0.9, uShore - 0.6, r);
    col = mix(col, col * vec3(0.72, 0.78, 0.7), (1.0 - wet) * 0.35);
    float dist = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-dist * dist * 0.00045);
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.5));
    gl_FragColor = vec4(col, clamp(fade, 0.0, 1.0));
  }
`;

const LEAF_VERT = /* glsl */ `
  attribute float aSeed;
  varying float vSeed;
  varying vec2 vUv;
  uniform float uTime;
  void main() {
    vSeed = aSeed;
    vUv = uv;
    vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float drift = uTime * (0.12 + aSeed * 0.05);
    base.x += sin(drift + aSeed * 8.0) * 0.35;
    base.z += cos(drift * 0.8 + aSeed * 5.0) * 0.28;
    base.y += sin(uTime * 1.4 + aSeed * 12.0) * 0.012;
    float ang = uTime * 0.4 + aSeed * 6.0;
    vec2 local = vec2(position.x * cos(ang) - position.y * sin(ang), position.x * sin(ang) + position.y * cos(ang));
    vec4 mv = viewMatrix * vec4(base, 1.0);
    mv.xy += local;
    gl_Position = projectionMatrix * mv;
  }
`;

const LEAF_FRAG = /* glsl */ `
  precision highp float;
  varying float vSeed;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float leaf = smoothstep(1.0, 0.25, length(p * vec2(1.05, 1.65)));
    if (leaf < 0.2) discard;
    float k = fract(vSeed * 5.3);
    vec3 col = mix(vec3(0.72, 0.24, 0.06), vec3(0.93, 0.58, 0.16), k);
    gl_FragColor = vec4(col, leaf);
  }
`;

export function createWater(scene: THREE.Scene): {
  mesh: THREE.Mesh;
  leaves: THREE.InstancedMesh;
  target: THREE.WebGLRenderTarget;
  camera: THREE.PerspectiveCamera;
  update: (player: THREE.Vector3, moving: number) => void;
  setSize: (w: number, h: number) => void;
} {
  const geo = new THREE.CircleGeometry(SHORE + 2.5, 96);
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
      uPlayer: { value: new THREE.Vector2() },
      uWake: { value: 0 },
      uShore: { value: SHORE },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_Y + 0.015;
  mesh.renderOrder = 2;
  scene.add(mesh);

  const leafGeo = new THREE.PlaneGeometry(0.42, 0.24);
  const seeds = new Float32Array(36);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 36; i++) seeds[i] = Math.random();
  leafGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: LEAF_VERT,
    fragmentShader: LEAF_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  }), 36);
  leaves.frustumCulled = false;
  leaves.renderOrder = 3;
  for (let i = 0; i < 36; i++) {
    const a = -0.6 + Math.random() * 2.4;
    const rad = 6 + Math.random() * (SHORE - 8);
    dummy.position.set(Math.cos(a) * rad, WATER_Y + 0.04, Math.sin(a) * rad);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
  }
  leaves.instanceMatrix.needsUpdate = true;
  scene.add(leaves);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
  let wake = 0;
  return {
    mesh,
    leaves,
    target,
    camera,
    update(player, moving) {
      const m = mat.uniforms;
      m.uTime.value = state.time;
      m.uNight.value = state.night;
      m.uPlayer.value.set(player.x, player.z);
      const d = Math.hypot(player.x, player.z);
      const near = Math.abs(d - SHORE) < 3.4 && moving > 0.35 ? 1 : 0;
      wake += (near - wake) * 0.08;
      m.uWake.value = wake;
      (leaves.material as THREE.ShaderMaterial).uniforms.uTime.value = state.time;
    },
    setSize(w: number, h: number) {
      target.setSize(Math.max(2, Math.floor(w * 0.6)), Math.max(2, Math.floor(h * 0.6)));
      mat.uniforms.uResolution.value.set(w, h);
    },
  };
}
