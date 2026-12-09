import type { GameMode, SessionResult, WordPack } from '../shared/types';

export type EngineLifecycleState = 'IDLE' | 'RUNNING' | 'PAUSED' | 'GAME_OVER' | 'COMPLETED';

export type DifficultyLevel = 'BEGINNER' | 'EASY' | 'NORMAL' | 'HARD' | 'EXPERT' | 'ADAPTIVE';

export type TargetKind = 'STANDARD' | 'BONUS' | 'FAST';

export interface EngineClock {
  now(): number;
}

export interface RandomGenerator {
  next(): number;
}

export interface TargetEntity {
  id: number;
  word: string;
  typedIndex: number;
  hadMistake: boolean;
  kind: TargetKind;
  x: number;
  y: number;
  speed: number;
  spawnedAtMs: number;
  lockableAtMs: number;
}

export interface EngineConfig {
  mode: GameMode;
  difficulty: DifficultyLevel;
  wordPack: WordPack;
  quickPlayDurationSec?: number;
  targetWave?: number;
  maxShield?: number;
  maxLives?: number;
  allowBackspace?: boolean;
  clock?: EngineClock;
  rng?: RandomGenerator;
}

export interface DifficultyParameters {
  wave: number;
  spawnIntervalSec: number;
  targetSpeed: number;
  maxConcurrentTargets: number;
  minWordLength: number;
  maxWordLength: number;
  specialTargetChance: number;
  fastTargetChance: number;
  allowPunctuation: boolean;
}

export interface TypingStats {
  totalKeystrokes: number;
  correctKeystrokes: number;
  mistakes: number;
  backspaces: number;
  rawWpm: number;
  netWpm: number;
  burstWpm: number;
  rawCpm: number;
  netCpm: number;
  accuracy: number;
  avgReactionMs: number | null;
}

export interface HudSnapshot {
  state: EngineLifecycleState;
  mode: GameMode;
  difficulty: DifficultyLevel;
  wave: number;
  score: number;
  combo: number;
  maxCombo: number;
  multiplier: number;
  shield: number;
  maxShield: number;
  lives: number;
  maxLives: number;
  wordsDestroyed: number;
  mistakes: number;
  netWpm: number;
  rawWpm: number;
  netCpm: number;
  accuracy: number;
  elapsedSec: number;
  timeRemainingSec: number | null;
  lockedTargetId: number | null;
}

export type EngineEvent =
  | { type: 'STATE_CHANGED'; state: EngineLifecycleState }
  | { type: 'TARGET_SPAWNED'; target: TargetEntity }
  | { type: 'TARGET_LOCKED'; targetId: number }
  | { type: 'TARGET_UNLOCKED'; targetId: number }
  | { type: 'KEY_HIT'; targetId: number; char: string; typedIndex: number }
  | { type: 'KEY_MISTAKE'; targetId: number | null; char: string }
  | { type: 'TARGET_DESTROYED'; target: TargetEntity; pointsAwarded: number; perfect: boolean }
  | { type: 'TARGET_MISSED'; target: TargetEntity; shieldDamage: number }
  | { type: 'SESSION_ENDED'; result: SessionResult };

export type EngineEventListener = (event: EngineEvent) => void;
