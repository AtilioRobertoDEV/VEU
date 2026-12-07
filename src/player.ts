import * as THREE from 'three';
import { WATER_Y, heightAt, state } from './state';

export type PlayerInput = {
  forward: number;
  strafe: number;
  jump: boolean;
  sprint: boolean;
  sitting: boolean;
};

export function createPlayer(scene: THREE.Scene, x: number, z: number) {
  const position = new THREE.Vector3(x, heightAt(x, z), z);
  const group = new THREE.Group();
  group.frustumCulled = false;
  scene.add(group);

  const skin = new THREE.MeshLambertMaterial({ color: new THREE.Color('#e4b08a') });
  const cloak = new THREE.MeshLambertMaterial({ color: new THREE.Color('#b8432f'), side: THREE.DoubleSide });
  const cloth = new THREE.MeshLambertMaterial({ color: new THREE.Color('#2c3338') });
  const shirt = new THREE.MeshLambertMaterial({ color: new THREE.Color('#f3e6d4') });
  const hat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#2a211c') });
  const band = new THREE.MeshLambertMaterial({ color: new THREE.Color('#e0b15a') });

  const bob = new THREE.Group();
  group.add(bob);

  const hipL = joint(0.1, 0.86, bob);
  const hipR = joint(-0.1, 0.86, bob);
  const legGeo = new THREE.CapsuleGeometry(0.07, 0.36, 4, 8);
  hang(legGeo, cloth, hipL, -0.28);
  hang(legGeo, cloth, hipR, -0.28);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.32, 4, 10), shirt);
  torso.position.y = 1.15;
  torso.castShadow = true;
  bob.add(torso);

  const poncho = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.9, 16, 1, true), cloak);
  poncho.position.y = 1.12;
  poncho.castShadow = true;
  bob.add(poncho);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skin);
  head.position.y = 1.55;
  head.castShadow = true;
  bob.add(head);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.03, 20), hat);
  brim.position.y = 1.68;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.16, 12), hat);
  crown.position.y = 1.78;
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.035, 12), band);
  ribbon.position.y = 1.71;
  bob.add(brim, crown, ribbon);

  const shoulderL = joint(0.24, 1.32, bob);
  const shoulderR = joint(-0.24, 1.32, bob);
  const armGeo = new THREE.CapsuleGeometry(0.05, 0.3, 3, 8);
  hang(armGeo, skin, shoulderL, -0.22);
  hang(armGeo, skin, shoulderR, -0.22);

  const scarf: THREE.Mesh[] = [];
  const scarfMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#9a3424'), side: THREE.DoubleSide });
  let parent: THREE.Object3D = bob;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.02), scarfMat);
    seg.position.set(i === 0 ? 0.04 : 0, i === 0 ? 1.4 : -0.15, 0.08);
    parent.add(seg);
    scarf.push(seg);
    parent = seg;
  }

  let face = 0;
  let phase = 0;
  let vy = 0;
  let grounded = true;
  const velocity = new THREE.Vector3();
  const wish = new THREE.Vector3();

  return {
    position,
    group,
    update(dt: number, input: PlayerInput, cameraYaw: number) {
      const speed = input.sitting ? 0 : input.sprint ? 6.2 : 3.15;
      const fx = Math.sin(cameraYaw);
      const fz = Math.cos(cameraYaw);
      const rx = -fz;
      const rz = fx;
      wish.set(fx * input.forward + rx * input.strafe, 0, fz * input.forward + rz * input.strafe);
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(speed);
      const k = 1 - Math.exp(-7 * dt);
      velocity.x += (wish.x - velocity.x) * k;
      velocity.z += (wish.z - velocity.z) * k;
      const nx = position.x + velocity.x * dt;
      const nz = position.z + velocity.z * dt;
      if (Math.hypot(nx, nz) < 98 && heightAt(nx, nz) > WATER_Y - 0.02) {
        position.x = nx;
        position.z = nz;
      }
      const ground = heightAt(position.x, position.z);
      if (input.jump && grounded && !input.sitting) {
        vy = 6.4;
        grounded = false;
      }
      vy -= 22 * dt;
      position.y += vy * dt;
      if (position.y <= ground) {
        position.y = ground;
        vy = 0;
        grounded = true;
      }
      const moving = Math.hypot(velocity.x, velocity.z);
      if (moving > 0.25 && !input.sitting) {
        const target = Math.atan2(velocity.x, velocity.z);
        let d = target - face;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        face += d * (1 - Math.exp(-10 * dt));
        phase += dt * (5.2 + moving);
      }
      group.position.copy(position);
      group.rotation.y = face;
      const swing = Math.sin(phase) * Math.min(moving / 2.2, 1);
      if (input.sitting) {
        hipL.rotation.x = 1.35;
        hipR.rotation.x = 1.22;
        shoulderL.rotation.x = 0.4;
        shoulderR.rotation.x = 0.25;
        bob.position.y = -0.46;
        bob.rotation.x = 0.12;
      } else {
        hipL.rotation.x = swing * 0.7;
        hipR.rotation.x = -swing * 0.7;
        shoulderL.rotation.x = -swing * 0.5;
        shoulderR.rotation.x = swing * 0.45;
        bob.position.y = Math.abs(Math.sin(phase)) * 0.045 * Math.min(moving, 1);
        bob.rotation.x = Math.min(moving / 10, 0.08);
      }
      const gust = state.gust;
      poncho.rotation.z = Math.sin(state.time * 1.2) * 0.08 * gust;
      poncho.rotation.x = Math.sin(state.time * 0.8) * 0.05 * gust + (input.sitting ? 0.15 : 0);
      scarf.forEach((seg, i) => {
        const amp = (0.18 + gust * 0.22) * (1 + i * 0.18);
        seg.rotation.x = Math.sin(state.time * 1.4 + i * 0.55) * amp;
        seg.rotation.z = Math.cos(state.time * 1.1 + i) * amp * 0.6;
      });
      return moving;
    },
  };
}

function joint(x: number, y: number, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);
  parent.add(g);
  return g;
}

function hang(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Group, y: number): void {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.castShadow = true;
  parent.add(mesh);
}
