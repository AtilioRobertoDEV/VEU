import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WATER_Y, heightAt, state } from './state';

function leafTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  g.translate(64, 68);
  const lobes = [
    [0, -6, 0],
    [-22, 8, -0.7],
    [22, 8, 0.7],
    [-12, -22, -0.35],
    [12, -18, 0.4],
  ];
  for (const [ox, oy, rot] of lobes) {
    g.save();
    g.translate(ox, oy);
    g.rotate(rot);
    const grd = g.createRadialGradient(0, 4, 2, 0, 0, 28);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.82)');
    grd.addColorStop(0.82, 'rgba(255,255,255,0.28)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, 24);
    g.quadraticCurveTo(16, 8, 4, -22);
    g.quadraticCurveTo(0, -30, -4, -22);
    g.quadraticCurveTo(-16, 8, 0, 24);
    g.fill();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function flowerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  g.translate(32, 32);
  g.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.ellipse(0, 12, 5, 12, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath();
  g.fillStyle = 'rgba(255,220,120,1)';
  g.arc(0, 0, 4.5, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function woodGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const y = i / 12;
    const flare = y < 0.12 ? (0.12 - y) * 1.4 : 0;
    const r = 0.16 * (1 - y * 0.72) + 0.035 + flare;
    pts.push(new THREE.Vector2(r, y * 3.4));
  }
  const trunk = new THREE.LatheGeometry(pts, 12);
  const parts: THREE.BufferGeometry[] = [trunk];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.CylinderGeometry(0.035, 0.06, 1.35, 7);
    b.translate(0, 0.68, 0);
    b.rotateZ(0.85 + (i % 2) * 0.15);
    b.rotateY((i / 5) * Math.PI * 2);
    b.translate(0, 1.7 + (i % 2) * 0.25, 0);
    parts.push(b.toNonIndexed());
  }
  const trunkN = trunk.index ? trunk.toNonIndexed() : trunk;
  parts[0] = trunkN;
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('tronco');
  merged.computeVertexNormals();
  return merged;
}

export type Grove = {
  leaves: THREE.InstancedMesh;
  trunks: THREE.InstancedMesh;
  flowers: THREE.InstancedMesh;
  update: () => void;
};

export function createGrove(scene: THREE.Scene): Grove {
  const wood = new THREE.MeshLambertMaterial({ color: new THREE.Color('#6b4634') });
  const trunks = new THREE.InstancedMesh(woodGeometry(), wood, 28);
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.frustumCulled = false;

  const leafUniforms = {
    uTime: { value: 0 },
    uGust: { value: 1 },
    uWind: { value: state.windDir },
  };
  const leafMat = new THREE.MeshLambertMaterial({
    map: leafTexture(),
    color: 0xffffff,
    alphaTest: 0.28,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = leafUniforms.uTime;
    shader.uniforms.uGust = leafUniforms.uGust;
    shader.uniforms.uWind = leafUniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uGust;\nuniform vec2 uWind;')
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        #ifdef USE_INSTANCING
          vec3 root = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 root = vec3(0.0);
        #endif
        float roll = sin(dot(root.xz, uWind) * 0.09 - uTime * 0.7);
        float bend = roll * uGust * 0.12;
        transformed.x += uWind.x * bend;
        transformed.z += uWind.y * bend;
      `);
  };
  leafMat.customProgramCacheKey = () => 'leaf-sway';

  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.78, 0.5), leafMat, 7000);
  leaves.castShadow = false;
  leaves.receiveShadow = false;
  leaves.frustumCulled = false;

  const flowerMat = new THREE.MeshLambertMaterial({
    map: flowerTexture(),
    transparent: true,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
    color: 0xffffff,
  });
  const flowers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.22), flowerMat, 1600);
  flowers.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const q = new THREE.Quaternion();
  const leafColors = ['#e25828', '#d13a2c', '#ef8a32', '#f0b14a', '#c44a28', '#6d8f3c', '#a84830'];
  const col = new THREE.Color();
  let trunkN = 0;
  let leafN = 0;
  const spots: { x: number; z: number; s: number; h: number }[] = [
    { x: 24, z: -2, s: 1.45, h: 0 },
    { x: -22, z: 12, s: 1.55, h: 0 },
    { x: 4, z: 26, s: 1.25, h: 0 },
    { x: -20, z: -18, s: 1.3, h: 0 },
  ];
  let guard = 0;
  while (spots.length < 22 && guard < 200) {
    guard++;
    const x = (Math.random() - 0.5) * 150;
    const z = (Math.random() - 0.5) * 150;
    if (Math.hypot(x, z) < 18) continue;
    if (Math.hypot(x - 28, z + 16) < 7) continue;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.4) continue;
    let ok = true;
    for (const s of spots) if (Math.hypot(s.x - x, s.z - z) < 7) ok = false;
    if (ok) spots.push({ x, z, s: 0.85 + Math.random() * 0.7, h });
  }
  for (const spot of spots) {
    const h = heightAt(spot.x, spot.z);
    dummy.position.set(spot.x, h, spot.z);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.setScalar(spot.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(trunkN, dummy.matrix);
    trunkN++;
    const cards = Math.floor(240 * spot.s);
    for (let i = 0; i < cards && leafN < leaves.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random();
      const rad = (0.55 + Math.pow(u, 0.45) * 1.45) * spot.s;
      const y = h + (1.55 + Math.pow(Math.random(), 0.8) * 2.05) * spot.s;
      dummy.position.set(spot.x + Math.cos(a) * rad, y, spot.z + Math.sin(a) * rad * 0.92);
      q.setFromEuler(new THREE.Euler(Math.random() * 0.8, Math.random() * Math.PI * 2, Math.random() * 0.6));
      dummy.quaternion.copy(q);
      const sc = (0.7 + Math.random() * 0.8) * spot.s;
      dummy.scale.set(sc, sc * (0.75 + Math.random() * 0.5), sc);
      dummy.updateMatrix();
      leaves.setMatrixAt(leafN, dummy.matrix);
      col.set(leafColors[Math.floor(Math.random() * leafColors.length)]);
      col.offsetHSL((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.04);
      leaves.setColorAt(leafN, col);
      leafN++;
    }
    if (trunkN < 8) {
      for (let i = 0; i < 40 && leafN < leaves.count; i++) {
        const a = Math.random() * Math.PI * 2;
        const rad = 0.4 + Math.random() * 0.9;
        dummy.position.set(spot.x + Math.cos(a) * rad, h + 0.45 + Math.random() * 0.4, spot.z + Math.sin(a) * rad);
        dummy.rotation.set(Math.random(), Math.random() * 6, Math.random());
        dummy.scale.setScalar(0.45 + Math.random() * 0.3);
        dummy.updateMatrix();
        leaves.setMatrixAt(leafN, dummy.matrix);
        col.set(Math.random() > 0.5 ? '#6d8a3a' : '#c46a32');
        leaves.setColorAt(leafN, col);
        leafN++;
      }
    }
  }
  trunks.count = trunkN;
  leaves.count = leafN;
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;

  const flowerCols = ['#fff6e4', '#f2d48a', '#e8a0b0', '#f0e2c8'];
  let flowerN = 0;
  guard = 0;
  while (flowerN < 1400 && guard < 4000) {
    guard++;
    const x = (Math.random() - 0.5) * 170;
    const z = (Math.random() - 0.5) * 170;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.2 || Math.hypot(x, z) < 9) continue;
    dummy.position.set(x, h + 0.12, z);
    dummy.rotation.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.4, Math.random() * 6, 0);
    dummy.scale.setScalar(0.7 + Math.random() * 0.8);
    dummy.updateMatrix();
    flowers.setMatrixAt(flowerN, dummy.matrix);
    col.set(flowerCols[flowerN % flowerCols.length]);
    flowers.setColorAt(flowerN, col);
    flowerN++;
  }
  flowers.count = flowerN;
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;

  scene.add(trunks, leaves, flowers);

  return {
    leaves,
    trunks,
    flowers,
    update() {
      leafUniforms.uTime.value = state.time;
      leafUniforms.uGust.value = state.gust;
    },
  };
}
