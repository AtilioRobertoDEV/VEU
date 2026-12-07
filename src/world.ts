import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { Collider } from './player';
import { buildStreet } from './street';
import { buildTowers } from './towers';

const TOWERS = ['building-skyscraper-a.glb', 'building-skyscraper-b.glb', 'building-skyscraper-c.glb', 'building-skyscraper-d.glb', 'building-skyscraper-e.glb'];
const BLOCKS = ['building-a.glb', 'building-c.glb', 'building-f.glb', 'building-j.glb', 'building-n.glb'];
const FAR = ['low-detail-building-a.glb', 'low-detail-building-c.glb', 'low-detail-building-h.glb'];

const NEON = ['#ff2bd6', '#35f0ff', '#ffb703', '#7cff6b', '#ff4d4d', '#8a7dff'];

const GROUND_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec4 vReflect;
  uniform mat4 uTexMatrix;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    vReflect = uTexMatrix * world;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const GROUND_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec4 vReflect;
  uniform sampler2D tDiff;
  uniform sampler2D tNor;
  uniform sampler2D tReflect;
  uniform float uHasReflect;
  uniform vec3 uFogColor;
  uniform float uTime;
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
    vec2 uv = vUv * 28.0;
    vec3 albedo = texture2D(tDiff, uv).rgb * vec3(0.05, 0.055, 0.07);
    float ax = abs(vWorld.x);
    float sidewalk = smoothstep(8.2, 8.9, ax) * smoothstep(16.5, 15.2, ax);
    float curb = smoothstep(7.6, 8.05, ax) * smoothstep(8.9, 8.4, ax);
    albedo = mix(albedo, albedo * vec3(1.35, 1.32, 1.28) + vec3(0.02), sidewalk);
    albedo = mix(albedo, vec3(0.015, 0.016, 0.02), curb);
    vec3 paint = vec3(0.15, 0.155, 0.165);
    float lane = smoothstep(0.04, 0.012, abs(ax - 4.15)) + smoothstep(0.04, 0.012, ax);
    float dash = step(0.72, fract(vWorld.z * 0.08));
    albedo = mix(albedo, paint, lane * dash * step(ax, 7.6) * 0.9);
    float band = smoothstep(0.4, 0.1, abs(mod(vWorld.z + 6.0, 40.0) - 20.0));
    float stripe = smoothstep(0.045, 0.015, abs(fract(vWorld.x * 0.7) - 0.5));
    albedo = mix(albedo, paint, band * stripe * step(ax, 7.5) * 0.7);
    vec3 ntex = texture2D(tNor, uv).xyz * 2.0 - 1.0;
    vec3 n = normalize(vec3(ntex.x * 0.35, 1.0, ntex.y * 0.35));
    for (int i = 0; i < 3; i++) {
      vec2 c = vec2(0.0, -18.0 + float(i) * 22.0);
      float pr = length(vWorld.xz - c);
      float ripple = sin(pr * 7.0 - uTime * 3.0) * exp(-pr * 0.35) * 0.12;
      n.x += ripple * (vWorld.x - c.x) / max(pr, 0.001);
      n.z += ripple * (vWorld.z - c.y) / max(pr, 0.001);
    }
    n = normalize(n);
    float wetNoise = noise(vWorld.xz * 0.11);
    float puddle = smoothstep(0.32, 0.58, wetNoise) * smoothstep(10.2, 5.0, ax);
    vec3 view = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.6);
    vec2 ruv = vReflect.xy / max(vReflect.w, 0.0001);
    ruv += n.xz * 0.03;
    vec3 sceneRefl = texture2D(tReflect, clamp(ruv, 0.001, 0.999)).rgb;
    float mirror = mix(0.28, 0.94, puddle) * mix(0.72, 1.0, fres);
    vec3 col = mix(albedo, sceneRefl, mirror * uHasReflect);
    float spec = pow(clamp(dot(reflect(-normalize(vec3(0.2, 0.8, 0.3)), n), view), 0.0, 1.0), 48.0);
    col += vec3(1.0, 0.75, 0.9) * spec * puddle * 0.35;
    float dist = length(cameraPosition.xz - vWorld.xz);
    float fog = 1.0 - exp(-dist * dist * 0.00008);
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.75));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const WIN_VERT = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vLocal = position;
    vN = normalize(normalMatrix * normal);
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const WIN_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform sampler2D tMap;
  uniform float uTime;
  uniform vec3 uNeon;
  uniform vec3 uFog;
  void main() {
    vec3 tex = texture2D(tMap, vUv).rgb;
    vec3 albedo = tex * vec3(0.045, 0.05, 0.06);
    float along = abs(vN.x) > abs(vN.z) ? vLocal.z : vLocal.x;
    float up = vLocal.y;
    vec2 cell = vec2(fract(along * 2.1), fract(up * 1.55));
    float win = smoothstep(0.16, 0.28, cell.x) * smoothstep(0.84, 0.7, cell.x);
    win *= smoothstep(0.18, 0.32, cell.y) * smoothstep(0.92, 0.7, cell.y);
    float id = fract(sin(floor(along * 2.1) * 17.1 + floor(up * 1.55) * 91.7) * 43758.5);
    float on = step(0.42, id);
    float flick = 0.65 + 0.35 * step(0.08, fract(sin(id * 40.0 + uTime * (0.6 + id * 2.0)) * 0.5 + 0.5));
    vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.88, 1.0), smoothstep(0.3, 0.7, id));
    vec3 glow = mix(warm, uNeon, step(0.78, id));
    float plate = smoothstep(0.045, 0.0, abs(fract(up * 0.42) - 0.5));
    vec3 n = normalize(vN);
    float lambert = clamp(dot(n, normalize(vec3(0.25, 0.7, 0.2))) * 0.5 + 0.45, 0.15, 1.0);
    vec3 col = albedo * lambert;
    col += glow * win * on * flick * 3.2;
    col += mix(uNeon, vec3(0.15, 0.85, 1.0), 0.5) * plate * 1.1;
    float dist = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-dist * 0.012);
    col = mix(col, uFog, clamp(fog, 0.0, 0.92));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function nightMaterials(root: THREE.Object3D, glow: THREE.Color): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry.getAttribute('uv')) return;
    const source = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const map = source.map ?? null;
    if (!map) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = new THREE.ShaderMaterial({
      uniforms: {
        tMap: { value: map },
        uTime: { value: 0 },
        uNeon: { value: glow },
        uFog: { value: new THREE.Color('#070414') },
      },
      vertexShader: WIN_VERT,
      fragmentShader: WIN_FRAG,
    });
    mesh.userData.night = true;
  });
}

function neonSign(title: string, sub: string, color: string): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, 512, 256);
  g.strokeStyle = color;
  g.lineWidth = 10;
  g.strokeRect(18, 18, 476, 220);
  g.fillStyle = color;
  g.font = '700 78px sans-serif';
  g.textAlign = 'center';
  g.fillText(title, 256, 128);
  g.font = '500 34px sans-serif';
  g.fillText(sub, 256, 186);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.6), mat);
  return mesh;
}

async function loadGltf(url: string): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
}

export async function createWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Promise<{
  colliders: Collider[];
  ground: THREE.Mesh;
  lamps: THREE.Vector3[];
  update: (time: number, camera?: THREE.Vector3) => void;
  clouds: THREE.Object3D;
}> {
  const hdr = await new RGBELoader().loadAsync('./hdri/shanghai_bund_1k.hdr');
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.background = new THREE.Color('#070414');
  scene.environmentRotation.y = 4.4;
  scene.environmentIntensity = 0.32;
  if ('backgroundIntensity' in scene) (scene as THREE.Scene & { backgroundIntensity: number }).backgroundIntensity = 0.42;
  pmrem.dispose();

  const loader = new THREE.TextureLoader();
  const diff = await loader.loadAsync('./textures/asphalt_diff.jpg');
  const nor = await loader.loadAsync('./textures/asphalt_nor.jpg');
  diff.colorSpace = THREE.SRGBColorSpace;
  diff.wrapS = diff.wrapT = THREE.RepeatWrapping;
  nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
  diff.anisotropy = 8;
  const reflectTarget = new THREE.WebGLRenderTarget(768, 432, { type: THREE.HalfFloatType });
  const groundMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiff: { value: diff },
      tNor: { value: nor },
      tReflect: { value: reflectTarget.texture },
      uTexMatrix: { value: new THREE.Matrix4() },
      uHasReflect: { value: 1 },
      uFogColor: { value: new THREE.Color('#070414') },
      uTime: { value: 0 },
    },
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  groundMat.polygonOffset = true;
  groundMat.polygonOffsetFactor = -2;
  groundMat.polygonOffsetUnits = -2;
  ground.userData.reflectTarget = reflectTarget;
  scene.add(ground);

  const colliders: Collider[] = [];
  const lamps: THREE.Vector3[] = [];
  const signs: THREE.Object3D[] = [];
  const search: THREE.Object3D[] = [];
  const city = new THREE.Group();
  scene.add(city);
  buildTowers(city, colliders);
  buildStreet(city);

  const poleMat = new THREE.MeshStandardMaterial({ color: '#1a1c22', metalness: 0.7, roughness: 0.35 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#2a2118',
    emissive: new THREE.Color('#ffb060'),
    emissiveIntensity: 1.1,
    roughness: 0.4,
  });
  for (let i = -8; i <= 8; i++) {
    for (const side of [-1, 1]) {
      const x = side * 11.2;
      const z = i * 16;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6.4, 6), poleMat);
      pole.position.set(x, 3.2, z);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), poleMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(x - side * 0.6, 6.3, z);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.16), bulbMat);
      bulb.position.set(x - side * 1.2, 6.15, z);
      city.add(pole, arm, bulb);
      const spot = new THREE.SpotLight('#ffc98a', 6, 16, 0.6, 0.5, 1);
      spot.position.set(x - side * 1.2, 6.1, z);
      spot.target.position.set(x - side * 1.6, 0, z);
      scene.add(spot, spot.target);
      lamps.push(spot.position.clone());
    }
  }

  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(-70 + i * 46, 96, -30 + (i % 2) * 20);
    const beam = new THREE.SpotLight('#e7f1ff', 40, 160, 0.22, 0.55, 1);
    beam.target.position.set(12, -20, 18);
    pivot.add(beam, beam.target);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 7, 28, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#c5d4ff', transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    shaft.position.y = -16;
    pivot.add(shaft);
    scene.add(pivot);
    search.push(pivot);
  }
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(280, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        varying vec3 vDir;
        uniform float uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
        float noise(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
        }
        void main(){
          vec3 d = normalize(vDir);
          vec3 night = vec3(0.012, 0.014, 0.03);
          if (d.y < 0.0) { gl_FragColor = vec4(night, 1.0); return; }
          vec2 uv = d.xz / max(d.y, 0.2);
          float n = noise(uv * 1.6 + vec2(uTime * 0.004, 1.3));
          n += 0.55 * noise(uv * 3.4 + 5.0);
          float cover = smoothstep(0.48, 0.86, n);
          vec3 under = vec3(0.42, 0.14, 0.24);
          vec3 body = vec3(0.14, 0.16, 0.24);
          vec3 cloud = mix(under, body, smoothstep(0.28, 0.7, d.y));
          vec3 col = mix(night, cloud, cover * smoothstep(0.22, 0.42, d.y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  clouds.renderOrder = -1;
  scene.add(clouds);



  scene.fog = new THREE.FogExp2('#070414', 0.0075);
  scene.add(new THREE.HemisphereLight('#1a2040', '#12080e', 0.35));
  const moon = new THREE.DirectionalLight('#9eb6ff', 0.35);
  moon.position.set(30, 40, 20);
  scene.add(moon);

  return {
    colliders,
    ground,
    lamps,
    clouds,
    update(time: number, cam?: THREE.Vector3) {
      groundMat.uniforms.uTime.value = time;
      city.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.ShaderMaterial | undefined;
        if (mat && mat.uniforms && mat.uniforms.uTime) mat.uniforms.uTime.value = time;
      });
      for (const sign of signs) {
        const mat = (sign as THREE.Mesh).material as THREE.Material;
        const flick = 0.72 + 0.28 * Math.abs(Math.sin(time * (3.5 + (sign.position.z % 5)) + sign.position.x));
        mat.opacity = flick;
      }
      search.forEach((pivot, i) => {
        pivot.rotation.y = time * (0.18 + i * 0.05);
      });
      const cmat = clouds.material as THREE.ShaderMaterial;
      cmat.uniforms.uTime.value = time;
      if (cam) clouds.position.copy(cam);
    },
  };
}
