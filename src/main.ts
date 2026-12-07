import '@fontsource/fraunces/400.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/outfit/300.css';
import '@fontsource/outfit/500.css';
import * as THREE from 'three';
import { createAudio } from './audio';
import { createGrass, updateGrass } from './grass';
import { createParticles } from './particles';
import { createPlayer } from './player';
import { createPost } from './post';
import { createSky } from './sky';
import { tickTime, WATER_Y, heightAt, state } from './state';
import './style.css';
import { createTerrain, updateFog } from './terrain';
import { createGrove } from './trees';
import { createWater } from './water';

if ((window as unknown as { __veuBoot?: boolean }).__veuBoot) {
  throw new Error('veu already running');
}
(window as unknown as { __veuBoot?: boolean }).__veuBoot = true;

const canvas = document.getElementById('view') as HTMLCanvasElement;
const hud = document.getElementById('hud')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
renderer.setClearColor(0xc98a62, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.15, 800);
const hemi = new THREE.HemisphereLight(0xffe4c8, 0xc49a62, 0.72);
const sun = new THREE.DirectionalLight(0xffd2a4, 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 70;
sun.shadow.camera.left = -28;
sun.shadow.camera.right = 28;
sun.shadow.camera.top = 28;
sun.shadow.camera.bottom = -28;
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.04;
scene.add(hemi, sun, sun.target);

const sky = createSky(scene, renderer);
const terrain = createTerrain(scene);
const carpet = createGrass(scene, 28000, 0.46, 0.32, 0.58);
const grass = createGrass(scene, 16000, 0.4, 0.62, 1.12);
const grove = createGrove(scene);
const water = createWater(scene);
const particles = createParticles(scene);
const player = createPlayer(scene, 28, -16);
const post = createPost(renderer, scene, camera);
const audio = createAudio();

let yaw = Math.atan2(-28, 16);
let pitch = 0.06;
let distance = 6.4;
let invertY = false;
let ascii = false;
let high = true;
let photo = false;
let sit = 0;
let sitTarget = 0;
let rift = 0;
let riftHold = false;
const keys = new Set<string>();
let jump = false;
let started = false;
let quiet = 0;
const pad = ((window as unknown as { __veuPad?: { f: number; s: number } }).__veuPad ??= { f: 0, s: 0 });
const camPos = new THREE.Vector3();
const lookPos = new THREE.Vector3();
let camReady = false;
const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
const reflDir = new THREE.Vector3();
const trail = Array.from({ length: 6 }, () => new THREE.Vector4(28, 0, -16, 0));
let trailAcc = 0;
let rustleAcc = 0;

function resize() {
  const pr = high ? Math.min(window.devicePixelRatio || 1, 1.35) : 1;
  renderer.setPixelRatio(pr);
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  camera.updateProjectionMatrix();
  post.setSize(canvas.clientWidth, canvas.clientHeight, pr);
  water.setSize(canvas.width, canvas.height);
}
resize();
window.addEventListener('resize', resize);

function look(dx: number, dy: number) {
  yaw -= dx * 0.0022;
  const ySign = invertY ? -1 : 1;
  const minP = sit > 0.5 ? -1.05 : -0.78;
  pitch = Math.min(0.95, Math.max(minP, pitch + ySign * dy * 0.0018));
}

window.addEventListener('keydown', (e) => {
  if (!started) {
    begin();
    return;
  }
  quiet = 0;
  hud.classList.remove('quiet');
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space') jump = true;
  if (e.code === 'KeyF') sitTarget = sitTarget > 0.5 ? 0 : 1;
  if (e.code === 'KeyH') {
    photo = !photo;
    document.body.classList.toggle('photo', photo);
  }
  if (e.code === 'KeyT') ascii = !ascii;
  if (e.code === 'KeyI') invertY = !invertY;
  if (e.code === 'KeyE') riftHold = true;
  if (e.code === 'KeyQ') {
    high = !high;
    grass.count = high ? grass.instanceMatrix.count : Math.min(24000, grass.count);
    carpet.count = high ? carpet.instanceMatrix.count : Math.min(20000, carpet.count);
    particles.setCount(high);
    sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
    sun.castShadow = high;
    post.bloom.enabled = high;
    (water.mesh.material as THREE.ShaderMaterial).uniforms.uHasReflect.value = high ? 1 : 0;
    resize();
  }
  if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD') sitTarget = 0;
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyE') riftHold = false;
});

canvas.addEventListener('pointerdown', () => {
  if (!started) begin();
  else if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) look(e.movementX, e.movementY);
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  distance = Math.min(12, Math.max(3.4, distance + Math.sign(e.deltaY) * 0.35));
}, { passive: false });

function begin() {
  if (started) return;
  started = true;
  document.getElementById('intro')?.classList.add('hide');
  audio.start();
  canvas.requestPointerLock();
}

const api = {
  ready: true,
  dismiss: begin,
  lockTime: (on: boolean) => { state.locked = on; },
  setTime: (t: number) => { state.dayT = t; },
  setAscii: (on: boolean) => { ascii = on; },
  setQuality: (on: boolean) => { high = on; grass.count = on ? grass.instanceMatrix.count : 32000; },
  teleport: (x: number, z: number) => { player.position.set(x, heightAt(x, z), z); },
  setCamera: (ny: number, np: number, dist?: number) => { yaw = ny; pitch = np; if (dist) distance = dist; },
  nudgeLook: look,
  setInput: (f: number, s: number) => { pad.f = f; pad.s = s; },
  setFacing: (a: number) => player.faceToward(a),
  setContemplate: (on: boolean) => { sitTarget = on ? 1 : 0; sit = sitTarget; },
  holdRift: (on: boolean) => { riftHold = on; },
  getState: () => ({
    fps: 0,
    yaw, pitch,
    player: { x: player.position.x, y: player.position.y, z: player.position.z },
    night: state.night,
    golden: state.golden,
    sit,
  }),
};
(window as unknown as { __veu: typeof api }).__veu = api;

let last = performance.now();
let fps = 60;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 0.001) - fps) * 0.05;
  api.getState = () => ({
    fps, yaw, pitch,
    player: { x: player.position.x, y: player.position.y, z: player.position.z },
    night: state.night, golden: state.golden, sit,
  });

  tickTime(dt);
  updateFog(scene);
  hemi.color.copy(state.ambient);
  hemi.intensity = 0.55 + (1 - state.night) * 0.25;
  const moonlight = state.sunDir.y <= 0.02;
  sun.color.copy(state.sunColor);
  sun.intensity = moonlight ? 0.72 : 2.15 + state.golden * 0.85;
  sun.position.copy(player.position).addScaledVector(moonlight ? state.moonDir : state.sunDir, 32);
  sun.target.position.copy(player.position);
  sun.target.updateMatrixWorld();

  const forward = ((keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)) || pad.f;
  const strafe = ((keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)) || pad.s;
  sit += ((sitTarget > 0.5 ? 1 : 0) - sit) * (1 - Math.exp(-2.2 * dt));
  const moving = player.update(dt, {
    forward,
    strafe,
    jump,
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    sitting: sit > 0.45,
  }, yaw);
  jump = false;
  for (let i = 0; i < trail.length; i++) trail[i].w = Math.max(0, trail[i].w - dt * 0.42);
  trailAcc += dt;
  if (trailAcc > 0.12 && moving > 0.35) {
    trailAcc = 0;
    for (let i = trail.length - 1; i > 0; i--) trail[i].copy(trail[i - 1]);
    trail[0].set(player.position.x, player.position.y, player.position.z, 1);
  }
  rustleAcc += dt;
  if (moving > 0.4 && rustleAcc > 0.12) {
    rustleAcc = 0;
    particles.rustle(player.position.x, player.position.y, player.position.z);
  }
  audio.foot(sit > 0.45 ? 0 : moving / 3.1);

  const head = player.position.y + 1.42;
  const dist = distance * (1 - sit * 0.1);
  const back = dist * (0.92 - sit * 0.08);
  const behindX = player.position.x - Math.sin(yaw) * back;
  const behindZ = player.position.z - Math.cos(yaw) * back;
  const floorY = heightAt(behindX, behindZ) + 0.6;
  const camHeight = Math.max(floorY, head + 0.58 + pitch * 0.7 + sit * 0.25);
  const desired = new THREE.Vector3(behindX, camHeight, behindZ);
  const lookTarget = new THREE.Vector3(
    player.position.x + Math.sin(yaw) * (3.4 + sit * 1.5),
    head + 0.02 - pitch * 5.2 + sit * 8.2,
    player.position.z + Math.cos(yaw) * (3.4 + sit * 1.5),
  );
  if (!camReady) {
    camPos.copy(desired);
    lookPos.copy(lookTarget);
    camReady = true;
  }
  camPos.lerp(desired, 1 - Math.exp(-3.6 * dt));
  lookPos.lerp(lookTarget, 1 - Math.exp(-5 * dt));
  camera.position.copy(camPos);
  camera.lookAt(lookPos);

  sky.update(camera);
  updateGrass(carpet, player.position, trail, 0.7);
  updateGrass(grass, player.position, trail, 1);
  grove.update();
  particles.update(player.position, dt);
  water.update(player.position, moving);
  audio.update(dt);

  rift += ((riftHold ? 1 : 0) - rift) * (1 - Math.exp(-3 * dt));
  const center = post.grade.uniforms.uRiftCenter.value as THREE.Vector2;
  const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const riftWorld = player.position.clone().addScaledVector(ahead, 4.2);
  riftWorld.y += 1.2;
  const ndc = riftWorld.clone().project(camera);
  center.set((ndc.x * 0.5 + 0.5) * canvas.width, (ndc.y * 0.5 + 0.5) * canvas.height);
  post.grade.uniforms.uAscii.value = ascii ? 0.85 : 0;
  post.grade.uniforms.uRift.value = rift;
  post.grade.uniforms.uTime.value = state.time;
  post.grade.uniforms.uVignette.value = photo ? 0.35 : 1;

  if (high && camera.position.y > WATER_Y + 0.4) {
    const rc = water.camera;
    const normal = reflDir.set(0, 1, 0);
    const reflectorPos = camPos.clone().setY(WATER_Y);
    const view = reflectorPos.clone().sub(camera.position);
    view.reflect(normal).negate().add(reflectorPos);
    camera.updateMatrixWorld();
    const rotationMatrix = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const lookAtPosition = new THREE.Vector3(0, 0, -1).applyMatrix4(rotationMatrix).add(camera.position);
    const target = reflectorPos.clone().sub(lookAtPosition);
    target.reflect(normal).negate().add(reflectorPos);
    rc.fov = camera.fov;
    rc.aspect = camera.aspect;
    rc.position.copy(view);
    rc.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    rc.lookAt(target);
    rc.updateProjectionMatrix();
    rc.updateMatrixWorld();
    const tex = (water.mesh.material as THREE.ShaderMaterial).uniforms.uTexMatrix.value as THREE.Matrix4;
    tex.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1,
    );
    tex.multiply(rc.projectionMatrix);
    tex.multiply(rc.matrixWorldInverse);
    grass.visible = false;
    carpet.visible = false;
    particles.leaves.visible = false;
    water.mesh.visible = false;
    (terrain.material as THREE.MeshLambertMaterial).clippingPlanes = [clip];
    sky.update(rc);
    renderer.setRenderTarget(water.target);
    renderer.render(scene, rc);
    sky.update(camera);
    renderer.setRenderTarget(null);
    grass.visible = true;
    carpet.visible = true;
    particles.leaves.visible = true;
    water.mesh.visible = true;
    (terrain.material as THREE.MeshLambertMaterial).clippingPlanes = [];
  }

  post.composer.render();
  quiet += dt;
  if (quiet > 7 && !photo) hud.classList.add('quiet');
});

document.getElementById('intro')?.addEventListener('pointerdown', begin);
