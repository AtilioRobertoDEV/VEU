import * as THREE from 'three';
import { lerp, smoothstep } from './math';

export const WORLD = 230;
export const RES = 192;
export const WATER_Y = 0.22;

export const LAKE = { x: 0, z: 8, radius: 23 };
export const SPIRIT = { x: -34, z: 28 };
export const SPAWN = { x: 42, z: -30 };

export const SPAWN_YAW = Math.atan2(LAKE.x - SPAWN.x, LAKE.z - SPAWN.z);
/** Fixed stage-sun, just left of the opening view. */
export const SUN_YAW = SPAWN_YAW - 0.22;

const HALF = WORLD * 0.5;
export const PLAY_RADIUS = HALF - 10;

function hash(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < 4; i++) {
    v += a * valueNoise(x * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return v;
}

function sculpt(x: number, z: number): number {
  let h = (fbm(x * 0.012 + 1.7, z * 0.012) - 0.32) * 18;
  h += (fbm(x * 0.031 + 12.0, z * 0.028 - 4.0) - 0.4) * 5;
  h += (valueNoise(x * 0.07 + 3.0, z * 0.07) - 0.5) * 1.15;
  h += 3.4;

  const d = Math.hypot(x - LAKE.x, z - LAKE.z);
  const bowl = smoothstep(LAKE.radius + 9, LAKE.radius - 3, d);
  const floor = -3.05;
  h = lerp(h, Math.min(h - 0.4, floor), bowl);

  const sd = Math.hypot(x - SPIRIT.x, z - SPIRIT.z);
  h += Math.exp(-sd * sd * 0.011) * 4.4;

  const rd = Math.hypot(x - SPAWN.x, z - SPAWN.z);
  h += Math.exp(-rd * rd * 0.0045) * 6.2;

  const edge = Math.min(
    smoothstep(HALF, HALF - 24, Math.abs(x)),
    smoothstep(HALF, HALF - 24, Math.abs(z)),
  );
  h += (1 - edge) * 12;
  return h;
}

const spawnLevel = sculpt(SPAWN.x, SPAWN.z);

function sample(x: number, z: number): number {
  const h = sculpt(x, z);
  const rd = Math.hypot(x - SPAWN.x, z - SPAWN.z);
  const pad = smoothstep(4.2, 0.8, rd);
  return lerp(h, spawnLevel + 0.04, pad);
}

export const heights = new Float32Array(RES * RES);
const rgba = new Float32Array(RES * RES * 4);

for (let iz = 0; iz < RES; iz++) {
  for (let ix = 0; ix < RES; ix++) {
    const x = -HALF + (ix / (RES - 1)) * WORLD;
    const z = -HALF + (iz / (RES - 1)) * WORLD;
    const h = sample(x, z);
    const i = iz * RES + ix;
    heights[i] = h;
    rgba[i * 4] = h;
  }
}

export const heightTexture = new THREE.DataTexture(rgba, RES, RES, THREE.RGBAFormat, THREE.FloatType);
heightTexture.wrapS = THREE.ClampToEdgeWrapping;
heightTexture.wrapT = THREE.ClampToEdgeWrapping;
heightTexture.minFilter = THREE.LinearFilter;
heightTexture.magFilter = THREE.LinearFilter;
heightTexture.generateMipmaps = false;
heightTexture.flipY = false;
heightTexture.colorSpace = THREE.NoColorSpace;
heightTexture.needsUpdate = true;

export function heightAt(x: number, z: number): number {
  const fx = ((x + HALF) / WORLD) * (RES - 1);
  const fz = ((z + HALF) / WORLD) * (RES - 1);
  const ix = clampIndex(fx);
  const iz = clampIndex(fz);
  const x0 = Math.floor(ix);
  const z0 = Math.floor(iz);
  const x1 = Math.min(x0 + 1, RES - 1);
  const z1 = Math.min(z0 + 1, RES - 1);
  const tx = ix - x0;
  const tz = iz - z0;
  const h00 = heights[z0 * RES + x0];
  const h10 = heights[z0 * RES + x1];
  const h01 = heights[z1 * RES + x0];
  const h11 = heights[z1 * RES + x1];
  return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
}

function clampIndex(v: number): number {
  return Math.max(0, Math.min(RES - 1.0001, v));
}

export function slopeAt(x: number, z: number): number {
  const e = 0.75;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(hx, hz) / (e * 2);
}

export function worldToGrid(ix: number, iz: number): { x: number; z: number } {
  return {
    x: -HALF + (ix / (RES - 1)) * WORLD,
    z: -HALF + (iz / (RES - 1)) * WORLD,
  };
}
