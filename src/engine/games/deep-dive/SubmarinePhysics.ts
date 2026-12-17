import type {
  DeepDiveSubmarineRenderState,
  DeepDiveZoneId,
} from '../../core/IGameController';
import type { DifficultyLevel } from '../../types';
import {
  DEEP_DIVE_CONSTANTS,
  type DeepDiveHullDamageResult,
  getBaseOxygenDepletionRate,
  resolveDeepDiveZone,
} from './types';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

export class SubmarinePhysics {
  private x: number = DEEP_DIVE_CONSTANTS.SUBMARINE_X;
  private y: number = DEEP_DIVE_CONSTANTS.SUBMARINE_START_Y;
  private targetY: number = DEEP_DIVE_CONSTANTS.SUBMARINE_START_Y;
  private vy = 0;
  private pitchRad = 0;
  private propellerPhase = 0;

  private depthMeters = 0;
  private maxDepthMeters = 0;
  private oxygenPct: number = DEEP_DIVE_CONSTANTS.MAX_OXYGEN;
  private hullPct: number = DEEP_DIVE_CONSTANTS.MAX_HULL;
  private damageFlashTimerSec = 0;

  public reset(): void {
    this.x = DEEP_DIVE_CONSTANTS.SUBMARINE_X;
    this.y = DEEP_DIVE_CONSTANTS.SUBMARINE_START_Y;
    this.targetY = DEEP_DIVE_CONSTANTS.SUBMARINE_START_Y;
    this.vy = 0;
    this.pitchRad = 0;
    this.propellerPhase = 0;
    this.depthMeters = 0;
    this.maxDepthMeters = 0;
    this.oxygenPct = DEEP_DIVE_CONSTANTS.MAX_OXYGEN;
    this.hullPct = DEEP_DIVE_CONSTANTS.MAX_HULL;
    this.damageFlashTimerSec = 0;
  }

  public steerToward(y: number): void {
    if (!Number.isFinite(y)) {
      return;
    }
    this.targetY = clamp(
      y,
      DEEP_DIVE_CONSTANTS.SUBMARINE_MIN_Y,
      DEEP_DIVE_CONSTANTS.SUBMARINE_MAX_Y
    );
  }

  public update(
    dt: number,
    difficulty: DifficultyLevel,
    combo: number
  ): { zoneChanged: boolean; currentZone: DeepDiveZoneId } {
    if (!Number.isFinite(dt) || dt <= 0) {
      return { zoneChanged: false, currentZone: this.getZone() };
    }

    const prevZone = this.getZone();

    // Smoothly steer submarine toward targetY using critically-damped-style approach
    const dy = this.targetY - this.y;
    const maxStepSpeed = 340;
    const desiredVy = clamp(dy * 5.2, -maxStepSpeed, maxStepSpeed);
    const blend = clamp(dt * 8.5, 0, 1);
    this.vy += (desiredVy - this.vy) * blend;
    this.y = clamp(
      this.y + this.vy * dt,
      DEEP_DIVE_CONSTANTS.SUBMARINE_MIN_Y,
      DEEP_DIVE_CONSTANTS.SUBMARINE_MAX_Y
    );

    const desiredPitch = clamp(this.vy / maxStepSpeed, -1, 1) * 0.34;
    this.pitchRad += (desiredPitch - this.pitchRad) * clamp(dt * 10, 0, 1);
    this.propellerPhase = (this.propellerPhase + dt * 16) % (Math.PI * 2);

    if (this.damageFlashTimerSec > 0) {
      this.damageFlashTimerSec = Math.max(0, this.damageFlashTimerSec - dt);
    }

    // Continuous depth descent, gently boosted by combo
    const safeCombo = Number.isFinite(combo) ? Math.max(0, combo) : 0;
    const descentRateMps = 14 + Math.min(18, safeCombo * 0.45);
    this.advanceDepth(descentRateMps * dt);

    // Continuous oxygen depletion, scaling gently with depth & difficulty
    this.consumeOxygen(dt, difficulty);

    const currentZone = this.getZone();
    return {
      zoneChanged: currentZone !== prevZone,
      currentZone,
    };
  }

  public advanceDepth(meters: number): number {
    if (!Number.isFinite(meters) || meters <= 0) {
      return this.depthMeters;
    }
    this.depthMeters += meters;
    if (this.depthMeters > this.maxDepthMeters) {
      this.maxDepthMeters = this.depthMeters;
    }
    return this.depthMeters;
  }

  public consumeOxygen(dt: number, difficulty: DifficultyLevel): number {
    if (!Number.isFinite(dt) || dt <= 0) {
      return this.oxygenPct;
    }
    const baseRate = getBaseOxygenDepletionRate(difficulty);
    const depthScale = 1 + Math.min(0.45, this.depthMeters / 4000);
    const drain = baseRate * depthScale * dt;
    this.oxygenPct = clamp(this.oxygenPct - drain, 0, DEEP_DIVE_CONSTANTS.MAX_OXYGEN);
    return this.oxygenPct;
  }

  public restoreOxygen(amountPct: number): number {
    if (!Number.isFinite(amountPct) || amountPct <= 0) {
      return 0;
    }
    const before = this.oxygenPct;
    this.oxygenPct = clamp(this.oxygenPct + amountPct, 0, DEEP_DIVE_CONSTANTS.MAX_OXYGEN);
    return this.oxygenPct - before;
  }

  public applyHullDamage(amountPct: number, shielded: boolean): DeepDiveHullDamageResult {
    if (!Number.isFinite(amountPct) || amountPct <= 0) {
      return {
        actualDamage: 0,
        hullPct: this.hullPct,
        destroyed: this.hullPct <= 0,
        shielded,
      };
    }

    if (shielded) {
      return {
        actualDamage: 0,
        hullPct: this.hullPct,
        destroyed: false,
        shielded: true,
      };
    }

    const before = this.hullPct;
    this.hullPct = clamp(this.hullPct - amountPct, 0, DEEP_DIVE_CONSTANTS.MAX_HULL);
    this.damageFlashTimerSec = 0.35;
    return {
      actualDamage: before - this.hullPct,
      hullPct: this.hullPct,
      destroyed: this.hullPct <= 0,
      shielded: false,
    };
  }

  public repairHull(amountPct: number): number {
    if (!Number.isFinite(amountPct) || amountPct <= 0) {
      return 0;
    }
    const before = this.hullPct;
    this.hullPct = clamp(this.hullPct + amountPct, 0, DEEP_DIVE_CONSTANTS.MAX_HULL);
    return this.hullPct - before;
  }

  public getX(): number {
    return this.x;
  }

  public getY(): number {
    return this.y;
  }

  public getTargetY(): number {
    return this.targetY;
  }

  public getDepthMeters(): number {
    return this.depthMeters;
  }

  public getMaxDepthMeters(): number {
    return this.maxDepthMeters;
  }

  public getOxygenPct(): number {
    return this.oxygenPct;
  }

  public getHullPct(): number {
    return this.hullPct;
  }

  public getZone(): DeepDiveZoneId {
    return resolveDeepDiveZone(this.depthMeters);
  }

  public isOxygenDepleted(): boolean {
    return this.oxygenPct <= 0;
  }

  public isHullDestroyed(): boolean {
    return this.hullPct <= 0;
  }

  public getRenderState(shieldActive: boolean): DeepDiveSubmarineRenderState {
    return {
      x: this.x,
      y: this.y,
      targetY: this.targetY,
      pitchRad: this.pitchRad,
      propellerPhase: this.propellerPhase,
      hullPct: this.hullPct,
      oxygenPct: this.oxygenPct,
      shieldActive,
      damageFlashTimerSec: this.damageFlashTimerSec,
      headlightActive: this.depthMeters >= DEEP_DIVE_CONSTANTS.TWILIGHT_DEPTH_METERS * 0.5,
    };
  }
}
