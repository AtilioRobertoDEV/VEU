import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clock, wind } from './atmos';
import { trunks } from './foliage';
import { LAKE, SPIRIT, WATER_Y, heightAt } from './height';

export type Ambience = {
  head: THREE.Vector3;
  fire: number;
  update: (dt: number, rift: THREE.Vector3, riftAmt: number, player: THREE.Vector3) => void;
  setQuality: (high: boolean) => void;
};

export function createAmbience(scene: THREE.Scene): Ambience {
  const pollen = makePoints(220, '#ffd27a', 1.15, 0);
  const flies = makePoints(220, '#d8ff9a', 3.4, 1);
  scene.add(pollen.mesh, flies.mesh);
  scatterPollen(pollen);
  scatterFlies(flies);

  const ribbon = createRibbon();
  scene.add(ribbon.mesh);
  const eyeMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color('#2a1204'),
    emissive: new THREE.Color('#fff1c4'),
    emissiveIntensity: 4,
  });
  const eyeGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  scene.add(eyeL, eyeR);

  const fireLight = new THREE.PointLight('#ff7424', 8, 16, 2);
  scene.add(fireLight);

  const footprints = createFootprints();
  scene.add(footprints);

  const spiritLight = new THREE.PointLight('#b6ff78', 3.5, 14, 2);
  spiritLight.position.set(SPIRIT.x, heightAt(SPIRIT.x, SPIRIT.z) + 2.4, SPIRIT.z);
  scene.add(spiritLight);

  const sparks = makePoints(28, '#ffe1a4', 2.8, 2);
  scene.add(sparks.mesh);

  const head = new THREE.Vector3();
  let pathT = 0.15;

  return {
    head,
    get fire() {
      return 0.45 + clock.night * 1.5;
    },
    setQuality(high: boolean) {
      pollen.mesh.geometry.setDrawRange(0, high ? pollen.count : Math.floor(pollen.count * 0.45));
      flies.mesh.geometry.setDrawRange(0, high ? flies.count : Math.floor(flies.count * 0.5));
    },
    update(dt, rift, riftAmt, player) {
      pathT = (pathT + dt * 0.045) % 1;
      const strength = 0.4 + clock.night * 1.45;
      samplePath(pathT, head);
      ribbon.update(pathT, strength);
      eyeSide.set(Math.cos(pathT * Math.PI * 2), 0, Math.sin(pathT * Math.PI * 2)).cross(up);
      if (eyeSide.lengthSq() < 1e-4) eyeSide.set(1, 0, 0);
      eyeSide.normalize().multiplyScalar(0.16);
      const side = eyeSide;
      eyeL.position.copy(head).add(side);
      eyeR.position.copy(head).sub(side);
      eyeL.position.y += 0.05;
      eyeR.position.y += 0.05;
      fireLight.position.copy(head);
      fireLight.intensity = 2.5 + strength * 4.5;
      eyeMat.emissiveIntensity = 2.4 + strength * 1.4;

      const fp = footprints.material as THREE.MeshLambertMaterial;
      fp.emissiveIntensity = 0.35 + clock.night * 2.6;
      spiritLight.intensity = 2.2 + clock.night * 7;

      pollen.mat.uniforms.uNight.value = clock.night;
      flies.mat.uniforms.uNight.value = clock.night;
      (flies.mat.uniforms.uFollow.value as THREE.Vector3).copy(player);
      sparks.mat.uniforms.uNight.value = 0;
      updateSparks(sparks, rift, riftAmt);
    },
  };
}

function samplePath(t: number, out: THREE.Vector3): void {
  const ang = t * Math.PI * 2;
  const r = LAKE.radius + 1.6 + Math.sin(ang * 3) * 1.5;
  out.set(
    LAKE.x + Math.cos(ang) * r,
    WATER_Y + 1.15 + Math.sin(ang * 4 + wind.uTime.value * 1.5) * 0.42,
    LAKE.z + Math.sin(ang) * r * 0.9,
  );
}

function createRibbon(): { mesh: THREE.Mesh; update: (headT: number, strength: number) => void } {
  const SEG = 40;
  const positions = new Float32Array(SEG * 2 * 3);
  const along = new Float32Array(SEG * 2);
  const sideA = new Float32Array(SEG * 2);
  const indices: number[] = [];
  for (let i = 0; i < SEG - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(sideA, 1));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uStrength: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aAlong;
      attribute float aSide;
      varying float vAlong;
      varying float vSide;
      void main() {
        vAlong = aAlong;
        vSide = aSide;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlong;
      varying float vSide;
      uniform float uStrength;
      void main() {
        float fade = pow(1.0 - vAlong, 1.45);
        float core = exp(-abs(vSide) * 2.4);
        vec3 hot = vec3(2.4, 1.15, 0.35);
        vec3 mid = vec3(1.5, 0.28, 0.02);
        vec3 col = mix(mid, hot, core) * fade * uStrength;
        gl_FragColor = vec4(col, fade);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const tmp = new THREE.Vector3();
  const next = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  return {
    mesh,
    update(headT, strength) {
      mat.uniforms.uStrength.value = strength;
      for (let i = 0; i < SEG; i++) {
        const t = headT - i * 0.0075;
        samplePath(t, tmp);
        samplePath(t + 0.01, next);
        dir.subVectors(next, tmp);
        side.crossVectors(dir, up);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize();
        const width = 0.62 * (1 - i / SEG);
        left.copy(tmp).addScaledVector(side, width);
        right.copy(tmp).addScaledVector(side, -width);
        positions.set([left.x, left.y, left.z], i * 6);
        positions.set([right.x, right.y, right.z], i * 6 + 3);
        along[i * 2] = i / (SEG - 1);
        along[i * 2 + 1] = i / (SEG - 1);
        sideA[i * 2] = -1;
        sideA[i * 2 + 1] = 1;
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeBoundingSphere();
    },
  };
}

function createFootprints(): THREE.InstancedMesh {
  const pad = new THREE.SphereGeometry(0.1, 6, 4);
  pad.scale(0.7, 0.32, 1.15);
  const toe = new THREE.SphereGeometry(0.042, 5, 3);
  toe.scale(0.8, 0.4, 1.2);
  toe.translate(0, 0.01, 0.15);
  const geo = mergeGeometries([pad, toe], false);
  if (!geo) throw new Error('Pegada inválida');
  const mat = new THREE.MeshLambertMaterial({
    color: new THREE.Color('#10240f'),
    emissive: new THREE.Color('#c6ff78'),
    emissiveIntensity: 1,
  });
  const count = 16;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const rad = 3.15 + (i % 2) * 0.35;
    const x = SPIRIT.x + Math.cos(ang) * rad;
    const z = SPIRIT.z + Math.sin(ang) * rad;
    dummy.position.set(x, heightAt(x, z) + 0.04, z);
    dummy.rotation.set(0, Math.PI - ang, 0);
    dummy.scale.setScalar(1.15);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

type Points = {
  mesh: THREE.Points;
  mat: THREE.ShaderMaterial;
  count: number;
  base: Float32Array;
};

function makePoints(count: number, color: string, size: number, mode: number): Points {
  const base = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const col = new THREE.Color(color);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: wind.uTime,
      uSize: { value: size },
      uColor: { value: new THREE.Vector3(col.r, col.g, col.b) },
      uNight: { value: 0 },
      uMode: { value: mode },
      uPixel: { value: 900 },
      uFollow: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uSize;
      uniform float uNight;
      uniform float uMode;
      uniform float uPixel;
      uniform vec3 uFollow;
      varying float vSeed;
      varying float vAlpha;
      void main() {
        vSeed = aSeed;
        vec3 p = position;
        if (uMode < 0.5) {
          p.x += sin(uTime * 0.25 + aSeed * 12.0) * 0.45;
          p.z += cos(uTime * 0.2 + aSeed * 8.0) * 0.45;
          p.y += fract(uTime * 0.04 + aSeed) * 1.6;
          vAlpha = (1.0 - uNight) * (0.35 + 0.65 * aSeed);
        } else if (uMode < 1.5) {
          p.x += sin(uTime * 0.6 + aSeed * 20.0) * 0.25;
          p.y += sin(uTime * 1.3 + aSeed * 14.0) * 0.18;
          float blink = 0.35 + 0.65 * smoothstep(0.15, 0.9, sin(uTime * 2.4 + aSeed * 30.0) * 0.5 + 0.5);
          vAlpha = blink * smoothstep(0.15, 0.7, uNight);
          if (aSeed > 0.62) {
            vec3 orbit = uFollow + vec3(sin(uTime * 0.7 + aSeed * 8.0) * 1.35, 0.75 + sin(aSeed * 4.0), cos(uTime * 0.55 + aSeed * 6.0) * 1.35);
            p = mix(p, orbit, 0.78);
          }
        } else {
          vAlpha = 1.0;
        }
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * vAlpha * uPixel / max(-mv.z, 0.2);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      uniform float uMode;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d) * vAlpha;
        if (a < 0.02) discard;
        float core = smoothstep(0.25, 0.0, d);
        vec3 col = uColor * (uMode > 1.5 ? 3.2 : (uMode > 0.5 ? 3.4 : 1.6));
        col += vec3(1.0) * core * (uMode > 0.5 ? 1.4 : 0.2);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return { mesh, mat, count, base };
}

function scatterPollen(points: Points): void {
  for (let i = 0; i < points.count; i++) {
    const x = (Math.random() - 0.5) * 180;
    const z = (Math.random() - 0.5) * 180;
    const y = heightAt(x, z) + 0.4 + Math.random() * 2.4;
    points.base[i * 3] = x;
    points.base[i * 3 + 1] = y;
    points.base[i * 3 + 2] = z;
  }
  points.mesh.geometry.attributes.position.needsUpdate = true;
}

function scatterFlies(points: Points): void {
  const spots = trunks.length ? trunks : [{ x: SPIRIT.x, z: SPIRIT.z, r: 1 }];
  for (let i = 0; i < points.count; i++) {
    const home = i < 40 ? { x: SPIRIT.x, z: SPIRIT.z } : spots[i % spots.length];
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 3.2;
    const x = home.x + Math.cos(a) * r;
    const z = home.z + Math.sin(a) * r;
    points.base[i * 3] = x;
    points.base[i * 3 + 1] = heightAt(x, z) + 0.5 + Math.random() * 2.2;
    points.base[i * 3 + 2] = z;
  }
  points.mesh.geometry.attributes.position.needsUpdate = true;
}

function updateSparks(points: Points, rift: THREE.Vector3, amt: number): void {
  const pos = points.base;
  for (let i = 0; i < points.count; i++) {
    const a = (i / points.count) * Math.PI * 2 + wind.uTime.value * 0.6;
    const rad = 0.4 + (i % 5) * 0.18;
    pos[i * 3] = rift.x + Math.cos(a) * rad * 0.45;
    pos[i * 3 + 1] = rift.y + Math.sin(a * 2.0 + i) * 1.3 * amt;
    pos[i * 3 + 2] = rift.z + Math.sin(a) * rad;
  }
  points.mesh.geometry.attributes.position.needsUpdate = true;
  points.mat.uniforms.uSize.value = 1.4 * amt;
  points.mesh.visible = amt > 0.05;
}

const up = new THREE.Vector3(0, 1, 0);
const eyeSide = new THREE.Vector3();
