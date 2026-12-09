import type { DifficultyLevel } from './types';

export const ENGINE_CONSTANTS = {
  // Arena logical geometry
  ARENA_WIDTH: 1000,
  ARENA_HEIGHT: 700,
  SPAWN_Y: -24,
  DEFENSE_LINE_Y: 615,
  TARGET_MARGIN_X: 90,

  // Timing
  MAX_DELTA_SEC: 0.05,
  QUICK_PLAY_DURATION_SEC: 90,
  WPM_TIME_FLOOR_SEC: 3,
  BURST_WINDOW_MS: 6000,
  FRAME_INTERVAL_MS: 1000 / 60,

  // Health & shield
  DEFAULT_MAX_SHIELD: 100,
  DEFAULT_LIVES: 3,
  SHIELD_DAMAGE_STANDARD: 20,
  SHIELD_DAMAGE_FAST: 15,
  SHIELD_DAMAGE_BONUS: 25,
  SHIELD_REWARD_BONUS: 10,

  // Scoring
  BASE_CHAR_POINTS: 10,
  PERFECT_WORD_BONUS: 25,
  SPECIAL_TARGET_BONUS: 50,
  FAST_TARGET_BONUS: 30,
  MISS_SCORE_PENALTY: 15,
  MISTAKE_SCORE_PENALTY: 2,

  // Combo & multiplier
  COMBO_STEP: 5,
  COMBO_BONUS_PER_STEP: 5,
  MIN_MULTIPLIER: 1.0,
  MAX_MULTIPLIER: 4.0,
  SPEED_MULT_MAX_BONUS: 1.5,
  COMBO_MULT_MAX_BONUS: 1.0,
  BURST_WPM_BASELINE: 30,
  BURST_WPM_CEILING: 110,
} as const;

export interface DifficultyProfile {
  readonly spawnIntervalSec: number;
  readonly minSpawnIntervalSec: number;
  readonly baseSpeed: number;
  readonly maxSpeed: number;
  readonly maxConcurrentTargets: number;
  readonly minWordLength: number;
  readonly maxWordLength: number;
  readonly specialTargetChance: number;
  readonly fastTargetChance: number;
  readonly allowPunctuation: boolean;
}

export const DIFFICULTY_PROFILES: Record<DifficultyLevel, DifficultyProfile> = {
  BEGINNER: {
    spawnIntervalSec: 2.6,
    minSpawnIntervalSec: 1.7,
    baseSpeed: 38,
    maxSpeed: 64,
    maxConcurrentTargets: 4,
    minWordLength: 2,
    maxWordLength: 5,
    specialTargetChance: 0.08,
    fastTargetChance: 0.0,
    allowPunctuation: false,
  },
  EASY: {
    spawnIntervalSec: 2.2,
    minSpawnIntervalSec: 1.35,
    baseSpeed: 48,
    maxSpeed: 82,
    maxConcurrentTargets: 5,
    minWordLength: 3,
    maxWordLength: 6,
    specialTargetChance: 0.1,
    fastTargetChance: 0.06,
    allowPunctuation: false,
  },
  NORMAL: {
    spawnIntervalSec: 1.85,
    minSpawnIntervalSec: 1.05,
    baseSpeed: 60,
    maxSpeed: 108,
    maxConcurrentTargets: 6,
    minWordLength: 3,
    maxWordLength: 8,
    specialTargetChance: 0.12,
    fastTargetChance: 0.12,
    allowPunctuation: false,
  },
  HARD: {
    spawnIntervalSec: 1.45,
    minSpawnIntervalSec: 0.8,
    baseSpeed: 76,
    maxSpeed: 132,
    maxConcurrentTargets: 8,
    minWordLength: 4,
    maxWordLength: 11,
    specialTargetChance: 0.14,
    fastTargetChance: 0.18,
    allowPunctuation: true,
  },
  EXPERT: {
    spawnIntervalSec: 1.15,
    minSpawnIntervalSec: 0.65,
    baseSpeed: 94,
    maxSpeed: 158,
    maxConcurrentTargets: 10,
    minWordLength: 5,
    maxWordLength: 16,
    specialTargetChance: 0.15,
    fastTargetChance: 0.24,
    allowPunctuation: true,
  },
  ADAPTIVE: {
    spawnIntervalSec: 2.0,
    minSpawnIntervalSec: 0.72,
    baseSpeed: 54,
    maxSpeed: 145,
    maxConcurrentTargets: 9,
    minWordLength: 3,
    maxWordLength: 12,
    specialTargetChance: 0.12,
    fastTargetChance: 0.15,
    allowPunctuation: true,
  },
};
