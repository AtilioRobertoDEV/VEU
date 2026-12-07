import { state } from './state';

export function createAudio() {
  let ctx: AudioContext | null = null;
  let windGain: GainNode | null = null;
  let rustle: GainNode | null = null;
  let started = false;

  function start(): void {
    if (started) {
      void ctx?.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    started = true;
    windGain = bed(ctx, 'lowpass', 640, 0.045);
    rustle = bed(ctx, 'bandpass', 1400, 0);
  }

  function bed(context: AudioContext, type: BiquadFilterType, freq: number, vol: number): GainNode {
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    let b = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b = b * 0.97 + w * 0.03;
      data[i] = b * 3;
    }
    const src = context.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    src.start();
    return gain;
  }

  let bird = 2;
  let footAmt = 0;
  let step = 0.2;
  function foot(amount: number): void {
    footAmt = amount;
  }
  function update(dt: number): void {
    if (!ctx || !windGain || !rustle) return;
    const now = ctx.currentTime;
    const g = 0.02 + state.gust * 0.045;
    windGain.gain.setTargetAtTime(g, now, 0.2);
    const walk = Math.min(1, footAmt) * 0.05;
    rustle.gain.setTargetAtTime((state.gust > 0.75 ? 0.02 : 0.004) + walk, now, 0.08);
    step -= dt * (1.2 + footAmt * 2.4);
    if (footAmt > 0.35 && step <= 0) {
      step = 0.28;
      chirp(180 + Math.random() * 90, 0.02);
    }
    bird -= dt;
    if (state.night < 0.4 && bird <= 0) {
      bird = 3 + Math.random() * 5;
      chirp(1200 + Math.random() * 900, 0.012);
    }
  }

  function chirp(freq: number, vol: number): void {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  return { start, update, foot };
}
