import * as THREE from 'three';
import type { Collider } from './player';

const FACADE = /* glsl */ `
  precision highp float;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vWorld;
  uniform float uTime;
  uniform vec3 uNeon;
  uniform vec3 uFog;
  uniform float uSeed;
  uniform float uGain;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    vec3 n = normalize(vN);
    float along = abs(n.x) > abs(n.z) ? vWorld.z : vWorld.x;
    float up = vWorld.y;
    float grit = hash(floor(vWorld.x * 3.0) + floor(vWorld.y * 2.0) * 4.0 + floor(vWorld.z * 3.0));
    vec3 concrete = vec3(0.028, 0.03, 0.036) * (0.72 + 0.28 * grit);
    float lambert = clamp(dot(n, normalize(vec3(0.2, 0.75, 0.25))) * 0.55 + 0.4, 0.12, 1.0);
    vec3 col = concrete * lambert;
    if (up < 4.2) {
      float bay = smoothstep(0.42, 0.08, abs(fract(along * 0.11) - 0.5));
      float door = bay * smoothstep(3.4, 2.2, up) * smoothstep(0.15, 0.6, up);
      col += vec3(0.16, 0.07, 0.04) * door;
      col += vec3(0.04, 0.045, 0.05) * smoothstep(0.15, 0.0, abs(up - 4.05));
    } else {
      float pitchX = 1.45;
      float pitchY = 1.85;
      float colId = floor(along / pitchX);
      float rowId = floor(up / pitchY);
      vec2 cell = vec2(fract(along / pitchX), fract(up / pitchY));
      float variant = hash(colId * 1.7 + floor(rowId / 4.0) * 8.0 + uSeed);
      float inset = mix(0.36, 0.1, variant);
      float frame = smoothstep(0.04, 0.09, cell.x) * smoothstep(0.96, 0.9, cell.x);
      frame *= smoothstep(0.08, 0.14, cell.y) * smoothstep(0.94, 0.86, cell.y);
      float glass = smoothstep(inset, inset + 0.05, cell.x) * smoothstep(1.0 - inset, 1.0 - inset - 0.05, cell.x);
      glass *= smoothstep(0.2, 0.28, cell.y) * smoothstep(0.9, 0.78, cell.y);
      float id = hash(colId * 13.1 + rowId * 47.7 + uSeed * 9.0);
      float on = step(0.7, id);
      float curtain = step(0.55, hash(id * 3.1)) * smoothstep(0.45, 0.62, cell.x);
      float sil = step(0.78, hash(id * 7.3));
      float body = smoothstep(0.2, 0.08, abs(cell.x - 0.48)) * smoothstep(0.28, 0.48, cell.y) * smoothstep(0.86, 0.62, cell.y);
      vec3 warm = vec3(0.85, 0.48, 0.2);
      vec3 cool = vec3(0.45, 0.62, 0.85);
      vec3 pane = mix(warm, cool, step(0.5, hash(id * 2.2)));
      pane = mix(pane, pane * vec3(0.35, 0.15, 0.22), curtain);
      pane = mix(pane, pane * 0.12, sil * body);
      float ledge = smoothstep(0.07, 0.0, abs(fract(up / pitchY) - 0.96));
      col += vec3(0.045, 0.05, 0.058) * frame * (1.0 - glass);
      col += pane * glass * on * uGain;
      col += vec3(0.015, 0.016, 0.02) * glass * (1.0 - on);
      col += vec3(0.07, 0.075, 0.085) * ledge;
    }
    float dist = length(cameraPosition - vWorld);
    col = mix(col, uFog, clamp(1.0 - exp(-dist * 0.0065), 0.0, 0.9));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const FACADE_VERT = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vWorld;
  void main() {
    vLocal = position;
    vN = normalize(normalMatrix * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

function facadeMaterial(neon: string, seed: number, gain = 0.38): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNeon: { value: new THREE.Color(neon) },
      uFog: { value: new THREE.Color('#070414') },
      uSeed: { value: seed },
      uGain: { value: gain },
    },
    vertexShader: FACADE_VERT,
    fragmentShader: FACADE,
  });
}

function signTexture(title: string, sub: string, color: string, vertical: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = vertical ? 256 : 512;
  canvas.height = vertical ? 640 : 192;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = color;
  g.lineWidth = 8;
  g.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (vertical) {
    g.font = '700 92px "WenQuanYi Micro Hei", "Droid Sans Fallback", sans-serif';
    const chars = Array.from(title);
    chars.forEach((ch, i) => {
      g.fillText(ch, canvas.width / 2, 120 + i * 110);
    });
  } else {
    g.font = '700 64px "WenQuanYi Micro Hei", "Droid Sans Fallback", sans-serif';
    g.fillText(title, canvas.width / 2, canvas.height * 0.42);
    g.font = '500 28px sans-serif';
    g.fillText(sub, canvas.width / 2, canvas.height * 0.74);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addSign(parent: THREE.Object3D, title: string, sub: string, color: string, vertical: boolean, x: number, y: number, z: number, face: number) {
  const mat = new THREE.MeshStandardMaterial({
    map: signTexture(title, sub, color, vertical),
    emissive: new THREE.Color(color),
    emissiveMap: null,
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.1,
    transparent: true,
    side: THREE.FrontSide,
  });
  mat.emissiveMap = mat.map;
  const w = vertical ? 1.15 : 4.2;
  const h = vertical ? 3.4 : 1.35;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = face;
  parent.add(mesh);
}

export function buildTowers(city: THREE.Group, colliders: Collider[]): void {
  const neons = ['#ff2bd6', '#35f0ff', '#ffb703', '#ff5a3c', '#8a7dff'];
  const kanji = ['夜市', '雨', '霓虹', '電', '龍'];
  let n = 0;
  const spawn = (x: number, z: number, yaw: number, height: number, width: number) => {
    const group = new THREE.Group();
    const neon = neons[n % neons.length];
    const mat = facadeMaterial(neon, n + 1, height > 100 ? 2.4 : 0.38);
    let y = 0;
    let w = width;
    const depths = [0.62, 0.5, 0.4];
    const shares = [0.55, 0.28, 0.17];
    for (let s = 0; s < 3; s++) {
      const segH = height * shares[s];
      const depth = w * depths[s];
      const geo = new THREE.BoxGeometry(w, segH, depth, 1, Math.max(2, Math.floor(segH / 2.5)), 1);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = y + segH / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      const ledge = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.7, 0.22, depth + 0.7),
        new THREE.MeshStandardMaterial({ color: '#12141a', roughness: 0.55, metalness: 0.45 }),
      );
      ledge.position.y = y + segH;
      group.add(ledge);
      if (s === 0) {
        for (let b = 1; b < segH / 12; b++) {
          const balcony = new THREE.Mesh(
            new THREE.BoxGeometry(1.8, 0.08, 0.45),
            new THREE.MeshStandardMaterial({ color: '#1a1e28', roughness: 0.5, metalness: 0.4 }),
          );
          balcony.position.set(w * 0.22, y + b * 12, depth / 2 + 0.12);
          group.add(balcony);
        }
      }
      y += segH;
      w *= 0.78;
    }
    const metal = new THREE.MeshStandardMaterial({ color: '#141820', metalness: 0.65, roughness: 0.38 });
    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, height * 0.72, 0.28), metal);
      fin.position.set(width * 0.5 + 0.12, height * 0.38, -width * 0.22 + f * width * 0.22);
      group.add(fin);
      const unit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.45), metal);
      unit.position.set(width * 0.5 + 0.28, 6 + f * 9, width * 0.05);
      group.add(unit);
    }
    const roofY = height;
    const ac = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.22, 1.1, width * 0.18),
      new THREE.MeshStandardMaterial({ color: '#2a3038', roughness: 0.4, metalness: 0.6 }),
    );
    ac.position.set(width * 0.12, roofY + 0.7, 0);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 6, 6),
      new THREE.MeshStandardMaterial({ color: '#222', metalness: 0.8, roughness: 0.3 }),
    );
    mast.position.set(-width * 0.1, roofY + 3.2, 0);
    group.add(ac, mast);
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    city.add(group);
    const hw = width * 0.55;
    const hd = width * 0.4;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const corners = [
      [hw, hd], [hw, -hd], [-hw, hd], [-hw, -hd],
    ].map(([lx, lz]) => [x + lx * cs - lz * sn, z + lx * sn + lz * cs]);
    const xs = corners.map((c) => c[0]);
    const zs = corners.map((c) => c[1]);
    colliders.push({
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
    });
    n++;
  };

  for (let i = -5; i <= 7; i++) {
    const h = 38 + (Math.abs(i * 3) % 5) * 16;
    const w = 12 + (Math.abs(i) % 3) * 3;
    const stagger = (Math.abs(i) % 2) * 5;
    const z = i * 36;
    spawn(32 + stagger, z, Math.PI, h, w);
    spawn(-(34 + ((i + 1) % 2) * 6), z + 12, 0, h * 0.86 + 10, w * 0.85);
  }
  spawn(0, 175, 0, 160, 42);
  spawn(52, 158, 0.4, 120, 20);
  spawn(-56, 166, -0.3, 108, 18);
}
