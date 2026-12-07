export function createAudio() {
  let ctx: AudioContext | null = null;
  let rain: GainNode | null = null;
  let city: GainNode | null = null;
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
    rain = bed(ctx, 'highpass', 900, 0.045);
    city = bed(ctx, 'lowpass', 280, 0.03);
    drone(ctx, 55, 0.012);
    drone(ctx, 82.4, 0.008);
    drone(ctx, 110, 0.004);
  }

  function bed(context: AudioContext, type: BiquadFilterType, freq: number, vol: number): GainNode {
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    let b = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b = b * 0.96 + w * 0.04;
      data[i] = b * 2.4;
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

  function drone(context: AudioContext, freq: number, vol: number): void {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    gain.gain.value = vol;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    osc.start();
  }

  let whoosh = 1.4;
  function update(dt: number, moving: number): void {
    if (!ctx || !rain || !city) return;
    const now = ctx.currentTime;
    rain.gain.setTargetAtTime(0.03 + moving * 0.01, now, 0.2);
    city.gain.setTargetAtTime(0.02 + Math.sin(now * 0.07) * 0.006, now, 0.4);
    whoosh -= dt;
    if (whoosh <= 0) {
      whoosh = 2.5 + Math.random() * 4;
      sweep(180 + Math.random() * 400);
    }
  }

  function sweep(freq: number): void {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + 1.4);
    filter.type = 'bandpass';
    filter.frequency.value = 500;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.02, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.6);
  }

  return { start, update };
}
