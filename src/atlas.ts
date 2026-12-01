import * as THREE from 'three';

const CANDIDATES = Array.from(
  " ·.'`^\",:;~-+il!|?/\\()1{}[]tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
);

export async function createGlyphAtlas(): Promise<{ texture: THREE.CanvasTexture; count: number }> {
  await document.fonts.load('500 64px "IBM Plex Mono"');
  await document.fonts.load('400 64px "IBM Plex Mono"');

  const cell = 64;
  const scratch = document.createElement('canvas');
  scratch.width = cell;
  scratch.height = cell;
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D indisponível');

  const unique = [...new Set(CANDIDATES)].filter((ch) => ch !== '\n');
  const measured: { ch: string; cov: number; image: ImageData }[] = [];

  for (const ch of unique) {
    ctx.clearRect(0, 0, cell, cell);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillStyle = '#fff';
    ctx.font = '500 50px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch === ' ' ? '' : ch, cell / 2, cell / 2 + 1);
    const image = ctx.getImageData(0, 0, cell, cell);
    let cov = 0;
    for (let i = 0; i < image.data.length; i += 4) cov += image.data[i];
    cov /= 255 * cell * cell;
    measured.push({ ch, cov, image });
  }

  measured.sort((a, b) => a.cov - b.cov);
  const picked: typeof measured = [];
  for (const entry of measured) {
    const prev = picked[picked.length - 1];
    if (!prev || entry.cov - prev.cov >= 0.012) picked.push(entry);
  }
  if (picked.length < 8) {
    picked.splice(0, picked.length, ...measured.filter((_, i) => i % 2 === 0));
  }

  const atlas = document.createElement('canvas');
  atlas.width = cell * picked.length;
  atlas.height = cell;
  const actx = atlas.getContext('2d');
  if (!actx) throw new Error('Canvas 2D indisponível');
  picked.forEach((entry, i) => {
    actx.putImageData(entry.image, i * cell, 0);
  });

  const texture = new THREE.CanvasTexture(atlas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;

  return { texture, count: picked.length };
}
