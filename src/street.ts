import * as THREE from 'three';

const NEON = ['#ff2bd6', '#35f0ff', '#ffb703', '#ff3355', '#8a7dff', '#7cffc4'];

function canvasSign(lines: string[], color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 640;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#07080c';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = color;
  g.lineWidth = 10;
  g.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 78px "WenQuanYi Micro Hei", "Noto Sans CJK JP", "Droid Sans Fallback", sans-serif';
  const chars = Array.from(lines.join(''));
  const step = Math.min(92, (canvas.height - 80) / Math.max(1, chars.length));
  const start = canvas.height / 2 - ((chars.length - 1) * step) / 2;
  chars.forEach((ch, i) => g.fillText(ch, canvas.width / 2, start + i * step));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function signMaterial(tex: THREE.CanvasTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: tex }, uTime: { value: 0 }, uGain: { value: 3.6 } },
    transparent: true,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tMap; uniform float uTime; uniform float uGain; varying vec2 vUv;
      void main(){
        vec3 tex = texture2D(tMap, vUv).rgb;
        float ink = max(tex.r, max(tex.g, tex.b));
        float flick = 0.82 + 0.18 * sin(uTime * 5.0 + vUv.y * 18.0);
        vec3 col = tex * mix(0.04, uGain, smoothstep(0.12, 0.4, ink)) * flick;
        if (ink < 0.06) discard;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function shopMaterial(kind: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uKind: { value: kind } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv; uniform float uTime; uniform float uKind;
      void main(){
        vec3 wall = vec3(0.015, 0.016, 0.02);
        float frame = smoothstep(0.06, 0.1, vUv.x) * smoothstep(0.94, 0.9, vUv.x);
        frame *= smoothstep(0.05, 0.1, vUv.y) * smoothstep(0.96, 0.9, vUv.y);
        vec3 warm = vec3(1.15, 0.55, 0.22);
        vec3 cool = vec3(0.35, 0.85, 1.2);
        vec3 mag = vec3(1.3, 0.28, 0.7);
        vec3 glow = uKind < 0.5 ? warm : uKind < 1.5 ? cool : uKind < 2.5 ? mag : vec3(1.1, 0.85, 0.35);
        float counter = smoothstep(0.42, 0.38, vUv.y) * smoothstep(0.18, 0.24, vUv.y);
        float lamp = 0.0;
        for (int i = 0; i < 3; i++) {
          vec2 c = vec2(0.25 + float(i) * 0.25, 0.78);
          lamp += smoothstep(0.06, 0.0, length(vUv - c));
        }
        float bottles = smoothstep(0.55, 0.62, vUv.y) * smoothstep(0.72, 0.66, vUv.y);
        bottles *= smoothstep(0.04, 0.0, abs(fract(vUv.x * 14.0) - 0.5));
        vec3 interior = glow * 0.62;
        interior += glow * counter * 0.35;
        interior += vec3(1.6, 0.9, 0.45) * lamp;
        interior += glow * bottles * 1.4;
        float scan = 0.9 + 0.1 * sin(vUv.y * 40.0 + uTime * 2.0);
        vec3 col = mix(wall, interior * scan, frame);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function billboardMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv; uniform float uTime; uniform vec3 uColor;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      void main(){
        vec2 cell = vec2(floor(vUv.x * 26.0), floor(vUv.y * 10.0));
        vec2 f = fract(vec2(vUv.x * 26.0, vUv.y * 10.0));
        float gap = smoothstep(0.08, 0.2, f.x) * smoothstep(0.92, 0.8, f.x);
        gap *= smoothstep(0.12, 0.28, f.y) * smoothstep(0.88, 0.72, f.y);
        float id = hash(cell);
        float sweep = fract(vUv.x * 0.35 - uTime * 0.18 + id);
        float on = step(0.42, fract(id + sweep));
        vec3 c = mix(uColor, vec3(1.0, 0.86, 0.45), step(0.82, id));
        vec3 col = c * on * gap * 1.7;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function holoMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv; uniform float uTime; uniform vec3 uColor;
      void main(){
        float scan = 0.45 + 0.55 * abs(sin(vUv.y * 48.0 - uTime * 3.0));
        float body = smoothstep(0.46, 0.28, abs(vUv.x - 0.5));
        body *= smoothstep(0.08, 0.22, vUv.y) * smoothstep(0.96, 0.72, vUv.y);
        float head = smoothstep(0.12, 0.02, length(vUv - vec2(0.5, 0.78)));
        float a = max(body * 0.7, head) * scan;
        gl_FragColor = vec4(uColor, a * 0.9);
      }`,
  });
}

const WORDS = [
  ['RAMEN', '夜市'],
  ['CHUVA', '雨'],
  ['LÚMEN', '霓虹'],
  ['NOITE', '酒'],
  ['ABERTO', '電'],
  ['SUL', '龍'],
];

export function buildStreet(city: THREE.Group): void {
  const awningMat = [
    new THREE.MeshStandardMaterial({ color: '#6a2038', roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: '#1a3a44', roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: '#3a2a10', roughness: 0.7 }),
  ];
  const boxMat = new THREE.MeshStandardMaterial({ color: '#12141a', roughness: 0.55, metalness: 0.35 });
  let shop = 0;
  for (let i = 0; i < 10; i++) {
    for (const side of [1, -1]) {
      const z = 10 + i * 16;
      const face = side * 13.6;
      const kind = shop % 4;
      const yaw = side > 0 ? Math.PI / 2 + 0.55 : -Math.PI / 2 - 0.55;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.2), shopMaterial(kind));
      front.position.set(face, 1.65, z);
      front.rotation.y = yaw;
      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 4.4), awningMat[kind % 3]);
      awning.position.set(face - side * 0.85, 3.15, z);
      const pair = WORDS[shop % WORDS.length];
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 3.8), signMaterial(canvasSign(pair, NEON[shop % NEON.length])));
      sign.position.set(side * 6.4, 2.15, z - 1.5);
      sign.rotation.y = side > 0 ? Math.PI * 0.78 : -Math.PI * 0.78;
      const vend = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.75, 0.6), boxMat);
      vend.position.set(side * 8.4, 0.88, z + 3.2);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.72), billboardMaterial(NEON[(shop + 2) % NEON.length]));
      screen.position.set(side * 8.05, 1.15, z + 3.2);
      screen.rotation.y = side > 0 ? Math.PI * 0.7 : -Math.PI * 0.7;
      city.add(front, awning, sign, vend, screen);
      if (i % 2 === 0) {
        const board = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4), billboardMaterial(NEON[(shop + 1) % NEON.length]));
        board.position.set(side * 11.5, i % 4 === 0 ? 8.2 : 12.4, z + 2);
        board.rotation.y = yaw;
        city.add(board);
      }
      if (i % 2 === 0) {
        const holo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.6), holoMaterial(NEON[shop % NEON.length]));
        holo.position.set(side * 2.3, 1.5, z - 2);
        holo.rotation.y = side > 0 ? 2.5 : -2.5;
        city.add(holo);
      }
      if (i % 3 === 1) {
        const kiosk = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.25, 1.8), boxMat);
        kiosk.position.set(side * 9.2, 1.12, z - 5);
        const hatch = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.15), shopMaterial((kind + 1) % 4));
        hatch.position.set(side * 8.4, 1.25, z - 4.4);
        hatch.rotation.y = yaw;
        city.add(kiosk, hatch);
      }
      shop++;
    }
  }
  for (const side of [1, -1]) {
    const front = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.1), shopMaterial(side > 0 ? 0 : 2));
    front.position.set(side * 7.4, 1.6, side > 0 ? 15 : 19);
    front.rotation.y = side > 0 ? 2.55 : -2.55;
    city.add(front);
  }
}
