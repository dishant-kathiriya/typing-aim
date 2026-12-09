import * as crypto from 'node:crypto';
import {
  DEFAULT_USER_SETTINGS,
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

export function createDefaultRecords(): PersonalRecords {
  return {
    quickPlay: createEmptyModeRecords(),
    endless: createEmptyModeRecords(),
  };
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

export function createDefaultStorageData(nowMs: number = Date.now()): StorageDataV2 {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    settings: { ...DEFAULT_USER_SETTINGS },
    profile: createDefaultProfile(nowMs),
    records: createDefaultRecords(),
    recentSessions: [],
    rewardedSessionIds: [],
  };
}
