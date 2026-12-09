import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS, XP_CONFIG } from '../../src/extension/storage/StorageKeys';
import { migrateStorage } from '../../src/extension/storage/StorageMigration';
import {
  calculateLevelFromXp,
  calendarDayDiff,
  StorageService,
  toLocalDateString,
  type MementoLike,
} from '../../src/extension/storage/StorageService';
import { DEFAULT_USER_SETTINGS, type SessionResult } from '../../src/shared/types';

function createMockMemento(initial: Record<string, unknown> = {}): MementoLike & {
  store: Record<string, unknown>;
} {
  const store: Record<string, unknown> = { ...initial };
  return {
    store,
    get<T>(key: string): T | undefined {
      return store[key] as T | undefined;
    },
    update(key: string, value: unknown): void {
      store[key] = value;
    },
  };
}

function makeSession(overrides: Partial<SessionResult> = {}): SessionResult {
  return {
    sessionId: 'sess-1',
    mode: 'QUICK_PLAY',
    outcome: 'COMPLETED',
    score: 500,
    netWpm: 62,
    rawWpm: 66,
    netCpm: 310,
    accuracy: 95,
    maxCombo: 10,
    wordsDestroyed: 15,
    targetsMissed: 1,
    mistakes: 2,
    avgReactionMs: 320,
    durationSec: 60,
    timestamp: new Date(2026, 5, 10, 14, 0, 0).getTime(),
    ...overrides,
  };
}

describe('StorageMigration & Malformed Data Recovery', () => {
  it('recovers safe defaults from null, primitive, or corrupted stored objects', () => {
    const fromNull = migrateStorage(null, 1000);
    expect(fromNull.schemaVersion).toBe(2);
    expect(fromNull.settings).toEqual(DEFAULT_USER_SETTINGS);
    expect(fromNull.profile.level).toBe(1);
    expect(fromNull.recentSessions).toEqual([]);

    const fromCorrupt = migrateStorage(
      {
        schemaVersion: 1,
        settings: {
          soundEnabled: 'not-bool',
          masterVolume: 99,
          difficulty: 'INVALID',
          theme: 'unknown-theme',
          wordPack: 'developer',
        },
        profile: {
          xp: -50,
          level: 0,
          lastPlayedLocalDate: 'bad-date',
        },
        records: {
          quickPlay: { bestScore: 1200, bestAccuracy: 150 },
        },
        recentSessions: [
          { id: 'ok-1', mode: 'ENDLESS', outcome: 'COMPLETED', score: 300, netWpm: 50 },
          { id: '', score: 100 }, // invalid empty id
          'bad-entry',
        ],
      },
      2000
    );

    expect(fromCorrupt.settings.soundEnabled).toBe(true);
    expect(fromCorrupt.settings.masterVolume).toBe(1);
    expect(fromCorrupt.settings.difficulty).toBe('NORMAL');
    expect(fromCorrupt.settings.wordPack).toBe('developer');
    expect(fromCorrupt.profile.xp).toBe(0);
    expect(fromCorrupt.profile.level).toBe(1);
    expect(fromCorrupt.profile.lastPlayedLocalDate).toBeNull();
    expect(fromCorrupt.records.quickPlay.bestScore).toBe(1200);
    expect(fromCorrupt.records.quickPlay.bestAccuracy).toBe(100);
    expect(fromCorrupt.recentSessions.length).toBe(1);
  });

  it('migrates legacy v1 key from Memento when v2 key is absent', () => {
    const memento = createMockMemento({
      [STORAGE_KEYS.LEGACY_V1]: {
        schemaVersion: 1,
        settings: { ...DEFAULT_USER_SETTINGS, theme: 'cyber-violet' },
        records: { quickPlay: { bestScore: 777 } },
      },
    });
    const service = new StorageService(memento);
    const loaded = service.load();
    expect(loaded.schemaVersion).toBe(2);
    expect(loaded.settings.theme).toBe('cyber-violet');
    expect(loaded.records.quickPlay.bestScore).toBe(777);
  });
});

describe('StorageService persistence, records, XP, and streaks', () => {
  it('persists settings and sessions, updates records only when beaten, and prevents duplicate XP', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento, { now: () => 10_000 }, 3);

    await service.saveSettings({ ...DEFAULT_USER_SETTINGS, soundEnabled: false, theme: 'solar-flare' });
    // Re-instantiate to prove reload from Memento
    const reloaded = new StorageService(memento, { now: () => 10_000 }, 3);
    expect(reloaded.load().settings.soundEnabled).toBe(false);
    expect(reloaded.load().settings.theme).toBe('solar-flare');

    const first = await reloaded.saveSession(makeSession({ sessionId: 's1', score: 500, netWpm: 60 }));
    expect(first.newRecords.score).toBe(true);
    expect(first.xpReward.xpAwarded).toBeGreaterThan(XP_CONFIG.BASE_SESSION_XP);
    expect(first.data.profile.totalGamesPlayed).toBe(1);

    // Duplicate sessionId does not award duplicate XP or increment gamesPlayed
    const dup = await reloaded.saveSession(makeSession({ sessionId: 's1', score: 9999 }));
    expect(dup.xpReward.xpAwarded).toBe(0);
    expect(dup.data.profile.totalGamesPlayed).toBe(1);
    expect(dup.data.records.quickPlay.bestScore).toBe(500);

    // Lower score does not overwrite personal best
    const lower = await reloaded.saveSession(makeSession({ sessionId: 's2', score: 200, netWpm: 40 }));
    expect(lower.newRecords.score).toBe(false);
    expect(lower.data.records.quickPlay.bestScore).toBe(500);

    // History respects configurable limit (3)
    await reloaded.saveSession(makeSession({ sessionId: 's3', mode: 'ENDLESS', score: 800 }));
    await reloaded.saveSession(makeSession({ sessionId: 's4', mode: 'WAVE_CHALLENGE', score: 900 }));
    expect(reloaded.load().recentSessions.length).toBe(3);
  });

  it('calculates level progression from XP', () => {
    expect(calculateLevelFromXp(0)).toBe(1);
    expect(calculateLevelFromXp(99)).toBe(1);
    expect(calculateLevelFromXp(100)).toBe(2);
    expect(calculateLevelFromXp(250)).toBe(3); // 100 + 150
  });

  it('handles daily streaks across same-day, next-day, month-end, and missed-day boundaries', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento);

    const day1 = new Date(2026, 0, 31, 23, 50, 0).getTime(); // Jan 31 23:50 local
    const sameDay = new Date(2026, 0, 31, 23, 59, 0).getTime();
    const day2 = new Date(2026, 1, 1, 0, 5, 0).getTime(); // Feb 1 00:05 local (next calendar day)
    const day4 = new Date(2026, 1, 3, 12, 0, 0).getTime(); // Feb 3 (missed Feb 2)

    expect(calendarDayDiff(toLocalDateString(day1), toLocalDateString(day2))).toBe(1);

    await service.saveSession(makeSession({ sessionId: 'd1', timestamp: day1 }));
    expect(service.load().profile.currentStreak).toBe(1);

    await service.saveSession(makeSession({ sessionId: 'd1b', timestamp: sameDay }));
    expect(service.load().profile.currentStreak).toBe(1);

    await service.saveSession(makeSession({ sessionId: 'd2', timestamp: day2 }));
    expect(service.load().profile.currentStreak).toBe(2);
    expect(service.load().profile.longestStreak).toBe(2);

    await service.saveSession(makeSession({ sessionId: 'd4', timestamp: day4 }));
    expect(service.load().profile.currentStreak).toBe(1);
    expect(service.load().profile.longestStreak).toBe(2);
  });

  it('exports JSON and supports scoped resets', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento, { now: () => 50_000 });
    await service.saveSession(makeSession({ sessionId: 'x1', score: 600 }));

    const exported = JSON.parse(service.exportData());
    expect(exported.schemaVersion).toBe(2);
    expect(exported.records.quickPlay.bestScore).toBe(600);
    expect(exported.recentSessions.length).toBe(1);

    await service.resetScope('HISTORY');
    expect(service.load().recentSessions.length).toBe(0);
    expect(service.load().records.quickPlay.bestScore).toBe(600);

    await service.resetScope('RECORDS');
    expect(service.load().records.quickPlay.bestScore).toBe(0);
    expect(service.load().profile.xp).toBeGreaterThan(0);

    await service.resetScope('PROGRESSION');
    expect(service.load().profile.xp).toBe(0);
    expect(service.load().profile.level).toBe(1);

    await service.saveSettings({ ...DEFAULT_USER_SETTINGS, theme: 'cyber-violet' });
    await service.resetScope('ALL');
    expect(service.load().settings.theme).toBe('neon-arcade');
  });
});
