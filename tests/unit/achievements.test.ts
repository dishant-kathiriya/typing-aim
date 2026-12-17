import { describe, expect, it } from 'vitest';
import { AchievementEngine } from '../../src/engine/achievements/AchievementEngine';
import { createDefaultStorageData } from '../../src/extension/storage/StorageSchema';
import type { SessionResult } from '../../src/shared/types';

function makeResult(overrides: Partial<SessionResult> = {}): SessionResult {
  return {
    sessionId: 'ach-sess-1',
    gameId: 'typing-arena',
    contentCategory: 'general-vocab',
    mode: 'QUICK_PLAY',
    outcome: 'COMPLETED',
    score: 500,
    netWpm: 55,
    rawWpm: 58,
    netCpm: 275,
    accuracy: 95,
    maxCombo: 10,
    wordsDestroyed: 15,
    targetsMissed: 1,
    mistakes: 2,
    avgReactionMs: 300,
    durationSec: 60,
    timestamp: 10_000,
    ...overrides,
  };
}

describe('AchievementEngine (offline milestone definitions & evaluation)', () => {
  it('provides non-empty unique achievement definitions', () => {
    const defs = AchievementEngine.getAllDefinitions();
    expect(defs.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(defs.map((d) => d.id));
    expect(ids.size).toBe(defs.length);
    expect(AchievementEngine.getDefinition('first-launch')?.title).toBe('First Launch');
  });

  it('unlocks session-based achievements and avoids duplicate unlocks', () => {
    const data = createDefaultStorageData(1000);
    data.profile.totalGamesPlayed = 1;
    data.records.byGame['typing-arena'].gamesPlayed = 1;

    const session = makeResult({
      netWpm: 95,
      accuracy: 100,
      wordsDestroyed: 10,
      maxCombo: 28,
    });

    const first = AchievementEngine.evaluateSession(data, session, 2000);
    const ids = first.map((a) => a.id);
    expect(ids).toContain('first-launch');
    expect(ids).toContain('arena-defender');
    expect(ids).toContain('speed-60');
    expect(ids).toContain('speed-90');
    expect(ids).toContain('accuracy-98');
    expect(ids).toContain('accuracy-100');
    expect(ids).toContain('combo-25');

    // Append unlocked achievements and re-evaluate -> no duplicates
    data.achievements = [...data.achievements, ...first];
    const second = AchievementEngine.evaluateSession(data, session, 3000);
    expect(second).toEqual([]);
  });

  it('evaluates retroactive career, content mastery, and multi-game achievements', () => {
    const data = createDefaultStorageData(1000);
    data.profile.totalGamesPlayed = 50;
    data.profile.level = 10;
    data.profile.longestStreak = 7;
    data.records.byGame['typing-arena'].gamesPlayed = 10;
    data.records.byGame['typing-arena'].totalPromptsCompleted = 600;
    data.records.byGame['typing-racer'].gamesPlayed = 10;
    data.records.byGame['typing-racer'].totalPromptsCompleted = 500;
    data.records.byGame['deep-dive'].gamesPlayed = 10;
    data.records.byGame['space-survival'].gamesPlayed = 10;
    data.records.byGame['cyber-runner'].gamesPlayed = 10;
    data.records.byGame['cyber-runner'].bestNetWpm = 125;
    data.records.byGame['cyber-runner'].longestCombo = 52;

    data.contentMastery['general-vocab'].promptsCompleted = 20;
    data.contentMastery['office-comm'].promptsCompleted = 15;
    data.contentMastery['prog-syntax'].promptsCompleted = 55;

    const unlocked = AchievementEngine.evaluateRetroactive(data, 5000);
    const ids = unlocked.map((a) => a.id);

    expect(ids).toContain('veteran-50');
    expect(ids).toContain('level-10');
    expect(ids).toContain('streak-7');
    expect(ids).toContain('words-1000');
    expect(ids).toContain('speed-120');
    expect(ids).toContain('combo-50');
    expect(ids).toContain('all-games-played');
    expect(ids).toContain('polyglot-3');
    expect(ids).toContain('code-specialist');
  });
});
