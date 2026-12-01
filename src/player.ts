import * as THREE from 'three';
import { trunks } from './foliage';
import { PLAY_RADIUS, WATER_Y, heightAt } from './height';
import { angleDelta, clamp } from './math';

export type PlayerInput = {
  forward: number;
  strafe: number;
  jump: boolean;
  sprint: boolean;
  sitting: boolean;
};

export type Player = {
  position: THREE.Vector3;
  yaw: number;
  update: (dt: number, input: PlayerInput, cameraYaw: number) => void;
  lantern: THREE.PointLight;
  group: THREE.Group;
};

export function createPlayer(scene: THREE.Scene, x: number, z: number, yaw: number): Player {
  const position = new THREE.Vector3(x, heightAt(x, z), z);
  const group = new THREE.Group();
  scene.add(group);

  const skin = new THREE.MeshLambertMaterial({ color: new THREE.Color('#e0a878') });
  const cloakMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#c73c28'), side: THREE.DoubleSide });
  const shirt = new THREE.MeshLambertMaterial({ color: new THREE.Color('#edd8bf') });
  const cloth = new THREE.MeshLambertMaterial({ color: new THREE.Color('#2a3036') });
  const hatMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#2c241e') });
  const bandMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#e0b15a') });
  const eyeMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#1a1412') });

  const bob = new THREE.Group();
  group.add(bob);

  const legGeo = new THREE.CapsuleGeometry(0.07, 0.34, 2, 6);
  const legL = pivot(0.11, 0.86, 0, bob);
  const legR = pivot(-0.11, 0.86, 0, bob);
  hang(legGeo, cloth, legL, -0.26);
  hang(legGeo, cloth, legR, -0.26);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.28, 2, 7), shirt);
  torso.position.y = 1.12;
  bob.add(torso);

  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.78, 7, 1, true), cloakMat);
  cloak.position.y = 1.08;
  bob.add(cloak);
  const scarfMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#9a3424'), side: THREE.DoubleSide });
  const scarf: THREE.Mesh[] = [];
  let scarfParent: THREE.Object3D = bob;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.02), scarfMat);
    seg.position.set(i === 0 ? 0.02 : 0, i === 0 ? 1.38 : -0.16, 0.1);
    scarfParent.add(seg);
    scarf.push(seg);
    scarfParent = seg;
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), skin);
  head.position.y = 1.52;
  bob.add(head);
  const eyeGeo = new THREE.SphereGeometry(0.028, 5, 4);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.055, 0.02, 0.14);
  eyeR.position.set(-0.055, 0.02, 0.14);
  head.add(eyeL, eyeR);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.028, 10), hatMat);
  brim.position.y = 1.66;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.155, 0.16, 8), hatMat);
  crown.position.y = 1.75;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.035, 8), bandMat);
  band.position.y = 1.69;
  bob.add(brim, crown, band);

  const armGeo = new THREE.CapsuleGeometry(0.055, 0.28, 2, 5);
  const armL = pivot(0.24, 1.28, 0, bob);
  const armR = pivot(-0.24, 1.28, 0, bob);
  hang(armGeo, skin, armL, -0.22);
  hang(armGeo, skin, armR, -0.22);

  const lantern = new THREE.Group();
  lantern.position.set(0, -0.42, 0.08);
  armR.add(lantern);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.12), hatMat);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 6),
    new THREE.MeshLambertMaterial({
      color: new THREE.Color('#2a1a0c'),
      emissive: new THREE.Color('#ffd7a2'),
      emissiveIntensity: 3.2,
    }),
  );
  bulb.position.y = 0.02;
  lantern.add(housing, bulb);

  const light = new THREE.PointLight('#ffc48a', 18, 12, 2);
  light.position.y = 0.04;
  lantern.add(light);

  const halo = glowSprite();
  halo.position.y = 0.04;
  halo.userData.noRim = true;
  lantern.add(halo);

  const outlined: THREE.Mesh[] = [];
  bob.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m !== bulb && m !== housing && !m.userData.noRim) outlined.push(m);
  });
  for (const mesh of outlined) addRim(mesh);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  let face = yaw;
  let phase = 0;
  let swayT = 0;
  let vy = 0;
  let grounded = true;
  let coyote = 0;
  let jumpBuffer = 0;

  const wish = new THREE.Vector3();
  const velocity = new THREE.Vector3();

  return {
    position,
    get yaw() {
      return face;
    },
    lantern: light,
    group,
    update(dt, input, cameraYaw) {
      const speed = input.sitting ? 0 : input.sprint ? 7.2 : 3.6;
      const fx = Math.sin(cameraYaw);
      const fz = Math.cos(cameraYaw);
      const rx = fz;
      const rz = -fx;
      wish.set(fx * input.forward + rx * input.strafe, 0, fz * input.forward + rz * input.strafe);
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(speed);
      const blend = 1 - Math.exp(-8 * dt);
      velocity.x = THREE.MathUtils.lerp(velocity.x, wish.x, blend);
      velocity.z = THREE.MathUtils.lerp(velocity.z, wish.z, blend);

      let nx = position.x + velocity.x * dt;
      let nz = position.z + velocity.z * dt;
      const radial = Math.hypot(nx, nz);
      if (radial > PLAY_RADIUS) {
        nx *= PLAY_RADIUS / radial;
        nz *= PLAY_RADIUS / radial;
      }
      if (heightAt(nx, nz) >= WATER_Y - 0.05) {
        position.x = nx;
        position.z = nz;
      }
      for (const t of trunks) {
        const dx = position.x - t.x;
        const dz = position.z - t.z;
        const dist = Math.hypot(dx, dz);
        const min = t.r + 0.28;
        if (dist < min && dist > 0.0001) {
          position.x = t.x + (dx / dist) * min;
          position.z = t.z + (dz / dist) * min;
        }
      }

      if (input.jump) jumpBuffer = 0.14;
      else jumpBuffer = Math.max(0, jumpBuffer - dt);

      const ground = heightAt(position.x, position.z);
      if (position.y <= ground + 0.02) {
        position.y = ground;
        if (vy < 0) vy = 0;
        grounded = true;
        coyote = 0.12;
      } else {
        grounded = false;
        coyote -= dt;
      }
      if (jumpBuffer > 0 && coyote > 0) {
        vy = 8.5;
        grounded = false;
        coyote = 0;
        jumpBuffer = 0;
      }
      vy -= 30 * dt;
      position.y += vy * dt;
      if (position.y < ground) {
        position.y = ground;
        vy = 0;
        grounded = true;
      }

      const moving = Math.hypot(velocity.x, velocity.z);
      if (moving > 0.4) {
        const target = Math.atan2(velocity.x, velocity.z);
        face += angleDelta(face, target) * (1 - Math.exp(-12 * dt));
        phase += dt * (6.5 + moving * 0.55);
      }
      group.position.copy(position);
      group.rotation.y = face;

      swayT += dt;
      const swing = Math.sin(phase) * clamp(moving / 2.6, 0, 1);
      const air = grounded ? 0 : 1;
      if (input.sitting) {
        legL.rotation.x = 1.35;
        legR.rotation.x = 1.25;
        armL.rotation.x = 0.45;
        armR.rotation.x = 0.3;
        bob.position.y = -0.48;
        bob.rotation.x = 0.18;
      } else {
        legL.rotation.x = THREE.MathUtils.lerp(swing * 0.8, -0.45, air);
        legR.rotation.x = THREE.MathUtils.lerp(-swing * 0.8, 0.3, air);
        armL.rotation.x = THREE.MathUtils.lerp(-swing * 0.6, -0.7, air);
        armR.rotation.x = THREE.MathUtils.lerp(swing * 0.5, -0.35, air * 0.4);
        bob.position.y = grounded ? Math.abs(Math.sin(phase)) * 0.06 * clamp(moving / 2.4, 0, 1) : 0;
        bob.rotation.x = clamp(moving / 9, 0, 0.1);
      }
      const breathe = 1 + Math.sin(swayT * 1.4) * 0.02;
      torso.scale.y = breathe;
      cloak.rotation.x = Math.sin(swayT * 0.9) * 0.07 + (input.sitting ? 0.12 : moving * 0.03);
      cloak.rotation.z = Math.sin(swayT * 1.15) * 0.1;
      scarf.forEach((seg, i) => {
        const amp = (input.sitting ? 0.2 : 0.38) * (1 + i * 0.22);
        seg.rotation.x = Math.sin(swayT * 1.5 + i * 0.6) * amp;
        seg.rotation.z = Math.cos(swayT * 1.15 + i * 0.45) * amp * 0.65;
      });

      shadow.position.set(position.x, ground + 0.03, position.z);
      const mat = shadow.material as THREE.MeshBasicMaterial;
      mat.opacity = grounded ? 0.3 : 0.12;
      const sc = grounded ? 1 : 1.25;
      shadow.scale.setScalar(sc);

      light.intensity = 6.5 + Math.sin(phase * 0.5) * 0.4;
    },
  };
}

function pivot(x: number, y: number, z: number, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function hang(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Group, y: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

const rimMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: {},
  vertexShader: /* glsl */ `
    void main() {
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    void main() {
      gl_FragColor = vec4(0.42, 0.15, 0.04, 1.0);
      #include <colorspace_fragment>
    }
  `,
});

function addRim(mesh: THREE.Mesh): void {
  const rim = new THREE.Mesh(mesh.geometry, rimMat);
  rim.scale.setScalar(1.07);
  rim.renderOrder = 1;
  mesh.add(rim);
}

function glowSprite(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.xy += position.xy * 0.62;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float a = smoothstep(0.5, 0.05, length(vUv - 0.5));
        gl_FragColor = vec4(vec3(2.6, 1.2, 0.42), a);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  return mesh;
}
