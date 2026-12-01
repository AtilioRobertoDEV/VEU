import * as THREE from 'three';
import { wind } from './atmos';
import { LAKE, RES, WATER_Y, WORLD, heights } from './height';

const DRY = new THREE.Color('#e4c56a');
const GRASS = new THREE.Color('#7cba62');
const DEEP = new THREE.Color('#3e9a5c');
const ROCK = new THREE.Color('#b5a48c');
const SHORE = new THREE.Color('#d8c39a');
const SILT = new THREE.Color('#4d6e66');
const MOSS = new THREE.Color('#5aaa58');

function hash2(ix: number, iz: number): number {
  let n = Math.imul(ix, 196613) ^ Math.imul(iz, 16777619);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function createTerrain(scene: THREE.Scene): THREE.Mesh {
  const geom = new THREE.PlaneGeometry(WORLD, WORLD, RES - 1, RES - 1);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ix = i % RES;
    const iz = Math.floor(i / RES);
    const h = heights[iz * RES + ix];
    pos.setY(i, h);
    const hL = heights[iz * RES + Math.max(ix - 1, 0)];
    const hR = heights[iz * RES + Math.min(ix + 1, RES - 1)];
    const hD = heights[Math.max(iz - 1, 0) * RES + ix];
    const hU = heights[Math.min(iz + 1, RES - 1) * RES + ix];
    const slope = Math.hypot(hR - hL, hU - hD);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z);
    const high = THREE.MathUtils.smoothstep(h, 1.2, 9.5);
    const low = THREE.MathUtils.smoothstep(h, 0.4, 3.2);
    col.copy(DEEP).lerp(GRASS, low).lerp(DRY, high);
    const blot = hash2(ix, iz);
    if (blot > 0.72) col.lerp(MOSS, (blot - 0.72) * 1.6);
    if (slope > 1.15) col.lerp(ROCK, THREE.MathUtils.clamp((slope - 1.15) / 1.4, 0, 1));
    if (h < WATER_Y + 0.45 && lakeD < LAKE.radius + 12) {
      const wet = THREE.MathUtils.smoothstep(h, WATER_Y + 0.55, WATER_Y - 0.2);
      col.lerp(SHORE, wet * 0.85);
    }
    if (h < WATER_Y - 0.35) col.lerp(SILT, 0.75);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  pos.needsUpdate = true;
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.customProgramCacheKey = () => 'veu-terrain';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uLake = { value: new THREE.Vector2(LAKE.x, LAKE.z) };
    shader.uniforms.uRadius = { value: LAKE.radius };
    shader.uniforms.uWater = { value: WATER_Y };
    shader.uniforms.uFoam = { value: new THREE.Color('#f3ecdc') };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorld;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorld;\nuniform float uTime;\nuniform vec2 uLake;\nuniform float uRadius;\nuniform float uWater;\nuniform vec3 uFoam;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float distL = length(vTerrainWorld.xz - uLake);
        float band = smoothstep(0.9, 0.0, abs(vTerrainWorld.y - uWater));
        band *= smoothstep(uRadius + 7.0, uRadius - 1.0, distL);
        float rip = sin(distL * 1.55 - uTime * 1.25);
        float foam = band * smoothstep(0.25, 0.9, rip);
        diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, foam * 0.7);`,
      );
  };

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = false;
  scene.add(mesh);
  return mesh;
}
