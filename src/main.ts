import '@fontsource/fraunces/400.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/outfit/300.css';
import '@fontsource/outfit/500.css';
import * as THREE from 'three';
import { TIME_PRESETS, advanceTime, applyLights, clock, timeName } from './atmos';
import { createAudio } from './audio';
import { createAmbience } from './ambience';
import { createGlyphAtlas } from './atlas';
import { createFoliage } from './foliage';
import { heightAt, LAKE, PLAY_RADIUS, SPAWN, SPAWN_YAW, SPIRIT, SUN_YAW } from './height';
import { createHud } from './hud';
import { clamp, damp, wrap01 } from './math';
import { createPlayer } from './player';
import { createPost } from './post';
import { createSky, updateSky } from './sky';
import './style.css';
import { createTerrain } from './terrain';
import { createWater } from './water';

const CELL_SIZES = [6, 8, 10, 12, 16, 22, 32];

const cta = document.querySelector('.cta');

void boot();

async function boot(): Promise<void> {
  try {
    const atlas = await createGlyphAtlas();
    if (cta) cta.textContent = 'clique para entrar';
    start(atlas.texture, atlas.count);
  } catch (error) {
    if (cta) cta.textContent = 'não foi possível abrir a clareira';
    console.error(error);
  }
}

function start(atlas: THREE.Texture, glyphCount: number): void {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x070910, 1);
  renderer.autoClear = true;

  const rt = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    colorSpace: THREE.LinearSRGBColorSpace,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
  });
  rt.texture.generateMipmaps = false;

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(0x0b1020, 0.02);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(50, 1, 0.12, 700);
  const hemi = new THREE.HemisphereLight(0xd7ecff, 0x6a7040, 0.7);
  const sun = new THREE.DirectionalLight(0xfff2d4, 2.5);
  const moon = new THREE.DirectionalLight(0xb9ccff, 0);
  scene.add(hemi, sun, moon);
  sun.target.position.set(0, 0, 0);
  moon.target.position.set(0, 0, 0);
  scene.add(sun.target, moon.target);

  const skyMesh = createSky(scene);
  createTerrain(scene);
  const foliage = createFoliage(scene);
  const waterMat = createWater(scene);
  const player = createPlayer(scene, SPAWN.x, SPAWN.z, SPAWN_YAW);
  const ambience = createAmbience(scene);
  const post = createPost(atlas, glyphCount);
  post.uniforms.tScene.value = rt.texture;
  const audio = createAudio();
  const hud = createHud();

  let yaw = SPAWN_YAW;
  let pitch = 0.42;
  let distance = 9.4;
  let asciiTarget = 1;
  let asciiMix = 1;
  let cellIndex = 3;
  let highQuality = true;
  let presetIndex = 0;
  const keys = new Set<string>();
  let jumpEdge = false;
  let riftPulse = 0;
  let riftLive = false;
  let riftHold = false;
  const riftPos = new THREE.Vector3();
  const riftNdc = new THREE.Vector3();
  let started = false;
  let fps = 60;
  let loreRift = 0;
  let riftAmount = 0;

  const placeRift = () => {
    const aheadX = Math.sin(yaw);
    const aheadZ = Math.cos(yaw);
    riftPos.set(player.position.x + aheadX * 4.4, 0, player.position.z + aheadZ * 4.4);
    riftPos.y = Math.max(player.position.y + 0.95, heightAt(riftPos.x, riftPos.z) + 1.05);
    riftLive = true;
    loreRift = 4.5;
    if (started) audio.rift();
  };

  const resize = () => {
    const pr = highQuality ? Math.min(window.devicePixelRatio || 1, 1.35) : 1;
    renderer.setPixelRatio(pr);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    const w = renderer.domElement.width;
    const h = renderer.domElement.height;
    rt.setSize(w, h);
    camera.aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
    const portrait = camera.aspect < 0.9;
    camera.fov = portrait ? 48 : 50;
    if (distance < 3) distance = portrait ? 6.2 : 7.8;
    camera.updateProjectionMatrix();
    post.uniforms.uResolution.value.set(w, h);
    ambience.update(0, riftPos, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  foliage.setQuality(true);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!started) {
      started = true;
      hud.dismissIntro();
      return;
    }
    keys.add(event.code);
    if (event.repeat) return;
    if (event.code === 'Space') {
      jumpEdge = true;
      event.preventDefault();
    }
    if (event.code === 'KeyE') {
      riftPulse = Math.max(riftPulse, 6.5);
      placeRift();
    }
    if (event.code === 'KeyT') asciiTarget = asciiTarget > 0.5 ? 0 : 1;
    if (event.code === 'KeyC') cellIndex = (cellIndex + 1) % CELL_SIZES.length;
    if (event.code === 'BracketRight') cellIndex = Math.min(CELL_SIZES.length - 1, cellIndex + 1);
    if (event.code === 'BracketLeft') cellIndex = Math.max(0, cellIndex - 1);
    if (event.code === 'KeyQ') {
      highQuality = !highQuality;
      foliage.setQuality(highQuality);
      ambience.setQuality(highQuality);
      resize();
    }
    if (event.code === 'KeyN') {
      presetIndex = (presetIndex + 1) % TIME_PRESETS.length;
      clock.dayT = TIME_PRESETS[presetIndex];
    }
    if (event.code === 'KeyP') clock.locked = !clock.locked;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (event) => keys.delete(event.code));

  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (event) => {
    if (!started) return;
    dragging = true;
    moved = false;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (document.pointerLockElement === canvas) {
      look(event.movementX, event.movementY);
      return;
    }
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    if (Math.hypot(dx, dy) > 3) moved = true;
    lastX = event.clientX;
    lastY = event.clientY;
    look(dx, dy);
  });
  canvas.addEventListener('pointerup', () => {
    if (dragging && !moved && started) {
      riftPulse = Math.max(riftPulse, 6.5);
      placeRift();
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
    }
    dragging = false;
  });
  document.addEventListener('mousemove', (event) => {
    if (document.pointerLockElement === canvas) look(event.movementX, event.movementY);
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    distance = clamp(distance + Math.sign(event.deltaY) * 0.38, 3.6, 12.5);
  }, { passive: false });

  hud.onStart(() => {
    started = true;
    audio.start();
  });

  const api: VeuAPI = {
    ready: true,
    dismiss: () => {
      hud.dismissIntro();
      started = true;
    },
    lockTime: (on) => {
      clock.locked = on;
    },
    setTime: (t) => {
      clock.dayT = wrap01(t);
    },
    setAscii: (on) => {
      asciiTarget = on ? 1 : 0;
      asciiMix = asciiTarget;
    },
    setCell: (size) => {
      let best = 0;
      let err = Infinity;
      CELL_SIZES.forEach((value, index) => {
        const d = Math.abs(value - size);
        if (d < err) {
          err = d;
          best = index;
        }
      });
      cellIndex = best;
    },
    setQuality: (high) => {
      highQuality = high;
      foliage.setQuality(high);
      ambience.setQuality(high);
      resize();
    },
    heightAt: (x, z) => heightAt(x, z),
    holdRift: (on) => {
      riftHold = on;
      if (on) {
        riftPulse = Math.max(riftPulse, 0.2);
        if (!riftLive) placeRift();
      }
    },
    teleport: (x, z, lookAt) => {
      const radial = Math.hypot(x, z);
      if (radial > PLAY_RADIUS) {
        x *= PLAY_RADIUS / radial;
        z *= PLAY_RADIUS / radial;
      }
      player.position.set(x, heightAt(x, z), z);
      if (lookAt) yaw = Math.atan2(lookAt.x - x, lookAt.z - z);
    },
    setCamera: (nextYaw, nextPitch, dist) => {
      yaw = nextYaw;
      pitch = clamp(nextPitch, 0.12, 1.05);
      if (dist) distance = dist;
    },
    getState: () => ({
      fps,
      dayT: clock.dayT,
      timeName: timeName(clock.dayT),
      ascii: asciiMix,
      cell: CELL_SIZES[cellIndex],
      quality: highQuality ? 'rica' : 'simples',
      rift: riftAmount,
      player: { x: player.position.x, y: player.position.y, z: player.position.z },
      yaw,
      pitch,
      lake: { x: LAKE.x, z: LAKE.z },
      boitata: { x: ambience.head.x, y: ambience.head.y, z: ambience.head.z },
      spirit: { x: SPIRIT.x, z: SPIRIT.z },
      sunYaw: SUN_YAW,
    }),
  };
  window.__veu = api;

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 0.0001) - fps) * 0.05;

    advanceTime(dt);
    applyLights(hemi, sun, moon, fog);

    const forward = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const back = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
    const left = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
    const right = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
    player.update(dt, {
      forward: forward - back,
      strafe: right - left,
      jump: jumpEdge,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    }, yaw);
    jumpEdge = false;

    const eHeld = keys.has('KeyE') || riftHold;
    if (riftPulse > 0) riftPulse -= dt;
    const riftOpen = eHeld || riftPulse > 0;
    if (!riftOpen && riftPulse <= 0 && !eHeld) {
      /* anchor stays until the tear finishes closing */
    }
    const riftTarget = riftOpen && riftLive ? 1 : 0;
    smoothRift(dt, riftTarget);

    ambience.update(dt, riftPos, riftAmount);
    foliage.update();
    updateSky(skyMesh, camera);

    const portrait = camera.aspect < 0.9;
    const dist = distance * (portrait ? 0.82 : 1);
    const lookY = player.position.y + 1.28;
    const camX = player.position.x - Math.sin(yaw) * Math.cos(pitch) * dist;
    const camY = lookY + Math.sin(pitch) * dist;
    const camZ = player.position.z - Math.cos(yaw) * Math.cos(pitch) * dist;
    const pulled = pullCamera(player.position.x, lookY, player.position.z, camX, camY, camZ);
    camera.position.copy(pulled);
    camera.lookAt(player.position.x, lookY, player.position.z);
    camera.updateMatrixWorld(true);

    waterMat.uniforms.uFirePos.value.copy(ambience.head);
    waterMat.uniforms.uFire.value = ambience.fire * 6;
    waterMat.uniforms.uFogDensity.value = fog.density;
    waterMat.uniforms.uCameraPos.value.copy(camera.position);

    asciiMix = damp(asciiMix, asciiTarget, 5, dt);
    post.uniforms.uAscii.value = asciiMix;
    const pr = renderer.getPixelRatio();
    post.uniforms.uCell.value = CELL_SIZES[cellIndex] * pr;
    projectRift(camera);

    const nearFire = player.position.distanceTo(ambience.head);
    const nearSpirit = Math.hypot(player.position.x - SPIRIT.x, player.position.z - SPIRIT.z);
    let lore = '';
    if (loreRift > 0) {
      lore = 'O véu se abre. Por um instante, a mata fica nua.';
      loreRift -= dt;
    } else if (nearSpirit < 9) {
      lore = 'As pegadas apontam para trás. Um guardião antigo dorme nesta árvore.';
    } else if (nearFire < 14) {
      lore = 'Boitatá vigia a margem. O fogo guarda quem não queima a mata.';
    }
    hud.setLore(lore);
    hud.setStatus(
      timeName(clock.dayT),
      asciiMix > 0.5 ? 'com véu' : 'sem véu',
      `célula ${CELL_SIZES[cellIndex]}`,
      highQuality ? 'rica' : 'simples',
    );
    hud.update(dt);
    if (started) audio.setFire(nearFire < 18 ? (1 - nearFire / 18) * 0.8 * (0.3 + clock.night) : 0);

    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(post.scene, post.camera);
  });

  function smoothRift(dt: number, target: number): void {
    const lambda = target > riftAmount ? 5.5 : 2.6;
    riftAmount = damp(riftAmount, target, lambda, dt);
  }

  function projectRift(cam: THREE.PerspectiveCamera): void {
    riftNdc.copy(riftPos).project(cam);
    const w = renderer.domElement.width;
    const h = renderer.domElement.height;
    const center = post.uniforms.uRiftCenter.value as THREE.Vector2;
    if (riftNdc.z > 1 || riftAmount < 0.01) {
      post.uniforms.uRiftRadius.value = 0;
      return;
    }
    center.set((riftNdc.x * 0.5 + 0.5) * w, (riftNdc.y * 0.5 + 0.5) * h);
    const dist = Math.max(cam.position.distanceTo(riftPos), 0.4);
    const fov = (cam.fov * Math.PI) / 180;
    const worldR = 3.35 * smoothOpen(riftAmount);
    post.uniforms.uRiftRadius.value = (worldR / dist) * (h / (2 * Math.tan(fov / 2)));
  }

  function look(dx: number, dy: number): void {
    yaw -= dx * 0.0022;
    pitch = clamp(pitch + dy * 0.0018, 0.12, 1.05);
  }
}

function smoothOpen(t: number): number {
  const s = clamp(t, 0, 1);
  return s * s * (3 - 2 * s);
}

const cameraPull = new THREE.Vector3();

function pullCamera(lx: number, ly: number, lz: number, cx: number, cy: number, cz: number): THREE.Vector3 {
  const out = cameraPull.set(cx, cy, cz);
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const x = lx + (cx - lx) * t;
    const y = ly + (cy - ly) * t;
    const z = lz + (cz - lz) * t;
    if (heightAt(x, z) + 0.55 > y) {
      const keep = Math.max(0.18, t - 0.14);
      out.set(lx + (cx - lx) * keep, ly + (cy - ly) * keep, lz + (cz - lz) * keep);
      break;
    }
  }
  return out;
}
