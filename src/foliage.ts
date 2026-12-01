import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wind } from './atmos';
import {
  LAKE,
  PLAY_RADIUS,
  SPAWN,
  SPIRIT,
  WATER_Y,
  WORLD,
  heightAt,
  slopeAt,
} from './height';
import { clamp } from './math';

export const trunks: { x: number; z: number; r: number }[] = [];

type Spot = { x: number; z: number; yaw: number; s: number; kind: number };

export type Foliage = {
  grass: THREE.InstancedMesh;
  reeds: THREE.InstancedMesh;
  setQuality: (high: boolean) => void;
  update: () => void;
};

export function createFoliage(scene: THREE.Scene): Foliage {
  const grassMat = bladeMaterial(1);
  const reedMat = bladeMaterial(1.45);
  const treeMat = swayMaterial();

  const grassPlaces = collectGround(14000, 1.28, (x, z, h, slope) => {
    if (h < WATER_Y + 0.35) return false;
    if (slope > 0.72) return false;
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 2.4) return false;
    return true;
  });
  const grass = scatterBlades(bladeGeometry(0.22, 0.62), grassMat, grassPlaces, grassTint, 0.7, [0.16, 0.3]);
  scene.add(grass);

  const reedPlaces = collectGround(1600, 0.8, (x, z, h) => {
    const d = Math.hypot(x - LAKE.x, z - LAKE.z);
    return d < LAKE.radius + 5.5 && d > LAKE.radius - 7 && h < WATER_Y + 0.85 && h > WATER_Y - 0.2;
  });
  const reeds = scatterBlades(bladeGeometry(0.045, 0.2), reedMat, reedPlaces, () => new THREE.Color('#e2b15c'), 0.7, [1.05, 1.7]);
  scene.add(reeds);

  const spots = treeSpots();
  const byKind: Spot[][] = [[], [], []];
  for (const spot of spots) byKind[spot.kind].push(spot);
  const broadleaf = makeTrees(broadleafGeo(), treeMat, byKind[0]);
  const araucaria = makeTrees(araucariaGeo(), treeMat, byKind[1]);
  const palms = makeTrees(palmGeo(), treeMat, byKind[2]);
  scene.add(broadleaf, araucaria, palms);

  const hero = new THREE.Mesh(broadleafGeo(), treeMat);
  hero.position.set(SPIRIT.x, heightAt(SPIRIT.x, SPIRIT.z), SPIRIT.z);
  hero.scale.setScalar(1.9);
  hero.rotation.y = 0.6;
  scene.add(hero);
  trunks.push({ x: SPIRIT.x, z: SPIRIT.z, r: 0.75 });

  const blossoms = new THREE.Mesh(
    blossomGeo(),
    new THREE.MeshLambertMaterial({
      color: new THREE.Color('#102416'),
      emissive: new THREE.Color('#dfffa2'),
      emissiveIntensity: 1.5,
    }),
  );
  blossoms.position.copy(hero.position);
  blossoms.scale.copy(hero.scale);
  blossoms.rotation.y = hero.rotation.y;
  scene.add(blossoms);

  scene.add(makeRocks(treeMat), makeLogs(treeMat), makeShrubs(treeMat), makeFlowers());

  const grassCap = grass.count;
  const reedCap = reeds.count;
  const broadCap = broadleaf.count;
  const araCap = araucaria.count;
  const palmCap = palms.count;

  return {
    grass,
    reeds,
    setQuality(high: boolean) {
      grass.count = high ? grassCap : Math.min(6500, grassCap);
      reeds.count = high ? reedCap : Math.min(650, reedCap);
      broadleaf.count = high ? broadCap : Math.ceil(broadCap * 0.62);
      araucaria.count = high ? araCap : Math.ceil(araCap * 0.7);
      palms.count = high ? palmCap : Math.ceil(palmCap * 0.7);
    },
    update() {
      const mat = blossoms.material as THREE.MeshLambertMaterial;
      mat.emissiveIntensity = 0.85 + Math.sin(wind.uTime.value * 2.2) * 0.25;
    },
  };
}

function bladeGeometry(width: number, tip: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const quad = (ax: number, az: number, bx: number, bz: number) => {
    const base = positions.length / 3;
    const verts = [
      [ax, 0, az],
      [bx, 0, bz],
      [bx * tip, 1, bz * tip],
      [ax * tip, 1, az * tip],
    ];
    const uv = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    for (let i = 0; i < 4; i++) {
      positions.push(verts[i][0], verts[i][1], verts[i][2]);
      uvs.push(uv[i][0], uv[i][1]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad(-width, 0, width, 0);
  quad(0, -width, 0, width);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function bladeMaterial(amp: number): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => `veu-blade-${amp}`;
  const uAmp = { value: amp };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uGust = wind.uGust;
    shader.uniforms.uAmp = uAmp;
    shader.uniforms.uWindDir = wind.uWindDir;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vBladeUv;\nuniform float uTime;\nuniform float uGust;\nuniform float uAmp;\nuniform vec2 uWindDir;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBladeUv = uv;
        float blade = clamp(uv.y, 0.0, 1.0);
        vec3 wpos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        float along = dot(wpos.xz, uWindDir);
        float roll = sin(along * 0.085 - uTime * 0.85);
        float ripple = sin(along * 0.22 - uTime * 1.7);
        float gust = uGust * (0.45 + 0.55 * roll) * (0.75 + 0.25 * ripple);
        vec3 windVec = vec3(uWindDir.x, 0.0, uWindDir.y) * gust * (blade * blade) * 0.26 * uAmp;
        transformed += inverse(mat3(instanceMatrix)) * windVec;
        transformed.y -= length(windVec) * 0.1 * blade;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBladeUv;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(0.78, 0.45, 0.16), vec3(1.15, 0.88, 0.4), vBladeUv.y);`,
      );
  };
  return mat;
}

function swayMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.customProgramCacheKey = () => 'veu-sway';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uGust = wind.uGust;
    shader.uniforms.uWindDir = wind.uWindDir;
    shader.vertexShader =
      'attribute float aSway;\n' +
      shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uGust;\nuniform vec2 uWindDir;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #ifdef USE_INSTANCING
            wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          #endif
          float along = dot(wp.xz, uWindDir);
          float roll = sin(along * 0.07 - uTime * 0.8);
          float s = (0.35 + 0.65 * roll) * uGust;
          transformed.x += uWindDir.x * s * aSway * 0.28;
          transformed.z += uWindDir.y * s * aSway * 0.28;`,
        );
  };
  return mat;
}

function scatterBlades(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  places: { x: number; z: number; h: number }[],
  tint: (h: number) => THREE.Color,
  width: number,
  heightRange: [number, number],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(places.length, 1));
  mesh.frustumCulled = false;
  mesh.count = places.length;
  const dummy = new THREE.Object3D();
  const q = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const euler = new THREE.Euler();
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    dummy.position.set(p.x, p.h, p.z);
    q.setFromAxisAngle(up, Math.random() * Math.PI);
    euler.set((Math.random() - 0.5) * 0.1, 0, (Math.random() - 0.5) * 0.1);
    tilt.setFromEuler(euler);
    dummy.quaternion.copy(q).multiply(tilt);
    const hs = heightRange[0] + Math.random() * (heightRange[1] - heightRange[0]);
    const w = width * (0.75 + Math.random() * 0.5);
    dummy.scale.set(w, hs, w);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const col = tint(p.h);
    col.offsetHSL((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.05);
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

const deepGrass = new THREE.Color('#c47a3a');
const lushGrass = new THREE.Color('#e09a40');
const dryGrass = new THREE.Color('#f2d08a');

function grassTint(h: number): THREE.Color {
  const t = clamp((h - 1.1) / 8.5, 0, 1);
  return deepGrass.clone().lerp(lushGrass, 0.75).lerp(dryGrass, t);
}

function collectGround(
  max: number,
  step: number,
  accept: (x: number, z: number, h: number, slope: number) => boolean,
): { x: number; z: number; h: number }[] {
  const places: { x: number; z: number; h: number }[] = [];
  const half = WORLD * 0.5 - 14;
  for (let z = -half; z <= half; z += step) {
    for (let x = -half; x <= half; x += step) {
      const jx = x + (Math.random() - 0.5) * step;
      const jz = z + (Math.random() - 0.5) * step;
      if (Math.hypot(jx, jz) > PLAY_RADIUS) continue;
      const h = heightAt(jx, jz);
      const slope = slopeAt(jx, jz);
      if (!accept(jx, jz, h, slope)) continue;
      places.push({ x: jx, z: jz, h });
    }
  }
  for (let i = places.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [places[i], places[j]] = [places[j], places[i]];
  }
  return places.slice(0, max);
}

function treeSpots(): Spot[] {
  const spots: Spot[] = [];
  const used: { x: number; z: number }[] = [];
  const tryAdd = (x: number, z: number, kind: number, s: number, min = 5.4) => {
    if (Math.hypot(x, z) > PLAY_RADIUS - 2) return;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.9) return;
    if (slopeAt(x, z) > 0.82) return;
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 5.2) return;
    if (Math.hypot(x - SPIRIT.x, z - SPIRIT.z) < 4.2) return;
    for (const u of used) if (Math.hypot(u.x - x, u.z - z) < min) return;
    used.push({ x, z });
    spots.push({ x, z, yaw: Math.random() * Math.PI * 2, s, kind });
    trunks.push({ x, z, r: 0.26 * s + 0.14 });
  };

  const yaw = Math.atan2(LAKE.x - SPAWN.x, LAKE.z - SPAWN.z);
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const rightX = fwdZ;
  const rightZ = -fwdX;
  const frame = (dist: number, side: number, kind: number, s: number) => {
    tryAdd(SPAWN.x + fwdX * dist + rightX * side, SPAWN.z + fwdZ * dist + rightZ * side, kind, s, 3.2);
  };
  frame(11, -6.2, 0, 1.2);
  frame(14, 6.8, 0, 1.28);
  frame(22, -3.4, 1, 1.35);
  frame(28, 8.5, 0, 1.05);
  frame(18, 0.8, 2, 1.15);
  frame(34, -9, 1, 1.45);
  frame(16, -11, 2, 0.95);

  let guard = 0;
  while (spots.length < 58 && guard < 5000) {
    guard++;
    const x = (Math.random() - 0.5) * WORLD * 0.84;
    const z = (Math.random() - 0.5) * WORLD * 0.84;
    const n = Math.random();
    const kind = n < 0.56 ? 0 : n < 0.82 ? 1 : 2;
    tryAdd(x, z, kind, 0.82 + Math.random() * 0.75);
  }
  return spots;
}

function makeTrees(geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(spots.length, 1));
  mesh.frustumCulled = false;
  mesh.count = spots.length;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    dummy.position.set(s.x, heightAt(s.x, s.z), s.z);
    dummy.rotation.set((Math.random() - 0.5) * 0.05, s.yaw, (Math.random() - 0.5) * 0.05);
    dummy.scale.setScalar(s.s * (0.92 + Math.random() * 0.16));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function makeShrubs(mat: THREE.Material): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(0.55, 0);
  geo.scale(1.2, 0.7, 1.15);
  geo.translate(0, 0.35, 0);
  const colors = ['#b84828', '#d47832', '#e0a04a', '#8d3a2c'];
  paint(geo, new THREE.Color(colors[0]));
  tag(geo, 0.65);
  const mesh = new THREE.InstancedMesh(geo, mat, 80);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let n = 0;
  let guard = 0;
  while (n < 80 && guard < 400) {
    guard++;
    const x = (Math.random() - 0.5) * 170;
    const z = (Math.random() - 0.5) * 170;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.6 || slopeAt(x, z) > 0.7) continue;
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 6) continue;
    dummy.position.set(x, h, z);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.setScalar(0.55 + Math.random() * 0.9);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    n++;
  }
  mesh.count = Math.max(n, 1);
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function makeFlowers(): THREE.InstancedMesh {
  const geo = new THREE.ConeGeometry(0.07, 0.22, 5);
  geo.translate(0, 0.11, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, 140);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = ['#f2d48a', '#e8a05a', '#f4efe2', '#d4603a'];
  let n = 0;
  let guard = 0;
  while (n < 140 && guard < 500) {
    guard++;
    const x = (Math.random() - 0.5) * 160;
    const z = (Math.random() - 0.5) * 160;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.4 || slopeAt(x, z) > 0.55) continue;
    dummy.position.set(x, h, z);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.setScalar(0.7 + Math.random() * 0.8);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    col.set(palette[n % palette.length]);
    mesh.setColorAt(n, col);
    n++;
  }
  mesh.count = Math.max(n, 1);
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function makeRocks(mat: THREE.Material): THREE.InstancedMesh {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const s = 0.7 + ((i * 17) % 10) / 26;
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.75, pos.getZ(i) * s);
  }
  geo.computeVertexNormals();
  paint(geo, new THREE.Color('#b3a28e'));
  tag(geo, 0);
  const mesh = new THREE.InstancedMesh(geo, mat, 48);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const clusters = [
    { x: SPAWN.x - 7, z: SPAWN.z + 5, k: 5 },
    { x: LAKE.x + 16, z: LAKE.z - 12, k: 7 },
    { x: SPIRIT.x + 7, z: SPIRIT.z - 3, k: 5 },
    { x: -8, z: -48, k: 6 },
    { x: 60, z: 18, k: 5 },
  ];
  let n = 0;
  for (const c of clusters) {
    for (let i = 0; i < c.k && n < 48; i++) {
      const x = c.x + (Math.random() - 0.5) * 8;
      const z = c.z + (Math.random() - 0.5) * 8;
      const h = heightAt(x, z);
      if (h < WATER_Y + 0.1) continue;
      const sc = 0.32 + Math.random() * 1.2;
      dummy.position.set(x, h - sc * 0.22, z);
      dummy.rotation.set(Math.random() * 0.4, Math.random() * Math.PI, Math.random() * 0.4);
      dummy.scale.set(sc * (0.85 + Math.random() * 0.4), sc * (0.42 + Math.random() * 0.35), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      n++;
    }
  }
  mesh.count = Math.max(n, 1);
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function makeLogs(mat: THREE.Material): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(0.15, 0.2, 2.5, 6);
  geo.rotateZ(Math.PI / 2);
  paint(geo, new THREE.Color('#6b4c34'));
  tag(geo, 0);
  const mesh = new THREE.InstancedMesh(geo, mat, 7);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let n = 0;
  let guard = 0;
  while (n < 7 && guard < 80) {
    guard++;
    const x = (Math.random() - 0.5) * 150;
    const z = (Math.random() - 0.5) * 150;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.4) continue;
    dummy.position.set(x, h + 0.16, z);
    dummy.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.18);
    dummy.scale.setScalar(0.75 + Math.random() * 0.7);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    n++;
  }
  mesh.count = Math.max(n, 1);
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function part(g: THREE.BufferGeometry, color: string, sway: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  paint(geo, new THREE.Color(color));
  tag(geo, sway);
  return geo;
}

function broadleafGeo(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.16, 0.28, 2.4, 6);
  trunk.translate(0, 1.2, 0);
  const parts = [part(trunk, '#8d6a48', 0)];
  const crowns: [number, number, number, number, string][] = [
    [0.15, 2.6, 0.05, 1.28, '#c4512c'],
    [-0.72, 2.4, 0.22, 0.96, '#e08a32'],
    [0.58, 2.75, -0.32, 0.86, '#a33a28'],
    [0.05, 3.2, 0.12, 0.72, '#d4a24a'],
  ];
  for (const [x, y, z, r, color] of crowns) {
    const ico = new THREE.IcosahedronGeometry(r, 0);
    ico.scale(1.16, 0.76, 1.08);
    ico.translate(x, y, z);
    parts.push(part(ico, color, 1));
  }
  return merge(parts);
}

function araucariaGeo(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.13, 0.24, 3.5, 6);
  trunk.translate(0, 1.75, 0);
  const parts = [part(trunk, '#a07858', 0)];
  [1.5, 1.9, 1.5, 0.95, 0.42].forEach((rad, i) => {
    const plate = new THREE.CylinderGeometry(rad, rad * 0.12, 0.11, 7);
    plate.translate(0, 2.45 + i * 0.4, 0);
    parts.push(part(plate, i % 2 ? '#1f6d42' : '#2d8550', 1));
  });
  return merge(parts);
}

function palmGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.CylinderGeometry(0.1 - i * 0.008, 0.13 - i * 0.008, 0.68, 5);
    seg.translate(Math.sin(i * 0.18) * 0.05, 0.34 + i * 0.6, i * 0.07);
    parts.push(part(seg, '#6d5138', 0));
  }
  for (let i = 0; i < 7; i++) {
    const frond = new THREE.ConeGeometry(0.065, 1.65, 4);
    frond.translate(0, 0.82, 0);
    frond.rotateZ(Math.PI / 2.4);
    frond.rotateY((i / 7) * Math.PI * 2);
    frond.translate(0, 3.2, 0.28);
    parts.push(part(frond, '#d4a04a', 1));
  }
  return merge(parts);
}

function blossomGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const b = new THREE.IcosahedronGeometry(0.075, 0);
    const a = (i / 16) * Math.PI * 2;
    b.translate(Math.cos(a) * 1.15, 2.75 + (i % 4) * 0.18, Math.sin(a) * 1.05);
    parts.push(b);
  }
  return merge(parts);
}

function paint(geom: THREE.BufferGeometry, color: THREE.Color): void {
  const n = geom.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

function tag(geom: THREE.BufferGeometry, sway: number): void {
  const n = geom.getAttribute('position').count;
  geom.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(n).fill(sway), 1));
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('Falha ao unir geometria');
  return g;
}
