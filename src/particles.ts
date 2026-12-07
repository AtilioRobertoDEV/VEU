import * as THREE from 'three';
import { heightAt, state } from './state';

export function createParticles(scene: THREE.Scene): {
  leaves: THREE.InstancedMesh;
  motes: THREE.Points;
  flies: THREE.Points;
  update: (player: THREE.Vector3, dt?: number) => void;
  setCount: (high: boolean) => void;
  rustle: (x: number, y: number, z: number) => void;
} {
  const leafGeo = new THREE.PlaneGeometry(0.28, 0.16);
  const seeds = new Float32Array(900);
  for (let i = 0; i < 900; i++) seeds[i] = Math.random();
  leafGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGust: { value: 1 },
      uWind: { value: state.windDir },
    },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying float vSeed;
      varying float vFade;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uGust;
      uniform vec2 uWind;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float fall = fract(aSeed * 4.1 + uTime * (0.03 + aSeed * 0.018) * (0.6 + uGust));
        vFade = smoothstep(0.0, 0.08, fall) * smoothstep(1.0, 0.88, fall);
        float roll = sin(dot(base.xz, uWind) * 0.05 - uTime * 0.4);
        vec2 drift = uWind * uTime * 0.55 * uGust;
        vec3 p = vec3(
          base.x + drift.x + sin(uTime * 1.1 + aSeed * 10.0) * (0.6 + roll),
          base.y + mix(5.2, 0.2, fall),
          base.z + drift.y + cos(uTime * 0.9 + aSeed * 8.0) * 0.55
        );
        float ang = uTime * (1.4 + aSeed) + roll;
        vec2 local = vec2(position.x * cos(ang) - position.y * sin(ang), position.x * sin(ang) + position.y * cos(ang));
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += local * 0.18;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vSeed;
      varying float vFade;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float leaf = smoothstep(0.95, 0.45, length(p * vec2(1.15, 1.8)));
        if (leaf < 0.2) discard;
        vec3 a = vec3(0.85, 0.32, 0.08);
        vec3 b = vec3(0.95, 0.62, 0.16);
        vec3 c = vec3(0.62, 0.14, 0.08);
        float k = fract(vSeed * 5.7);
        vec3 col = mix(a, b, smoothstep(0.2, 0.7, k));
        col = mix(col, c, step(0.82, k));
        gl_FragColor = vec4(col, leaf * vFade);
      }
    `,
  });
  const leaves = new THREE.InstancedMesh(leafGeo, mat, 900);
  leaves.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let n = 0;
  while (n < 900) {
    const near = n < 640;
    const ang = Math.random() * Math.PI * 2;
    const rad = near ? 6 + Math.random() * 42 : Math.random() * 90;
    const x = Math.cos(ang) * rad + (near ? 8 : 0);
    const z = Math.sin(ang) * rad - (near ? 6 : 0);
    dummy.position.set(x, heightAt(x, z), z);
    dummy.updateMatrix();
    leaves.setMatrixAt(n, dummy.matrix);
    n++;
  }
  leaves.instanceMatrix.needsUpdate = true;
  scene.add(leaves);

  const moteGeo = new THREE.BufferGeometry();
  const mp: number[] = [];
  for (let i = 0; i < 350; i++) {
    const x = (Math.random() - 0.5) * 80;
    const z = (Math.random() - 0.5) * 80;
    mp.push(x, heightAt(x, z) + Math.random() * 3, z);
  }
  moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    color: 0xffe6c2,
    size: 0.06,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  scene.add(motes);

  const flyGeo = new THREE.BufferGeometry();
  const fp: number[] = [];
  for (let i = 0; i < 180; i++) {
    const x = (Math.random() - 0.5) * 70;
    const z = (Math.random() - 0.5) * 70;
    fp.push(x, heightAt(x, z) + 0.4 + Math.random() * 1.8, z);
  }
  flyGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  const flyMap = (() => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(16, 16, 1, 16, 16, 15);
    grd.addColorStop(0, 'rgba(255,255,220,1)');
    grd.addColorStop(0.45, 'rgba(210,255,140,0.8)');
    grd.addColorStop(1, 'rgba(180,255,80,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const flies = new THREE.Points(flyGeo, new THREE.PointsMaterial({
    map: flyMap,
    color: 0xe8ffb0,
    size: 0.22,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  }));
  scene.add(flies);

  const rustCount = 48;
  const rustGeo = new THREE.PlaneGeometry(0.12, 0.07);
  const rustLife = new Float32Array(rustCount);
  rustGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(rustLife, 1));
  const rustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aLife;
      varying float vLife;
      varying float vSeed;
      void main() {
        vLife = aLife;
        vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vSeed = base.x;
        float ang = aLife * 4.0;
        vec2 local = vec2(position.x * cos(ang) - position.y * sin(ang), position.x * sin(ang) + position.y * cos(ang));
        vec4 mv = viewMatrix * vec4(base, 1.0);
        mv.xy += local;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vLife;
      varying float vSeed;
      void main() {
        if (vLife < 0.04) discard;
        vec3 col = mix(vec3(0.55, 0.72, 0.28), vec3(0.85, 0.55, 0.16), fract(vSeed * 3.1));
        gl_FragColor = vec4(col, vLife);
      }
    `,
  });
  const rust = new THREE.InstancedMesh(rustGeo, rustMat, rustCount);
  rust.frustumCulled = false;
  rust.count = rustCount;
  const rustDummy = new THREE.Object3D();
  const rustPos = Array.from({ length: rustCount }, () => new THREE.Vector3(0, -10, 0));
  const rustVel = Array.from({ length: rustCount }, () => new THREE.Vector3());
  for (let i = 0; i < rustCount; i++) {
    rustDummy.position.copy(rustPos[i]);
    rustDummy.updateMatrix();
    rust.setMatrixAt(i, rustDummy.matrix);
  }
  rust.instanceMatrix.needsUpdate = true;
  scene.add(rust);
  let rustCursor = 0;

  return {
    leaves,
    motes,
    flies,
    setCount(high: boolean) {
      leaves.count = high ? 900 : 320;
    },
    rustle(x: number, y: number, z: number) {
      for (let n = 0; n < 3; n++) {
        const i = rustCursor % rustCount;
        rustCursor++;
        rustPos[i].set(x + (Math.random() - 0.5) * 0.4, y + 0.15, z + (Math.random() - 0.5) * 0.4);
        rustVel[i].set((Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6);
        rustLife[i] = 1;
      }
    },
    update(player: THREE.Vector3, dt = 0.016) {
      (mat.uniforms.uTime as { value: number }).value = state.time;
      (mat.uniforms.uGust as { value: number }).value = state.gust;
      motes.position.y = Math.sin(state.time * 0.2) * 0.05;
      (flies.material as THREE.PointsMaterial).opacity = state.night * 0.85;
      const arr = flyGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 48; i++) {
        const orbit = 2.2 + (i % 5) * 0.45;
        arr.setXYZ(i,
          player.x + Math.sin(state.time * 0.35 + i) * orbit,
          player.y + 0.7 + (i % 4) * 0.28 + Math.sin(state.time * 1.1 + i) * 0.15,
          player.z + Math.cos(state.time * 0.28 + i * 0.7) * orbit,
        );
      }
      arr.needsUpdate = true;
      for (let i = 0; i < rustCount; i++) {
        if (rustLife[i] <= 0) continue;
        rustLife[i] = Math.max(0, rustLife[i] - dt * 0.85);
        rustVel[i].y -= dt * 1.1;
        rustPos[i].addScaledVector(rustVel[i], dt);
        rustDummy.position.copy(rustPos[i]);
        rustDummy.updateMatrix();
        rust.setMatrixAt(i, rustDummy.matrix);
      }
      rust.instanceMatrix.needsUpdate = true;
      (rustGeo.getAttribute('aLife') as THREE.InstancedBufferAttribute).needsUpdate = true;
    },
  };
}
