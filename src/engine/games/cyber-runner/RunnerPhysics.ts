import type { RunnerActionState } from '../../core/IGameController';
import type { DifficultyLevel } from '../../types';
import { CYBER_RUNNER_CONSTANTS } from './types';

export interface RunnerCollisionOutcome {
  damaged: boolean;
  shielded: boolean;
  depleted: boolean;
  integrityPips: number;
  maxIntegrityPips: number;
}

const DIFFICULTY_SPEED_BONUS: Record<DifficultyLevel, number> = {
  BEGINNER: -3,
  EASY: -1,
  NORMAL: 0,
  HARD: 3,
  EXPERT: 6,
  ADAPTIVE: 1,
};

export class RunnerPhysics {
  private readonly x = CYBER_RUNNER_CONSTANTS.RUNNER_X;
  private readonly groundY = CYBER_RUNNER_CONSTANTS.GROUND_Y;
  private y = CYBER_RUNNER_CONSTANTS.GROUND_Y;
  private vy = 0;

  private action: RunnerActionState = 'RUN';
  private actionTimerSec = 0;
  private stumbleFlashTimerSec = 0;
  private damageFlashTimerSec = 0;
  private stridePhase = 0;

  private speedMps: number = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
  private peakSpeedMps: number = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
  private distanceMeters = 0;
  private integrityPips: number = CYBER_RUNNER_CONSTANTS.MAX_INTEGRITY_PIPS;
  private readonly maxIntegrityPips: number = CYBER_RUNNER_CONSTANTS.MAX_INTEGRITY_PIPS;

  public reset(): void {
    this.y = this.groundY;
    this.vy = 0;
    this.action = 'RUN';
    this.actionTimerSec = 0;
    this.stumbleFlashTimerSec = 0;
    this.damageFlashTimerSec = 0;
    this.stridePhase = 0;
    this.speedMps = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
    this.peakSpeedMps = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
    this.distanceMeters = 0;
    this.integrityPips = this.maxIntegrityPips;
  }

  public update(
    dt: number,
    combo: number,
    difficulty: DifficultyLevel,
    overclockActive: boolean
  ): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const safeCombo = Number.isFinite(combo) ? Math.max(0, combo) : 0;
    const distanceBonus = Math.min(22, this.distanceMeters * 0.016);
    const comboBonus = Math.min(14, safeCombo * 0.55);
    const diffBonus = DIFFICULTY_SPEED_BONUS[difficulty] ?? 0;
    const actionBonus =
      this.action === 'RAIL' ? 14 : this.action === 'DASH' ? 9 : 0;
    const overclockBonus = overclockActive ? 5 : 0;

    const targetSpeed = Math.max(
      CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS,
      Math.min(
        CYBER_RUNNER_CONSTANTS.MAX_SPEED_MPS,
        CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS +
          distanceBonus +
          comboBonus +
          diffBonus +
          actionBonus +
          overclockBonus
      )
    );

    const blend = Math.min(1, dt * 4.5);
    this.speedMps = this.speedMps + (targetSpeed - this.speedMps) * blend;
    if (!Number.isFinite(this.speedMps)) {
      this.speedMps = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
    }

    if (this.speedMps > this.peakSpeedMps) {
      this.peakSpeedMps = this.speedMps;
    }

    this.distanceMeters += this.speedMps * dt;
    this.stridePhase = (this.stridePhase + dt * (this.speedMps * 0.48)) % (Math.PI * 2);

    if (this.stumbleFlashTimerSec > 0) {
      this.stumbleFlashTimerSec = Math.max(0, this.stumbleFlashTimerSec - dt);
    }
    if (this.damageFlashTimerSec > 0) {
      this.damageFlashTimerSec = Math.max(0, this.damageFlashTimerSec - dt);
    }

    if (this.actionTimerSec > 0) {
      this.actionTimerSec = Math.max(0, this.actionTimerSec - dt);
      if (this.actionTimerSec === 0 && this.action !== 'JUMP') {
        this.action = 'RUN';
      }
    }

    if (this.action === 'RAIL') {
      const railTargetY = this.groundY - CYBER_RUNNER_CONSTANTS.RAIL_HEIGHT_OFFSET;
      this.y += (railTargetY - this.y) * Math.min(1, dt * 14);
      this.vy = 0;
    } else if (this.y < this.groundY || this.vy < 0) {
      this.vy += CYBER_RUNNER_CONSTANTS.GRAVITY_Y * dt;
      this.y += this.vy * dt;
      if (this.y >= this.groundY) {
        this.y = this.groundY;
        this.vy = 0;
        if (this.action === 'JUMP' && this.actionTimerSec === 0) {
          this.action = 'RUN';
        }
      }
    } else {
      this.y = this.groundY;
      this.vy = 0;
    }
  }

  public triggerAction(action: Exclude<RunnerActionState, 'RUN'>): void {
    this.action = action;
    switch (action) {
      case 'JUMP':
        this.vy = CYBER_RUNNER_CONSTANTS.JUMP_VELOCITY_Y;
        this.actionTimerSec = 0.62;
        break;
      case 'SLIDE':
        this.y = this.groundY;
        this.vy = 0;
        this.actionTimerSec = 0.58;
        break;
      case 'DASH':
        this.vy = 0;
        this.actionTimerSec = 0.45;
        break;
      case 'RAIL':
        this.vy = 0;
        this.actionTimerSec = 1.15;
        break;
    }
  }

  public triggerStumble(): void {
    this.stumbleFlashTimerSec = 0.25;
  }

  public applyCollision(neverStop: boolean, phaseCloakActive: boolean): RunnerCollisionOutcome {
    if (phaseCloakActive) {
      return {
        damaged: false,
        shielded: true,
        depleted: false,
        integrityPips: this.integrityPips,
        maxIntegrityPips: this.maxIntegrityPips,
      };
    }

    const nextPips = this.integrityPips - 1;
    this.integrityPips = neverStop ? Math.max(1, nextPips) : Math.max(0, nextPips);
    this.damageFlashTimerSec = 0.42;
    this.speedMps = Math.max(CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS, this.speedMps * 0.78);

    return {
      damaged: true,
      shielded: false,
      depleted: !neverStop && this.integrityPips <= 0,
      integrityPips: this.integrityPips,
      maxIntegrityPips: this.maxIntegrityPips,
    };
  }

  public repairIntegrity(amount = 1): void {
    const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
    this.integrityPips = Math.min(this.maxIntegrityPips, this.integrityPips + safeAmount);
  }

  public getX(): number {
    return this.x;
  }

  public getY(): number {
    return this.y;
  }

  public getGroundY(): number {
    return this.groundY;
  }

  public getVy(): number {
    return this.vy;
  }

  public getAction(): RunnerActionState {
    return this.action;
  }

  public getActionTimerSec(): number {
    return this.actionTimerSec;
  }

  public getStumbleFlashTimerSec(): number {
    return this.stumbleFlashTimerSec;
  }

  public getDamageFlashTimerSec(): number {
    return this.damageFlashTimerSec;
  }

  public getStridePhase(): number {
    return this.stridePhase;
  }

  public getSpeedMps(): number {
    return this.speedMps;
  }

  public getSpeedKmh(): number {
    return this.speedMps * 3.6;
  }

  public getPeakSpeedKmh(): number {
    return this.peakSpeedMps * 3.6;
  }

  public getDistanceMeters(): number {
    return this.distanceMeters;
  }

  public getIntegrityPips(): number {
    return this.integrityPips;
  }

  public getMaxIntegrityPips(): number {
    return this.maxIntegrityPips;
  }

  public getShieldPct(): number {
    return (this.integrityPips / this.maxIntegrityPips) * 100;
  }
}
