import * as THREE from 'three';
import { sky, wind } from './atmos';
import { LAKE, WATER_Y, WORLD, heightTexture } from './height';

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  uniform float uTime;
  void main() {
    vec3 transformed = position;
    float w = sin(transformed.x * 0.35 + uTime * 0.85) * 0.045
            + sin(transformed.z * 0.28 - uTime * 0.65) * 0.035;
    transformed.y += w;
    vec4 world = modelMatrix * vec4(transformed, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform sampler2D tHeight;
  uniform float uTime;
  uniform float uHalf;
  uniform float uWorld;
  uniform float uWater;
  uniform vec2 uLake;
  uniform float uRadius;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFirePos;
  uniform float uFire;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uCameraPos;

  void main() {
    vec2 huv = (vWorld.xz + vec2(uHalf)) / uWorld;
    float terr = texture2D(tHeight, huv).r;
    float depth = uWater - terr;

    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (n.y < 0.0) n = -n;
    vec3 view = normalize(uCameraPos - vWorld);
    float fres = pow(1.0 - max(dot(n, view), 0.0), 3.2);
    vec3 refl = reflect(-view, n);
    float skyT = smoothstep(-0.05, 0.55, refl.y);
    vec3 skyCol = mix(uHorizon, uZenith, skyT);

    float deep = smoothstep(0.15, 2.4, depth);
    vec3 col = mix(uShallow, uDeep, deep);
    col = mix(col, skyCol, fres * 0.42);

    float sunSpec = pow(max(dot(refl, normalize(uSunDir)), 0.0), 180.0);
    col += uSunColor * sunSpec * 0.9;

    vec3 toFire = uFirePos - vWorld;
    float fireAtt = uFire / max(dot(toFire, toFire), 1.5);
    float fireSpec = pow(max(dot(normalize(toFire), refl), 0.0), 48.0);
    col += vec3(1.4, 0.42, 0.08) * (fireSpec * 1.6 + 0.35) * fireAtt;

    float shore = smoothstep(0.7, 0.0, depth);
    float rip = sin(length(vWorld.xz - uLake) * 1.8 - uTime * 1.4);
    float foam = shore * smoothstep(0.15, 0.85, rip);
    col = mix(col, uFoam, foam * 0.75);

    float alpha = smoothstep(0.0, 0.28, depth);
    float dist = length(uCameraPos - vWorld);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    if (depth < -0.05) discard;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export function createWater(scene: THREE.Scene): THREE.ShaderMaterial {
  const size = (LAKE.radius + 14) * 2;
  const geom = new THREE.PlaneGeometry(size, size, 96, 96);
  geom.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      tHeight: { value: heightTexture },
      uTime: wind.uTime,
      uHalf: { value: WORLD * 0.5 },
      uWorld: { value: WORLD },
      uWater: { value: WATER_Y },
      uLake: { value: new THREE.Vector2(LAKE.x, LAKE.z) },
      uRadius: { value: LAKE.radius + 8 },
      uDeep: { value: new THREE.Color('#0c3e48') },
      uShallow: { value: new THREE.Color('#2a9d96') },
      uFoam: { value: new THREE.Color('#f4eee2') },
      uHorizon: { value: sky.horizon },
      uZenith: { value: sky.zenith },
      uSunDir: { value: sky.sunDir },
      uSunColor: { value: sky.sunColor },
      uFirePos: { value: new THREE.Vector3() },
      uFire: { value: 0 },
      uFogColor: { value: sky.horizon },
      uFogDensity: { value: 0.02 },
      uCameraPos: { value: new THREE.Vector3() },
    },
    vertexShader,
    fragmentShader,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(LAKE.x, WATER_Y, LAKE.z);
  mesh.renderOrder = 2;
  scene.add(mesh);

  const lilyGeo = new THREE.CircleGeometry(1, 7);
  lilyGeo.rotateX(-Math.PI / 2);
  const lilyMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#1c6b45'), side: THREE.DoubleSide });
  const lilies = new THREE.InstancedMesh(lilyGeo, lilyMat, 18);
  lilies.frustumCulled = false;
  lilies.renderOrder = 3;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * (LAKE.radius - 6);
    dummy.position.set(LAKE.x + Math.cos(a) * r, WATER_Y + 0.05, LAKE.z + Math.sin(a) * r * 0.92);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.setScalar(0.45 + Math.random() * 0.7);
    dummy.updateMatrix();
    lilies.setMatrixAt(i, dummy.matrix);
  }
  lilies.instanceMatrix.needsUpdate = true;
  scene.add(lilies);
  return mat;
}
