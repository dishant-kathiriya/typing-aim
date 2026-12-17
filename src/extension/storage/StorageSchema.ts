import * as crypto from 'node:crypto';
import {
  ALL_CONTENT_CATEGORIES,
  DEFAULT_USER_SETTINGS,
  type AchievementUnlock,
  type ContentCategory,
  type ContentMasteryRecord,
  type GameId,
  type GameRecords,
  type ModeRecords,
  type PersonalRecords,
  type PlayerProfile,
  type SessionSummary,
  type UserSettings,
} from '../../shared/types';
import { STORAGE_SCHEMA_VERSION } from './StorageKeys';

export interface StorageDataV2 {
  schemaVersion: 2;
  settings: UserSettings;
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: SessionSummary[];
  rewardedSessionIds: string[];
}

export interface StorageDataV3 {
  schemaVersion: 3;
  settings: UserSettings;
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: SessionSummary[];
  rewardedSessionIds: string[];
  contentMastery: Record<ContentCategory, ContentMasteryRecord>;
  achievements: AchievementUnlock[];
}

export function createEmptyModeRecords(): ModeRecords {
  return {
    bestScore: 0,
    bestNetWpm: 0,
    bestNetCpm: 0,
    bestAccuracy: 0,
    longestCombo: 0,
    longestSurvivalSec: 0,
    mostTargetsDestroyed: 0,
    fastestReactionMs: null,
    gamesPlayed: 0,
    totalWordsDestroyed: 0,
  };
}

export function createEmptyGameRecords(): GameRecords {
  return {
    bestScore: 0,
    bestNetWpm: 0,
    bestNetCpm: 0,
    bestAccuracy: 0,
    longestCombo: 0,
    longestSurvivalSec: 0,
    mostPromptsCompleted: 0,
    fastestReactionMs: null,
    gamesPlayed: 0,
    totalPromptsCompleted: 0,
  };
}

export function createDefaultByGameRecords(): Record<GameId, GameRecords> {
  return {
    'typing-arena': createEmptyGameRecords(),
    'typing-racer': createEmptyGameRecords(),
    'deep-dive': createEmptyGameRecords(),
    'space-survival': createEmptyGameRecords(),
    'cyber-runner': createEmptyGameRecords(),
  };
}

export function createDefaultRecords(): PersonalRecords {
  return {
    quickPlay: createEmptyModeRecords(),
    endless: createEmptyModeRecords(),
    byGame: createDefaultByGameRecords(),
  };
}

export function createEmptyContentMasteryRecord(): ContentMasteryRecord {
  return {
    promptsCompleted: 0,
    bestWpm: 0,
    bestAccuracy: 0,
    lastPracticedAt: null,
  };
}

export function createEmptyContentMastery(): Record<ContentCategory, ContentMasteryRecord> {
  const mastery = {} as Record<ContentCategory, ContentMasteryRecord>;
  for (const cat of ALL_CONTENT_CATEGORIES) {
    mastery[cat] = createEmptyContentMasteryRecord();
  }
  return mastery;
}

export function createDefaultProfile(nowMs: number = Date.now()): PlayerProfile {
  return {
    playerId: crypto.randomUUID(),
    xp: 0,
    level: 1,
    createdAt: nowMs,
    currentStreak: 0,
    longestStreak: 0,
    lastPlayedLocalDate: null,
    totalGamesPlayed: 0,
    totalPlaytimeSec: 0,
  };
}

export function createDefaultStorageData(nowMs: number = Date.now()): StorageDataV3 {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    settings: { ...DEFAULT_USER_SETTINGS },
    profile: createDefaultProfile(nowMs),
    records: createDefaultRecords(),
    recentSessions: [],
    rewardedSessionIds: [],
    contentMastery: createEmptyContentMastery(),
    achievements: [],
  };
}
