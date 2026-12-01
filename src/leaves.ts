import * as THREE from 'three';
import { wind } from './atmos';
import { WATER_Y, heightAt } from './height';

export function createLeaves(scene: THREE.Scene, count = 640): { setQuality: (high: boolean) => void } {
  const geo = new THREE.PlaneGeometry(1, 0.62);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: wind.uTime,
      uGust: wind.uGust,
      uWindDir: wind.uWindDir,
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying float vSeed;
      varying float vFade;
      uniform float uTime;
      uniform float uGust;
      uniform vec2 uWindDir;
      void main() {
        vSeed = aSeed;
        vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float fall = fract(aSeed * 3.7 + uTime * (0.035 + aSeed * 0.02));
        vFade = smoothstep(0.0, 0.07, fall) * smoothstep(1.0, 0.86, fall);
        float roll = sin(dot(base.xz, vec2(0.03, 0.014)) - uTime * 0.45);
        vec2 drift = uWindDir * (uTime * 0.42 * uGust + fall * 6.0) * (0.55 + 0.45 * roll);
        vec3 p = vec3(
          base.x + drift.x + sin(uTime * 1.3 + aSeed * 12.0) * 0.85,
          base.y + mix(4.8, 0.25, fall),
          base.z + drift.y + cos(uTime * 1.05 + aSeed * 9.0) * 0.7
        );
        float ang = uTime * (1.2 + aSeed * 2.2) + roll;
        vec2 local = vec2(
          position.x * cos(ang) - position.y * sin(ang),
          position.x * sin(ang) + position.y * cos(ang)
        );
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += local * 0.16;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vSeed;
      varying float vFade;
      void main() {
        vec3 rust = vec3(0.62, 0.18, 0.08);
        vec3 gold = vec3(0.85, 0.48, 0.12);
        vec3 wine = vec3(0.45, 0.08, 0.08);
        float k = fract(vSeed * 7.13);
        vec3 col = mix(rust, gold, smoothstep(0.3, 0.7, k));
        col = mix(col, wine, smoothstep(0.72, 1.0, k));
        gl_FragColor = vec4(col, vFade);
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const dummy = new THREE.Object3D();
  let n = 0;
  let guard = 0;
  while (n < count && guard < count * 6) {
    guard++;
    const x = (Math.random() - 0.5) * 180;
    const z = (Math.random() - 0.5) * 180;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.3) continue;
    dummy.position.set(x, h, z);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    n++;
  }
  mesh.count = Math.max(n, 1);
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  const cap = mesh.count;
  return {
    setQuality(high: boolean) {
      mesh.count = high ? cap : Math.max(1, Math.floor(cap * 0.4));
    },
  };
}
