import * as THREE from 'three';
import { SUN_YAW } from './height';
import { clamp, lerp, smoothstep, wrap01 } from './math';

export const DAY_LENGTH = 480;

export const wind = {
  uTime: { value: 0 },
  uGust: { value: 1 },
  uWindDir: { value: new THREE.Vector2(0.86, 0.42).normalize() },
};

export const grade = {
  sat: { value: 1 },
  contrast: { value: 1 },
  tint: { value: new THREE.Vector3(1, 1, 1) },
  lift: { value: new THREE.Vector3(0, 0, 0) },
  floor: { value: 0.08 },
};

const palette = {
  zenithDay: new THREE.Color('#8ebede'),
  zenithGold: new THREE.Color('#6e86b4'),
  zenithNight: new THREE.Color('#070914'),
  horizonDay: new THREE.Color('#f3c7a4'),
  horizonGold: new THREE.Color('#ff9440'),
  horizonNight: new THREE.Color('#1a2744'),
  nadir: new THREE.Color('#1a120c'),
  sunWhite: new THREE.Color('#fff4dd'),
  sunGold: new THREE.Color('#ffb15e'),
  moon: new THREE.Color('#c9d6ff'),
  hemiDay: new THREE.Color('#f0d2b4'),
  hemiGold: new THREE.Color('#f0a878'),
  hemiNight: new THREE.Color('#243456'),
  groundDay: new THREE.Color('#8a5a32'),
  groundGold: new THREE.Color('#7a3e28'),
  groundNight: new THREE.Color('#12100e'),
};

export const sky = {
  zenith: new THREE.Color(),
  horizon: new THREE.Color(),
  nadir: palette.nadir,
  sunColor: new THREE.Color(),
  night: 0,
  golden: 0,
  sunGlow: 1,
  sunDir: new THREE.Vector3(),
  moonDir: new THREE.Vector3(),
};

export const clock = {
  time: 0,
  dayT: 0.705,
  locked: false,
  elev: 0.3,
  night: 0,
  golden: 0,
  fogDensity: 0.018,
  fogColor: new THREE.Color(),
};

const tmp = new THREE.Color();
const tmp2 = new THREE.Color();

export function advanceTime(dt: number): void {
  clock.time += dt;
  if (!clock.locked) clock.dayT = wrap01(clock.dayT + dt / DAY_LENGTH);
  const elev = Math.sin((clock.dayT - 0.25) * Math.PI * 2);
  clock.elev = elev;
  const horiz = Math.cos(Math.asin(clamp(elev, -1, 1)));
  sky.sunDir.set(Math.sin(SUN_YAW) * horiz, elev, Math.cos(SUN_YAW) * horiz).normalize();
  const moonUp = Math.max(-elev, 0);
  const moonHoriz = Math.cos(Math.asin(clamp(moonUp, -1, 1)));
  sky.moonDir.set(Math.sin(SUN_YAW) * moonHoriz, moonUp, Math.cos(SUN_YAW) * moonHoriz).normalize();

  const day = smoothstep(-0.02, 0.28, elev);
  const golden = smoothstep(-0.02, 0.16, elev) * (1 - smoothstep(0.42, 0.78, elev));
  const night = 1 - smoothstep(-0.08, 0.22, elev);
  clock.night = night;
  clock.golden = golden;
  sky.night = night;
  sky.golden = golden;
  sky.sunGlow = smoothstep(-0.08, 0.06, elev);

  mix3(sky.zenith, palette.zenithNight, palette.zenithGold, palette.zenithDay, night, golden, day);
  mix3(sky.horizon, palette.horizonNight, palette.horizonGold, palette.horizonDay, night, golden, day);
  sky.sunColor.copy(palette.sunGold).lerp(palette.sunWhite, smoothstep(0.08, 0.55, elev));

  clock.fogColor.copy(sky.horizon);
  clock.fogDensity = lerp(0.02, lerp(0.015, 0.011, day), 1 - night * 0.45);
  if (golden > 0.2) clock.fogDensity = lerp(clock.fogDensity, 0.011, golden);

  grade.sat.value = lerp(lerp(1.04, 1.08, golden), 0.86, night);
  grade.contrast.value = lerp(lerp(1.05, 1.1, golden), 1.16, night);
  const tintDay = [1.05, 0.97, 0.88];
  const tintGold = [1.08, 0.94, 0.78];
  const tintNight = [0.74, 0.86, 1.16];
  grade.tint.value.set(
    lerp(lerp(tintDay[0], tintGold[0], golden), tintNight[0], night),
    lerp(lerp(tintDay[1], tintGold[1], golden), tintNight[1], night),
    lerp(lerp(tintDay[2], tintGold[2], golden), tintNight[2], night),
  );
  const liftDay = [0.004, 0.006, 0.008];
  const liftGold = [0.028, 0.01, -0.008];
  const liftNight = [0.012, 0.018, 0.04];
  grade.lift.value.set(
    lerp(lerp(liftDay[0], liftGold[0], golden), liftNight[0], night),
    lerp(lerp(liftDay[1], liftGold[1], golden), liftNight[1], night),
    lerp(lerp(liftDay[2], liftGold[2], golden), liftNight[2], night),
  );
  grade.floor.value = lerp(0.22, 0.14, night);

  const gust = 0.62 + 0.28 * Math.sin(clock.time * 0.21) + 0.1 * Math.sin(clock.time * 0.53);
  wind.uTime.value = clock.time;
  wind.uGust.value = gust;
}

export function applyLights(
  hemi: THREE.HemisphereLight,
  sun: THREE.DirectionalLight,
  moon: THREE.DirectionalLight,
  fog: THREE.FogExp2,
): void {
  const elev = clock.elev;
  const day = smoothstep(-0.05, 0.35, elev);
  mix3(tmp, palette.hemiNight, palette.hemiGold, palette.hemiDay, clock.night, clock.golden, day);
  mix3(tmp2, palette.groundNight, palette.groundGold, palette.groundDay, clock.night, clock.golden, day);
  hemi.color.copy(tmp);
  hemi.groundColor.copy(tmp2);
  hemi.intensity = lerp(1.25, 1.55, day);

  sun.color.copy(sky.sunColor);
  sun.intensity = 4.4 * sky.sunGlow;
  sun.position.copy(sky.sunDir).multiplyScalar(48);

  moon.color.copy(palette.moon);
  moon.intensity = 2.1 * smoothstep(0.02, 0.2, -elev);
  moon.position.copy(sky.moonDir).multiplyScalar(48);

  fog.color.copy(clock.fogColor);
  fog.density = clock.fogDensity;
}

function mix3(
  out: THREE.Color,
  nightC: THREE.Color,
  goldC: THREE.Color,
  dayC: THREE.Color,
  night: number,
  golden: number,
  day: number,
): void {
  const w = night + golden + day || 1;
  out.setRGB(
    (nightC.r * night + goldC.r * golden + dayC.r * day) / w,
    (nightC.g * night + goldC.g * golden + dayC.g * day) / w,
    (nightC.b * night + goldC.b * golden + dayC.b * day) / w,
  );
}

export function timeName(dayT: number): string {
  const marks: [number, string][] = [
    [0.0, 'noite'],
    [0.16, 'madrugada'],
    [0.23, 'amanhecer'],
    [0.32, 'manhã'],
    [0.44, 'meio-dia'],
    [0.58, 'tarde'],
    [0.66, 'hora dourada'],
    [0.76, 'entardecer'],
    [0.84, 'anoitecer'],
    [0.92, 'noite'],
  ];
  let name = 'noite';
  for (const [t, label] of marks) {
    if (dayT >= t) name = label;
  }
  return name;
}

export const TIME_PRESETS = [0.705, 0.785, 0.02, 0.27, 0.48];
