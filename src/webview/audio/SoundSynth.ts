import type { KeystrokeSoundProfile } from '../../shared/types';

export interface AudioConfig {
  soundEnabled: boolean;
  musicEnabled: boolean;
  masterVolume: number;
  keystrokeSound: KeystrokeSoundProfile;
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
  private outputNode: AudioNode | null = null;
  private musicSchedulerTimer: ReturnType<typeof setTimeout> | null = null;
  private musicPlaying = false;
  private nextMusicNoteTime = 0;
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
      keystrokeSound: initialConfig.keystrokeSound ?? 'tactile',
    };
  }

  public getKeystrokeSound(): KeystrokeSoundProfile {
    return this.config.keystrokeSound;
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

  public playTactileKey(): void {
    this.playTone({ type: 'triangle', startFreq: 420, endFreq: 220, duration: 0.032, gain: 0.05 });
  }

  public playMistake(): void {
    this.playTone({ type: 'triangle', startFreq: 165, endFreq: 115, duration: 0.09, gain: 0.075 });
  }

  public playDestroy(): void {
    this.playTone({ type: 'triangle', startFreq: 420, endFreq: 960, duration: 0.14, gain: 0.18 });
  }

  public playCombo(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.outputNode) {
      return;
    }
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.outputNode!, {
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
    this.playTone({ type: 'square', startFreq: 140, endFreq: 55, duration: 0.2, gain: 0.11 });
  }

  public playGameOver(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.outputNode) {
      return;
    }
    const notes = [392, 349.23, 293.66, 220];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.outputNode!, {
        type: 'sawtooth',
        startFreq: freq,
        endFreq: freq * 0.92,
        duration: 0.16,
        gain: 0.11,
        delay: idx * 0.12,
      });
    });
  }

  public playButton(): void {
    this.playTone({ type: 'sine', startFreq: 520, endFreq: 680, duration: 0.04, gain: 0.08 });
  }

  public playNitro(): void {
    this.playTone({ type: 'sawtooth', startFreq: 220, endFreq: 980, duration: 0.28, gain: 0.12 });
  }

  public playCollision(): void {
    this.playTone({ type: 'square', startFreq: 130, endFreq: 42, duration: 0.22, gain: 0.11 });
  }

  public playOvertake(): void {
    this.playTone({ type: 'triangle', startFreq: 540, endFreq: 880, duration: 0.1, gain: 0.12 });
  }

  public playEngineRev(speedRatio: number): void {
    const clamped = Number.isFinite(speedRatio) ? Math.max(0, Math.min(1, speedRatio)) : 0;
    const baseFreq = 65 + clamped * 145;
    this.playTone({
      type: 'sawtooth',
      startFreq: baseFreq,
      endFreq: baseFreq * 1.08,
      duration: 0.06,
      gain: 0.035 + clamped * 0.03,
    });
  }

  public playRaceFinish(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.outputNode) {
      return;
    }
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.outputNode!, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: 0.14,
        gain: 0.12,
        delay: idx * 0.06,
      });
    });
  }

  public playSonarPing(): void {
    this.playTone({ type: 'sine', startFreq: 1180, endFreq: 980, duration: 0.14, gain: 0.09 });
  }

  public playTorpedoDefuse(): void {
    this.playTone({ type: 'triangle', startFreq: 320, endFreq: 740, duration: 0.13, gain: 0.15 });
  }

  public playOxygenRefill(): void {
    this.playTone({ type: 'sine', startFreq: 480, endFreq: 920, duration: 0.18, gain: 0.13 });
  }

  public playHullHit(): void {
    this.playTone({ type: 'square', startFreq: 120, endFreq: 48, duration: 0.22, gain: 0.11 });
  }

  public playTreasureUnlock(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.outputNode) {
      return;
    }
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.outputNode!, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: 0.12,
        gain: 0.12,
        delay: idx * 0.05,
      });
    });
  }

  public playPlasmaFire(): void {
    this.playTone({ type: 'sawtooth', startFreq: 920, endFreq: 310, duration: 0.07, gain: 0.1 });
  }

  public playAsteroidShatter(): void {
    this.playTone({ type: 'triangle', startFreq: 260, endFreq: 75, duration: 0.16, gain: 0.17 });
  }

  public playShieldRecharge(): void {
    this.playTone({ type: 'sine', startFreq: 420, endFreq: 940, duration: 0.22, gain: 0.14 });
  }

  public playEmpNova(): void {
    this.playTone({ type: 'sawtooth', startFreq: 680, endFreq: 90, duration: 0.3, gain: 0.18 });
  }

  public playWarpDodge(): void {
    this.playTone({ type: 'triangle', startFreq: 360, endFreq: 1120, duration: 0.18, gain: 0.14 });
  }

  public playRunnerJump(): void {
    this.playTone({ type: 'sine', startFreq: 300, endFreq: 760, duration: 0.15, gain: 0.13 });
  }

  public playRunnerSlide(): void {
    this.playTone({ type: 'triangle', startFreq: 520, endFreq: 190, duration: 0.14, gain: 0.12 });
  }

  public playRunnerDash(): void {
    this.playTone({ type: 'sawtooth', startFreq: 280, endFreq: 980, duration: 0.16, gain: 0.14 });
  }

  public playRunnerRailGrind(): void {
    this.playTone({ type: 'triangle', startFreq: 660, endFreq: 1180, duration: 0.22, gain: 0.13 });
  }

  public playRunnerStumble(): void {
    this.playTone({ type: 'sawtooth', startFreq: 210, endFreq: 115, duration: 0.1, gain: 0.11 });
  }

  public playBiomeTransition(): void {
    const ctx = this.preparePlayback();
    if (!ctx || !this.outputNode) {
      return;
    }
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      this.scheduleOsc(ctx, this.outputNode!, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: 0.11,
        gain: 0.12,
        delay: idx * 0.045,
      });
    });
  }

  public startMusic(): void {
    if (this.disposed || !this.config.musicEnabled || !this.config.soundEnabled) {
      return;
    }
    if (this.musicPlaying) {
      return;
    }
    this.musicPlaying = true;
    const ctx = this.preparePlayback();
    this.nextMusicNoteTime = ctx ? ctx.currentTime + 0.02 : 0;
    this.scheduleMusicLookahead();
  }

  private scheduleMusicLookahead(): void {
    if (!this.musicPlaying || !this.config.musicEnabled || !this.config.soundEnabled || this.disposed) {
      this.stopMusic();
      return;
    }
    const bassline = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    const ctx = this.preparePlayback();
    if (ctx && this.outputNode) {
      const lookaheadSec = 0.25;
      if (this.nextMusicNoteTime < ctx.currentTime) {
        this.nextMusicNoteTime = ctx.currentTime;
      }
      while (this.nextMusicNoteTime < ctx.currentTime + lookaheadSec) {
        const freq = bassline[this.musicStep % bassline.length] ?? 110;
        this.musicStep++;
        const delay = Math.max(0, this.nextMusicNoteTime - ctx.currentTime);
        this.scheduleOsc(ctx, this.outputNode, {
          type: 'triangle',
          startFreq: freq,
          endFreq: freq,
          duration: 0.22,
          gain: 0.045,
          delay,
        });
        this.nextMusicNoteTime += 0.32;
      }
    }
    this.musicSchedulerTimer = setTimeout(() => {
      this.scheduleMusicLookahead();
    }, 120);
  }

  public stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicSchedulerTimer !== null) {
      clearTimeout(this.musicSchedulerTimer);
      this.musicSchedulerTimer = null;
    }
  }

  public isMusicPlaying(): boolean {
    return this.musicPlaying;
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
    this.outputNode = null;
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

        if (typeof this.ctx.createBiquadFilter === 'function') {
          const filter = this.ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(3200, this.ctx.currentTime);
          filter.connect(this.masterGain);
          this.outputNode = filter;
        } else {
          this.outputNode = this.masterGain;
        }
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
    if (!ctx || !this.outputNode) {
      return;
    }
    this.scheduleOsc(ctx, this.outputNode, { ...opts, delay: 0 });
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

    if (typeof env.gain.linearRampToValueAtTime === 'function') {
      const attackEnd = startAt + Math.min(0.004, opts.duration * 0.4);
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(opts.gain, attackEnd);
    } else {
      env.gain.setValueAtTime(opts.gain, startAt);
    }
    env.gain.exponentialRampToValueAtTime(0.001, endAt);

    osc.connect(env);
    env.connect(destination);
    osc.start(startAt);
    osc.stop(endAt);
  }
}
