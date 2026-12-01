export type AudioBus = {
  start: () => void;
  rift: () => void;
  setFire: (amount: number) => void;
};

export function createAudio(): AudioBus {
  let ctx: AudioContext | null = null;
  let fireGain: GainNode | null = null;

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

  return { start, rift, setFire };
}
