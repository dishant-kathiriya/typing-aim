import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS, XP_CONFIG } from '../../src/extension/storage/StorageKeys';
import { migrateStorage, sanitizeSettings } from '../../src/extension/storage/StorageMigration';
import {
  calculateLevelFromXp,
  calendarDayDiff,
  StorageService,
  toLocalDateString,
  type MementoLike,
} from '../../src/extension/storage/StorageService';
import {
  ALL_GAME_IDS,
  DEFAULT_USER_SETTINGS,
  type SessionResult,
} from '../../src/shared/types';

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
    expect(fromNull.schemaVersion).toBe(3);
    expect(fromNull.settings).toEqual(DEFAULT_USER_SETTINGS);
    expect(fromNull.profile.level).toBe(1);
    expect(fromNull.recentSessions).toEqual([]);
    expect(fromNull.achievements).toEqual([]);
    expect(Object.keys(fromNull.records.byGame).sort()).toEqual([...ALL_GAME_IDS].sort());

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

  it('migrates legacy v1 key from Memento when v2/v3 keys are absent without deleting v1', () => {
    const legacyV1 = {
      schemaVersion: 1,
      settings: {
        soundEnabled: true,
        musicEnabled: false,
        masterVolume: 0.8,
        difficulty: 'HARD',
        visualEffects: true,
        screenShake: false,
        reducedMotion: false,
        theme: 'cyber-violet',
        keyboardVisualization: true,
        wordPack: 'developer',
      },
      profile: {
        playerId: 'v1-pilot-001',
        xp: 750,
        level: 5,
        createdAt: 1700000000000,
        currentStreak: 3,
        longestStreak: 4,
        lastPlayedLocalDate: '2026-01-15',
        totalGamesPlayed: 12,
        totalPlaytimeSec: 940,
      },
      records: {
        quickPlay: {
          bestScore: 777,
          bestNetWpm: 68,
          bestNetCpm: 340,
          bestAccuracy: 98.5,
          longestCombo: 26,
          longestSurvivalSec: 90,
          mostTargetsDestroyed: 42,
          fastestReactionMs: 240,
          gamesPlayed: 8,
          totalWordsDestroyed: 180,
        },
        endless: {
          bestScore: 1450,
          bestNetWpm: 62,
          bestNetCpm: 310,
          bestAccuracy: 96,
          longestCombo: 19,
          longestSurvivalSec: 210,
          mostTargetsDestroyed: 65,
          fastestReactionMs: 290,
          gamesPlayed: 4,
          totalWordsDestroyed: 120,
        },
      },
      recentSessions: [
        {
          id: 'v1-sess-1',
          mode: 'QUICK_PLAY',
          outcome: 'COMPLETED',
          durationSec: 90,
          score: 777,
          netWpm: 68,
          netCpm: 340,
          accuracy: 98.5,
          maxCombo: 26,
          wordsDestroyed: 42,
          targetsMissed: 1,
          timestamp: 1700000100000,
        },
      ],
      rewardedSessionIds: ['v1-sess-1'],
    };

    const memento = createMockMemento({
      [STORAGE_KEYS.LEGACY_V1]: legacyV1,
    });
    const service = new StorageService(memento);
    const loaded = service.load();
    expect(loaded.schemaVersion).toBe(3);
    expect(loaded.settings.theme).toBe('cyber-violet');
    expect(loaded.settings.wordPack).toBe('developer');
    expect(loaded.settings.defaultContentCategory).toBe('prog-terminology');
    expect(loaded.settings.lastSelectedGame).toBe('typing-arena');
    expect(loaded.profile.playerId).toBe('v1-pilot-001');
    expect(loaded.profile.xp).toBe(750);
    expect(loaded.profile.level).toBe(5);
    expect(loaded.records.quickPlay.bestScore).toBe(777);
    expect(loaded.records.byGame['typing-arena'].bestScore).toBe(1450);
    expect(loaded.records.byGame['typing-arena'].gamesPlayed).toBe(12);
    expect(loaded.records.byGame['typing-arena'].totalPromptsCompleted).toBe(300);
    expect(loaded.records.byGame['typing-arena'].fastestReactionMs).toBe(240);
    expect(loaded.records.byGame['typing-racer'].gamesPlayed).toBe(0);
    expect(loaded.recentSessions[0]?.gameId).toBe('typing-arena');
    expect(loaded.recentSessions[0]?.contentCategory).toBe('mixed');
    expect(loaded.rewardedSessionIds).toEqual(['v1-sess-1']);

    // Retroactive achievements unlocked for veteran v1 player
    const unlockedIds = loaded.achievements.map((a) => a.id);
    expect(unlockedIds).toContain('first-launch');
    expect(unlockedIds).toContain('veteran-10');
    expect(unlockedIds).toContain('level-5');
    expect(unlockedIds).toContain('words-100');
    expect(unlockedIds).toContain('speed-60');
    expect(unlockedIds).toContain('arena-defender');

    // Non-destructive: legacy v1 key is still intact
    expect(memento.get(STORAGE_KEYS.LEGACY_V1)).toEqual(legacyV1);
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
    expect(exported.schemaVersion).toBe(3);
    expect(exported.records.quickPlay.bestScore).toBe(600);
    expect(exported.records.byGame['typing-arena'].bestScore).toBe(600);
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

describe('Phase 2A: v2 -> v3 migration, per-game records & settings sync', () => {
  it('migrates v2 storage to v3 non-destructively and preserves rewardedSessionIds', async () => {
    const v2Snapshot = {
      schemaVersion: 2,
      settings: {
        ...DEFAULT_USER_SETTINGS,
        wordPack: 'sentences',
      },
      profile: {
        playerId: 'v2-user-42',
        xp: 310,
        level: 3,
        createdAt: 1700000000000,
        currentStreak: 2,
        longestStreak: 3,
        lastPlayedLocalDate: '2026-06-10',
        totalGamesPlayed: 5,
        totalPlaytimeSec: 320.5,
      },
      records: {
        quickPlay: {
          bestScore: 900,
          bestNetWpm: 72,
          bestNetCpm: 360,
          bestAccuracy: 97,
          longestCombo: 18,
          longestSurvivalSec: 90,
          mostTargetsDestroyed: 30,
          fastestReactionMs: 260,
          gamesPlayed: 3,
          totalWordsDestroyed: 80,
        },
        endless: {
          bestScore: 1500,
          bestNetWpm: 65,
          bestNetCpm: 325,
          bestAccuracy: 94,
          longestCombo: 25,
          longestSurvivalSec: 180,
          mostTargetsDestroyed: 55,
          fastestReactionMs: 220,
          gamesPlayed: 2,
          totalWordsDestroyed: 95,
        },
      },
      recentSessions: [
        {
          id: 'v2-sess-99',
          mode: 'ENDLESS',
          outcome: 'SHIELD_DEPLETED',
          durationSec: 180,
          score: 1500,
          netWpm: 65,
          netCpm: 325,
          accuracy: 94,
          maxCombo: 25,
          wordsDestroyed: 55,
          targetsMissed: 3,
          timestamp: 1700000500000,
        },
      ],
      rewardedSessionIds: ['v2-sess-99'],
    };

    // Remove v2-only settings fields to simulate true v1/v2 payload
    delete (v2Snapshot.settings as Record<string, unknown>).defaultContentCategory;
    delete (v2Snapshot.settings as Record<string, unknown>).lastSelectedGame;
    delete (v2Snapshot.settings as Record<string, unknown>).autoPauseOnBlur;
    delete (v2Snapshot.settings as Record<string, unknown>).showComboPopups;

    const memento = createMockMemento({
      [STORAGE_KEYS.ROOT_V2]: v2Snapshot,
    });
    const service = new StorageService(memento, { now: () => 1700001000000 });
    const data = service.load();

    expect(data.schemaVersion).toBe(3);
    expect(data.settings.defaultContentCategory).toBe('pro-sentences');
    expect(data.profile.xp).toBe(310);
    expect(data.records.byGame['typing-arena']).toEqual({
      bestScore: 1500,
      bestNetWpm: 72,
      bestNetCpm: 360,
      bestAccuracy: 97,
      longestCombo: 25,
      longestSurvivalSec: 180,
      mostPromptsCompleted: 55,
      fastestReactionMs: 220,
      gamesPlayed: 5,
      totalPromptsCompleted: 175,
    });

    // Replaying an already-rewarded v2 session after migration must NOT award XP again
    const replay = await service.saveSession(
      makeSession({ sessionId: 'v2-sess-99', score: 9999, wordsDestroyed: 100 })
    );
    expect(replay.xpReward.xpAwarded).toBe(0);
    expect(replay.data.profile.xp).toBe(310);
    expect(replay.data.records.byGame['typing-arena'].bestScore).toBe(1500);

    // Persisting a new session writes ROOT_V3 while leaving ROOT_V2 untouched for downgrade safety
    await service.saveSession(makeSession({ sessionId: 'v3-sess-1', score: 1600 }));
    expect(memento.get(STORAGE_KEYS.ROOT_V3)).toBeDefined();
    expect(memento.get(STORAGE_KEYS.ROOT_V2)).toEqual(v2Snapshot);
  });

  it('is idempotent under repeated migration and handles partially missing v3 data', () => {
    const partialV3 = {
      schemaVersion: 3,
      profile: { xp: 200, level: 2, totalGamesPlayed: 2 },
      records: {
        quickPlay: { bestScore: 400 },
        byGame: {
          'typing-racer': { bestScore: 888, bestTopSpeedKmh: 142 },
        },
      },
      rewardedSessionIds: ['id-1', 'id-1', '', 'id-2'],
      achievements: [
        { id: 'first-launch', unlockedAt: 1000 },
        { id: 'first-launch', unlockedAt: 9999 },
        { id: '', unlockedAt: 500 },
      ],
    };

    const first = migrateStorage(partialV3, 5000);
    const second = migrateStorage(first, 6000);

    expect(second).toEqual(first);
    expect(first.records.byGame['typing-racer'].bestScore).toBe(888);
    expect(first.records.byGame['typing-racer'].bestTopSpeedKmh).toBe(142);
    expect(first.records.byGame['typing-arena'].bestScore).toBe(400);
    expect(first.rewardedSessionIds).toEqual(['id-1', 'id-2']);
    expect(first.achievements.filter((a) => a.id === 'first-launch')).toHaveLength(1);
    expect(first.achievements.find((a) => a.id === 'first-launch')?.unlockedAt).toBe(1000);
  });

  it('tracks per-game records for all 5 games independently without polluting legacy arena buckets', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento, { now: () => 10_000 });

    await service.saveSession(
      makeSession({
        sessionId: 'g-arena',
        gameId: 'typing-arena',
        contentCategory: 'general-vocab',
        score: 500,
      })
    );
    await service.saveSession(
      makeSession({
        sessionId: 'g-racer',
        gameId: 'typing-racer',
        contentCategory: 'office-comm',
        outcome: 'RACE_FINISHED',
        score: 1200,
        gameMetrics: { topSpeedKmh: 165, raceRank: 1 },
      })
    );
    await service.saveSession(
      makeSession({
        sessionId: 'g-dive',
        gameId: 'deep-dive',
        contentCategory: 'business-comm',
        outcome: 'OXYGEN_DEPLETED',
        score: 900,
        gameMetrics: { maxDepthMeters: 420, treasuresCollected: 6 },
      })
    );
    await service.saveSession(
      makeSession({
        sessionId: 'g-space',
        gameId: 'space-survival',
        contentCategory: 'prog-terminology',
        outcome: 'HULL_DESTROYED',
        score: 1500,
        gameMetrics: { maxWaveReached: 7 },
      })
    );
    const finalRes = await service.saveSession(
      makeSession({
        sessionId: 'g-runner',
        gameId: 'cyber-runner',
        contentCategory: 'prog-syntax',
        outcome: 'COMPLETED',
        score: 2100,
        gameMetrics: { distanceMeters: 1850 },
      })
    );

    const { records, contentMastery } = finalRes.data;
    expect(records.byGame['typing-arena'].bestScore).toBe(500);
    expect(records.byGame['typing-racer'].bestScore).toBe(1200);
    expect(records.byGame['typing-racer'].bestTopSpeedKmh).toBe(165);
    expect(records.byGame['deep-dive'].bestDepthMeters).toBe(420);
    expect(records.byGame['space-survival'].bestScore).toBe(1500);
    expect(records.byGame['cyber-runner'].bestDistanceMeters).toBe(1850);

    // Legacy quickPlay bucket only reflects typing-arena
    expect(records.quickPlay.bestScore).toBe(500);
    expect(records.quickPlay.gamesPlayed).toBe(1);

    // Content mastery updated per category
    expect(contentMastery['prog-syntax'].promptsCompleted).toBe(15);
    expect(contentMastery['office-comm'].promptsCompleted).toBe(15);

    // Playing all 5 games unlocks Arcade Explorer
    expect(finalRes.newAchievements.map((a) => a.id)).toContain('all-games-played');
  });

  it('synchronizes legacy wordPack and defaultContentCategory bidirectionally', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento);

    // Changing wordPack updates defaultContentCategory
    const s1 = await service.saveSettings({
      ...DEFAULT_USER_SETTINGS,
      wordPack: 'developer',
    });
    expect(s1.settings.defaultContentCategory).toBe('prog-terminology');

    // Changing defaultContentCategory updates wordPack
    const s2 = await service.saveSettings({
      ...s1.settings,
      defaultContentCategory: 'interview-sentences',
    });
    expect(s2.settings.wordPack).toBe('sentences');

    // Legacy v1 payload without v2 fields derives defaultContentCategory from wordPack
    const v1Only = {
      soundEnabled: true,
      musicEnabled: false,
      masterVolume: 0.7,
      difficulty: 'NORMAL',
      visualEffects: true,
      screenShake: true,
      reducedMotion: false,
      theme: 'neon-arcade',
      keyboardVisualization: false,
      wordPack: 'standard',
    } as unknown as typeof DEFAULT_USER_SETTINGS;
    const s3 = await service.saveSettings(v1Only);
    expect(s3.settings.defaultContentCategory).toBe('general-vocab');

    // v1 payload with unchanged wordPack preserves existing granular defaultContentCategory
    const s4 = await service.saveSettings({
      ...s3.settings,
      wordPack: 'mixed',
      defaultContentCategory: 'office-comm',
    });
    expect(s4.settings.wordPack).toBe('mixed');
    const v1SamePack = {
      ...v1Only,
      wordPack: 'mixed',
      soundEnabled: false,
    } as unknown as typeof DEFAULT_USER_SETTINGS;
    const s5 = await service.saveSettings(v1SamePack);
    expect(s5.settings.soundEnabled).toBe(false);
    expect(s5.settings.defaultContentCategory).toBe('office-comm');
  });

  it('does not pollute bestAccuracy or unlock accuracy achievements on 0-word sessions', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento, { now: () => 20_000 });

    const res = await service.saveSession(
      makeSession({
        sessionId: 'zero-words-1',
        wordsDestroyed: 0,
        accuracy: 100,
        score: 0,
        netWpm: 0,
      })
    );

    expect(res.data.records.byGame['typing-arena'].bestAccuracy).toBe(0);
    expect(res.data.records.quickPlay.bestAccuracy).toBe(0);
    expect(res.newAchievements.map((a) => a.id)).not.toContain('accuracy-98');
    expect(res.newAchievements.map((a) => a.id)).not.toContain('accuracy-100');

    // Even after re-migration, accuracy-100 must not retroactively unlock
    const remigrated = migrateStorage(res.data, 30_000);
    expect(remigrated.achievements.map((a) => a.id)).not.toContain('accuracy-100');
  });

  it('recovers v1/v2 data when ROOT_V3 is malformed or incomplete', () => {
    const v2Snapshot = {
      schemaVersion: 2,
      profile: {
        playerId: 'recover-v2',
        xp: 550,
        level: 4,
        totalGamesPlayed: 8,
      },
      records: {
        quickPlay: { bestScore: 1800, bestNetWpm: 74, bestAccuracy: 96, gamesPlayed: 8, totalWordsDestroyed: 120 },
      },
    };

    for (const badV3 of ['corrupted-string', null, [], {}, { schemaVersion: 3, settings: { soundEnabled: false } }]) {
      const memento = createMockMemento({
        [STORAGE_KEYS.ROOT_V3]: badV3,
        [STORAGE_KEYS.ROOT_V2]: v2Snapshot,
      });
      const service = new StorageService(memento, { now: () => 50_000 });
      const loaded = service.load();
      expect(loaded.profile.playerId).toBe('recover-v2');
      expect(loaded.profile.xp).toBe(550);
      expect(loaded.records.byGame['typing-arena'].bestScore).toBe(1800);
      expect(memento.get(STORAGE_KEYS.ROOT_V2)).toEqual(v2Snapshot);
    }

    // Also falls back to LEGACY_V1 when both ROOT_V3 and ROOT_V2 are malformed
    const v1Snapshot = {
      profile: { playerId: 'recover-v1', xp: 240, level: 2, totalGamesPlayed: 3 },
      records: { endless: { bestScore: 950, bestNetWpm: 58 } },
    };
    const v1Memento = createMockMemento({
      [STORAGE_KEYS.ROOT_V3]: null,
      [STORAGE_KEYS.ROOT_V2]: 'bad-v2',
      [STORAGE_KEYS.LEGACY_V1]: v1Snapshot,
    });
    const v1Loaded = new StorageService(v1Memento, { now: () => 50_000 }).load();
    expect(v1Loaded.profile.playerId).toBe('recover-v1');
    expect(v1Loaded.records.byGame['typing-arena'].bestScore).toBe(950);
  });

  it('does not re-award achievement XP or duplicate entries across repeated loads and saves', async () => {
    const memento = createMockMemento();
    const service = new StorageService(memento, { now: () => 10_000 });

    const first = await service.saveSession(
      makeSession({ sessionId: 'ach-xp-1', wordsDestroyed: 30, accuracy: 99, netWpm: 85 })
    );
    const xpAfterFirst = first.data.profile.xp;
    const achCountAfterFirst = first.data.achievements.length;
    expect(achCountAfterFirst).toBeGreaterThan(0);

    // Reloading storage repeatedly must not alter XP or duplicate achievements
    const reloaded = new StorageService(memento, { now: () => 20_000 }).load();
    expect(reloaded.profile.xp).toBe(xpAfterFirst);
    expect(reloaded.achievements).toHaveLength(achCountAfterFirst);

    // Re-saving same session ID must not award XP or unlock achievements again
    const dup = await new StorageService(memento, { now: () => 30_000 }).saveSession(
      makeSession({ sessionId: 'ach-xp-1', wordsDestroyed: 30, accuracy: 99, netWpm: 85 })
    );
    expect(dup.xpReward.xpAwarded).toBe(0);
    expect(dup.data.profile.xp).toBe(xpAfterFirst);
    expect(dup.newAchievements).toEqual([]);
    expect(dup.data.achievements).toHaveLength(achCountAfterFirst);
  });

  it('sanitizes v3.1 settings, screenShake default false, and lastRunByGame safely', () => {
    expect(DEFAULT_USER_SETTINGS.screenShake).toBe(false);
    expect(DEFAULT_USER_SETTINGS.calmEffectsMode).toBe(false);
    expect(DEFAULT_USER_SETTINGS.keystrokeSound).toBe('tactile');
    expect(DEFAULT_USER_SETTINGS.hudDensity).toBe('compact');

    const maliciousLastRun = JSON.parse(
      '{"__proto__":{"polluted":true},"unknown-game":{"mode":"QUICK_PLAY"},"typing-racer":{"mode":"NEVER_STOP","contentCategory":"invalid-cat","durationSec":9999,"targetWave":0,"difficulty":"EXPERT","trackId":"alpine-circuit"},"cyber-runner":{"mode":"TIME_ATTACK","contentCategory":"prog-syntax","durationSec":5,"targetWave":25,"difficulty":"BAD"}}'
    );

    const sanitized = sanitizeSettings({
      theme: 'vscode-adaptive',
      calmEffectsMode: true,
      keystrokeSound: 'invalid-sound',
      hudDensity: 'standard',
      lastRunByGame: maliciousLastRun,
    });

    expect(sanitized.theme).toBe('vscode-adaptive');
    expect(sanitized.screenShake).toBe(false);
    expect(sanitized.calmEffectsMode).toBe(true);
    expect(sanitized.keystrokeSound).toBe('tactile');
    expect(sanitized.hudDensity).toBe('standard');
    expect(Object.keys(sanitized.lastRunByGame).sort()).toEqual(['cyber-runner', 'typing-racer']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // Unsupported mode NEVER_STOP on typing-racer falls back to defaultMode QUICK_PLAY
    expect(sanitized.lastRunByGame['typing-racer']).toEqual({
      mode: 'QUICK_PLAY',
      contentCategory: 'mixed',
      durationSec: 600,
      targetWave: 1,
      difficulty: 'EXPERT',
      trackId: 'alpine-circuit',
    });

    expect(sanitized.lastRunByGame['cyber-runner']).toEqual({
      mode: 'TIME_ATTACK',
      contentCategory: 'prog-syntax',
      durationSec: 15,
      targetWave: 20,
      difficulty: 'NORMAL',
    });

    expect(DEFAULT_USER_SETTINGS.lowGraphics).toBe(false);
    expect(sanitizeSettings({ lowGraphics: true }).lowGraphics).toBe(true);
    expect(sanitizeSettings({ lowGraphics: 'invalid' }).lowGraphics).toBe(false);
  });
});
