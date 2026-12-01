import * as THREE from 'three';
import { sky, wind } from './atmos';

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uNadir;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunColor;
  uniform float uNight;
  uniform float uSunGlow;
  uniform float uTime;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.02 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    float up = smoothstep(-0.08, 0.72, h);
    vec3 col = mix(uHorizon, uZenith, pow(up, 0.9));
    col = mix(uNadir, col, smoothstep(-0.55, 0.08, h));

    float sun = max(dot(dir, normalize(uSunDir)), 0.0);
    vec3 sunCol = uSunColor;
    col += sunCol * pow(sun, 12.0) * 0.16 * uSunGlow;
    col += sunCol * pow(sun, 90.0) * 0.55 * uSunGlow;
    col += sunCol * pow(sun, 280.0) * 1.8 * uSunGlow;
    float disc = smoothstep(0.9992, 0.99962, sun);
    col = mix(col, sunCol * 3.6, disc * uSunGlow);

    float moon = max(dot(dir, normalize(uMoonDir)), 0.0);
    vec3 moonRight = normalize(cross(normalize(uMoonDir), vec3(0.0, 1.0, 0.2)));
    float shadow = smoothstep(0.9986, 0.9994, max(dot(dir, normalize(uMoonDir + moonRight * 0.018)), 0.0));
    float mdisc = smoothstep(0.9992, 0.99955, moon);
    float crescent = mdisc * (1.0 - shadow * 0.92);
    float moonAmt = smoothstep(0.15, 0.55, uNight);
    col += vec3(0.75, 0.84, 1.15) * crescent * 3.2 * moonAmt;
    col += vec3(0.45, 0.55, 0.9) * pow(moon, 36.0) * 0.35 * moonAmt;

    vec3 sd = dir * 210.0;
    float stars = step(0.972, hash(floor(sd.xy + sd.z))) * smoothstep(0.05, 0.32, h);
    stars *= 0.65 + 0.35 * sin(uTime * 1.7 + hash(floor(sd.yz)) * 30.0);
    col += vec3(0.85, 0.9, 1.05) * stars * 1.7 * moonAmt;

    float band = exp(-pow(dir.y * 1.7 + dir.x * 0.55, 2.0));
    col += vec3(0.35, 0.42, 0.62) * fbm(dir.xz * 4.0 + dir.y) * band * moonAmt * 0.22;

    if (dir.y > 0.0) {
      vec2 uv = dir.xz / (dir.y * 0.85 + 0.38);
      vec2 drift = vec2(uTime * 0.0042, uTime * 0.0014);
      float base = fbm(uv * 0.48 + drift);
      float detail = fbm(uv * 1.05 + drift * 1.6);
      float puff = smoothstep(0.36, 0.64, base);
      puff *= 0.62 + 0.38 * smoothstep(0.38, 0.78, detail);
      puff *= smoothstep(0.02, 0.3, dir.y);
      vec2 sunFlat = normalize(uSunDir.xz + vec2(0.001));
      float litN = fbm(uv * 0.48 + drift + sunFlat * 0.42);
      float scatter = smoothstep(0.42, 0.82, litN);
      float silver = smoothstep(0.4, 0.52, base) * (1.0 - smoothstep(0.64, 0.84, base));
      vec3 belly = mix(vec3(0.78, 0.46, 0.32), vec3(0.08, 0.1, 0.18), uNight);
      vec3 crown = mix(vec3(1.0, 0.86, 0.7), vec3(0.62, 0.7, 0.86), uNight);
      vec3 cloudCol = mix(belly, crown, scatter);
      cloudCol += vec3(1.0, 0.62, 0.28) * silver * (1.0 - uNight) * 0.55;
      col = mix(col, cloudCol, puff * 0.92);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createSky(scene: THREE.Scene): THREE.Mesh {
  const geom = new THREE.SphereGeometry(480, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: sky.zenith },
      uHorizon: { value: sky.horizon },
      uNadir: { value: sky.nadir },
      uSunDir: { value: sky.sunDir },
      uMoonDir: { value: sky.moonDir },
      uSunColor: { value: sky.sunColor },
      uNight: { value: 0 },
      uSunGlow: { value: 1 },
      uTime: wind.uTime,
    },
    vertexShader,
    fragmentShader,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
  return mesh;
}

export function updateSky(mesh: THREE.Mesh, camera: THREE.Camera): void {
  mesh.position.copy(camera.position);
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.uniforms.uNight.value = sky.night;
  mat.uniforms.uSunGlow.value = sky.sunGlow;
}
