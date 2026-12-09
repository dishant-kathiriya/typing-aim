import type {
  NewRecordFlags,
  ResetScope,
  SessionResult,
  SessionSummary,
  UserSettings,
  XpRewardSummary,
} from '../../shared/types';
import { STORAGE_KEYS, STORAGE_LIMITS, XP_CONFIG } from './StorageKeys';
import { migrateStorage } from './StorageMigration';
import {
  createDefaultProfile,
  createDefaultRecords,
  createDefaultStorageData,
  type StorageDataV2,
} from './StorageSchema';

export interface MementoLike {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): PromiseLike<void> | void;
}

export interface StorageClock {
  now(): number;
}

const defaultClock: StorageClock = {
  now: () => Date.now(),
};

export function toLocalDateString(timestampMs: number): string {
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function calendarDayDiff(prevDateStr: string, currDateStr: string): number {
  const [py, pm, pd] = prevDateStr.split('-').map(Number);
  const [cy, cm, cd] = currDateStr.split('-').map(Number);
  if (!py || !pm || !pd || !cy || !cm || !cd) {
    return 0;
  }
  const prevUtc = Date.UTC(py, pm - 1, pd);
  const currUtc = Date.UTC(cy, cm - 1, cd);
  return Math.round((currUtc - prevUtc) / 86_400_000);
}

export function calculateLevelFromXp(xp: number): number {
  let remaining = Math.max(0, Math.floor(xp));
  let level = 1;
  let threshold = XP_CONFIG.LEVEL_BASE_XP;

  while (remaining >= threshold) {
    remaining -= threshold;
    level++;
    threshold += XP_CONFIG.LEVEL_STEP_XP;
  }
  return level;
}

export class StorageService {
  private readonly memento: MementoLike;
  private readonly clock: StorageClock;
  private readonly historyLimit: number;
  private cached: StorageDataV2 | null = null;

  constructor(
    memento: MementoLike,
    clock: StorageClock = defaultClock,
    historyLimit: number = STORAGE_LIMITS.MAX_SESSION_HISTORY
  ) {
    this.memento = memento;
    this.clock = clock;
    this.historyLimit = Math.max(1, historyLimit);
  }

  public load(): StorageDataV2 {
    if (this.cached) {
      return this.cached;
    }

    const rawV2 = this.memento.get<unknown>(STORAGE_KEYS.ROOT_V2);
    const raw =
      rawV2 !== undefined ? rawV2 : this.memento.get<unknown>(STORAGE_KEYS.LEGACY_V1);

    this.cached = migrateStorage(raw, this.clock.now());
    return this.cached;
  }

  public async saveSettings(settings: UserSettings): Promise<StorageDataV2> {
    const data = this.load();
    data.settings = { ...settings };
    await this.persist(data);
    return data;
  }

  public async saveSession(result: SessionResult): Promise<{
    data: StorageDataV2;
    newRecords: NewRecordFlags;
    xpReward: XpRewardSummary;
  }> {
    const data = this.load();
    const sessionId =
      result.sessionId ?? `${result.timestamp}-${result.mode}-${result.score}`;

    // Prevent duplicate XP rewards & duplicate history entries
    if (data.rewardedSessionIds.includes(sessionId)) {
      return {
        data,
        newRecords: { score: false, netWpm: false, accuracy: false, longestCombo: false },
        xpReward: { xpAwarded: 0, leveledUp: false, newLevel: data.profile.level },
      };
    }

    const bucketKey =
      result.mode === 'ENDLESS' ||
      result.mode === 'WAVE_CHALLENGE' ||
      result.mode === 'NEVER_STOP'
        ? 'endless'
        : 'quickPlay';
    const prev = data.records[bucketKey];

    const newRecords: NewRecordFlags = {
      score: result.score > prev.bestScore,
      netWpm: result.netWpm > prev.bestNetWpm,
      accuracy: result.accuracy > prev.bestAccuracy && result.wordsDestroyed > 0,
      longestCombo: result.maxCombo > prev.longestCombo,
    };

    data.records[bucketKey] = {
      bestScore: Math.max(prev.bestScore, result.score),
      bestNetWpm: Math.max(prev.bestNetWpm, result.netWpm),
      bestNetCpm: Math.max(prev.bestNetCpm, result.netCpm),
      bestAccuracy: Math.max(prev.bestAccuracy, result.accuracy),
      longestCombo: Math.max(prev.longestCombo, result.maxCombo),
      longestSurvivalSec: Math.max(prev.longestSurvivalSec, result.durationSec),
      mostTargetsDestroyed: Math.max(prev.mostTargetsDestroyed, result.wordsDestroyed),
      fastestReactionMs:
        result.avgReactionMs !== null
          ? prev.fastestReactionMs === null
            ? result.avgReactionMs
            : Math.min(prev.fastestReactionMs, result.avgReactionMs)
          : prev.fastestReactionMs,
      gamesPlayed: prev.gamesPlayed + 1,
      totalWordsDestroyed: prev.totalWordsDestroyed + result.wordsDestroyed,
    };

    // Update daily streak using local calendar date
    const todayStr = toLocalDateString(result.timestamp || this.clock.now());
    const lastDate = data.profile.lastPlayedLocalDate;
    if (lastDate === null) {
      data.profile.currentStreak = 1;
    } else {
      const diff = calendarDayDiff(lastDate, todayStr);
      if (diff === 1) {
        data.profile.currentStreak += 1;
      } else if (diff > 1) {
        data.profile.currentStreak = 1;
      }
      // diff <= 0: same day (or clock skew) -> keep currentStreak unchanged
    }
    data.profile.longestStreak = Math.max(
      data.profile.longestStreak,
      data.profile.currentStreak
    );
    data.profile.lastPlayedLocalDate = todayStr;
    data.profile.totalGamesPlayed += 1;
    data.profile.totalPlaytimeSec = Math.round(
      (data.profile.totalPlaytimeSec + result.durationSec) * 10
    ) / 10;

    // Calculate offline XP & level progression
    const wordXp = result.wordsDestroyed * XP_CONFIG.XP_PER_WORD;
    const timeXp = Math.floor((result.durationSec / 60) * XP_CONFIG.XP_PER_MINUTE);
    const completionXp = result.outcome === 'COMPLETED' ? XP_CONFIG.COMPLETION_BONUS_XP : 0;
    const recordXp =
      newRecords.score || newRecords.netWpm ? XP_CONFIG.NEW_RECORD_BONUS_XP : 0;
    const xpAwarded =
      XP_CONFIG.BASE_SESSION_XP + wordXp + timeXp + completionXp + recordXp;

    const prevLevel = data.profile.level;
    data.profile.xp += xpAwarded;
    data.profile.level = calculateLevelFromXp(data.profile.xp);
    const leveledUp = data.profile.level > prevLevel;

    // Append bounded session history
    const summary: SessionSummary = {
      id: sessionId,
      mode: result.mode,
      outcome: result.outcome,
      durationSec: result.durationSec,
      score: result.score,
      netWpm: result.netWpm,
      netCpm: result.netCpm,
      accuracy: result.accuracy,
      maxCombo: result.maxCombo,
      wordsDestroyed: result.wordsDestroyed,
      targetsMissed: result.targetsMissed,
      timestamp: result.timestamp,
    };

    data.recentSessions = [summary, ...data.recentSessions].slice(0, this.historyLimit);
    data.rewardedSessionIds = [sessionId, ...data.rewardedSessionIds].slice(
      0,
      STORAGE_LIMITS.MAX_REWARDED_IDS
    );

    await this.persist(data);

    return {
      data,
      newRecords,
      xpReward: {
        xpAwarded,
        leveledUp,
        newLevel: data.profile.level,
      },
    };
  }

  public async resetScope(scope: ResetScope): Promise<StorageDataV2> {
    const data = this.load();
    const nowMs = this.clock.now();

    switch (scope) {
      case 'RECORDS':
        data.records = createDefaultRecords();
        break;
      case 'HISTORY':
        data.recentSessions = [];
        break;
      case 'PROGRESSION':
        data.profile = createDefaultProfile(nowMs);
        data.rewardedSessionIds = [];
        break;
      case 'ALL': {
        const fresh = createDefaultStorageData(nowMs);
        this.cached = fresh;
        await this.persist(fresh);
        return fresh;
      }
    }

    await this.persist(data);
    return data;
  }

  public exportData(): string {
    const data = this.load();
    return JSON.stringify(
      {
        exportedAt: new Date(this.clock.now()).toISOString(),
        schemaVersion: data.schemaVersion,
        profile: data.profile,
        records: data.records,
        settings: data.settings,
        recentSessions: data.recentSessions,
      },
      null,
      2
    );
  }

  private async persist(data: StorageDataV2): Promise<void> {
    this.cached = data;
    await this.memento.update(STORAGE_KEYS.ROOT_V2, data);
  }
}
