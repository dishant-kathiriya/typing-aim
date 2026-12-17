import type { PowerUpId } from '../../combat/types';
import type { RacerObstacleKind } from '../../core/IGameController';

export type RacerEnvironmentId = 'neon-city' | 'desert-highway' | 'alpine-circuit';

export type RacerMode = 'QUICK_RACE' | 'CHAMPIONSHIP' | 'TIME_TRIAL' | 'ENDLESS_DRIVE';

export type TrackSectionType = 'STRAIGHT' | 'CURVE_LEFT' | 'CURVE_RIGHT' | 'CHICANE' | 'HAIRPIN';

export interface TrackSection {
  readonly index: number;
  readonly type: TrackSectionType;
  readonly startMeter: number;
  readonly lengthMeters: number;
  readonly curvature: number; // -1.0 (sharp left) .. 0 (straight) .. +1.0 (sharp right)
  readonly recommendedSpeedKmh: number;
  readonly hasDriftZone: boolean;
  readonly hasBrakingZone: boolean;
}

export interface TrackEnvironmentTheme {
  readonly id: RacerEnvironmentId;
  readonly name: string;
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly horizonGlow: string;
  readonly groundColor: string;
  readonly roadColor: string;
  readonly roadShoulderA: string;
  readonly roadShoulderB: string;
  readonly laneDividerColor: string;
  readonly accentColor: string;
  readonly landmarkColor: string;
}

export type RivalPersonality = 'AGGRESSIVE' | 'STEADY' | 'TACTICAL' | 'SLIPSTREAMER';

export interface RivalState {
  readonly id: number;
  readonly name: string;
  readonly accentColor: string;
  readonly personality: RivalPersonality;
  lane: number;
  targetLane: number;
  lateralOffset: number;
  distanceMeters: number;
  speedKmh: number;
  baseSpeedKmh: number;
  nitroActive: boolean;
  nitroTimerSec: number;
  nitroCooldownSec: number;
  rank: number;
}

export type HazardType = 'BARRIER' | 'OIL_SLICK' | 'DRONE';

export interface TrackEventItem {
  readonly id: number;
  readonly kind: RacerObstacleKind;
  readonly prompt: string;
  typedIndex: number;
  readonly lane: number;
  readonly distanceMeters: number;
  readonly powerUpId?: PowerUpId;
  readonly hazardType?: HazardType;
  hadMistake?: boolean;
  cleared: boolean;
  collided: boolean;
}

export interface VehicleStepParams {
  curvature: number;
  nitroSpeedMultiplier: number;
  nitroAccelMultiplier: number;
  hasTurbocharger: boolean;
  hasGripBoost: boolean;
  hasOverdrive: boolean;
  hasHoloShield: boolean;
  burstWpm: number;
  accuracy: number;
}

export interface VehicleCollisionOutcome {
  collided: boolean;
  shielded: boolean;
  damageApplied: number;
  speedLossKmh: number;
}

export interface CollisionCheckResult {
  readonly hitObstacleIds: readonly number[];
  readonly collectedPowerUps: readonly { obstacleId: number; powerUpId: PowerUpId }[];
  readonly missedObstacleIds: readonly number[];
  readonly totalDamage: number;
  readonly shieldedHit: boolean;
  readonly smashedWithNitroCount: number;
}
