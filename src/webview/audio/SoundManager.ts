import type { GameControllerEvent, GameHudSnapshot } from '../../engine/core/IGameController';
import type { EngineEvent, HudSnapshot } from '../../engine/types';
import type { KeystrokeSoundProfile } from '../../shared/types';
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

  public setKeystrokeSound(profile: KeystrokeSoundProfile): void {
    this.synth.updateConfig({ keystrokeSound: profile });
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

  public handleControllerEvent(event: GameControllerEvent, snapshot: GameHudSnapshot): void {
    switch (event.type) {
      case 'PROJECTILE_SPAWNED':
      case 'PROJECTILE_HIT':
        return;
      case 'POWERUP_ACTIVATED':
      case 'AMMO_TIER_CHANGED':
        this.synth.playCombo();
        return;
      case 'POWERUP_EXPIRED':
        return;
      case 'RACER_NITRO_ACTIVATED':
        this.synth.playNitro();
        return;
      case 'RACER_COLLISION':
        if (event.shielded) {
          this.synth.playCombo();
        } else {
          this.synth.playCollision();
        }
        return;
      case 'RACER_OVERTAKE':
        this.synth.playOvertake();
        return;
      case 'RACER_STAGE_ADVANCED':
        this.synth.playCombo();
        return;
      case 'DEEP_DIVE_SONAR_PING':
        this.synth.playSonarPing();
        return;
      case 'DEEP_DIVE_OXYGEN_RESTORED':
        this.synth.playOxygenRefill();
        return;
      case 'DEEP_DIVE_HULL_HIT':
        if (event.shielded) {
          this.synth.playCombo();
        } else {
          this.synth.playHullHit();
        }
        return;
      case 'DEEP_DIVE_TREASURE_UNLOCKED':
        this.synth.playTreasureUnlock();
        return;
      case 'DEEP_DIVE_ZONE_CHANGED':
        this.synth.playCombo();
        return;
      case 'SPACE_ABILITY_ACTIVATED':
        if (event.abilityId === 'EMP_NOVA') {
          this.synth.playEmpNova();
        } else if (event.abilityId === 'AFTERBURNER_DODGE') {
          this.synth.playWarpDodge();
        } else {
          this.synth.playShieldRecharge();
        }
        return;
      case 'SPACE_WEAPON_UPGRADED':
        this.synth.playCombo();
        return;
      case 'SPACE_SHIELD_RECHARGED':
        this.synth.playShieldRecharge();
        return;
      case 'SPACE_ASTEROID_SPLIT':
        this.synth.playAsteroidShatter();
        return;
      case 'SPACE_HULL_HIT':
        if (event.evaded) {
          this.synth.playWarpDodge();
        } else if (event.shieldAbsorbed) {
          this.synth.playShieldDamage();
        } else {
          this.synth.playHullHit();
        }
        return;
      case 'RUNNER_ACTION_TRIGGERED':
        if (event.action === 'JUMP') {
          this.synth.playRunnerJump();
        } else if (event.action === 'SLIDE') {
          this.synth.playRunnerSlide();
        } else if (event.action === 'RAIL') {
          this.synth.playRunnerRailGrind();
        } else {
          this.synth.playRunnerDash();
        }
        return;
      case 'RUNNER_COLLISION':
        if (event.shielded) {
          this.synth.playCombo();
        } else {
          this.synth.playCollision();
        }
        return;
      case 'RUNNER_STUMBLE':
        this.synth.playRunnerStumble();
        return;
      case 'RUNNER_BIOME_CHANGED':
        this.synth.playBiomeTransition();
        return;
      case 'RUNNER_POWERUP_AUTO_CLEAR':
        this.synth.playRunnerDash();
        return;
      case 'KEY_HIT': {
        const profile = this.synth.getKeystrokeSound();
        if (profile === 'off') {
          return;
        }
        if (profile === 'tactile') {
          this.synth.playTactileKey();
          return;
        }
        if (snapshot.gameId === 'typing-racer' && typeof snapshot.speedKmh === 'number') {
          this.synth.playHit();
          this.synth.playEngineRev(snapshot.speedKmh / 350);
          return;
        }
        if (snapshot.gameId === 'deep-dive') {
          this.synth.playHit();
          return;
        }
        if (snapshot.gameId === 'space-survival') {
          this.synth.playHit();
          this.synth.playPlasmaFire();
          return;
        }
        if (snapshot.gameId === 'cyber-runner') {
          this.synth.playHit();
          return;
        }
        this.handleEngineEvent(event, snapshot);
        return;
      }
      case 'KEY_MISTAKE':
        if (snapshot.gameId === 'cyber-runner') {
          return;
        }
        this.handleEngineEvent(event, snapshot);
        return;
      case 'TARGET_DESTROYED':
        if (snapshot.gameId === 'deep-dive') {
          this.synth.playTorpedoDefuse();
          if (snapshot.combo > 0 && snapshot.combo % 10 === 0) {
            this.synth.playCombo();
          }
          return;
        }
        if (snapshot.gameId === 'space-survival') {
          this.synth.playAsteroidShatter();
          if (snapshot.combo > 0 && snapshot.combo % 10 === 0) {
            this.synth.playCombo();
          }
          return;
        }
        if (snapshot.gameId === 'cyber-runner') {
          if (snapshot.combo > 0 && snapshot.combo % 10 === 0) {
            this.synth.playCombo();
          }
          return;
        }
        this.handleEngineEvent(event, snapshot);
        return;
      case 'SESSION_ENDED':
        if (snapshot.gameId === 'typing-racer') {
          this.synth.stopMusic();
          if (event.result.outcome === 'SHIELD_DEPLETED') {
            this.synth.playGameOver();
          } else {
            this.synth.playRaceFinish();
          }
          return;
        }
        if (snapshot.gameId === 'deep-dive' || snapshot.gameId === 'space-survival' || snapshot.gameId === 'cyber-runner') {
          this.synth.stopMusic();
          if (
            event.result.outcome === 'OXYGEN_DEPLETED' ||
            event.result.outcome === 'HULL_DESTROYED' ||
            event.result.outcome === 'SHIELD_DEPLETED'
          ) {
            this.synth.playGameOver();
          } else {
            this.synth.playCombo();
          }
          return;
        }
        this.handleEngineEvent(event, snapshot);
        return;
      default:
        this.handleEngineEvent(event, snapshot);
        return;
    }
  }

  public handleEngineEvent(event: EngineEvent, snapshot: HudSnapshot): void {
    switch (event.type) {
      case 'KEY_HIT': {
        const profile = this.synth.getKeystrokeSound();
        if (profile === 'tactile') {
          this.synth.playTactileKey();
        } else if (profile === 'arcade') {
          this.synth.playHit();
          this.synth.playLaser();
        }
        break;
      }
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
