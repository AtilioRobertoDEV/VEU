export type Hud = {
  setStatus: (time: string, veil: string, cell: string, quality: string) => void;
  setLore: (text: string) => void;
  setPhoto: (on: boolean) => void;
  update: (dt: number) => void;
  dismissIntro: () => void;
  onStart: (fn: () => void) => void;
};

export function createHud(): Hud {
  const intro = document.getElementById('intro')!;
  const loreEl = document.getElementById('lore')!;
  const stTime = document.getElementById('st-time')!;
  const stVeil = document.getElementById('st-veil')!;
  const stCell = document.getElementById('st-cell')!;
  const stQuality = document.getElementById('st-quality')!;
  let target = '';
  let shown = '';
  let alpha = 0;
  let fading = false;
  let started = false;
  let startFn: () => void = () => {};

  const dismissIntro = () => {
    if (started) return;
    started = true;
    intro.classList.add('hide');
    startFn();
  };

  intro.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    dismissIntro();
  });

  return {
    setStatus(time, veil, cell, quality) {
      stTime.textContent = time;
      stVeil.textContent = veil;
      stCell.textContent = cell;
      stQuality.textContent = quality;
    },
    setLore(text: string) {
      target = text;
    },
    setPhoto(on: boolean) {
      document.body.classList.toggle('photo', on);
    },
    update(dt: number) {
      if (target !== shown) fading = true;
      if (fading) {
        alpha += (0 - alpha) * (1 - Math.exp(-8 * dt));
        if (alpha < 0.05) {
          shown = target;
          loreEl.textContent = shown;
          fading = false;
        }
      } else {
        const goal = target ? 1 : 0;
        alpha += (goal - alpha) * (1 - Math.exp(-5 * dt));
      }
      loreEl.style.opacity = String(alpha);
    },
    dismissIntro,
    onStart(fn: () => void) {
      startFn = fn;
    },
  };
}
