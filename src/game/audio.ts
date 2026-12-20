import { GameEvent } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const length = this.ctx.sampleRate * 0.5;
    const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public handleEvents(events: GameEvent[]) {
    while (events.length > 0) {
      const ev = events.shift()!;
      if (this.muted || !this.ctx || this.ctx.state !== 'running') continue;
      this.play(ev.type);
    }
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0
  ) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, freq: number, q: number, gainPeak: number, delay = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public play(type: GameEvent['type']) {
    const jitter = 0.92 + Math.random() * 0.16;
    switch (type) {
      case 'jump':
        this.tone('sine', 190 * jitter, 460 * jitter, 0.16, 0.11);
        break;
      case 'land':
        this.tone('triangle', 120 * jitter, 52, 0.11, 0.12);
        this.noise(0.09, 320, 1.4, 0.08);
        break;
      case 'attack_swing':
        this.noise(0.11, 1400 * jitter, 2.2, 0.11);
        this.tone('sawtooth', 260 * jitter, 120, 0.09, 0.045);
        break;
      case 'low_attack':
        this.noise(0.14, 1800 * jitter, 2.5, 0.13);
        this.tone('triangle', 340 * jitter, 140, 0.13, 0.08);
        break;
      case 'fire_cast':
        this.noise(0.26, 650 * jitter, 1.2, 0.18);
        this.tone('sawtooth', 420 * jitter, 160, 0.24, 0.09);
        break;
      case 'special_cast':
        this.tone('sine', 220, 880, 0.26, 0.14);
        this.tone('sawtooth', 140, 75, 0.62, 0.12, 0.08);
        this.noise(0.6, 980, 0.9, 0.2, 0.06);
        break;
      case 'hit_light':
        this.tone('square', 220 * jitter, 75, 0.1, 0.14);
        this.noise(0.09, 950 * jitter, 1.1, 0.18);
        break;
      case 'hit_heavy':
        this.tone('sawtooth', 170 * jitter, 42, 0.22, 0.2);
        this.noise(0.18, 520 * jitter, 0.8, 0.24);
        break;
      case 'block':
        this.tone('triangle', 760 * jitter, 320, 0.12, 0.14);
        this.tone('sine', 1180 * jitter, 580, 0.09, 0.08);
        break;
      case 'monster_roar':
        this.tone('sawtooth', 135, 58, 0.36, 0.15);
        this.noise(0.32, 340, 1.5, 0.16);
        break;
      case 'ko':
        this.tone('sawtooth', 180, 42, 0.55, 0.22);
        this.noise(0.45, 420, 0.6, 0.24);
        this.tone('sine', 520, 180, 0.42, 0.12, 0.05);
        break;
      case 'round_start':
        this.tone('triangle', 330, 440, 0.18, 0.13);
        this.tone('triangle', 440, 660, 0.24, 0.14, 0.12);
        break;
      case 'victory':
        this.tone('triangle', 392, 392, 0.16, 0.14, 0);
        this.tone('triangle', 494, 494, 0.16, 0.14, 0.13);
        this.tone('triangle', 587, 587, 0.18, 0.14, 0.26);
        this.tone('triangle', 784, 784, 0.42, 0.16, 0.4);
        break;
      case 'defeat':
        this.tone('sawtooth', 310, 260, 0.22, 0.12, 0);
        this.tone('sawtooth', 260, 190, 0.28, 0.12, 0.2);
        this.tone('sawtooth', 190, 95, 0.5, 0.14, 0.44);
        break;
      default:
        break;
    }
  }
}
