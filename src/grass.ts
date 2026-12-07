import * as THREE from 'three';
import { WATER_Y, heightAt, state } from './state';

function tuftTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 160, 256);
  const blades = 11;
  for (let i = 0; i < blades; i++) {
    const x = 12 + (i / (blades - 1)) * 136;
    const lean = (i - (blades - 1) / 2) * 7 + (i % 2 === 0 ? 6 : -4);
    const h = 168 + (i % 3) * 28;
    const half = 2.1 + (i % 4) * 0.35;
    g.beginPath();
    g.moveTo(x - half, 256);
    g.quadraticCurveTo(x + lean * 0.35, 256 - h * 0.45, x + lean, 256 - h);
    g.quadraticCurveTo(x + lean * 0.45 + half * 0.3, 256 - h * 0.42, x + half, 256);
    const grd = g.createLinearGradient(x, 256, x + lean, 256 - h);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.62, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.88, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function tuftGeometry(width: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const push = (yaw: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const corners: [number, number, number, number][] = [
      [-width, 0, 0, 0],
      [width, 0, 1, 0],
      [width, 1, 1, 1],
      [-width, 0, 0, 0],
      [width, 1, 1, 1],
      [-width, 1, 0, 1],
    ];
    for (const [x, y, u, v] of corners) {
      positions.push(x * c, y, x * s);
      uvs.push(u, v);
    }
  };
  push(0);
  push(Math.PI / 3);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

const VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGust;
  uniform vec2 uWind;
  uniform vec3 uSunDir;
  varying vec3 vColor;
  varying float vH;
  varying float vTrans;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    vec4 w = instanceMatrix * vec4(p, 1.0);
    float h = clamp(p.y, 0.0, 1.0);
    float along = dot(w.xz, uWind);
    float roll = sin(along * 0.11 - uTime * 0.85);
    float ripple = sin(along * 0.27 - uTime * 1.7 + w.x * 0.05);
    float bend = (0.22 + 0.78 * roll) * (0.7 + 0.3 * ripple) * uGust * h * h;
    w.x += uWind.x * bend * 0.85;
    w.z += uWind.y * bend * 0.85;
    w.y -= bend * 0.08;
    vec4 world = modelMatrix * w;
    vWorld = world.xyz;
    vH = h;
    vColor = instanceColor;
    vec3 view = normalize(cameraPosition - world.xyz);
    vTrans = pow(clamp(dot(view, normalize(uSunDir)), 0.0, 1.0), 2.2) * h;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vColor;
  varying float vH;
  varying float vTrans;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    float a = texture2D(uMap, vUv).a;
    if (a < 0.28) discard;
    vec3 tip = vColor * vec3(1.12, 1.02, 0.55);
    vec3 root = vColor * vec3(0.45, 0.5, 0.22);
    vec3 col = mix(root, tip, smoothstep(0.05, 0.92, vH));
    float wrap = clamp(dot(vec3(0.0, 1.0, 0.0), normalize(uSunDir)) * 0.5 + 0.55, 0.28, 1.0);
    col *= uAmbient * 0.5 + uSunColor * wrap * 0.78;
    col += uSunColor * vTrans * 0.22;
    float dist = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.78));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const TUFT = tuftTexture();

export function createGrass(scene: THREE.Scene, count: number, bladeWidth = 0.42, h0 = 0.35, h1 = 0.7): THREE.InstancedMesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: TUFT },
      uTime: { value: 0 },
      uGust: { value: 1 },
      uWind: { value: state.windDir },
      uSunDir: { value: state.sunDir },
      uSunColor: { value: state.sunColor },
      uAmbient: { value: state.ambient },
      uFogColor: { value: state.fogColor },
      uFogDensity: { value: 0.006 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(tuftGeometry(bladeWidth), mat, count);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const gold = new THREE.Color('#e2b34a');
  const amber = new THREE.Color('#c47a32');
  const green = new THREE.Color('#6f9a34');
  const olive = new THREE.Color('#3f6a28');
  const hay = new THREE.Color('#d7c27a');
  const near = h1 < 0.6;
  const r0 = 7.6;
  const r1 = near ? 52 : 88;
  let n = 0;
  let guard = 0;
  while (n < count && guard < count * 6) {
    guard++;
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(r0 * r0 + Math.random() * (r1 * r1 - r0 * r0));
    const jx = Math.cos(ang) * rad;
    const jz = Math.sin(ang) * rad;
    const h = heightAt(jx, jz);
    if (h < WATER_Y + 0.06) continue;
    dummy.position.set(jx, h, jz);
    dummy.rotation.set((Math.random() - 0.5) * 0.05, Math.random() * Math.PI, (Math.random() - 0.5) * 0.05);
    const hs = h0 + Math.random() * (h1 - h0);
    const ws = 0.85 + Math.random() * 0.55;
    dummy.scale.set(ws, hs, ws);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    const slope = Math.min(1, Math.max(0, (h - 0.4) / 4.5));
    const pick = Math.random();
    if (pick < 0.62) col.copy(green).lerp(olive, Math.random() * 0.55);
    else if (pick < 0.84) col.copy(gold).lerp(green, 0.35);
    else col.copy(amber).lerp(gold, 0.45);
    col.lerp(hay, slope * 0.18);
    col.offsetHSL((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.05);
    mesh.setColorAt(n, col);
    n++;
  }
  mesh.count = Math.max(n, 1);
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

export function updateGrass(mesh: THREE.InstancedMesh): void {
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.uniforms.uTime.value = state.time;
  mat.uniforms.uGust.value = state.gust;
  mat.uniforms.uFogDensity.value = state.fogDensity;
}
