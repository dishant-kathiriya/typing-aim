import {
  DEFAULT_USER_SETTINGS,
  type ArcadeTheme,
  type DifficultySetting,
  type GameMode,
  type ModeRecords,
  type PlayerProfile,
  type SessionSummary,
  type UserSettings,
  type WordPack,
} from '../../shared/types';
import { STORAGE_LIMITS, STORAGE_SCHEMA_VERSION } from './StorageKeys';
import {
  createDefaultProfile,
  createDefaultStorageData,
  createEmptyModeRecords,
  type StorageDataV2,
} from './StorageSchema';

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function sanitizeSettings(raw: unknown): UserSettings {
  if (!isObj(raw)) {
    return { ...DEFAULT_USER_SETTINGS };
  }

  const difficulties: DifficultySetting[] = [
    'BEGINNER',
    'EASY',
    'NORMAL',
    'HARD',
    'EXPERT',
    'ADAPTIVE',
  ];
  const themes: ArcadeTheme[] = ['neon-arcade', 'cyber-violet', 'solar-flare'];
  const packs: WordPack[] = ['standard', 'developer', 'sentences', 'mixed'];

  return {
    soundEnabled:
      typeof raw.soundEnabled === 'boolean'
        ? raw.soundEnabled
        : DEFAULT_USER_SETTINGS.soundEnabled,
    musicEnabled:
      typeof raw.musicEnabled === 'boolean'
        ? raw.musicEnabled
        : DEFAULT_USER_SETTINGS.musicEnabled,
    masterVolume: clampNum(raw.masterVolume, DEFAULT_USER_SETTINGS.masterVolume, 0, 1),
    difficulty: difficulties.includes(raw.difficulty as DifficultySetting)
      ? (raw.difficulty as DifficultySetting)
      : DEFAULT_USER_SETTINGS.difficulty,
    visualEffects:
      typeof raw.visualEffects === 'boolean'
        ? raw.visualEffects
        : DEFAULT_USER_SETTINGS.visualEffects,
    screenShake:
      typeof raw.screenShake === 'boolean'
        ? raw.screenShake
        : DEFAULT_USER_SETTINGS.screenShake,
    reducedMotion:
      typeof raw.reducedMotion === 'boolean'
        ? raw.reducedMotion
        : DEFAULT_USER_SETTINGS.reducedMotion,
    theme: themes.includes(raw.theme as ArcadeTheme)
      ? (raw.theme as ArcadeTheme)
      : DEFAULT_USER_SETTINGS.theme,
    keyboardVisualization:
      typeof raw.keyboardVisualization === 'boolean'
        ? raw.keyboardVisualization
        : DEFAULT_USER_SETTINGS.keyboardVisualization,
    wordPack: packs.includes(raw.wordPack as WordPack)
      ? (raw.wordPack as WordPack)
      : DEFAULT_USER_SETTINGS.wordPack,
  };
}

function sanitizeModeRecords(raw: unknown): ModeRecords {
  const empty = createEmptyModeRecords();
  if (!isObj(raw)) {
    return empty;
  }
  return {
    bestScore: clampNum(raw.bestScore, 0, 0, 10_000_000),
    bestNetWpm: clampNum(raw.bestNetWpm, 0, 0, 500),
    bestNetCpm: clampNum(raw.bestNetCpm, 0, 0, 2500),
    bestAccuracy: clampNum(raw.bestAccuracy, 0, 0, 100),
    longestCombo: clampNum(raw.longestCombo, 0, 0, 100_000),
    longestSurvivalSec: clampNum(raw.longestSurvivalSec, 0, 0, 86_400),
    mostTargetsDestroyed: clampNum(raw.mostTargetsDestroyed, 0, 0, 100_000),
    fastestReactionMs:
      raw.fastestReactionMs === null || raw.fastestReactionMs === undefined
        ? null
        : clampNum(raw.fastestReactionMs, 0, 0, 600_000),
    gamesPlayed: clampNum(raw.gamesPlayed, 0, 0, 1_000_000),
    totalWordsDestroyed: clampNum(raw.totalWordsDestroyed, 0, 0, 10_000_000),
  };
}

function sanitizeProfile(raw: unknown, nowMs: number): PlayerProfile {
  const def = createDefaultProfile(nowMs);
  if (!isObj(raw)) {
    return def;
  }
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  return {
    playerId:
      typeof raw.playerId === 'string' && raw.playerId.length > 0 && raw.playerId.length <= 64
        ? raw.playerId
        : def.playerId,
    xp: clampNum(raw.xp, 0, 0, 100_000_000),
    level: clampNum(raw.level, 1, 1, 10_000),
    createdAt: clampNum(raw.createdAt, nowMs, 0, 9_999_999_999_999),
    currentStreak: clampNum(raw.currentStreak, 0, 0, 100_000),
    longestStreak: clampNum(raw.longestStreak, 0, 0, 100_000),
    lastPlayedLocalDate:
      typeof raw.lastPlayedLocalDate === 'string' && dateRe.test(raw.lastPlayedLocalDate)
        ? raw.lastPlayedLocalDate
        : null,
    totalGamesPlayed: clampNum(raw.totalGamesPlayed, 0, 0, 1_000_000),
    totalPlaytimeSec: clampNum(raw.totalPlaytimeSec, 0, 0, 100_000_000),
  };
}

function sanitizeSessions(raw: unknown): SessionSummary[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const modes: GameMode[] = [
    'QUICK_PLAY',
    'ENDLESS',
    'TIME_ATTACK',
    'WAVE_CHALLENGE',
    'NEVER_STOP',
  ];
  const result: SessionSummary[] = [];

  for (const item of raw) {
    if (!isObj(item)) {
      continue;
    }
    if (typeof item.id !== 'string' || item.id.length === 0 || item.id.length > 64) {
      continue;
    }
    const mode = modes.includes(item.mode as GameMode)
      ? (item.mode as GameMode)
      : 'QUICK_PLAY';
    const outcome = item.outcome === 'COMPLETED' ? 'COMPLETED' : 'SHIELD_DEPLETED';

    result.push({
      id: item.id,
      mode,
      outcome,
      durationSec: clampNum(item.durationSec, 0, 0, 86_400),
      score: clampNum(item.score, 0, 0, 10_000_000),
      netWpm: clampNum(item.netWpm, 0, 0, 500),
      netCpm: clampNum(item.netCpm, 0, 0, 2500),
      accuracy: clampNum(item.accuracy, 0, 0, 100),
      maxCombo: clampNum(item.maxCombo, 0, 0, 100_000),
      wordsDestroyed: clampNum(item.wordsDestroyed, 0, 0, 100_000),
      targetsMissed: clampNum(item.targetsMissed, 0, 0, 100_000),
      timestamp: clampNum(item.timestamp, 0, 0, 9_999_999_999_999),
    });

    if (result.length >= STORAGE_LIMITS.MAX_SESSION_HISTORY) {
      break;
    }
  }

  return result;
}

/** Migrates v1/v2 or malformed stored payloads into a validated StorageDataV2 structure. */
export function migrateStorage(raw: unknown, nowMs: number = Date.now()): StorageDataV2 {
  if (!isObj(raw)) {
    return createDefaultStorageData(nowMs);
  }

  const rawRecords = isObj(raw.records) ? raw.records : {};
  const rewardedIds = Array.isArray(raw.rewardedSessionIds)
    ? raw.rewardedSessionIds
        .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64)
        .slice(0, STORAGE_LIMITS.MAX_REWARDED_IDS)
    : [];

  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    settings: sanitizeSettings(raw.settings),
    profile: sanitizeProfile(raw.profile, nowMs),
    records: {
      quickPlay: sanitizeModeRecords(rawRecords.quickPlay),
      endless: sanitizeModeRecords(rawRecords.endless),
    },
    recentSessions: sanitizeSessions(raw.recentSessions),
    rewardedSessionIds: rewardedIds,
  };
}
