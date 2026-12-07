import * as THREE from 'three';
import { WATER_Y, heightAt, state } from './state';

export type PlayerInput = {
  forward: number;
  strafe: number;
  jump: boolean;
  sprint: boolean;
  sitting: boolean;
};

function joint(x: number, y: number, z: number, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function segment(radius: number, length: number, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const geo = new THREE.CapsuleGeometry(radius, Math.max(0.02, length - radius * 2), 5, 8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function cloakGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = 0.42 + t * 0.74;
    const flare = Math.sin(t * Math.PI) * 0.03;
    const r = 0.22 + (1 - t) * 0.36 + flare;
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 22, 0.42, Math.PI * 1.72);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const hem = Math.min(1, Math.max(0, (1.05 - y) / 0.9));
    const fold = Math.sin(ang * 6.0) * 0.02 * hem;
    const len = Math.hypot(x, z) || 1;
    pos.setX(i, x + (x / len) * fold);
    pos.setZ(i, z + (z / len) * fold);
  }
  geo.computeVertexNormals();
  return geo;
}

function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grd.addColorStop(0, 'rgba(40,24,10,0.62)');
  grd.addColorStop(0.4, 'rgba(40,24,10,0.32)');
  grd.addColorStop(1, 'rgba(40,24,10,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlayer(scene: THREE.Scene, x: number, z: number) {
  const position = new THREE.Vector3(x, heightAt(x, z), z);
  const group = new THREE.Group();
  group.frustumCulled = false;
  scene.add(group);

  const skin = new THREE.MeshLambertMaterial({ color: new THREE.Color('#e7b492') });
  const hairMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#3a2418') });
  const tunic = new THREE.MeshLambertMaterial({ color: new THREE.Color('#f3d7b4') });
  const pants = new THREE.MeshLambertMaterial({ color: new THREE.Color('#5c4638') });
  const bootMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#2c211b') });
  const cloakMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#c24b34'), side: THREE.DoubleSide });
  const lining = new THREE.MeshLambertMaterial({ color: new THREE.Color('#e6b45a'), side: THREE.DoubleSide });
  const hatMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#3a2c24') });
  const leather = new THREE.MeshLambertMaterial({ color: new THREE.Color('#6d4630') });
  const scarfMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#d15a32'), side: THREE.DoubleSide });
  const eyeWhite = new THREE.MeshLambertMaterial({ color: new THREE.Color('#f7f1e6') });
  const pupil = new THREE.MeshLambertMaterial({ color: new THREE.Color('#24160f') });

  const bob = new THREE.Group();
  group.add(bob);

  const hipL = joint(0.09, 0.78, 0, bob);
  const hipR = joint(-0.09, 0.78, 0, bob);
  segment(0.068, 0.36, pants, hipL);
  segment(0.068, 0.36, pants, hipR);
  const kneeL = joint(0, -0.36, 0, hipL);
  const kneeR = joint(0, -0.36, 0, hipR);
  segment(0.052, 0.26, pants, kneeL);
  segment(0.052, 0.26, pants, kneeR);
  const ankleL = joint(0, -0.26, 0, kneeL);
  const ankleR = joint(0, -0.26, 0, kneeR);
  segment(0.062, 0.16, bootMat, ankleL);
  segment(0.062, 0.16, bootMat, ankleR);
  for (const ankle of [ankleL, ankleR]) {
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), bootMat);
    toe.scale.set(1.15, 0.62, 1.35);
    toe.position.set(0, -0.07, 0.055);
    toe.castShadow = true;
    ankle.add(toe);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.066, 0.045, 8), tunic);
    cuff.position.y = -0.02;
    ankle.add(cuff);
  }

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.28, 5, 10), tunic);
  torso.position.y = 1.08;
  torso.castShadow = true;
  bob.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.05, 12), leather);
  belt.position.y = 0.9;
  bob.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.02), lining);
  buckle.position.set(0, 0.9, 0.15);
  bob.add(buckle);

  const cloak = new THREE.Mesh(cloakGeometry(), cloakMat);
  cloak.castShadow = true;
  bob.add(cloak);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.012, 6, 28, Math.PI * 1.7), lining);
  hem.rotation.x = Math.PI / 2;
  hem.rotation.z = 0.4;
  hem.position.y = 0.44;
  bob.add(hem);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.12), leather);
  pack.position.set(0, 1.14, -0.16);
  pack.castShadow = true;
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.13), new THREE.MeshLambertMaterial({ color: new THREE.Color('#5a3826') }));
  flap.position.set(0, 1.28, -0.16);
  const packBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.02), lining);
  packBuckle.position.set(0, 1.2, -0.23);
  const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.06), leather);
  satchel.position.set(0.2, 0.92, 0.08);
  satchel.rotation.z = 0.15;
  bob.add(pack, flap, packBuckle, satchel);

  const sleeve = new THREE.MeshLambertMaterial({ color: new THREE.Color('#a84832') });
  const shoulderL = joint(0.24, 1.22, 0.06, bob);
  const shoulderR = joint(-0.24, 1.22, 0.06, bob);
  segment(0.045, 0.24, sleeve, shoulderL);
  segment(0.045, 0.24, sleeve, shoulderR);
  const elbowL = joint(0, -0.24, 0, shoulderL);
  const elbowR = joint(0, -0.24, 0, shoulderR);
  segment(0.036, 0.2, skin, elbowL);
  segment(0.036, 0.2, skin, elbowR);
  for (const elbow of [elbowL, elbowR]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), skin);
    hand.position.y = -0.24;
    hand.castShadow = true;
    elbow.add(hand);
  }

  const headPivot = new THREE.Group();
  headPivot.position.y = 1.46;
  bob.add(headPivot);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), skin);
  skull.scale.set(1, 1.06, 1);
  skull.castShadow = true;
  headPivot.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), hairMat);
  hair.scale.set(1.02, 0.62, 1.05);
  hair.position.set(0, 0.05, -0.03);
  headPivot.add(hair);
  for (const side of [-1, 1]) {
    const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.08, 3, 6), hairMat);
    lock.position.set(side * 0.11, -0.02, -0.02);
    lock.rotation.z = side * 0.4;
    headPivot.add(lock);
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), eyeWhite);
    sclera.position.set(side * 0.05, 0.02, 0.132);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), pupil);
    iris.position.set(side * 0.05, 0.018, 0.162);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.01), hairMat);
    brow.position.set(side * 0.05, 0.055, 0.13);
    brow.rotation.z = side * -0.15;
    headPivot.add(sclera, iris, brow);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), skin);
  nose.scale.set(0.8, 0.7, 1.2);
  nose.position.set(0, -0.01, 0.14);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, 0.01), new THREE.MeshLambertMaterial({ color: new THREE.Color('#a85a48') }));
  mouth.position.set(0, -0.055, 0.135);
  headPivot.add(nose, mouth);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.028, 24), hatMat);
  brim.position.y = 0.16;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.16, 14), hatMat);
  crown.position.y = 0.26;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.155, 0.035, 14), lining);
  band.position.y = 0.18;
  brim.castShadow = true;
  crown.castShadow = true;
  headPivot.add(brim, crown, band);

  const scarf: THREE.Mesh[] = [];
  let parent: THREE.Object3D = bob;
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.018), scarfMat);
    seg.position.set(i === 0 ? 0.02 : 0, i === 0 ? 1.34 : -0.12, i === 0 ? 0.1 : 0);
    seg.castShadow = true;
    parent.add(seg);
    scarf.push(seg);
    parent = seg;
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 28),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, color: 0x1a100c }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  shadow.frustumCulled = false;
  scene.add(shadow);

  let face = 0;
  let phase = 0;
  let vy = 0;
  let grounded = true;
  const velocity = new THREE.Vector3();
  const wish = new THREE.Vector3();

  return {
    position,
    group,
    faceToward(angle: number) {
      face = angle;
      group.rotation.y = angle;
    },
    update(dt: number, input: PlayerInput, cameraYaw: number) {
      const speed = input.sitting ? 0 : input.sprint ? 6.2 : 3.15;
      const fx = Math.sin(cameraYaw);
      const fz = Math.cos(cameraYaw);
      const rx = -fz;
      const rz = fx;
      wish.set(fx * input.forward + rx * input.strafe, 0, fz * input.forward + rz * input.strafe);
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(speed);
      const k = 1 - Math.exp(-8 * dt);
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
        vy = 6.2;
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
      const stride = Math.min(moving / (input.sprint ? 5.4 : 2.8), 1);
      if (moving > 0.2 && !input.sitting) {
        const target = Math.atan2(velocity.x, velocity.z);
        let d = target - face;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        face += d * (1 - Math.exp(-10 * dt));
        phase += dt * (input.sprint ? 10.5 : 7.2);
      } else if (!input.sitting) {
        phase += dt * 1.4;
      }
      group.position.set(position.x, position.y, position.z);
      group.rotation.y = face;
      const swing = Math.sin(phase) * stride;
      const idle = input.sitting ? 0 : 1 - stride;
      if (input.sitting) {
        hipL.rotation.x = 1.25;
        hipR.rotation.x = 1.15;
        kneeL.rotation.x = -0.9;
        kneeR.rotation.x = -0.85;
        shoulderL.rotation.x = 0.35;
        shoulderR.rotation.x = 0.28;
        bob.position.y = -0.36;
        bob.rotation.x = 0.08;
        bob.rotation.z = 0;
        headPivot.rotation.x = -0.15;
        headPivot.rotation.y = Math.sin(state.time * 0.3) * 0.2;
      } else {
        hipL.rotation.x = swing * 0.95;
        hipR.rotation.x = -swing * 0.95;
        kneeL.rotation.x = Math.max(0, -swing) * 0.7;
        kneeR.rotation.x = Math.max(0, swing) * 0.7;
        shoulderL.rotation.x = -swing * 0.75;
        shoulderR.rotation.x = swing * 0.75;
        bob.position.y = 0;
        bob.rotation.x = stride * (input.sprint ? 0.14 : 0.06);
        bob.rotation.z = Math.sin(phase) * 0.045 * stride;
        headPivot.rotation.x = Math.sin(state.time * 0.55) * 0.04 * idle;
        headPivot.rotation.y = Math.sin(state.time * 0.32) * 0.28 * idle;
      }
      torso.scale.y = 1 + Math.sin(state.time * 1.7) * 0.015 * (input.sitting ? 0.4 : idle);
      const gust = state.gust;
      cloak.rotation.z = Math.sin(state.time * 1.15) * 0.035 * gust;
      cloak.rotation.x = Math.sin(state.time * 0.75) * 0.03 * gust + (input.sitting ? 0.12 : stride * 0.04);
      scarf.forEach((seg, i) => {
        const amp = (0.16 + gust * 0.28 + stride * 0.12) * (1 + i * 0.16);
        seg.rotation.x = Math.sin(state.time * 1.5 + i * 0.5) * amp;
        seg.rotation.z = Math.cos(state.time * 1.15 + i * 0.4) * amp * 0.55;
      });
      const spread = input.sitting ? 1.2 : 1;
      shadow.position.set(position.x, ground + 0.03, position.z);
      shadow.scale.set(spread, spread, spread);
      shadow.material.opacity = grounded ? 1 : 0.45;
      return moving;
    },
  };
}
