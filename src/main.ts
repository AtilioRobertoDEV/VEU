import * as THREE from 'three';
import { createAudio } from './audio';
import { createHero, createPedestrians, type Collider } from './player';
import { createPost } from './post';
import { createRain, createSteam } from './rain';
import './style.css';
import { createTraffic } from './traffic';
import { createWorld } from './world';

if ((window as unknown as { __lumenBoot?: boolean }).__lumenBoot) {
  throw new Error('lumen already running');
}
(window as unknown as { __lumenBoot?: boolean }).__lumenBoot = true;

const canvas = document.getElementById('view') as HTMLCanvasElement;
const hud = document.getElementById('hud')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.55;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x07060d, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, 1, 0.15, 520);
const post = createPost(renderer, scene, camera);
const audio = createAudio();

let yaw = 0.22;
let pitch = 0.05;
let distance = 5.6;
let high = true;
let photo = false;
let started = false;
let quiet = 0;
const keys = new Set<string>();
const pad = { f: 0, s: 0, sprint: false };
const camPos = new THREE.Vector3();
const lookPos = new THREE.Vector3();
let camReady = false;
const reflDir = new THREE.Vector3();

function resize() {
  const pr = high ? Math.min(window.devicePixelRatio || 1, 1.25) : 0.8;
  renderer.setPixelRatio(pr);
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  camera.updateProjectionMatrix();
  post.setSize(canvas.clientWidth, canvas.clientHeight, pr);
}
resize();
window.addEventListener('resize', resize);

function look(dx: number, dy: number) {
  yaw -= dx * 0.0022;
  pitch = Math.min(1.05, Math.max(-0.55, pitch + dy * 0.0018));
}

window.addEventListener('keydown', (e) => {
  if (!started) {
    begin();
    return;
  }
  quiet = 0;
  hud.classList.remove('quiet');
  keys.add(e.code);
  if (e.code === 'KeyH' && !e.repeat) {
    photo = !photo;
    document.body.classList.toggle('photo', photo);
    post.bokeh.enabled = false;
  }
  if (e.code === 'KeyQ' && !e.repeat) {
    high = !high;
    renderer.shadowMap.enabled = high;
    post.bloom.enabled = high;
    post.bloom.strength = high ? 0.22 : 0.1;
    resize();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', () => {
  if (!started) begin();
  else if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) look(e.movementX, e.movementY);
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  distance = Math.min(9, Math.max(3.1, distance + Math.sign(e.deltaY) * 0.35));
}, { passive: false });

function begin() {
  if (started) return;
  started = true;
  document.getElementById('intro')?.classList.add('hide');
  audio.start();
  canvas.requestPointerLock();
}

const api = {
  ready: false,
  dismiss: begin,
  setCamera: (ny: number, np: number, dist?: number) => { yaw = ny; pitch = np; if (dist) distance = dist; },
  nudgeLook: look,
  setInput: (f: number, s: number, sprint = false) => { pad.f = f; pad.s = s; pad.sprint = sprint; },
  teleport: (_x: number, _z: number) => {},
  setPhoto: (on: boolean) => { photo = on; document.body.classList.toggle('photo', on); post.bokeh.enabled = false; },
  setQuality: (on: boolean) => { high = on; },
  getState: () => ({
    fps: 0, yaw, pitch,
    player: { x: 0, y: 0, z: 0 },
    photo, high,
  }),
};
window.__lumen = api;

function pullCamera(origin: THREE.Vector3, desired: THREE.Vector3, blocks: Collider[]): THREE.Vector3 {
  const dir = desired.clone().sub(origin);
  const dist = dir.length();
  if (dist < 0.001) return desired;
  dir.multiplyScalar(1 / dist);
  let limit = dist;
  for (const b of blocks) {
    const invX = 1 / (dir.x || 1e-6);
    const invZ = 1 / (dir.z || 1e-6);
    const tx1 = (b.minX - origin.x) * invX;
    const tx2 = (b.maxX - origin.x) * invX;
    const tz1 = (b.minZ - origin.z) * invZ;
    const tz2 = (b.maxZ - origin.z) * invZ;
    const tmin = Math.max(Math.min(tx1, tx2), Math.min(tz1, tz2));
    const tmax = Math.min(Math.max(tx1, tx2), Math.max(tz1, tz2));
    if (tmax >= 0 && tmin <= tmax && tmin < limit && tmin > 0.2) limit = tmin - 0.35;
  }
  return origin.clone().addScaledVector(dir, Math.max(1.4, limit));
}

async function boot() {
  try {
    const world = await createWorld(scene, renderer);
    const { hero, gltfScene, clips } = await createHero(scene, 0, 8);
    const crowd = createPedestrians(scene, gltfScene, clips);
    const rain = createRain(scene, high ? 3800 : 1400);
    const steam = createSteam(scene);
    const traffic = await createTraffic(scene);
    const fill = new THREE.PointLight('#9ecbff', 2.2, 8, 2);
    const rim = new THREE.PointLight('#ff4ad8', 6, 7, 2);
    scene.add(rim);
    scene.add(fill);
    api.teleport = (x, z) => { hero.position.set(x, 0, z); };
    api.ready = true;
    document.getElementById('boot')?.classList.add('hide');

    let last = performance.now();
    let fps = 60;
    const groundMat = world.ground.material as THREE.ShaderMaterial;
    const reflectTarget = world.ground.userData.reflectTarget as THREE.WebGLRenderTarget;

    renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      fps += (1 / Math.max(dt, 0.001) - fps) * 0.05;
      const forward = ((keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)) || pad.f;
      const strafe = ((keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)) || pad.s;
      const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || pad.sprint;
      const moving = hero.update(dt, forward, strafe, sprint, yaw, world.colliders);
      crowd.update(dt);
      traffic.update(now / 1000);
      world.update(now / 1000, camera.position);
      rain.setCount(high ? 3800 : 1400);
      rain.update(now / 1000, camera.position, dt);
      steam.update(now / 1000);
      audio.update(dt, moving);
      groundMat.uniforms.uHasReflect.value = high ? 1 : 0;

      const head = hero.position.y + 1.55;
      const back = distance;
      const desired = new THREE.Vector3(
        hero.position.x - Math.sin(yaw) * back,
        head + 0.55 + pitch * 0.45,
        hero.position.z - Math.cos(yaw) * back,
      );
      const lookTarget = new THREE.Vector3(
        hero.position.x + Math.sin(yaw) * 2.4,
        head + 0.2 - pitch * (pitch < 0 ? 16 : 3.2),
        hero.position.z + Math.cos(yaw) * 2.4,
      );
      const safe = pullCamera(new THREE.Vector3(hero.position.x, head, hero.position.z), desired, world.colliders);
      if (!camReady) {
        camPos.copy(safe);
        lookPos.copy(lookTarget);
        camReady = true;
      }
      camPos.lerp(safe, 1 - Math.exp(-4.2 * dt));
      lookPos.lerp(lookTarget, 1 - Math.exp(-6 * dt));
      camera.position.copy(camPos);
      camera.lookAt(lookPos);
      fill.position.set(hero.position.x - Math.sin(yaw) * 1.6, 2.6, hero.position.z - Math.cos(yaw) * 1.6);
      rim.position.set(hero.position.x + Math.sin(yaw) * 1.8, 1.7, hero.position.z + Math.cos(yaw) * 1.8);

      if (high && camera.position.y > 0.4) {
        const rc = new THREE.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
        const normal = reflDir.set(0, 1, 0);
        const reflectorPos = camera.position.clone().setY(0.02);
        const view = reflectorPos.clone().sub(camera.position).reflect(normal).negate().add(reflectorPos);
        camera.updateMatrixWorld();
        const rotation = new THREE.Matrix4().extractRotation(camera.matrixWorld);
        const lookAt = new THREE.Vector3(0, 0, -1).applyMatrix4(rotation).add(camera.position);
        const target = reflectorPos.clone().sub(lookAt).reflect(normal).negate().add(reflectorPos);
        rc.position.copy(view);
        rc.up.set(0, 1, 0).applyMatrix4(rotation).reflect(normal);
        rc.lookAt(target);
        rc.updateProjectionMatrix();
        rc.updateMatrixWorld();
        const tex = groundMat.uniforms.uTexMatrix.value as THREE.Matrix4;
        tex.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
        tex.multiply(rc.projectionMatrix);
        tex.multiply(rc.matrixWorldInverse);
        world.ground.visible = false;
        rain.mesh.visible = false;
        rain.splashes.visible = false;
        renderer.setRenderTarget(reflectTarget);
        renderer.render(scene, rc);
        renderer.setRenderTarget(null);
        world.ground.visible = true;
        rain.mesh.visible = true;
        rain.splashes.visible = true;
      }

      post.grade.uniforms.uTime.value = now / 1000;
      post.grade.uniforms.uPhoto.value = photo ? 1 : 0;
      post.composer.render();
      quiet += dt;
      if (quiet > 6 && !photo) hud.classList.add('quiet');
      api.getState = () => ({
        fps, yaw, pitch,
        player: { x: hero.position.x, y: hero.position.y, z: hero.position.z },
        photo, high,
      });
    });
  } catch (err) {
    const bootEl = document.getElementById('boot');
    if (bootEl) bootEl.textContent = err instanceof Error ? err.message : 'falha ao carregar';
    console.error(err);
  }
}

document.getElementById('intro')?.addEventListener('pointerdown', begin);
void boot();
