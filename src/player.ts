import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export type Collider = { minX: number; maxX: number; minZ: number; maxZ: number };

export type Hero = {
  position: THREE.Vector3;
  object: THREE.Object3D;
  update: (dt: number, forward: number, strafe: number, sprint: boolean, yaw: number, blocks: Collider[]) => number;
};

function blocked(x: number, z: number, blocks: Collider[], pad = 0.45): boolean {
  for (const b of blocks) {
    if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) return true;
  }
  return false;
}

export async function createHero(scene: THREE.Scene, x: number, z: number): Promise<{ hero: Hero; gltfScene: THREE.Object3D; clips: THREE.AnimationClip[] }> {
  const gltf = await new GLTFLoader().loadAsync('./models/soldier.glb');
  const source = gltf.scene;
  source.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of list) {
        const mat = material as THREE.MeshStandardMaterial;
        if (mat.isMeshStandardMaterial) {
          mat.roughness = 0.22;
          mat.metalness = 0.38;
          mat.envMapIntensity = 1.35;
          mat.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `float rim = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.4);
               outgoingLight += vec3(0.55, 0.75, 0.95) * rim;
               #include <opaque_fragment>`,
            );
          };
        }
      }
    }
  });
  const measured = new THREE.Box3().setFromObject(source);
  const height = Math.max(0.01, measured.max.y - measured.min.y);
  const fit = 1.78 / height;
  source.scale.setScalar(fit);
  source.position.y = -measured.min.y * fit;
  source.updateMatrixWorld(true);

  const model = cloneSkinned(source);
  const mixer = new THREE.AnimationMixer(model);
  const byName = (name: string) => gltf.animations.find((clip) => clip.name === name)!;
  const actions = {
    Idle: mixer.clipAction(byName('Idle')),
    Walk: mixer.clipAction(byName('Walk')),
    Run: mixer.clipAction(byName('Run')),
  };
  let current: keyof typeof actions = 'Idle';
  actions.Idle.play();

  const position = new THREE.Vector3(x, 0, z);
  const root = new THREE.Group();
  root.add(model);
  scene.add(root);

  const velocity = new THREE.Vector3();
  const wish = new THREE.Vector3();

  function play(next: keyof typeof actions) {
    if (next === current) return;
    actions[next].reset().fadeIn(0.18).play();
    actions[current].fadeOut(0.18);
    current = next;
  }

  const hero: Hero = {
    position,
    object: root,
    update(dt, forward, strafe, sprint, yaw, blocks) {
      const speed = sprint && Math.abs(forward) + Math.abs(strafe) > 0 ? 5.4 : 2.35;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      wish.set(fx * forward + -fz * strafe, 0, fz * forward + fx * strafe);
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(Math.abs(forward) + Math.abs(strafe) > 0 ? speed : 0);
      const k = 1 - Math.exp(-8 * dt);
      velocity.x += (wish.x - velocity.x) * k;
      velocity.z += (wish.z - velocity.z) * k;
      const nx = position.x + velocity.x * dt;
      const nz = position.z + velocity.z * dt;
      if (!blocked(nx, position.z, blocks)) position.x = nx;
      else velocity.x = 0;
      if (!blocked(position.x, nz, blocks)) position.z = nz;
      else velocity.z = 0;
      position.y = 0;
      const moving = Math.hypot(velocity.x, velocity.z);
      if (moving > 0.35) {
        const target = Math.atan2(velocity.x, velocity.z);
        let d = target - root.rotation.y;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        root.rotation.y += d * (1 - Math.exp(-12 * dt));
      }
      root.position.copy(position);
      play(moving > 3.4 ? 'Run' : moving > 0.35 ? 'Walk' : 'Idle');
      mixer.update(dt);
      return moving;
    },
  };
  return { hero, gltfScene: source, clips: gltf.animations };
}

export function createPedestrians(scene: THREE.Scene, source: THREE.Object3D, clips: THREE.AnimationClip[]) {
  const people: { root: THREE.Object3D; mixer: THREE.AnimationMixer; z: number; dir: number; x: number }[] = [];
  const walk = clips.find((clip) => clip.name === 'Walk')!;
  const tints = ['#ffd0c2', '#c9d7ff', '#ffe6a8', '#d5ffd0', '#ffc2ea', '#e7e7e7'];
  const umbrellas = ['#ff2bd6', '#35f0ff', '#ffb703', '#7cff6b', '#ff4d4d', '#8a7dff'];
  for (let i = 0; i < 16; i++) {
    const model = cloneSkinned(source);
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mesh.material = list.map((material) => {
        const mat = (material as THREE.MeshStandardMaterial).clone();
        mat.color = new THREE.Color(tints[i % tints.length]);
        mat.emissive = new THREE.Color(tints[i % tints.length]);
        mat.emissiveIntensity = 0.55;
        mat.roughness = 0.4;
        return mat;
      });
    });
    const mixer = new THREE.AnimationMixer(model);
    const action = mixer.clipAction(walk);
    action.play();
    mixer.setTime(Math.random() * walk.duration);
    const root = new THREE.Group();
    root.add(model);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(0.52, 0.16, 12),
      new THREE.MeshStandardMaterial({ color: umbrellas[i % umbrellas.length], roughness: 0.45, emissive: umbrellas[i % umbrellas.length], emissiveIntensity: 0.45 }),
    );
    canopy.position.y = 2.2;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), new THREE.MeshStandardMaterial({ color: '#222' }));
    shaft.position.y = 1.5;
    root.add(canopy, shaft);
    const x = i === 0 ? 5.6 : i === 1 ? -6.1 : i % 2 === 0 ? 6.6 : -6.8;
    const z = i === 0 ? 13 : i === 1 ? 17.5 : 20 + (i % 8) * 9;
    root.position.set(x, 0, z);
    scene.add(root);
    people.push({ root, mixer, z, dir: i < 2 ? 0 : i % 2 === 0 ? 1 : -1, x });
  }
  return {
    update(dt: number) {
      for (const p of people) {
        if (p.dir !== 0) {
          p.z += p.dir * dt * 1.65;
          if (p.z > 90) p.z = 18;
          if (p.z < 10) p.z = 90;
        }
        p.root.position.set(p.x, 0, p.z);
        p.root.rotation.y = p.dir > 0 ? 0 : Math.PI;
        p.mixer.update(dt);
      }
    },
  };
}
