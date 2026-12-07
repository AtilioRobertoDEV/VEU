import * as THREE from 'three';
import { WORLD, WATER_Y, heightAt, state } from './state';

function meadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7ea844';
  g.fillRect(0, 0, 512, 512);
  const palette = ['#93b84e', '#c6a24a', '#5f8a32', '#d4b56a', '#4e7328', '#a8c45a', '#e2c878', '#6f9a3c', '#b8893a'];
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    g.globalAlpha = 0.28 + Math.random() * 0.4;
    g.fillStyle = palette[i % palette.length];
    g.fillRect(x, y, 1.5 + Math.random() * 3.5, 7 + Math.random() * 22);
  }
  g.globalAlpha = 0.18;
  for (let i = 0; i < 80; i++) {
    g.fillStyle = i % 2 ? '#e6d49a' : '#3f6a24';
    g.beginPath();
    g.ellipse(Math.random() * 512, Math.random() * 512, 18 + Math.random() * 40, 10 + Math.random() * 16, Math.random(), 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.anisotropy = 8;
  return tex;
}

export function createTerrain(scene: THREE.Scene): THREE.Mesh {
  const seg = 180;
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  const grass = new THREE.Color('#f3f6e4');
  const dry = new THREE.Color('#f6e7bf');
  const shore = new THREE.Color('#e7d3ae');
  const deep = new THREE.Color('#1c4a46');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    col.copy(grass);
    if (h > 3.4) col.lerp(dry, 0.55);
    if (h < WATER_Y + 0.28) col.lerp(shore, 0.65);
    const pondD = Math.hypot(x, z);
    if (pondD > 14.5 && pondD < 20 && h > WATER_Y) col.lerp(new THREE.Color('#6e5a3c'), Math.min(1, (19.5 - pondD) / 4));
    if (h < WATER_Y - 0.15) col.copy(deep);
    const blot = Math.sin(x * 0.07) * Math.cos(z * 0.06);
    if (blot > 0.45 && h > WATER_Y) col.lerp(dry, 0.18);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  pos.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ map: meadowTexture(), vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);
  scene.fog = new THREE.FogExp2(state.fogColor, state.fogDensity);
  return mesh;
}

export function updateFog(scene: THREE.Scene): void {
  const fog = scene.fog as THREE.FogExp2;
  fog.color.copy(state.fogColor);
  fog.density = state.fogDensity;
}
