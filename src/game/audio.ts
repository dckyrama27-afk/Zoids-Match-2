/**
 * Procedural Web Audio API synthesizer for Iron Beast Arena.
 * Zero external audio assets required.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public unlock() {
    this.ensureContext();
  }

  public uiClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public servoDash() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    // Hydraulic hiss
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
    filter.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.17);

    // Servo whine
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.1);
    og.gain.setValueAtTime(0.035, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public swing(heavy = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 480 : 880, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 180 : 320, now + (heavy ? 0.18 : 0.1));
    filter.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.12 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.19 : 0.11));
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + (heavy ? 0.2 : 0.12));
  }

  public hit(intensity: 'light' | 'heavy' | 'launcher' | 'counter' = 'light') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = intensity === 'light' ? 0.16 : intensity === 'heavy' ? 0.25 : 0.3;

    // Low metal thump
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = intensity === 'launcher' ? 'sawtooth' : 'square';
    const startFreq = intensity === 'launcher' ? 210 : intensity === 'heavy' ? 145 : 190;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    og.gain.setValueAtTime(vol, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);

    // Metallic crunch noise
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(intensity === 'counter' ? 3600 : 2200, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.15);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.85, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.17);

    // Armor ring overtone on heavy/counter
    if (intensity === 'heavy' || intensity === 'counter' || intensity === 'launcher') {
      const ring = ctx.createOscillator();
      const rg = ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(intensity === 'launcher' ? 680 : 520, now);
      ring.frequency.exponentialRampToValueAtTime(intensity === 'launcher' ? 1120 : 290, now + 0.22);
      rg.gain.setValueAtTime(0.09, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      ring.connect(rg);
      rg.connect(ctx.destination);
      ring.start(now);
      ring.stop(now + 0.25);
    }
  }

  public block() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public parry() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crystalline metallic blue-spark harmonic chord
    const freqs = [980, 1480, 2220];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, now + 0.32);
      g.gain.setValueAtTime(0.12 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    });
  }

  public grappleLock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.linearRampToValueAtTime(260, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.25);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public overdriveBlast() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Charge-up turbine
    const charge = ctx.createOscillator();
    const cg = ctx.createGain();
    charge.type = 'sawtooth';
    charge.frequency.setValueAtTime(110, now);
    charge.frequency.exponentialRampToValueAtTime(640, now + 0.36);
    cg.gain.setValueAtTime(0.12, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    charge.connect(cg);
    cg.connect(ctx.destination);
    charge.start(now);
    charge.stop(now + 0.44);

    // Massive detonation boom at t+0.26s
    const boomTime = now + 0.26;
    const boom = ctx.createOscillator();
    const bg = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(140, boomTime);
    boom.frequency.exponentialRampToValueAtTime(28, boomTime + 0.65);
    bg.gain.setValueAtTime(0.32, boomTime);
    bg.gain.exponentialRampToValueAtTime(0.001, boomTime + 0.7);
    boom.connect(bg);
    bg.connect(ctx.destination);
    boom.start(boomTime);
    boom.stop(boomTime + 0.72);

    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(3200, boomTime);
    filt.frequency.exponentialRampToValueAtTime(160, boomTime + 0.55);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, boomTime);
    ng.gain.exponentialRampToValueAtTime(0.001, boomTime + 0.6);
    nSrc.connect(filt);
    filt.connect(ng);
    ng.connect(ctx.destination);
    nSrc.start(boomTime);
    nSrc.stop(boomTime + 0.62);
  }

  public roundBell() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [440, 880, 1320];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.14 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.75);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.78);
    });
  }

  public koDrop() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.85);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.92);
  }
}

export const sound = new SoundEngine();
