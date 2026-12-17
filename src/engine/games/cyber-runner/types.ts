import type { PowerUpId } from '../../combat/types';
import type {
  RunnerBiomeId,
  RunnerObstacleEntity,
} from '../../core/IGameController';

export const CYBER_RUNNER_CONSTANTS = {
  RUNNER_X: 180,
  GROUND_Y: 540,
  TRIGGER_ZONE_X: 225,
  SPAWN_X: 1060,
  MIN_OBSTACLE_GAP_PX: 265,
  MAX_CONCURRENT_OBSTACLES: 3,
  PX_PER_METER: 14,
  BASE_SPEED_MPS: 22,
  MAX_SPEED_MPS: 72,
  JUMP_VELOCITY_Y: -590,
  GRAVITY_Y: 1680,
  RAIL_HEIGHT_OFFSET: 78,
  MAX_INTEGRITY_PIPS: 5,
  DEFAULT_QUICK_PLAY_SEC: 90,
  DEFAULT_TIME_ATTACK_SEC: 60,
  RAIL_BONUS_POINTS: 85,
  POWERUP_BONUS_POINTS: 45,
} as const;

export interface RunnerBiomeDefinition {
  readonly index: 0 | 1 | 2;
  readonly id: RunnerBiomeId;
  readonly name: string;
  readonly minDistanceMeters: number;
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly skylineColor: string;
  readonly gridColor: string;
  readonly accentColor: string;
}

export const RUNNER_BIOMES: readonly RunnerBiomeDefinition[] = [
  {
    index: 0,
    id: 'NEON_DOWNTOWN',
    name: 'Neon Downtown',
    minDistanceMeters: 0,
    skyTop: '#070a1c',
    skyBottom: '#171133',
    skylineColor: '#1e1b4b',
    gridColor: '#22d3ee',
    accentColor: '#38bdf8',
  },
  {
    index: 1,
    id: 'ORBITAL_SKYBRIDGE',
    name: 'Orbital Skybridge',
    minDistanceMeters: 400,
    skyTop: '#0b0920',
    skyBottom: '#1e103c',
    skylineColor: '#2e1065',
    gridColor: '#a855f7',
    accentColor: '#c084fc',
  },
  {
    index: 2,
    id: 'CORE_MAINFRAME',
    name: 'Core Mainframe',
    minDistanceMeters: 900,
    skyTop: '#130716',
    skyBottom: '#2b0b1e',
    skylineColor: '#3b0724',
    gridColor: '#4ade80',
    accentColor: '#fb7185',
  },
] as const;

export function resolveRunnerBiome(distanceMeters: number): RunnerBiomeDefinition {
  const safeDist = Number.isFinite(distanceMeters) ? Math.max(0, distanceMeters) : 0;
  for (let i = RUNNER_BIOMES.length - 1; i >= 0; i--) {
    const biome = RUNNER_BIOMES[i]!;
    if (safeDist >= biome.minDistanceMeters) {
      return biome;
    }
  }
  return RUNNER_BIOMES[0]!;
}

export const CYBER_RUNNER_POWERUPS: readonly PowerUpId[] = [
  'HOLO_SHIELD',
  'OVERDRIVE_2X',
  'MAGNET_PULSE',
  'TIME_FREEZE',
  'SHIELD_REPAIR',
] as const;

export interface RunnerObstacleInternal extends RunnerObstacleEntity {
  spawnedAtMs: number;
  hadMistake: boolean;
}
