import * as THREE from 'three';

export const WORLD = 210;

export const state = {
  time: 0,
  dayT: 0.71,
  locked: false,
  gust: 0.7,
  night: 0,
  golden: 1,
  sunDir: new THREE.Vector3(0.55, 0.28, 0.45),
  moonDir: new THREE.Vector3(-0.4, 0.35, -0.5),
  fogColor: new THREE.Color('#f0c39a'),
  fogDensity: 0.012,
  sunColor: new THREE.Color('#ffc48a'),
  ambient: new THREE.Color('#f3d7c0'),
  windDir: new THREE.Vector2(0.82, 0.57).normalize(),
};

const WARM = new THREE.Color('#ffb36a');
const NOON = new THREE.Color('#fff0d2');
const MOON_C = new THREE.Color('#c9d6ff');
const HAZE = new THREE.Color('#f6d2ae');
const NIGHT_FOG = new THREE.Color('#1a2744');
const GOLD_FOG = new THREE.Color('#ffb078');

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function tickTime(dt: number): void {
  state.time += dt;
  if (!state.locked) state.dayT = (state.dayT + dt / 540) % 1;
  const elev = Math.sin((state.dayT - 0.25) * Math.PI * 2);
  const y = Math.max(elev, -0.2);
  const horiz = Math.cos(Math.asin(Math.max(-1, Math.min(1, y))));
  const az = -0.85;
  state.sunDir.set(Math.sin(az) * horiz, y, Math.cos(az) * horiz).normalize();
  state.moonDir.set(-state.sunDir.x, Math.max(-elev, 0.05), -state.sunDir.z).normalize();
  state.night = 1 - smoothstep(-0.08, 0.22, elev);
  state.golden = smoothstep(-0.05, 0.12, elev) * (1 - smoothstep(0.35, 0.72, elev));
  state.gust = 0.48 + 0.32 * Math.sin(state.time * 0.31) + 0.2 * Math.sin(state.time * 0.17 + 1.3);
  state.sunColor.copy(WARM).lerp(NOON, smoothstep(0.15, 0.6, elev));
  if (elev < 0) state.sunColor.copy(MOON_C);
  state.fogColor.copy(HAZE).lerp(NIGHT_FOG, state.night);
  if (state.golden > 0.2) state.fogColor.lerp(GOLD_FOG, state.golden * 0.55);
  state.fogDensity = 0.0045 + state.golden * 0.002 + state.night * 0.003;
  state.ambient.set('#ffe0c4').lerp(new THREE.Color('#1c2a4a'), state.night);
}

export function heightAt(x: number, z: number): number {
  const n = fbm(x * 0.011 + 2.2, z * 0.011) ;
  const n2 = fbm(x * 0.028 + 9.0, z * 0.026);
  let h = (n - 0.42) * 7.2 + (n2 - 0.45) * 1.6 + 1.35;
  h = Math.max(h, 0.45);
  const sd = Math.hypot(x - 28, z + 16);
  h += Math.exp(-sd * sd * 0.008) * 1.35;
  const d = Math.hypot(x, z);
  const shore = 16.6;
  const rim = shore + 3.2;
  if (d < rim) {
    const k = Math.min(1, Math.max(0, (rim - d) / (rim - shore)));
    const s = k * k * (3 - 2 * k);
    let pond = WATER_Y;
    if (d < shore) {
      const t = 1 - d / shore;
      pond = WATER_Y + (-1.55 - WATER_Y) * Math.pow(t, 0.72);
    }
    h = h * (1 - s) + pond * s;
  }
  return h;
}

function hash(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise(x: number, z: number): number {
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
  let a = 0.55;
  let f = 1;
  for (let i = 0; i < 4; i++) {
    v += a * noise(x * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return v;
}

export const WATER_Y = 0.02;
