export interface AudioConfig {
  soundEnabled: boolean;
  musicEnabled: boolean;
  masterVolume: number;
}

export type AudioContextFactory = () => AudioContext | null;

const defaultAudioContextFactory: AudioContextFactory = () => {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
};

export class SoundSynth {
  private readonly createContext: AudioContextFactory;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private config: AudioConfig;
  private disposed = false;

  constructor(
    initialConfig: Partial<AudioConfig> = {},
    createContext: AudioContextFactory = defaultAudioContextFactory
  ) {
    this.createContext = createContext;
    this.config = {
      soundEnabled: initialConfig.soundEnabled ?? true,
      musicEnabled: initialConfig.musicEnabled ?? false,
      masterVolume: initialConfig.masterVolume ?? 0.7,
    };
  }

  public updateConfig(next: Partial<AudioConfig>): void {
    this.config = { ...this.config, ...next };
    if (this.masterGain && this.ctx) {
      const vol = this.config.soundEnabled ? Math.max(0, Math.min(1, this.config.masterVolume)) : 0;
      this.masterGain.gain.setValueAtTime(vol, this.ctx.currentTime);
    }
    if (!this.config.musicEnabled || !this.config.soundEnabled) {
      this.stopMusic();
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  public playLaser(): void {
    this.playTone({ type: 'sawtooth', startFreq: 780, endFreq: 260, duration: 0.08, gain: 0.12 });
  }

  public playHit(): void {
    this.playTone({ type: 'sine', startFreq: 620, endFreq: 840, duration: 0.045, gain: 0.1 });
  }

  public playMistake(): void {
    this.playTone({ type: 'sawtooth', startFreq: 170, endFreq: 110, duration: 0.11, gain: 0.16 });
  }

  public playDestroy(): void {
    this.playTone({ type: 'triangle', startFreq: 420, endFreq: 960, duration: 0.14, gain: 0.18 });
  }

  public playCombo(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.masterGain) {
      return;
    }
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.masterGain!, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: 0.09,
        gain: 0.12,
        delay: idx * 0.045,
      });
    });
  }

  public playShieldDamage(): void {
    this.playTone({ type: 'square', startFreq: 140, endFreq: 55, duration: 0.22, gain: 0.22 });
  }

  public playGameOver(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.masterGain) {
      return;
    }
    const notes = [392, 349.23, 293.66, 220];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.masterGain!, {
        type: 'sawtooth',
        startFreq: freq,
        endFreq: freq * 0.92,
        duration: 0.16,
        gain: 0.13,
        delay: idx * 0.12,
      });
    });
  }

  public playButton(): void {
    this.playTone({ type: 'sine', startFreq: 520, endFreq: 680, duration: 0.04, gain: 0.08 });
  }

  public startMusic(): void {
    if (this.disposed || !this.config.musicEnabled || !this.config.soundEnabled) {
      return;
    }
    if (this.musicTimer !== null) {
      return;
    }
    const bassline = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    this.musicTimer = setInterval(() => {
      if (!this.config.musicEnabled || !this.config.soundEnabled || this.disposed) {
        this.stopMusic();
        return;
      }
      const freq = bassline[this.musicStep % bassline.length] ?? 110;
      this.musicStep++;
      this.playTone({ type: 'triangle', startFreq: freq, endFreq: freq, duration: 0.22, gain: 0.045 });
    }, 320);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public isMusicPlaying(): boolean {
    return this.musicTimer !== null;
  }

  public stopAll(): void {
    this.stopMusic();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopAll();
    if (this.ctx && typeof this.ctx.close === 'function') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.masterGain = null;
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) {
      return null;
    }
    if (!this.ctx) {
      this.ctx = this.createContext();
      if (this.ctx) {
        this.masterGain = this.ctx.createGain();
        const vol = this.config.soundEnabled ? Math.max(0, Math.min(1, this.config.masterVolume)) : 0;
        this.masterGain.gain.setValueAtTime(vol, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    return this.ctx;
  }

  private preparePlayback(): AudioContext | null {
    if (!this.config.soundEnabled || this.config.masterVolume <= 0 || this.disposed) {
      return null;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return null;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    return ctx;
  }

  private playTone(opts: {
    type: OscillatorType;
    startFreq: number;
    endFreq: number;
    duration: number;
    gain: number;
  }): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.masterGain) {
      return;
    }
    this.scheduleOsc(ctx, this.masterGain, { ...opts, delay: 0 });
  }

  private scheduleOsc(
    ctx: AudioContext,
    destination: AudioNode,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      duration: number;
      gain: number;
      delay: number;
    }
  ): void {
    const startAt = ctx.currentTime + opts.delay;
    const endAt = startAt + opts.duration;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, startAt);
    if (opts.endFreq !== opts.startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), endAt);
    }

    env.gain.setValueAtTime(opts.gain, startAt);
    env.gain.exponentialRampToValueAtTime(0.001, endAt);

    osc.connect(env);
    env.connect(destination);
    osc.start(startAt);
    osc.stop(endAt);
  }
}
