import { AchievementEngine } from '../../engine/achievements/AchievementEngine';
import {
  contentCategoryToWordPack,
  wordPackToContentCategory,
  type AchievementUnlock,
  type ContentCategory,
  type GameId,
  type NewRecordFlags,
  type ResetScope,
  type SessionResult,
  type SessionSummary,
  type UserSettings,
  type XpRewardSummary,
} from '../../shared/types';
import { STORAGE_KEYS, STORAGE_LIMITS, XP_CONFIG } from './StorageKeys';
import { migrateStorage, sanitizeSettings } from './StorageMigration';
import {
  createDefaultProfile,
  createDefaultRecords,
  createDefaultStorageData,
  createEmptyContentMastery,
  type StorageDataV3,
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

function isPlainObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasRecoverableCore(raw: unknown): boolean {
  return isPlainObj(raw) && (isPlainObj(raw.profile) || isPlainObj(raw.records));
}

export class StorageService {
  private readonly memento: MementoLike;
  private readonly clock: StorageClock;
  private readonly historyLimit: number;
  private cached: StorageDataV3 | null = null;

  constructor(
    memento: MementoLike,
    clock: StorageClock = defaultClock,
    historyLimit: number = STORAGE_LIMITS.MAX_SESSION_HISTORY
  ) {
    this.memento = memento;
    this.clock = clock;
    this.historyLimit = Math.max(1, historyLimit);
  }

  public load(): StorageDataV3 {
    if (this.cached) {
      return this.cached;
    }

    const rawV3 = this.memento.get<unknown>(STORAGE_KEYS.ROOT_V3);
    const rawV2 = this.memento.get<unknown>(STORAGE_KEYS.ROOT_V2);
    const rawV1 = this.memento.get<unknown>(STORAGE_KEYS.LEGACY_V1);

    let raw: unknown;
    if (hasRecoverableCore(rawV3)) {
      raw = rawV3;
    } else if (hasRecoverableCore(rawV2)) {
      raw = rawV2;
    } else if (hasRecoverableCore(rawV1)) {
      raw = rawV1;
    } else {
      raw = rawV3 ?? rawV2 ?? rawV1;
    }

    this.cached = migrateStorage(raw, this.clock.now());
    return this.cached;
  }

  public async saveSettings(settings: UserSettings): Promise<StorageDataV3> {
    const data = this.load();
    const prev = data.settings;
    const rawIncoming = settings as unknown as Record<string, unknown>;
    const hasIncomingCategory = rawIncoming.defaultContentCategory !== undefined;

    const next = sanitizeSettings({
      ...prev,
      ...settings,
      ...(hasIncomingCategory || settings.wordPack === prev.wordPack
        ? {}
        : { defaultContentCategory: wordPackToContentCategory(settings.wordPack) }),
    });

    if (hasIncomingCategory) {
      if (next.defaultContentCategory !== prev.defaultContentCategory && next.wordPack === prev.wordPack) {
        next.wordPack = contentCategoryToWordPack(next.defaultContentCategory);
      } else if (
        next.wordPack !== prev.wordPack &&
        next.defaultContentCategory === prev.defaultContentCategory
      ) {
        next.defaultContentCategory = wordPackToContentCategory(next.wordPack);
      }
    }

    data.settings = next;
    await this.persist(data);
    return data;
  }

  public async saveSession(result: SessionResult): Promise<{
    data: StorageDataV3;
    newRecords: NewRecordFlags;
    xpReward: XpRewardSummary;
    newAchievements: AchievementUnlock[];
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
        newAchievements: [],
      };
    }

    const gameId: GameId = result.gameId ?? 'typing-arena';
    const contentCategory: ContentCategory =
      result.contentCategory ?? data.settings.defaultContentCategory ?? 'mixed';

    const prevGame = data.records.byGame[gameId];
    const newRecords: NewRecordFlags = {
      score: result.score > prevGame.bestScore,
      netWpm: result.netWpm > prevGame.bestNetWpm,
      accuracy: result.accuracy > prevGame.bestAccuracy && result.wordsDestroyed > 0,
      longestCombo: result.maxCombo > prevGame.longestCombo,
    };

    const updatedGame = {
      bestScore: Math.max(prevGame.bestScore, result.score),
      bestNetWpm: Math.max(prevGame.bestNetWpm, result.netWpm),
      bestNetCpm: Math.max(prevGame.bestNetCpm, result.netCpm),
      bestAccuracy:
        result.wordsDestroyed > 0
          ? Math.max(prevGame.bestAccuracy, result.accuracy)
          : prevGame.bestAccuracy,
      longestCombo: Math.max(prevGame.longestCombo, result.maxCombo),
      longestSurvivalSec: Math.max(prevGame.longestSurvivalSec, result.durationSec),
      mostPromptsCompleted: Math.max(prevGame.mostPromptsCompleted, result.wordsDestroyed),
      fastestReactionMs:
        result.avgReactionMs !== null
          ? prevGame.fastestReactionMs === null
            ? result.avgReactionMs
            : Math.min(prevGame.fastestReactionMs, result.avgReactionMs)
          : prevGame.fastestReactionMs,
      gamesPlayed: prevGame.gamesPlayed + 1,
      totalPromptsCompleted: prevGame.totalPromptsCompleted + result.wordsDestroyed,
      ...(prevGame.bestDistanceMeters !== undefined || result.gameMetrics?.distanceMeters !== undefined
        ? {
            bestDistanceMeters: Math.max(
              prevGame.bestDistanceMeters ?? 0,
              result.gameMetrics?.distanceMeters ?? 0
            ),
          }
        : {}),
      ...(prevGame.bestDepthMeters !== undefined || result.gameMetrics?.maxDepthMeters !== undefined
        ? {
            bestDepthMeters: Math.max(
              prevGame.bestDepthMeters ?? 0,
              result.gameMetrics?.maxDepthMeters ?? 0
            ),
          }
        : {}),
      ...(prevGame.bestTopSpeedKmh !== undefined || result.gameMetrics?.topSpeedKmh !== undefined
        ? {
            bestTopSpeedKmh: Math.max(
              prevGame.bestTopSpeedKmh ?? 0,
              result.gameMetrics?.topSpeedKmh ?? 0
            ),
          }
        : {}),
    };
    data.records.byGame[gameId] = updatedGame;

    // Keep v1.0.0 legacy projections synchronized with typing-arena
    if (gameId === 'typing-arena') {
      const bucketKey =
        result.mode === 'ENDLESS' ||
        result.mode === 'WAVE_CHALLENGE' ||
        result.mode === 'NEVER_STOP'
          ? 'endless'
          : 'quickPlay';
      const prev = data.records[bucketKey];

      data.records[bucketKey] = {
        bestScore: Math.max(prev.bestScore, result.score),
        bestNetWpm: Math.max(prev.bestNetWpm, result.netWpm),
        bestNetCpm: Math.max(prev.bestNetCpm, result.netCpm),
        bestAccuracy:
          result.wordsDestroyed > 0
            ? Math.max(prev.bestAccuracy, result.accuracy)
            : prev.bestAccuracy,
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
    }

    // Update content mastery stats
    const prevMastery = data.contentMastery[contentCategory];
    data.contentMastery[contentCategory] = {
      promptsCompleted: prevMastery.promptsCompleted + result.wordsDestroyed,
      bestWpm: Math.max(prevMastery.bestWpm, result.netWpm),
      bestAccuracy:
        result.wordsDestroyed > 0
          ? Math.max(prevMastery.bestAccuracy, result.accuracy)
          : prevMastery.bestAccuracy,
      lastPracticedAt: result.timestamp || this.clock.now(),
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
    }
    data.profile.longestStreak = Math.max(
      data.profile.longestStreak,
      data.profile.currentStreak
    );
    data.profile.lastPlayedLocalDate = todayStr;
    data.profile.totalGamesPlayed += 1;
    data.profile.totalPlaytimeSec =
      Math.round((data.profile.totalPlaytimeSec + result.durationSec) * 10) / 10;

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
      gameId,
      contentCategory,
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

    // Evaluate achievements
    const newAchievements = AchievementEngine.evaluateSession(
      data,
      result,
      result.timestamp || this.clock.now()
    );
    if (newAchievements.length > 0) {
      data.achievements = [...data.achievements, ...newAchievements];
    }

    await this.persist(data);

    return {
      data,
      newRecords,
      xpReward: {
        xpAwarded,
        leveledUp,
        newLevel: data.profile.level,
      },
      newAchievements,
    };
  }

  public async resetScope(scope: ResetScope): Promise<StorageDataV3> {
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
        data.achievements = [];
        data.contentMastery = createEmptyContentMastery();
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
        contentMastery: data.contentMastery,
        achievements: data.achievements,
      },
      null,
      2
    );
  }

  private async persist(data: StorageDataV3): Promise<void> {
    this.cached = data;
    await this.memento.update(STORAGE_KEYS.ROOT_V3, data);
  }
}
