import type { EngineEvent, HudSnapshot } from '../../engine/types';
import type { AudioConfig, AudioContextFactory } from './SoundSynth';
import { SoundSynth } from './SoundSynth';

export class SoundManager {
  private readonly synth: SoundSynth;

  constructor(initialConfig: Partial<AudioConfig> = {}, factory?: AudioContextFactory) {
    this.synth = new SoundSynth(initialConfig, factory);
  }

  public updateConfig(next: Partial<AudioConfig>): void {
    this.synth.updateConfig(next);
  }

  public unlock(): void {
    this.synth.unlock();
  }

  public playButton(): void {
    this.synth.playButton();
  }

  public startMusic(): void {
    this.synth.startMusic();
  }

  public stopMusic(): void {
    this.synth.stopMusic();
  }

  public isMusicPlaying(): boolean {
    return this.synth.isMusicPlaying();
  }

  public handleEngineEvent(event: EngineEvent, snapshot: HudSnapshot): void {
    switch (event.type) {
      case 'KEY_HIT':
        this.synth.playHit();
        this.synth.playLaser();
        break;
      case 'KEY_MISTAKE':
        this.synth.playMistake();
        break;
      case 'TARGET_DESTROYED':
        this.synth.playDestroy();
        if (snapshot.combo > 0 && snapshot.combo % 10 === 0) {
          this.synth.playCombo();
        }
        break;
      case 'TARGET_MISSED':
        this.synth.playShieldDamage();
        break;
      case 'STATE_CHANGED':
        if (event.state === 'RUNNING') {
          this.synth.startMusic();
        } else if (event.state === 'PAUSED' || event.state === 'IDLE') {
          this.synth.stopMusic();
        }
        break;
      case 'SESSION_ENDED':
        this.synth.stopMusic();
        if (event.result.outcome === 'SHIELD_DEPLETED') {
          this.synth.playGameOver();
        } else {
          this.synth.playCombo();
        }
        break;
      default:
        break;
    }
  }

  public dispose(): void {
    this.synth.dispose();
  }
}
