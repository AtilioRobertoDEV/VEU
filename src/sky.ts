import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { state } from './state';

function cloudTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 320);
  const puffs: [number, number, number][] = [
    [256, 168, 92],
    [168, 188, 74],
    [340, 182, 78],
    [210, 128, 58],
    [300, 122, 62],
    [120, 160, 52],
    [390, 156, 50],
    [256, 210, 64],
  ];
  for (const [x, y, r] of puffs) {
    const grd = g.createRadialGradient(x - r * 0.1, y - r * 0.28, r * 0.08, x, y + r * 0.05, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.98)');
    grd.addColorStop(0.42, 'rgba(255,252,248,0.9)');
    grd.addColorStop(0.7, 'rgba(210,206,214,0.55)');
    grd.addColorStop(1, 'rgba(180,186,198,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x, y, r, r * 0.86, 0, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const CIRRUS_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  uniform float uNight;
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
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
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }
  void main() {
    vec3 dir = normalize(vDir);
    if (dir.y < 0.05) discard;
    vec2 uv = dir.xz / (dir.y + 0.25);
    float streak = fbm(vec2(uv.x * 0.35 + uTime * 0.004, uv.y * 1.4));
    float puff = smoothstep(0.58, 0.74, streak);
    puff *= smoothstep(0.05, 0.28, dir.y);
    vec3 col = mix(vec3(1.0, 0.97, 0.93), vec3(0.45, 0.52, 0.7), uNight);
    gl_FragColor = vec4(col, puff * 0.16 * (1.0 - uNight));
  }
`;

const BILL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec3 center = instanceMatrix[3].xyz;
    float sx = length(instanceMatrix[0].xyz);
    float sy = length(instanceMatrix[1].xyz);
    float phase = center.x * 0.01 + center.z * 0.013;
    center.x += sin(uTime * 0.018 + phase) * 8.0;
    center.z += cos(uTime * 0.014 + phase) * 5.0;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 world = center + right * position.x * sx + vec3(0.0, position.y * sy, 0.0);
    vWorld = world;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const BILL_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform sampler2D uMap;
  uniform vec3 uSunDir;
  uniform float uNight;
  uniform float uGolden;
  void main() {
    float a = texture2D(uMap, vUv).a;
    if (a < 0.04) discard;
    float lit = smoothstep(0.15, 0.72, vUv.y);
    vec3 belly = mix(vec3(0.93, 0.62, 0.42), vec3(0.18, 0.22, 0.34), uNight);
    vec3 top = mix(vec3(1.0, 0.98, 0.94), vec3(0.62, 0.7, 0.86), uNight);
    top = mix(top, vec3(1.0, 0.9, 0.72), uGolden * (1.0 - uNight) * 0.55);
    vec3 col = mix(belly, top, lit);
    col = mix(col, vec3(0.16, 0.18, 0.28), uNight * 0.72);
    vec3 toSun = normalize(uSunDir);
    float rim = pow(clamp(dot(normalize(vWorld - cameraPosition), toSun), 0.0, 1.0), 6.0);
    col += vec3(1.0, 0.72, 0.4) * rim * (1.0 - uNight) * 0.28 * a;
    gl_FragColor = vec4(col, a * mix(0.96, 0.42, uNight));
  }
`;

export function createSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer): {
  sky: InstanceType<typeof Sky>;
  clouds: THREE.Mesh;
  moon: THREE.Mesh;
  stars: THREE.Points;
  update: (camera: THREE.Camera) => void;
} {
  const sky = new Sky();
  sky.scale.setScalar(450);
  const u = sky.material.uniforms;
  u.turbidity.value = 2.1;
  u.rayleigh.value = 1.35;
  u.mieCoefficient.value = 0.0035;
  u.mieDirectionalG.value = 0.82;
  sky.renderOrder = -3;
  scene.add(sky);

  const cirrus = new THREE.Mesh(
    new THREE.SphereGeometry(430, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uNight: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: CIRRUS_FRAG,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    }),
  );
  cirrus.renderOrder = -2;
  scene.add(cirrus);

  const bills = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: cloudTexture() },
      uTime: { value: 0 },
      uSunDir: { value: state.sunDir },
      uNight: { value: 0 },
      uGolden: { value: 1 },
    },
    vertexShader: BILL_VERT,
    fragmentShader: BILL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), 42);
  bills.frustumCulled = false;
  bills.renderOrder = -1;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 42; i++) {
    const band = i % 3;
    const a = (i * 2.399) + band * 0.4;
    const r = 78 + band * 28 + (i % 5) * 9;
    const y = 26 + band * 16 + (i % 4) * 3.5;
    dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0);
    const sx = 38 + (i % 5) * 7;
    dummy.scale.set(sx, sx * (0.62 + (i % 3) * 0.06), 1);
    dummy.updateMatrix();
    bills.setMatrixAt(i, dummy.matrix);
  }
  bills.instanceMatrix.needsUpdate = true;
  scene.add(bills);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(8.5, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: { uNight: { value: 0 } },
      vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uNight; void main(){ gl_FragColor = vec4(vec3(1.2, 1.12, 0.95) * (0.15 + uNight), 1.0); }`,
    }),
  );
  scene.add(moon);

  const starGeo = new THREE.BufferGeometry();
  const starPos: number[] = [];
  for (let i = 0; i < 700; i++) {
    const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 0.92 + 0.02, Math.random() * 2 - 1).normalize().multiplyScalar(400);
    starPos.push(v.x, v.y, v.z);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xf7f4ff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }),
  );
  scene.add(stars);

  return {
    sky,
    clouds: cirrus,
    moon,
    stars,
    update(camera) {
      sky.position.copy(camera.position);
      cirrus.position.copy(camera.position);
      stars.position.copy(camera.position);
      const skyMat = sky.material as THREE.ShaderMaterial;
      skyMat.uniforms.sunPosition.value.copy(state.sunDir).multiplyScalar(100);
      skyMat.uniforms.turbidity.value = 1.7 + state.golden * 1.15;
      skyMat.uniforms.rayleigh.value = 1.55 - state.golden * 0.25;
      skyMat.uniforms.mieCoefficient.value = 0.0028 + state.golden * 0.002;
      renderer.toneMappingExposure = 0.92 + (1 - state.night) * 0.08;
      const cirrusMat = cirrus.material as THREE.ShaderMaterial;
      cirrusMat.uniforms.uTime.value = state.time;
      cirrusMat.uniforms.uNight.value = state.night;
      const billMat = bills.material as THREE.ShaderMaterial;
      billMat.uniforms.uTime.value = state.time;
      billMat.uniforms.uNight.value = state.night;
      billMat.uniforms.uGolden.value = state.golden;
      moon.position.copy(camera.position).addScaledVector(state.moonDir, 340);
      (moon.material as THREE.ShaderMaterial).uniforms.uNight.value = state.night;
      (stars.material as THREE.PointsMaterial).opacity = state.night * 0.95;
    },
  };
}
