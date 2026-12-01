export type SceneMix = {
  dt: number;
  night: number;
  water: number;
  moving: boolean;
  sitting: boolean;
  music: boolean;
};

export type AudioBus = {
  start: () => void;
  rift: () => void;
  setFire: (amount: number) => void;
  setScene: (mix: SceneMix) => void;
};

export function createAudio(): AudioBus {
  let ctx: AudioContext | null = null;
  let fireGain: GainNode | null = null;
  let cricketGain: GainNode | null = null;
  let waterGain: GainNode | null = null;
  let droneGain: GainNode | null = null;
  let stepTimer = 0;
  let birdTimer = 1.2;

  function start(): void {
    if (ctx) {
      void ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx();
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = brown * 0.985 + white * 0.015;
      data[i] = brown * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 1.4);

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const fireSrc = ctx.createBufferSource();
    fireSrc.buffer = noise;
    fireSrc.loop = true;
    const fireFilter = ctx.createBiquadFilter();
    fireFilter.type = 'bandpass';
    fireFilter.frequency.value = 860;
    fireFilter.Q.value = 0.8;
    fireGain = ctx.createGain();
    fireGain.gain.value = 0;
    fireSrc.connect(fireFilter);
    fireFilter.connect(fireGain);
    fireGain.connect(ctx.destination);
    fireSrc.start();

    const cricket = loopNoise(ctx, 'highpass', 1800, 0.7);
    cricketGain = cricket.gain;
    const water = loopNoise(ctx, 'lowpass', 500, 0.4);
    waterGain = water.gain;
    droneGain = ctx.createGain();
    droneGain.gain.value = 0;
    droneGain.connect(ctx.destination);
    for (const freq of [146.8, 220, 329.6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = freq === 146.8 ? 0.5 : 0.22;
      osc.connect(g);
      g.connect(droneGain);
      osc.start();
    }
  }

  function loopNoise(context: AudioContext, type: BiquadFilterType, freq: number, q: number): { gain: GainNode } {
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = brown * 0.96 + white * 0.04;
      data[i] = brown * 2.4;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start();
    return { gain };
  }

  function rift(): void {
    if (!ctx) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(1800, now + 0.4);
    gain.connect(filter);
    filter.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
    for (const freq of [294, 440, 587]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 1.4);
    }
  }

  function setFire(amount: number): void {
    if (!fireGain || !ctx) return;
    const now = ctx.currentTime;
    fireGain.gain.cancelScheduledValues(now);
    fireGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(0.05, amount)), now + 0.25);
  }

  function setScene(mix: SceneMix): void {
    if (!ctx || !cricketGain || !waterGain || !droneGain) return;
    const now = ctx.currentTime;
    const glide = (node: GainNode, value: number) => {
      node.gain.cancelScheduledValues(now);
      node.gain.linearRampToValueAtTime(Math.max(0, value), now + 0.3);
    };
    glide(cricketGain, mix.night * 0.018);
    glide(waterGain, mix.water * 0.03);
    glide(droneGain, mix.music ? 0.02 : 0);
    stepTimer -= mix.dt;
    if (mix.moving && !mix.sitting && stepTimer <= 0) {
      stepTimer = 0.46;
      blip(180, 0.012, 0.05);
    }
    birdTimer -= mix.dt;
    if (mix.night < 0.35 && birdTimer <= 0) {
      birdTimer = 2.4 + Math.random() * 4.5;
      blip(1400 + Math.random() * 800, 0.008, 0.12);
      blip(1800 + Math.random() * 400, 0.006, 0.09);
    }
  }

  function blip(freq: number, gainValue: number, dur: number): void {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  return { start, rift, setFire, setScene };
}
