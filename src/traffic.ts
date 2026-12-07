import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

type Rider = {
  object: THREE.Object3D;
  lane: number;
  altitude: number;
  offset: number;
  speed: number;
  air: boolean;
  trail: THREE.Mesh[];
};

function glow(root: THREE.Object3D, color: string, intensity = 0.55): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.material = list.map((material) => {
      const mat = (material as THREE.MeshStandardMaterial).clone();
      if (mat.map) {
        mat.emissiveMap = mat.map;
        mat.emissive = new THREE.Color(color);
        mat.emissiveIntensity = intensity;
        mat.color = new THREE.Color('#101218');
      }
      return mat;
    });
  });
}

async function load(url: string): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
}

export async function createTraffic(scene: THREE.Scene) {
  const files = ['./models/vehicles/sedan.glb', './models/vehicles/taxi.glb', './models/vehicles/police.glb', './models/vehicles/race-future.glb'];
  const templates = await Promise.all(files.map(load));
  const colors = ['#ff3355', '#ffd23a', '#35e1ff', '#d16bff'];
  const riders: Rider[] = [];
  const fitLength = (model: THREE.Object3D, meters: number) => {
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.z, 0.01);
    model.scale.setScalar(meters / longest);
  };
  const lanes = [-6.2, -2.1, 2.1, 6.2];
  const alts = [6.8, 11.5, 17];
  for (let i = 0; i < 14; i++) {
    const air = i >= 6;
    const tpl = templates[air ? 3 : i % 3].clone(true);
    fitLength(tpl, air ? 6.2 : 4.4);
    const color = colors[i % colors.length];
    glow(tpl, color, air ? 1.35 : 0.45);
    const nose = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.2, 0.35),
      new THREE.MeshBasicMaterial({ color }),
    );
    nose.position.set(0, 0.55, 1.6);
    tpl.add(nose);
    scene.add(tpl);
    const trail: THREE.Mesh[] = [];
    for (let k = 0; k < 6; k++) {
      const bit = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 0.16),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 - k * 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
      );
      bit.rotation.y = Math.PI / 2;
      bit.position.set(0, -20, 0);
      scene.add(bit);
      trail.push(bit);
    }
    riders.push({
      object: tpl,
      lane: air ? [-3.5, 0.4, 4.2][i % 3] : lanes[i % lanes.length],
      altitude: air ? alts[i % alts.length] : 0.45,
      offset: i * 17,
      speed: air ? 16 + (i % 3) * 5 : 9 + (i % 4) * 2,
      air,
      trail,
    });
  }
  const hover = templates[3].clone(true);
  fitLength(hover, 6.4);
  glow(hover, '#35e1ff', 1.6);
  hover.position.set(1.1, 8.2, 24);
  scene.add(hover);
  for (let k = 0; k < 5; k++) {
    const bit = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.14),
      new THREE.MeshBasicMaterial({ color: '#35e1ff', transparent: true, opacity: 0.55 - k * 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    bit.rotation.y = Math.PI / 2;
    bit.position.set(1.1, 8.1, 24 - (k + 1) * 2.2);
    scene.add(bit);
  }
  return {
    update(time: number) {
      for (const rider of riders) {
        const along = rider.offset + time * rider.speed;
        const z = (along % 96) + 8;
        const x = rider.lane + (rider.air ? Math.sin(time * 0.3 + rider.offset) * 2 : 0);
        const y = rider.altitude + (rider.air ? Math.sin(time * 0.8 + rider.offset) * 0.8 : 0);
        rider.object.position.set(x, y, z);
        rider.object.rotation.y = rider.speed > 0 ? 0 : Math.PI;
        rider.trail.forEach((bit, k) => {
          bit.position.set(x, y + 0.35, z - (k + 1) * 2.3);
          bit.rotation.y = Math.PI / 2;
        });
      }
    },
  };
}
