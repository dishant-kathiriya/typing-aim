export type GameMode =
  | 'QUICK_PLAY'
  | 'ENDLESS'
  | 'TIME_ATTACK'
  | 'WAVE_CHALLENGE'
  | 'NEVER_STOP';

export type WordPack = 'standard' | 'developer' | 'sentences' | 'mixed';

export type DifficultySetting =
  | 'BEGINNER'
  | 'EASY'
  | 'NORMAL'
  | 'HARD'
  | 'EXPERT'
  | 'ADAPTIVE';

export type ArcadeTheme = 'neon-arcade' | 'cyber-violet' | 'solar-flare';

export type ResetScope = 'RECORDS' | 'HISTORY' | 'PROGRESSION' | 'ALL';

export interface UserSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  masterVolume: number; // 0..1
  difficulty: DifficultySetting;
  visualEffects: boolean;
  screenShake: boolean;
  reducedMotion: boolean;
  theme: ArcadeTheme;
  keyboardVisualization: boolean;
  wordPack: WordPack;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  soundEnabled: true,
  musicEnabled: false,
  masterVolume: 0.7,
  difficulty: 'NORMAL',
  visualEffects: true,
  screenShake: true,
  reducedMotion: false,
  theme: 'neon-arcade',
  keyboardVisualization: false,
  wordPack: 'mixed',
};

export interface PlayerProfile {
  playerId: string;
  xp: number;
  level: number;
  createdAt: number;
  currentStreak: number;
  longestStreak: number;
  lastPlayedLocalDate: string | null;
  totalGamesPlayed: number;
  totalPlaytimeSec: number;
}

export interface ModeRecords {
  bestScore: number;
  bestNetWpm: number;
  bestNetCpm: number;
  bestAccuracy: number;
  longestCombo: number;
  longestSurvivalSec: number;
  mostTargetsDestroyed: number;
  fastestReactionMs: number | null;
  gamesPlayed: number;
  totalWordsDestroyed: number;
}

export interface PersonalRecords {
  quickPlay: ModeRecords;
  endless: ModeRecords;
}

export interface SessionResult {
  sessionId?: string;
  mode: GameMode;
  outcome: 'COMPLETED' | 'SHIELD_DEPLETED';
  score: number;
  netWpm: number;
  rawWpm: number;
  netCpm: number;
  accuracy: number;
  maxCombo: number;
  wordsDestroyed: number;
  targetsMissed: number;
  mistakes: number;
  avgReactionMs: number | null;
  durationSec: number;
  timestamp: number;
}

export interface SessionSummary {
  id: string;
  mode: GameMode;
  outcome: 'COMPLETED' | 'SHIELD_DEPLETED';
  durationSec: number;
  score: number;
  netWpm: number;
  netCpm: number;
  accuracy: number;
  maxCombo: number;
  wordsDestroyed: number;
  targetsMissed: number;
  timestamp: number;
}

export interface NewRecordFlags {
  score: boolean;
  netWpm: boolean;
  accuracy: boolean;
  longestCombo: boolean;
}

export interface XpRewardSummary {
  xpAwarded: number;
  leveledUp: boolean;
  newLevel: number;
}
