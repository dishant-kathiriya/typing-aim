import type { PowerUpId } from '../../combat/types';
import type {
  DeepDiveEntityKind,
  DeepDiveZoneId,
} from '../../core/IGameController';
import type { DifficultyLevel, TargetEntity } from '../../types';

export const DEEP_DIVE_CONSTANTS = {
  SUBMARINE_X: 175,
  SUBMARINE_START_Y: 360,
  SUBMARINE_MIN_Y: 96,
  SUBMARINE_MAX_Y: 615,
  SUBMARINE_RADIUS: 28,
  SPAWN_X: 1045,
  DESPAWN_X: -90,
  STAGE_DEPTH_METERS: 400,
  TWILIGHT_DEPTH_METERS: 500,
  ABYSS_DEPTH_METERS: 1500,
  MAX_OXYGEN: 100,
  MAX_HULL: 100,
  OXYGEN_POD_RESTORE_PCT: 22,
  OXYGEN_TANK_RESTORE_PCT: 30,
  SHIELD_REPAIR_PCT: 25,
  LOW_OXYGEN_THRESHOLD_PCT: 25,
  MINE_HULL_DAMAGE_PCT: 20,
  VENT_HULL_DAMAGE_PCT: 18,
  CREATURE_HULL_DAMAGE_PCT: 25,
  TREASURE_BONUS_POINTS: 180,
  SONAR_DEPTH_BOOST_METERS: 24,
  TREASURE_DEPTH_BOOST_METERS: 45,
} as const;

export const DEEP_DIVE_POWERUPS: readonly PowerUpId[] = [
  'OXYGEN_TANK',
  'SHIELD_REPAIR',
  'OVERDRIVE_2X',
  'TIME_FREEZE',
  'EMP_BLAST',
  'MAGNET_PULSE',
] as const;

export interface DeepDiveZoneSpec {
  readonly id: DeepDiveZoneId;
  readonly label: string;
  readonly minDepthMeters: number;
  readonly waterTop: string;
  readonly waterBottom: string;
  readonly accentColor: string;
  readonly lightShaftAlpha: number;
}

export const DEEP_DIVE_ZONES: Record<DeepDiveZoneId, DeepDiveZoneSpec> = {
  SUNLIT_REEF: {
    id: 'SUNLIT_REEF',
    label: 'Sunlit Reef',
    minDepthMeters: 0,
    waterTop: '#0e7490',
    waterBottom: '#082f49',
    accentColor: '#38bdf8',
    lightShaftAlpha: 0.22,
  },
  TWILIGHT_TRENCH: {
    id: 'TWILIGHT_TRENCH',
    label: 'Twilight Trench',
    minDepthMeters: DEEP_DIVE_CONSTANTS.TWILIGHT_DEPTH_METERS,
    waterTop: '#0f172a',
    waterBottom: '#1e1b4b',
    accentColor: '#818cf8',
    lightShaftAlpha: 0.1,
  },
  BIOLUMINESCENT_ABYSS: {
    id: 'BIOLUMINESCENT_ABYSS',
    label: 'Bioluminescent Abyss',
    minDepthMeters: DEEP_DIVE_CONSTANTS.ABYSS_DEPTH_METERS,
    waterTop: '#020617',
    waterBottom: '#090d1f',
    accentColor: '#2dd4bf',
    lightShaftAlpha: 0.03,
  },
};

export interface DeepDiveInternalEntity {
  id: number;
  kind: DeepDiveEntityKind;
  target: TargetEntity;
  vx: number;
  vy: number;
  radius: number;
  powerUpId?: PowerUpId;
  creatureVariant?: 'ANGLER' | 'LEVIATHAN';
  bobPhase: number;
  baseY: number;
  bobAmplitude: number;
  bobSpeed: number;
}

export interface DeepDiveHullDamageResult {
  readonly actualDamage: number;
  readonly hullPct: number;
  readonly destroyed: boolean;
  readonly shielded: boolean;
}

export interface DeepDiveCollisionOutcome {
  readonly entity: DeepDiveInternalEntity;
  readonly isHazard: boolean;
  readonly hullDamage: number;
  readonly shielded: boolean;
  readonly hullDestroyed: boolean;
}

export function resolveDeepDiveZone(depthMeters: number): DeepDiveZoneId {
  const safeDepth = Number.isFinite(depthMeters) ? Math.max(0, depthMeters) : 0;
  if (safeDepth >= DEEP_DIVE_CONSTANTS.ABYSS_DEPTH_METERS) {
    return 'BIOLUMINESCENT_ABYSS';
  }
  if (safeDepth >= DEEP_DIVE_CONSTANTS.TWILIGHT_DEPTH_METERS) {
    return 'TWILIGHT_TRENCH';
  }
  return 'SUNLIT_REEF';
}

export function getBaseOxygenDepletionRate(difficulty: DifficultyLevel): number {
  switch (difficulty) {
    case 'BEGINNER':
      return 1.8;
    case 'EASY':
      return 2.1;
    case 'NORMAL':
      return 2.5;
    case 'HARD':
      return 2.9;
    case 'EXPERT':
      return 3.3;
    case 'ADAPTIVE':
    default:
      return 2.4;
  }
}
