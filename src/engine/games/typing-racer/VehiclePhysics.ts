import type { VehicleCollisionOutcome, VehicleStepParams } from './types';

function sanitizeFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

const LANE_CENTERS: readonly number[] = [-0.62, 0, 0.62];
const GEAR_THRESHOLDS_KMH: readonly number[] = [0, 55, 110, 165, 220, 275];

export class VehiclePhysics {
  public static readonly BASE_MAX_SPEED_KMH = 275;
  public static readonly MAX_HULL = 100;

  private speedKmh = 40;
  private topSpeedKmh = 40;
  private rpm = 2200;
  private gear = 1;
  private throttle = 0.2;
  private lane = 1;
  private targetLateralOffset = 0;
  private lateralOffset = 0;
  private steeringAngleRad = 0;
  private distanceMeters = 0;
  private hull = VehiclePhysics.MAX_HULL;

  private misfireTimerSec = 0;
  private consecutiveMistakes = 0;
  private brakingTimerSec = 0;
  private driftingTimerSec = 0;
  private driftDirection: -1 | 0 | 1 = 0;
  private exitBoostTimerSec = 0;
  private boundaryScrapeCooldownSec = 0;

  public reset(initialSpeedKmh: number = 40): void {
    const safeSpeed = clamp(sanitizeFinite(initialSpeedKmh, 40), 0, 360);
    this.speedKmh = safeSpeed;
    this.topSpeedKmh = safeSpeed;
    this.rpm = 2200;
    this.gear = this.computeGear(safeSpeed);
    this.throttle = 0.2;
    this.lane = 1;
    this.targetLateralOffset = 0;
    this.lateralOffset = 0;
    this.steeringAngleRad = 0;
    this.distanceMeters = 0;
    this.hull = VehiclePhysics.MAX_HULL;
    this.misfireTimerSec = 0;
    this.consecutiveMistakes = 0;
    this.brakingTimerSec = 0;
    this.driftingTimerSec = 0;
    this.driftDirection = 0;
    this.exitBoostTimerSec = 0;
    this.boundaryScrapeCooldownSec = 0;
  }

  public resetStageDistance(): void {
    this.distanceMeters = 0;
    this.lane = 1;
    this.targetLateralOffset = 0;
    this.lateralOffset = 0;
    this.steeringAngleRad = 0;
    this.speedKmh = Math.max(60, Math.min(this.speedKmh, 120));
  }

  public applyKeyHit(burstWpm: number, accuracy: number, hasTurbocharger: boolean): void {
    const safeWpm = clamp(sanitizeFinite(burstWpm, 40), 0, 220);
    const safeAcc = clamp(sanitizeFinite(accuracy, 100), 0, 100);

    const wpmFactor = 0.65 + (safeWpm / 110) * 0.75;
    const accFactor = 0.6 + (safeAcc / 100) * 0.5;
    const turboFactor = hasTurbocharger ? 1.45 : 1.0;

    this.consecutiveMistakes = 0;
    this.throttle = clamp(this.throttle + 0.26 * turboFactor, 0, 1);

    const impulse = 5.5 * wpmFactor * accFactor * turboFactor;
    this.speedKmh = clamp(this.speedKmh + impulse, 0, 420);
  }

  public applyWordComplete(burstWpm: number, accuracy: number, hasTurbocharger: boolean): void {
    const safeWpm = clamp(sanitizeFinite(burstWpm, 45), 0, 220);
    const safeAcc = clamp(sanitizeFinite(accuracy, 100), 0, 100);

    const wpmFactor = 0.75 + (safeWpm / 100) * 0.65;
    const accFactor = 0.7 + (safeAcc / 100) * 0.4;
    const turboFactor = hasTurbocharger ? 1.45 : 1.0;

    this.throttle = clamp(this.throttle + 0.42 * turboFactor, 0, 1);
    const burst = 18 * wpmFactor * accFactor * turboFactor;
    this.speedKmh = clamp(this.speedKmh + burst, 0, 420);
  }

  public applyMistake(): void {
    this.consecutiveMistakes = Math.min(10, this.consecutiveMistakes + 1);
    this.misfireTimerSec = 0.45;
    this.throttle = clamp(this.throttle - 0.35, 0, 1);

    const penaltyKmh = 10 + (this.consecutiveMistakes - 1) * 4.5;
    this.speedKmh = Math.max(15, this.speedKmh - penaltyKmh);
  }

  public steerToLane(targetLane: number): void {
    const clampedLane = clamp(Math.round(sanitizeFinite(targetLane, 1)), 0, 2);
    this.lane = clampedLane;
    this.targetLateralOffset = LANE_CENTERS[clampedLane] ?? 0;
  }

  public steerBy(deltaLanes: -1 | 1): void {
    this.steerToLane(this.lane + deltaLanes);
  }

  public applyBrake(optimalSpeedKmh: number = 145): void {
    const safeTarget = clamp(sanitizeFinite(optimalSpeedKmh, 145), 70, 240);
    this.brakingTimerSec = 0.55;
    if (this.speedKmh > safeTarget) {
      this.speedKmh = Math.max(safeTarget, this.speedKmh * 0.78);
    }
    // Clean braking aligns car toward center racing line and grants exit boost
    this.steerToLane(1);
    this.exitBoostTimerSec = 1.2;
  }

  public applyDrift(direction: -1 | 1): void {
    this.driftingTimerSec = 0.85;
    this.driftDirection = direction;
    this.exitBoostTimerSec = 1.5;
    // Counter-steer toward apex
    const targetLane = direction < 0 ? 0 : 2;
    this.steerToLane(targetLane);
    this.speedKmh = clamp(this.speedKmh + 14, 0, 420);
  }

  public applyCollision(
    damage: number,
    speedLossRatio: number,
    hasHoloShield: boolean
  ): VehicleCollisionOutcome {
    const safeDamage = clamp(sanitizeFinite(damage, 20), 0, 100);
    const safeRatio = clamp(sanitizeFinite(speedLossRatio, 0.35), 0, 0.9);

    if (hasHoloShield) {
      const minorDip = Math.min(18, this.speedKmh * 0.08);
      this.speedKmh = Math.max(25, this.speedKmh - minorDip);
      return {
        collided: true,
        shielded: true,
        damageApplied: 0,
        speedLossKmh: minorDip,
      };
    }

    const beforeSpeed = this.speedKmh;
    this.speedKmh = Math.max(20, this.speedKmh * (1 - safeRatio));
    this.hull = clamp(this.hull - safeDamage, 0, VehiclePhysics.MAX_HULL);
    this.throttle = clamp(this.throttle * 0.35, 0, 1);

    return {
      collided: true,
      shielded: false,
      damageApplied: safeDamage,
      speedLossKmh: Math.max(0, beforeSpeed - this.speedKmh),
    };
  }

  public repairHull(amount: number): void {
    const safe = clamp(sanitizeFinite(amount, 0), 0, VehiclePhysics.MAX_HULL);
    this.hull = clamp(this.hull + safe, 0, VehiclePhysics.MAX_HULL);
  }

  public step(dt: number, params: VehicleStepParams): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (safeDt <= 0) {
      return;
    }

    const curvature = clamp(sanitizeFinite(params.curvature, 0), -1.2, 1.2);
    const nitroSpeedMult = clamp(sanitizeFinite(params.nitroSpeedMultiplier, 1), 1, 2);
    const nitroAccelMult = clamp(sanitizeFinite(params.nitroAccelMultiplier, 1), 1, 2.5);
    const burstWpm = clamp(sanitizeFinite(params.burstWpm, 40), 0, 220);
    const accuracy = clamp(sanitizeFinite(params.accuracy, 100), 0, 100);

    if (this.misfireTimerSec > 0) {
      this.misfireTimerSec = Math.max(0, this.misfireTimerSec - safeDt);
    }
    if (this.brakingTimerSec > 0) {
      this.brakingTimerSec = Math.max(0, this.brakingTimerSec - safeDt);
    }
    if (this.driftingTimerSec > 0) {
      this.driftingTimerSec = Math.max(0, this.driftingTimerSec - safeDt);
      if (this.driftingTimerSec === 0) {
        this.driftDirection = 0;
      }
    }
    if (this.exitBoostTimerSec > 0) {
      this.exitBoostTimerSec = Math.max(0, this.exitBoostTimerSec - safeDt);
    }
    if (this.boundaryScrapeCooldownSec > 0) {
      this.boundaryScrapeCooldownSec = Math.max(0, this.boundaryScrapeCooldownSec - safeDt);
    }

    // Effective top speed scales with accuracy, burst WPM, power-ups, and nitro
    const wpmTopBonus = (burstWpm / 100) * 35;
    const accuracyFactor = 0.72 + (accuracy / 100) * 0.28;
    const overdriveMult = params.hasOverdrive ? 1.2 : 1.0;
    const exitBoostMult = this.exitBoostTimerSec > 0 ? 1.08 : 1.0;

    const effectiveMaxSpeed = clamp(
      (VehiclePhysics.BASE_MAX_SPEED_KMH + wpmTopBonus) *
        accuracyFactor *
        overdriveMult *
        nitroSpeedMult *
        exitBoostMult,
      120,
      440
    );

    // Throttle decay & cruise acceleration
    this.throttle = clamp(this.throttle - safeDt * 0.42, 0, 1);

    const turboAccel = params.hasTurbocharger ? 1.45 : 1.0;
    const misfireDrag = this.misfireTimerSec > 0 ? 0.45 : 1.0;

    if (this.throttle > 0.05) {
      const accelRate = 48 * this.throttle * turboAccel * nitroAccelMult * misfireDrag;
      this.speedKmh += accelRate * safeDt;
    }

    // Aerodynamic drag + rolling resistance
    const dragCoeff = this.throttle < 0.1 ? 0.26 : 0.08;
    const dragLoss = (10 + this.speedKmh * dragCoeff) * safeDt;
    this.speedKmh = Math.max(0, this.speedKmh - dragLoss);

    // Cap to effective max speed (softly if slightly above)
    if (this.speedKmh > effectiveMaxSpeed) {
      this.speedKmh = Math.max(effectiveMaxSpeed, this.speedKmh - 85 * safeDt);
    }

    // Curve centrifugal drift
    const speedNorm = this.speedKmh / 220;
    const gripFactor = params.hasGripBoost ? 0.35 : 1.0;
    const driftStability = this.driftingTimerSec > 0 ? 0.25 : 1.0;
    const centrifugalPush =
      -curvature * speedNorm * speedNorm * 0.45 * gripFactor * driftStability * safeDt;

    this.targetLateralOffset = clamp(this.targetLateralOffset + centrifugalPush, -1.12, 1.12);

    // Smooth lateral steering interpolation
    const steerLerp = clamp(safeDt * 7.5, 0, 1);
    const prevLateral = this.lateralOffset;
    this.lateralOffset = clamp(
      this.lateralOffset + (this.targetLateralOffset - this.lateralOffset) * steerLerp,
      -1.15,
      1.15
    );

    const lateralVel = (this.lateralOffset - prevLateral) / safeDt;
    const driftTilt = this.driftingTimerSec > 0 ? this.driftDirection * 0.14 : 0;
    this.steeringAngleRad = clamp(lateralVel * 0.12 + driftTilt, -0.35, 0.35);

    // Track boundary scrape penalty
    if (Math.abs(this.lateralOffset) > 1.0) {
      this.speedKmh = Math.max(25, this.speedKmh - 55 * safeDt);
      if (this.boundaryScrapeCooldownSec <= 0 && !params.hasHoloShield) {
        this.hull = clamp(this.hull - 4, 0, VehiclePhysics.MAX_HULL);
        this.boundaryScrapeCooldownSec = 0.6;
      }
      // Gently nudge back inside boundary
      this.targetLateralOffset = clamp(this.targetLateralOffset, -0.95, 0.95);
    }

    // Update derived lane index from lateralOffset
    if (this.lateralOffset < -0.32) {
      this.lane = 0;
    } else if (this.lateralOffset > 0.32) {
      this.lane = 2;
    } else {
      this.lane = 1;
    }

    this.speedKmh = clamp(sanitizeFinite(this.speedKmh, 0), 0, 440);
    if (this.speedKmh > this.topSpeedKmh) {
      this.topSpeedKmh = this.speedKmh;
    }

    // Integrate distance (km/h -> m/s)
    const metersPerSec = this.speedKmh / 3.6;
    this.distanceMeters = sanitizeFinite(this.distanceMeters + metersPerSec * safeDt, this.distanceMeters);

    // Gear & RPM
    this.gear = this.computeGear(this.speedKmh);
    const gearMin = GEAR_THRESHOLDS_KMH[this.gear - 1] ?? 0;
    const gearSpan = 60;
    const gearProgress = clamp((this.speedKmh - gearMin) / gearSpan, 0, 1);
    const baseRpm = 1800 + gearProgress * 6400 + this.throttle * 700;
    this.rpm = Math.round(clamp(baseRpm, 950, 9000));
  }

  public getSpeedKmh(): number {
    return this.speedKmh;
  }

  public getTopSpeedKmh(): number {
    return this.topSpeedKmh;
  }

  public getRpm(): number {
    return this.rpm;
  }

  public getGear(): number {
    return this.gear;
  }

  public getThrottle(): number {
    return this.throttle;
  }

  public getLane(): number {
    return this.lane;
  }

  public getLateralOffset(): number {
    return this.lateralOffset;
  }

  public getSteeringAngleRad(): number {
    return this.steeringAngleRad;
  }

  public getDistanceMeters(): number {
    return this.distanceMeters;
  }

  public getHull(): number {
    return this.hull;
  }

  public isMisfiring(): boolean {
    return this.misfireTimerSec > 0;
  }

  public getMisfireTimerSec(): number {
    return this.misfireTimerSec;
  }

  public isBraking(): boolean {
    return this.brakingTimerSec > 0;
  }

  public isDrifting(): boolean {
    return this.driftingTimerSec > 0;
  }

  private computeGear(speedKmh: number): number {
    for (let i = GEAR_THRESHOLDS_KMH.length - 1; i >= 0; i--) {
      if (speedKmh >= (GEAR_THRESHOLDS_KMH[i] ?? 0)) {
        return i + 1;
      }
    }
    return 1;
  }
}
