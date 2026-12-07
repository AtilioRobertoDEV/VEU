import * as THREE from 'three';

const RAIN_VERT = /* glsl */ `
  attribute vec3 aOrigin;
  attribute float aSeed;
  uniform float uTime;
  uniform vec3 uCam;
  uniform vec2 uWind;
  varying float vSeed;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vSeed = aSeed;
    float speed = 18.0 + aSeed * 10.0;
    vec3 p = aOrigin;
    p.y = mod(aOrigin.y - uTime * speed, 32.0) - 2.0;
    vec2 rel = p.xz - uCam.xz;
    rel = mod(rel + vec2(22.0), 44.0) - vec2(22.0);
    p.xz = uCam.xz + rel + uWind * uTime;
    p.xz = uCam.xz + mod((p.xz - uCam.xz) + vec2(22.0), 44.0) - vec2(22.0);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    mv.xy += vec2(position.x * (0.25 + aSeed * 0.4), position.y * (1.6 + aSeed * 2.2));
    gl_Position = projectionMatrix * mv;
  }
`;

const RAIN_FRAG = /* glsl */ `
  precision highp float;
  varying float vSeed;
  varying vec2 vUv;
  void main() {
    float streak = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.4, vUv.y);
    streak *= smoothstep(0.5, 0.12, abs(vUv.x - 0.5));
    vec3 neon = mix(vec3(1.0, 0.35, 0.75), vec3(0.35, 0.9, 1.0), vSeed);
    vec3 col = mix(vec3(0.82, 0.86, 0.95), neon, 0.6);
    float bright = 0.3 + 0.7 * fract(vSeed * 7.1);
    gl_FragColor = vec4(col * bright, streak * (0.18 + 0.5 * bright));
  }
`;

const SPLASH_VERT = /* glsl */ `
  attribute float aLife;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec3 p = position * (0.15 + (1.0 - aLife) * 0.85);
    vec4 world = instanceMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SPLASH_FRAG = /* glsl */ `
  precision highp float;
  varying float vLife;
  void main() {
    if (vLife < 0.02) discard;
    gl_FragColor = vec4(0.75, 0.82, 0.95, vLife * 0.45);
  }
`;

export function createRain(scene: THREE.Scene, count = 4200) {
  const geo = new THREE.PlaneGeometry(0.015, 1.15);
  const origins = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    origins[i * 3] = (Math.random() - 0.5) * 80;
    origins[i * 3 + 1] = Math.random() * 30;
    origins[i * 3 + 2] = (Math.random() - 0.5) * 80;
    seeds[i] = Math.random();
  }
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector2(1.4, 0.4) },
    },
    vertexShader: RAIN_VERT,
    fragmentShader: RAIN_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.count = count;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.position.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  scene.add(mesh);

  const splashCount = 80;
  const splashGeo = new THREE.RingGeometry(0.12, 0.22, 12);
  splashGeo.rotateX(-Math.PI / 2);
  const life = new Float32Array(splashCount);
  splashGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(life, 1));
  const splashes = new THREE.InstancedMesh(splashGeo, new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), splashCount);
  splashes.frustumCulled = false;
  const positions = Array.from({ length: splashCount }, () => new THREE.Vector3(0, -4, 0));
  scene.add(splashes);
  let cursor = 0;

  return {
    mesh,
    splashes,
    setCount(n: number) { mesh.count = n; },
    update(time: number, camera: THREE.Vector3, dt: number) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uCam.value.copy(camera);
      for (let i = 0; i < splashCount; i++) {
        if (life[i] <= 0) continue;
        life[i] = Math.max(0, life[i] - dt * 1.4);
        dummy.position.copy(positions[i]);
        dummy.position.y = 0.04;
        dummy.updateMatrix();
        splashes.setMatrixAt(i, dummy.matrix);
      }
      if (Math.random() < 0.65) {
        const i = cursor % splashCount;
        cursor++;
        positions[i].set(
          camera.x + (Math.random() - 0.5) * 16,
          0.04,
          camera.z + (Math.random() - 0.5) * 16,
        );
        life[i] = 1;
      }
      splashes.instanceMatrix.needsUpdate = true;
      (splashGeo.getAttribute('aLife') as THREE.InstancedBufferAttribute).needsUpdate = true;
    },
  };
}

export function createSteam(scene: THREE.Scene) {
  const count = 80;
  const geo = new THREE.PlaneGeometry(0.5, 0.85);
  const origins = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const vents: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    vents.push(new THREE.Vector3(i === 0 ? 3.8 : i % 2 === 0 ? 7.4 : -7.2, 0, i === 0 ? 15 : 22 + i * 14));
  }
  for (let i = 0; i < count; i++) {
    const v = vents[i % vents.length];
    origins[i * 3] = v.x + (Math.random() - 0.5) * 0.8;
    origins[i * 3 + 1] = Math.random() * 3;
    origins[i * 3 + 2] = v.z + (Math.random() - 0.5) * 0.8;
    seeds[i] = Math.random();
  }
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute float aSeed;
      uniform float uTime;
      varying float vA;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        float life = fract(aSeed + uTime * (0.08 + aSeed * 0.05));
        vA = smoothstep(0.0, 0.15, life) * smoothstep(1.0, 0.55, life);
        vec3 p = aOrigin;
        p.y = life * 4.8;
        p.x += sin(uTime * 0.6 + aSeed * 8.0) * 0.28 * life;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * (0.55 + life * 0.7);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vA;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        float d = length(vUv - 0.5);
        float a = smoothstep(0.5, 0.05, d) * vA;
        vec3 neon = mix(vec3(1.0, 0.45, 0.75), vec3(0.45, 0.9, 1.0), step(0.5, vSeed));
        gl_FragColor = vec4(neon, a * 0.32);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  scene.add(mesh);
  return {
    mesh,
    update(time: number) { mat.uniforms.uTime.value = time; },
  };
}
