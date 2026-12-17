import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  type AchievementProgressState,
  type AchievementUnlock,
  type SessionResult,
} from '../../shared/types';

export type AchievementCategory = 'career' | 'typing' | 'games' | 'content';
export type AchievementTier = 'bronze' | 'silver' | 'gold';

export interface AchievementEvalContext {
  data: AchievementProgressState;
  session?: SessionResult;
}

export interface AchievementDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: AchievementCategory;
  readonly tier: AchievementTier;
  readonly check: (ctx: AchievementEvalContext) => boolean;
}

function totalPromptsAcrossGames(data: AchievementProgressState): number {
  let total = 0;
  for (const gameId of ALL_GAME_IDS) {
    total += data.records.byGame[gameId]?.totalPromptsCompleted ?? 0;
  }
  return Math.max(
    total,
    data.records.quickPlay.totalWordsDestroyed + data.records.endless.totalWordsDestroyed
  );
}

function bestWpmAcrossGames(data: AchievementProgressState): number {
  let best = Math.max(data.records.quickPlay.bestNetWpm, data.records.endless.bestNetWpm);
  for (const gameId of ALL_GAME_IDS) {
    best = Math.max(best, data.records.byGame[gameId]?.bestNetWpm ?? 0);
  }
  return best;
}

function bestAccuracyAcrossGames(data: AchievementProgressState): number {
  let best = Math.max(data.records.quickPlay.bestAccuracy, data.records.endless.bestAccuracy);
  for (const gameId of ALL_GAME_IDS) {
    best = Math.max(best, data.records.byGame[gameId]?.bestAccuracy ?? 0);
  }
  return best;
}

function longestComboAcrossGames(data: AchievementProgressState): number {
  let best = Math.max(data.records.quickPlay.longestCombo, data.records.endless.longestCombo);
  for (const gameId of ALL_GAME_IDS) {
    best = Math.max(best, data.records.byGame[gameId]?.longestCombo ?? 0);
  }
  return best;
}

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  // Career milestones
  {
    id: 'first-launch',
    title: 'First Launch',
    description: 'Complete your first typing session.',
    category: 'career',
    tier: 'bronze',
    check: ({ data }) => data.profile.totalGamesPlayed >= 1,
  },
  {
    id: 'veteran-10',
    title: 'Arcade Regular',
    description: 'Play 10 total sessions.',
    category: 'career',
    tier: 'silver',
    check: ({ data }) => data.profile.totalGamesPlayed >= 10,
  },
  {
    id: 'veteran-50',
    title: 'Sector Ace',
    description: 'Play 50 total sessions.',
    category: 'career',
    tier: 'gold',
    check: ({ data }) => data.profile.totalGamesPlayed >= 50,
  },
  {
    id: 'level-5',
    title: 'Level 5 Pilot',
    description: 'Reach Pilot Level 5.',
    category: 'career',
    tier: 'bronze',
    check: ({ data }) => data.profile.level >= 5,
  },
  {
    id: 'level-10',
    title: 'Level 10 Commander',
    description: 'Reach Pilot Level 10.',
    category: 'career',
    tier: 'silver',
    check: ({ data }) => data.profile.level >= 10,
  },
  {
    id: 'streak-3',
    title: '3-Day Streak',
    description: 'Maintain a 3-day daily play streak.',
    category: 'career',
    tier: 'bronze',
    check: ({ data }) => data.profile.longestStreak >= 3,
  },
  {
    id: 'streak-7',
    title: '7-Day Streak',
    description: 'Maintain a 7-day daily play streak.',
    category: 'career',
    tier: 'gold',
    check: ({ data }) => data.profile.longestStreak >= 7,
  },

  // Typing skill & volume milestones
  {
    id: 'words-100',
    title: '100 Prompts Cleared',
    description: 'Complete 100 prompts across all games.',
    category: 'typing',
    tier: 'bronze',
    check: ({ data }) => totalPromptsAcrossGames(data) >= 100,
  },
  {
    id: 'words-500',
    title: '500 Prompts Cleared',
    description: 'Complete 500 prompts across all games.',
    category: 'typing',
    tier: 'silver',
    check: ({ data }) => totalPromptsAcrossGames(data) >= 500,
  },
  {
    id: 'words-1000',
    title: '1,000 Prompts Cleared',
    description: 'Complete 1,000 prompts across all games.',
    category: 'typing',
    tier: 'gold',
    check: ({ data }) => totalPromptsAcrossGames(data) >= 1000,
  },
  {
    id: 'speed-60',
    title: '60 WPM Club',
    description: 'Reach 60 Net WPM in any game.',
    category: 'typing',
    tier: 'bronze',
    check: ({ data, session }) =>
      bestWpmAcrossGames(data) >= 60 || (session !== undefined && session.netWpm >= 60),
  },
  {
    id: 'speed-90',
    title: '90 WPM Ace',
    description: 'Reach 90 Net WPM in any game.',
    category: 'typing',
    tier: 'silver',
    check: ({ data, session }) =>
      bestWpmAcrossGames(data) >= 90 || (session !== undefined && session.netWpm >= 90),
  },
  {
    id: 'speed-120',
    title: '120 WPM Legend',
    description: 'Reach 120 Net WPM in any game.',
    category: 'typing',
    tier: 'gold',
    check: ({ data, session }) =>
      bestWpmAcrossGames(data) >= 120 || (session !== undefined && session.netWpm >= 120),
  },
  {
    id: 'accuracy-98',
    title: 'Sharpshooter',
    description: 'Achieve 98% or higher accuracy in a session.',
    category: 'typing',
    tier: 'silver',
    check: ({ data, session }) =>
      (data.profile.totalGamesPlayed >= 1 && bestAccuracyAcrossGames(data) >= 98) ||
      (session !== undefined && session.wordsDestroyed >= 1 && session.accuracy >= 98),
  },
  {
    id: 'accuracy-100',
    title: 'Flawless Run',
    description: 'Achieve 100% accuracy with at least 5 prompts completed.',
    category: 'typing',
    tier: 'gold',
    check: ({ data, session }) => {
      if (session !== undefined) {
        return session.accuracy === 100 && session.wordsDestroyed >= 5;
      }
      return (
        data.profile.totalGamesPlayed >= 1 &&
        bestAccuracyAcrossGames(data) === 100 &&
        totalPromptsAcrossGames(data) >= 5
      );
    },
  },
  {
    id: 'combo-25',
    title: 'Combo Master',
    description: 'Reach a 25x combo in any game.',
    category: 'typing',
    tier: 'bronze',
    check: ({ data, session }) =>
      longestComboAcrossGames(data) >= 25 || (session !== undefined && session.maxCombo >= 25),
  },
  {
    id: 'combo-50',
    title: 'Unstoppable',
    description: 'Reach a 50x combo in any game.',
    category: 'typing',
    tier: 'gold',
    check: ({ data, session }) =>
      longestComboAcrossGames(data) >= 50 || (session !== undefined && session.maxCombo >= 50),
  },

  // Per-game milestones
  {
    id: 'arena-defender',
    title: 'Arena Defender',
    description: 'Play a session of Typing Arena.',
    category: 'games',
    tier: 'bronze',
    check: ({ data }) => (data.records.byGame['typing-arena']?.gamesPlayed ?? 0) >= 1,
  },
  {
    id: 'racer-debut',
    title: 'Neon Driver',
    description: 'Play a session of Typing Racer.',
    category: 'games',
    tier: 'bronze',
    check: ({ data }) => (data.records.byGame['typing-racer']?.gamesPlayed ?? 0) >= 1,
  },
  {
    id: 'deep-diver',
    title: 'Abyssal Explorer',
    description: 'Play a session of Deep Dive.',
    category: 'games',
    tier: 'bronze',
    check: ({ data }) => (data.records.byGame['deep-dive']?.gamesPlayed ?? 0) >= 1,
  },
  {
    id: 'space-pilot',
    title: 'Starfighter',
    description: 'Play a session of Space Survival.',
    category: 'games',
    tier: 'bronze',
    check: ({ data }) => (data.records.byGame['space-survival']?.gamesPlayed ?? 0) >= 1,
  },
  {
    id: 'cyber-sprinter',
    title: 'Grid Runner',
    description: 'Play a session of Cyber Runner.',
    category: 'games',
    tier: 'bronze',
    check: ({ data }) => (data.records.byGame['cyber-runner']?.gamesPlayed ?? 0) >= 1,
  },
  {
    id: 'all-games-played',
    title: 'Arcade Explorer',
    description: 'Play all 5 arcade games at least once.',
    category: 'games',
    tier: 'gold',
    check: ({ data }) =>
      ALL_GAME_IDS.every((id) => (data.records.byGame[id]?.gamesPlayed ?? 0) >= 1),
  },

  // Content mastery milestones
  {
    id: 'polyglot-3',
    title: 'Versatile Typist',
    description: 'Practice at least 3 different content categories.',
    category: 'content',
    tier: 'silver',
    check: ({ data }) => {
      let count = 0;
      for (const cat of ALL_CONTENT_CATEGORIES) {
        if ((data.contentMastery[cat]?.promptsCompleted ?? 0) >= 1) {
          count++;
        }
      }
      return count >= 3;
    },
  },
  {
    id: 'code-specialist',
    title: 'Code Specialist',
    description: 'Complete 50 prompts in Programming Terminology or Syntax.',
    category: 'content',
    tier: 'silver',
    check: ({ data }) => {
      const term = data.contentMastery['prog-terminology']?.promptsCompleted ?? 0;
      const syntax = data.contentMastery['prog-syntax']?.promptsCompleted ?? 0;
      return term + syntax >= 50;
    },
  },
];

export class AchievementEngine {
  public static getAllDefinitions(): readonly AchievementDefinition[] {
    return ACHIEVEMENT_DEFINITIONS;
  }

  public static getDefinition(id: string): AchievementDefinition | undefined {
    return ACHIEVEMENT_DEFINITIONS.find((def) => def.id === id);
  }

  /**
   * Evaluates all milestones against migrated or existing StorageDataV3.
   * Returns only newly unlocked achievements (does not duplicate already-unlocked IDs).
   */
  public static evaluateRetroactive(
    data: AchievementProgressState,
    nowMs: number = Date.now()
  ): AchievementUnlock[] {
    return AchievementEngine.evaluate({ data }, nowMs);
  }

  /**
   * Evaluates all milestones after a session completes.
   * Returns only newly unlocked achievements.
   */
  public static evaluateSession(
    data: AchievementProgressState,
    session: SessionResult,
    nowMs: number = Date.now()
  ): AchievementUnlock[] {
    return AchievementEngine.evaluate({ data, session }, nowMs);
  }

  private static evaluate(
    ctx: AchievementEvalContext,
    nowMs: number
  ): AchievementUnlock[] {
    const unlockedIds = new Set(ctx.data.achievements.map((a) => a.id));
    const newlyUnlocked: AchievementUnlock[] = [];

    for (const def of ACHIEVEMENT_DEFINITIONS) {
      if (unlockedIds.has(def.id)) {
        continue;
      }
      if (def.check(ctx)) {
        unlockedIds.add(def.id);
        newlyUnlocked.push({
          id: def.id,
          unlockedAt: nowMs,
        });
      }
    }

    return newlyUnlocked;
  }
}
