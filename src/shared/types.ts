export type GameMode =
  | 'QUICK_PLAY'
  | 'ENDLESS'
  | 'TIME_ATTACK'
  | 'WAVE_CHALLENGE'
  | 'NEVER_STOP';

export type GameId =
  | 'typing-arena'
  | 'typing-racer'
  | 'deep-dive'
  | 'space-survival'
  | 'cyber-runner';

export const ALL_GAME_IDS: readonly GameId[] = [
  'typing-arena',
  'typing-racer',
  'deep-dive',
  'space-survival',
  'cyber-runner',
] as const;

export type ContentCategory =
  | 'general-vocab'
  | 'pro-vocab'
  | 'pro-sentences'
  | 'office-comm'
  | 'business-comm'
  | 'interview-sentences'
  | 'prog-terminology'
  | 'prog-syntax'
  | 'mixed';

export const ALL_CONTENT_CATEGORIES: readonly ContentCategory[] = [
  'general-vocab',
  'pro-vocab',
  'pro-sentences',
  'office-comm',
  'business-comm',
  'interview-sentences',
  'prog-terminology',
  'prog-syntax',
  'mixed',
] as const;

export type WordPack = 'standard' | 'developer' | 'sentences' | 'mixed';

export function wordPackToContentCategory(pack: WordPack): ContentCategory {
  switch (pack) {
    case 'standard':
      return 'general-vocab';
    case 'developer':
      return 'prog-terminology';
    case 'sentences':
      return 'pro-sentences';
    case 'mixed':
      return 'mixed';
  }
}

export function contentCategoryToWordPack(category: ContentCategory): WordPack {
  switch (category) {
    case 'general-vocab':
      return 'standard';
    case 'prog-terminology':
    case 'prog-syntax':
      return 'developer';
    case 'pro-sentences':
    case 'interview-sentences':
      return 'sentences';
    case 'pro-vocab':
    case 'office-comm':
    case 'business-comm':
    case 'mixed':
      return 'mixed';
  }
}

export type DifficultySetting =
  | 'BEGINNER'
  | 'EASY'
  | 'NORMAL'
  | 'HARD'
  | 'EXPERT'
  | 'ADAPTIVE';

export type ArcadeTheme =
  | 'neon-arcade'
  | 'cyber-violet'
  | 'solar-flare'
  | 'vscode-adaptive';

export type KeystrokeSoundProfile = 'tactile' | 'arcade' | 'off';

export type HudDensity = 'compact' | 'standard';

export interface LastGameRunPreset {
  mode: GameMode;
  contentCategory: ContentCategory;
  durationSec: number;
  targetWave: number;
  difficulty: DifficultySetting;
  trackId?: string;
  environmentId?: string;
}

export type ResetScope = 'RECORDS' | 'HISTORY' | 'PROGRESSION' | 'ALL';

export interface UserSettings {
  // v1.0.0 fields (preserved)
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

  // v2.0 additions
  defaultContentCategory: ContentCategory;
  lastSelectedGame: GameId;
  autoPauseOnBlur: boolean;
  showComboPopups: boolean;

  // v3.1 additions
  calmEffectsMode: boolean;
  keystrokeSound: KeystrokeSoundProfile;
  hudDensity: HudDensity;
  lastRunByGame: Partial<Record<GameId, LastGameRunPreset>>;
  lowGraphics: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  soundEnabled: true,
  musicEnabled: false,
  masterVolume: 0.7,
  difficulty: 'NORMAL',
  visualEffects: true,
  screenShake: false,
  reducedMotion: false,
  theme: 'neon-arcade',
  keyboardVisualization: false,
  wordPack: 'mixed',
  defaultContentCategory: 'mixed',
  lastSelectedGame: 'typing-arena',
  autoPauseOnBlur: true,
  showComboPopups: true,
  calmEffectsMode: false,
  keystrokeSound: 'tactile',
  hudDensity: 'compact',
  lastRunByGame: {},
  lowGraphics: false,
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

export interface GameRecords {
  bestScore: number;
  bestNetWpm: number;
  bestNetCpm: number;
  bestAccuracy: number;
  longestCombo: number;
  longestSurvivalSec: number;
  mostPromptsCompleted: number;
  fastestReactionMs: number | null;
  gamesPlayed: number;
  totalPromptsCompleted: number;
  bestDistanceMeters?: number;
  bestDepthMeters?: number;
  bestTopSpeedKmh?: number;
}

export interface PersonalRecords {
  quickPlay: ModeRecords;
  endless: ModeRecords;
  byGame: Record<GameId, GameRecords>;
}

export interface ContentMasteryRecord {
  promptsCompleted: number;
  bestWpm: number;
  bestAccuracy: number;
  lastPracticedAt: number | null;
}

export interface AchievementUnlock {
  id: string;
  unlockedAt: number;
}

export interface AchievementProgressState {
  profile: PlayerProfile;
  records: PersonalRecords;
  contentMastery: Record<ContentCategory, ContentMasteryRecord>;
  achievements: AchievementUnlock[];
}

export type SessionOutcome =
  | 'COMPLETED'
  | 'SHIELD_DEPLETED'
  | 'OXYGEN_DEPLETED'
  | 'HULL_DESTROYED'
  | 'RACE_FINISHED';

export interface SessionGameMetrics {
  topSpeedKmh?: number;
  raceRank?: number;
  maxDepthMeters?: number;
  treasuresCollected?: number;
  distanceMeters?: number;
  maxWaveReached?: number;
}

export interface SessionResult {
  sessionId?: string;
  gameId?: GameId;
  contentCategory?: ContentCategory;
  mode: GameMode;
  outcome: SessionOutcome;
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
  gameMetrics?: SessionGameMetrics;
}

export interface SessionSummary {
  id: string;
  gameId?: GameId;
  contentCategory?: ContentCategory;
  mode: GameMode;
  outcome: SessionOutcome;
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
