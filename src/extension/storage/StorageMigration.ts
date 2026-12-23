import { AchievementEngine } from '../../engine/achievements/AchievementEngine';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameMetadata';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  DEFAULT_USER_SETTINGS,
  wordPackToContentCategory,
  type AchievementUnlock,
  type ArcadeTheme,
  type ContentCategory,
  type ContentMasteryRecord,
  type DifficultySetting,
  type GameId,
  type GameMode,
  type GameRecords,
  type HudDensity,
  type KeystrokeSoundProfile,
  type LastGameRunPreset,
  type ModeRecords,
  type PlayerProfile,
  type SessionOutcome,
  type SessionSummary,
  type UserSettings,
  type WordPack,
} from '../../shared/types';
import { STORAGE_LIMITS, STORAGE_SCHEMA_VERSION } from './StorageKeys';
import {
  createDefaultByGameRecords,
  createDefaultProfile,
  createDefaultStorageData,
  createEmptyContentMastery,
  createEmptyContentMasteryRecord,
  createEmptyGameRecords,
  createEmptyModeRecords,
  type StorageDataV3,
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

function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && (ALL_GAME_IDS as readonly string[]).includes(value);
}

function isContentCategory(value: unknown): value is ContentCategory {
  return typeof value === 'string' && (ALL_CONTENT_CATEGORIES as readonly string[]).includes(value);
}

export function sanitizeSettings(raw: unknown): UserSettings {
  if (!isObj(raw)) {
    return { ...DEFAULT_USER_SETTINGS, lastRunByGame: {} };
  }

  const difficulties: DifficultySetting[] = [
    'BEGINNER',
    'EASY',
    'NORMAL',
    'HARD',
    'EXPERT',
    'ADAPTIVE',
  ];
  const themes: ArcadeTheme[] = [
    'neon-arcade',
    'cyber-violet',
    'solar-flare',
    'vscode-adaptive',
  ];
  const packs: WordPack[] = ['standard', 'developer', 'sentences', 'mixed'];
  const soundProfiles: KeystrokeSoundProfile[] = ['tactile', 'arcade', 'off'];
  const hudDensities: HudDensity[] = ['compact', 'standard'];

  const wordPack = packs.includes(raw.wordPack as WordPack)
    ? (raw.wordPack as WordPack)
    : DEFAULT_USER_SETTINGS.wordPack;

  const defaultContentCategory = isContentCategory(raw.defaultContentCategory)
    ? raw.defaultContentCategory
    : wordPackToContentCategory(wordPack);

  const resolvedDifficulty = difficulties.includes(raw.difficulty as DifficultySetting)
    ? (raw.difficulty as DifficultySetting)
    : DEFAULT_USER_SETTINGS.difficulty;

  const lastRunByGame: Partial<Record<GameId, LastGameRunPreset>> = {};
  if (isObj(raw.lastRunByGame)) {
    const rawLastRun = raw.lastRunByGame;
    for (const gameId of ALL_GAME_IDS) {
      if (!Object.prototype.hasOwnProperty.call(rawLastRun, gameId)) {
        continue;
      }
      const entry = rawLastRun[gameId];
      if (!isObj(entry)) {
        continue;
      }
      const meta = GAME_METADATA_CATALOG[gameId];
      const mode = meta.supportedModes.includes(entry.mode as GameMode)
        ? (entry.mode as GameMode)
        : meta.defaultMode;
      const contentCategory = isContentCategory(entry.contentCategory)
        ? entry.contentCategory
        : defaultContentCategory;
      const difficulty = difficulties.includes(entry.difficulty as DifficultySetting)
        ? (entry.difficulty as DifficultySetting)
        : resolvedDifficulty;
      const preset: LastGameRunPreset = {
        mode,
        contentCategory,
        durationSec: clampNum(entry.durationSec, 90, 15, 600),
        targetWave: clampNum(entry.targetWave, 5, 1, 20),
        difficulty,
      };
      if (typeof entry.trackId === 'string' && entry.trackId.length > 0 && entry.trackId.length <= 64) {
        preset.trackId = entry.trackId;
      }
      if (
        typeof entry.environmentId === 'string' &&
        entry.environmentId.length > 0 &&
        entry.environmentId.length <= 64
      ) {
        preset.environmentId = entry.environmentId;
      }
      lastRunByGame[gameId] = preset;
    }
  }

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
    difficulty: resolvedDifficulty,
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
    wordPack,
    defaultContentCategory,
    lastSelectedGame: isGameId(raw.lastSelectedGame)
      ? raw.lastSelectedGame
      : DEFAULT_USER_SETTINGS.lastSelectedGame,
    autoPauseOnBlur:
      typeof raw.autoPauseOnBlur === 'boolean'
        ? raw.autoPauseOnBlur
        : DEFAULT_USER_SETTINGS.autoPauseOnBlur,
    showComboPopups:
      typeof raw.showComboPopups === 'boolean'
        ? raw.showComboPopups
        : DEFAULT_USER_SETTINGS.showComboPopups,
    calmEffectsMode:
      typeof raw.calmEffectsMode === 'boolean'
        ? raw.calmEffectsMode
        : DEFAULT_USER_SETTINGS.calmEffectsMode,
    keystrokeSound: soundProfiles.includes(raw.keystrokeSound as KeystrokeSoundProfile)
      ? (raw.keystrokeSound as KeystrokeSoundProfile)
      : DEFAULT_USER_SETTINGS.keystrokeSound,
    hudDensity: hudDensities.includes(raw.hudDensity as HudDensity)
      ? (raw.hudDensity as HudDensity)
      : DEFAULT_USER_SETTINGS.hudDensity,
    lastRunByGame,
    lowGraphics:
      typeof raw.lowGraphics === 'boolean'
        ? raw.lowGraphics
        : DEFAULT_USER_SETTINGS.lowGraphics,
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

function sanitizeGameRecords(raw: unknown): GameRecords {
  const empty = createEmptyGameRecords();
  if (!isObj(raw)) {
    return empty;
  }
  const result: GameRecords = {
    bestScore: clampNum(raw.bestScore, 0, 0, 10_000_000),
    bestNetWpm: clampNum(raw.bestNetWpm, 0, 0, 500),
    bestNetCpm: clampNum(raw.bestNetCpm, 0, 0, 2500),
    bestAccuracy: clampNum(raw.bestAccuracy, 0, 0, 100),
    longestCombo: clampNum(raw.longestCombo, 0, 0, 100_000),
    longestSurvivalSec: clampNum(raw.longestSurvivalSec, 0, 0, 86_400),
    mostPromptsCompleted: clampNum(raw.mostPromptsCompleted, 0, 0, 100_000),
    fastestReactionMs:
      raw.fastestReactionMs === null || raw.fastestReactionMs === undefined
        ? null
        : clampNum(raw.fastestReactionMs, 0, 0, 600_000),
    gamesPlayed: clampNum(raw.gamesPlayed, 0, 0, 1_000_000),
    totalPromptsCompleted: clampNum(raw.totalPromptsCompleted, 0, 0, 10_000_000),
  };

  if (typeof raw.bestDistanceMeters === 'number' && Number.isFinite(raw.bestDistanceMeters)) {
    result.bestDistanceMeters = clampNum(raw.bestDistanceMeters, 0, 0, 10_000_000);
  }
  if (typeof raw.bestDepthMeters === 'number' && Number.isFinite(raw.bestDepthMeters)) {
    result.bestDepthMeters = clampNum(raw.bestDepthMeters, 0, 0, 100_000);
  }
  if (typeof raw.bestTopSpeedKmh === 'number' && Number.isFinite(raw.bestTopSpeedKmh)) {
    result.bestTopSpeedKmh = clampNum(raw.bestTopSpeedKmh, 0, 0, 1000);
  }

  return result;
}

function mergeModeRecordsToGameRecords(quickPlay: ModeRecords, endless: ModeRecords): GameRecords {
  let fastestReactionMs: number | null = null;
  if (quickPlay.fastestReactionMs !== null && endless.fastestReactionMs !== null) {
    fastestReactionMs = Math.min(quickPlay.fastestReactionMs, endless.fastestReactionMs);
  } else {
    fastestReactionMs = quickPlay.fastestReactionMs ?? endless.fastestReactionMs;
  }

  return {
    bestScore: Math.max(quickPlay.bestScore, endless.bestScore),
    bestNetWpm: Math.max(quickPlay.bestNetWpm, endless.bestNetWpm),
    bestNetCpm: Math.max(quickPlay.bestNetCpm, endless.bestNetCpm),
    bestAccuracy: Math.max(quickPlay.bestAccuracy, endless.bestAccuracy),
    longestCombo: Math.max(quickPlay.longestCombo, endless.longestCombo),
    longestSurvivalSec: Math.max(quickPlay.longestSurvivalSec, endless.longestSurvivalSec),
    mostPromptsCompleted: Math.max(quickPlay.mostTargetsDestroyed, endless.mostTargetsDestroyed),
    fastestReactionMs,
    gamesPlayed: quickPlay.gamesPlayed + endless.gamesPlayed,
    totalPromptsCompleted: quickPlay.totalWordsDestroyed + endless.totalWordsDestroyed,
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
  const outcomes: SessionOutcome[] = [
    'COMPLETED',
    'SHIELD_DEPLETED',
    'OXYGEN_DEPLETED',
    'HULL_DESTROYED',
    'RACE_FINISHED',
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
    const outcome = outcomes.includes(item.outcome as SessionOutcome)
      ? (item.outcome as SessionOutcome)
      : 'SHIELD_DEPLETED';

    result.push({
      id: item.id,
      gameId: isGameId(item.gameId) ? item.gameId : 'typing-arena',
      contentCategory: isContentCategory(item.contentCategory) ? item.contentCategory : 'mixed',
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

function sanitizeContentMastery(raw: unknown): Record<ContentCategory, ContentMasteryRecord> {
  const mastery = createEmptyContentMastery();
  if (!isObj(raw)) {
    return mastery;
  }
  for (const cat of ALL_CONTENT_CATEGORIES) {
    const entry = raw[cat];
    if (!isObj(entry)) {
      mastery[cat] = createEmptyContentMasteryRecord();
      continue;
    }
    mastery[cat] = {
      promptsCompleted: clampNum(entry.promptsCompleted, 0, 0, 100_000_000),
      bestWpm: clampNum(entry.bestWpm, 0, 0, 500),
      bestAccuracy: clampNum(entry.bestAccuracy, 0, 0, 100),
      lastPracticedAt:
        entry.lastPracticedAt === null || entry.lastPracticedAt === undefined
          ? null
          : clampNum(entry.lastPracticedAt, 0, 0, 9_999_999_999_999),
    };
  }
  return mastery;
}

function sanitizeAchievements(raw: unknown): AchievementUnlock[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const result: AchievementUnlock[] = [];

  for (const item of raw) {
    if (!isObj(item)) {
      continue;
    }
    if (typeof item.id !== 'string' || item.id.length === 0 || item.id.length > 64) {
      continue;
    }
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    result.push({
      id: item.id,
      unlockedAt: clampNum(item.unlockedAt, 0, 0, 9_999_999_999_999),
    });
  }

  return result;
}

/** Migrates v1/v2/v3 or malformed stored payloads into a validated StorageDataV3 structure. */
export function migrateStorage(raw: unknown, nowMs: number = Date.now()): StorageDataV3 {
  if (!isObj(raw)) {
    return createDefaultStorageData(nowMs);
  }

  const rawRecords = isObj(raw.records) ? raw.records : {};
  const quickPlay = sanitizeModeRecords(rawRecords.quickPlay);
  const endless = sanitizeModeRecords(rawRecords.endless);

  const byGame = createDefaultByGameRecords();
  if (isObj(rawRecords.byGame)) {
    for (const gameId of ALL_GAME_IDS) {
      if (isObj(rawRecords.byGame[gameId])) {
        byGame[gameId] = sanitizeGameRecords(rawRecords.byGame[gameId]);
      } else if (gameId === 'typing-arena') {
        byGame['typing-arena'] = mergeModeRecordsToGameRecords(quickPlay, endless);
      }
    }
  } else {
    byGame['typing-arena'] = mergeModeRecordsToGameRecords(quickPlay, endless);
  }

  const rewardedSet = new Set<string>();
  if (Array.isArray(raw.rewardedSessionIds)) {
    for (const id of raw.rewardedSessionIds) {
      if (typeof id === 'string' && id.length > 0 && id.length <= 64 && !rewardedSet.has(id)) {
        rewardedSet.add(id);
        if (rewardedSet.size >= STORAGE_LIMITS.MAX_REWARDED_IDS) {
          break;
        }
      }
    }
  }

  const migrated: StorageDataV3 = {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    settings: sanitizeSettings(raw.settings),
    profile: sanitizeProfile(raw.profile, nowMs),
    records: {
      quickPlay,
      endless,
      byGame,
    },
    recentSessions: sanitizeSessions(raw.recentSessions),
    rewardedSessionIds: Array.from(rewardedSet),
    contentMastery: sanitizeContentMastery(raw.contentMastery),
    achievements: sanitizeAchievements(raw.achievements),
  };

  // Retroactively award any milestones earned in v1/v2 or not yet recorded
  const retroactive = AchievementEngine.evaluateRetroactive(migrated, nowMs);
  if (retroactive.length > 0) {
    migrated.achievements = [...migrated.achievements, ...retroactive];
  }

  return migrated;
}
