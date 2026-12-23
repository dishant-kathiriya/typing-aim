import { AchievementEngine } from '../../engine/achievements/AchievementEngine';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import { MAX_RECENT_SESSIONS } from '../../shared/constants';
import {
  ALL_CONTENT_CATEGORIES,
  DEFAULT_USER_SETTINGS,
  wordPackToContentCategory,
  type AchievementUnlock,
  type ContentCategory,
  type ContentMasteryRecord,
  type DifficultySetting,
  type GameId,
  type GameMode,
  type GameRecords,
  type ModeRecords,
  type NewRecordFlags,
  type PersonalRecords,
  type PlayerProfile,
  type SessionResult,
  type SessionSummary,
  type UserSettings,
  type XpRewardSummary,
} from '../../shared/types';

export type AppPage =
  | 'HOME'
  | 'SELECT'
  | 'CONFIG'
  | 'PLAY'
  | 'RESULTS'
  | 'PROGRESS'
  | 'SETTINGS';

export type LegacyAppPage = AppPage | 'ARENA';

export function normalizeAppPage(page: LegacyAppPage): AppPage {
  return page === 'ARENA' ? 'PLAY' : page;
}

export interface ArenaRunConfig {
  gameId?: GameId;
  mode: GameMode;
  contentCategory?: ContentCategory;
  durationSec: number;
  targetWave: number;
  trackId?: string;
  environmentId?: string;
  difficulty?: DifficultySetting;
}

export interface AppState {
  connected: boolean;
  page: AppPage;
  selectedGameId: GameId;
  selectedMode: GameMode;
  selectedContentCategory: ContentCategory;
  selectedTrackId: string;
  selectedEnvironmentId: string;
  runConfig: ArenaRunConfig;
  profile: PlayerProfile;
  settings: UserSettings;
  records: PersonalRecords;
  recentSessions: SessionSummary[];
  achievements: AchievementUnlock[];
  newAchievements: AchievementUnlock[];
  contentMastery: Record<ContentCategory, ContentMasteryRecord>;
  lastResult: SessionResult | null;
  newRecordFlags: NewRecordFlags;
  lastXpReward: XpRewardSummary | null;
  lastExportJson: string | null;
  hostVisible: boolean;
}

function emptyModeRecords(): ModeRecords {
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

function emptyGameRecords(): GameRecords {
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

function defaultByGameRecords(): Record<GameId, GameRecords> {
  return {
    'typing-arena': emptyGameRecords(),
    'typing-racer': emptyGameRecords(),
    'deep-dive': emptyGameRecords(),
    'space-survival': emptyGameRecords(),
    'cyber-runner': emptyGameRecords(),
  };
}

export function createEmptyContentMastery(): Record<ContentCategory, ContentMasteryRecord> {
  const mastery = {} as Record<ContentCategory, ContentMasteryRecord>;
  for (const cat of ALL_CONTENT_CATEGORIES) {
    mastery[cat] = {
      promptsCompleted: 0,
      bestWpm: 0,
      bestAccuracy: 0,
      lastPracticedAt: null,
    };
  }
  return mastery;
}

function defaultProfile(): PlayerProfile {
  return {
    playerId: 'local-pilot',
    xp: 0,
    level: 1,
    createdAt: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastPlayedLocalDate: null,
    totalGamesPlayed: 0,
    totalPlaytimeSec: 0,
  };
}

export function createInitialAppState(persistedSettings?: Partial<UserSettings>): AppState {
  const settings: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...persistedSettings,
  };
  const selectedGameId = settings.lastSelectedGame ?? 'typing-arena';
  const selectedContentCategory =
    settings.defaultContentCategory ?? wordPackToContentCategory(settings.wordPack);

  return {
    connected: false,
    page: 'HOME',
    selectedGameId,
    selectedMode: 'QUICK_PLAY',
    selectedContentCategory,
    selectedTrackId: 'neon-city',
    selectedEnvironmentId: 'NEON_DOWNTOWN',
    runConfig: {
      gameId: selectedGameId,
      mode: 'QUICK_PLAY',
      contentCategory: selectedContentCategory,
      durationSec: 90,
      targetWave: 5,
      trackId: 'neon-city',
      environmentId: 'NEON_DOWNTOWN',
      difficulty: settings.difficulty,
    },
    profile: defaultProfile(),
    settings,
    records: {
      quickPlay: emptyModeRecords(),
      endless: emptyModeRecords(),
      byGame: defaultByGameRecords(),
    },
    recentSessions: [],
    achievements: [],
    newAchievements: [],
    contentMastery: createEmptyContentMastery(),
    lastResult: null,
    newRecordFlags: {
      score: false,
      netWpm: false,
      accuracy: false,
      longestCombo: false,
    },
    lastXpReward: null,
    lastExportJson: null,
    hostVisible: true,
  };
}

export type AppAction =
  | {
      type: 'INIT_STATE';
      payload: {
        initialMode?: GameMode;
        profile: PlayerProfile;
        settings: UserSettings;
        records: PersonalRecords;
        recentSessions: SessionSummary[];
        achievements?: AchievementUnlock[];
        contentMastery?: Record<ContentCategory, ContentMasteryRecord>;
      };
    }
  | {
      type: 'STATE_SYNC';
      payload: {
        profile: PlayerProfile;
        settings: UserSettings;
        records: PersonalRecords;
        recentSessions: SessionSummary[];
        newRecords?: NewRecordFlags;
        xpReward?: XpRewardSummary;
        achievements?: AchievementUnlock[];
        newAchievements?: AchievementUnlock[];
        contentMastery?: Record<ContentCategory, ContentMasteryRecord>;
      };
    }
  | { type: 'EXPORT_READY'; json: string }
  | { type: 'SET_HOST_VISIBILITY'; visible: boolean }
  | { type: 'NAVIGATE'; page: LegacyAppPage }
  | { type: 'SELECT_GAME'; gameId: GameId; openConfig?: boolean }
  | { type: 'UPDATE_SELECTION'; patch: Partial<Pick<AppState, 'selectedGameId' | 'selectedMode' | 'selectedContentCategory' | 'selectedTrackId' | 'selectedEnvironmentId'>> }
  | { type: 'START_MODE'; mode: GameMode; gameId?: GameId; contentCategory?: ContentCategory }
  | { type: 'START_GAME'; config: ArenaRunConfig }
  | { type: 'COMPLETE_SESSION'; result: SessionResult }
  | { type: 'UPDATE_SETTINGS'; settings: UserSettings }
  | { type: 'RESET_SETTINGS' };

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'INIT_STATE': {
      const settings = {
        ...DEFAULT_USER_SETTINGS,
        ...action.payload.settings,
        lastRunByGame: action.payload.settings.lastRunByGame ?? {},
      };
      const selectedGameId = settings.lastSelectedGame ?? state.selectedGameId;
      const selectedContentCategory =
        settings.defaultContentCategory ??
        wordPackToContentCategory(settings.wordPack);

      const nextPage: AppPage = action.payload.initialMode ? 'PLAY' : state.page;
      const nextMode: GameMode = action.payload.initialMode ?? state.selectedMode;
      const nextRunConfig: ArenaRunConfig = action.payload.initialMode
        ? {
            ...state.runConfig,
            gameId: selectedGameId,
            mode: action.payload.initialMode,
            contentCategory: selectedContentCategory,
            difficulty: settings.difficulty,
          }
        : {
            ...state.runConfig,
            gameId: selectedGameId,
            contentCategory: selectedContentCategory,
            difficulty: settings.difficulty,
          };

      return {
        ...state,
        connected: true,
        page: nextPage,
        selectedGameId,
        selectedMode: nextMode,
        selectedContentCategory,
        runConfig: nextRunConfig,
        profile: action.payload.profile,
        settings,
        records: {
          ...action.payload.records,
          byGame: {
            ...defaultByGameRecords(),
            ...action.payload.records.byGame,
          },
        },
        recentSessions: action.payload.recentSessions,
        achievements: action.payload.achievements ?? state.achievements,
        contentMastery: action.payload.contentMastery ?? state.contentMastery,
      };
    }
    case 'STATE_SYNC':
      return {
        ...state,
        profile: action.payload.profile,
        settings: {
          ...DEFAULT_USER_SETTINGS,
          ...action.payload.settings,
          lastRunByGame: action.payload.settings.lastRunByGame ?? {},
        },
        records: {
          ...action.payload.records,
          byGame: {
            ...defaultByGameRecords(),
            ...action.payload.records.byGame,
          },
        },
        recentSessions: action.payload.recentSessions,
        newRecordFlags: action.payload.newRecords ?? state.newRecordFlags,
        lastXpReward: action.payload.xpReward ?? state.lastXpReward,
        achievements: action.payload.achievements ?? state.achievements,
        newAchievements: action.payload.newAchievements ?? state.newAchievements,
        contentMastery: action.payload.contentMastery ?? state.contentMastery,
      };
    case 'EXPORT_READY':
      return { ...state, lastExportJson: action.json };
    case 'SET_HOST_VISIBILITY':
      return { ...state, hostVisible: action.visible };
    case 'NAVIGATE':
      return {
        ...state,
        page: normalizeAppPage(action.page),
        lastExportJson: null,
      };
    case 'SELECT_GAME': {
      const meta = GAME_METADATA_CATALOG[action.gameId];
      const modeSupported = meta.supportedModes.includes(state.selectedMode);
      const nextMode = modeSupported ? state.selectedMode : meta.defaultMode;
      return {
        ...state,
        selectedGameId: action.gameId,
        selectedMode: nextMode,
        page: action.openConfig ? 'CONFIG' : state.page,
      };
    }
    case 'UPDATE_SELECTION':
      return {
        ...state,
        ...action.patch,
      };
    case 'START_MODE': {
      const gameId = action.gameId ?? state.selectedGameId ?? state.settings.lastSelectedGame ?? 'typing-arena';
      const meta = GAME_METADATA_CATALOG[gameId];
      const lastPreset = state.settings.lastRunByGame?.[gameId];
      const resolvedMode = meta.supportedModes.includes(action.mode)
        ? action.mode
        : lastPreset && meta.supportedModes.includes(lastPreset.mode)
          ? lastPreset.mode
          : meta.defaultMode;
      const contentCategory =
        action.contentCategory ??
        lastPreset?.contentCategory ??
        state.selectedContentCategory ??
        state.settings.defaultContentCategory;
      const durationSec = lastPreset?.durationSec ?? state.runConfig.durationSec;
      const targetWave = lastPreset?.targetWave ?? state.runConfig.targetWave;
      const trackId = lastPreset?.trackId ?? state.selectedTrackId;
      const environmentId = lastPreset?.environmentId ?? state.selectedEnvironmentId;
      const difficulty = lastPreset?.difficulty ?? state.settings.difficulty;
      const nextConfig: ArenaRunConfig = {
        ...state.runConfig,
        gameId,
        mode: resolvedMode,
        contentCategory,
        durationSec,
        targetWave,
        trackId,
        environmentId,
        difficulty,
      };
      return {
        ...state,
        selectedGameId: gameId,
        selectedMode: resolvedMode,
        selectedContentCategory: contentCategory,
        selectedTrackId: trackId,
        selectedEnvironmentId: environmentId,
        runConfig: nextConfig,
        lastXpReward: null,
        newAchievements: [],
        page: 'PLAY',
      };
    }
    case 'START_GAME': {
      const gameId = action.config.gameId ?? state.selectedGameId;
      const contentCategory = action.config.contentCategory ?? state.selectedContentCategory;
      const trackId = action.config.trackId ?? state.selectedTrackId;
      const environmentId = action.config.environmentId ?? state.selectedEnvironmentId;
      const resolvedConfig: ArenaRunConfig = {
        ...action.config,
        gameId,
        contentCategory,
        trackId,
        environmentId,
      };
      return {
        ...state,
        selectedGameId: gameId,
        selectedMode: action.config.mode,
        selectedContentCategory: contentCategory,
        selectedTrackId: trackId,
        selectedEnvironmentId: environmentId,
        runConfig: resolvedConfig,
        lastXpReward: null,
        newAchievements: [],
        page: 'PLAY',
      };
    }
    case 'COMPLETE_SESSION': {
      const r = action.result;
      const gameId: GameId = r.gameId ?? state.selectedGameId ?? 'typing-arena';
      const contentCategory: ContentCategory =
        r.contentCategory ?? state.selectedContentCategory ?? state.settings.defaultContentCategory;
      const bucketKey =
        r.mode === 'ENDLESS' || r.mode === 'WAVE_CHALLENGE' || r.mode === 'NEVER_STOP'
          ? 'endless'
          : 'quickPlay';
      const prevBucket = state.records[bucketKey];
      const prevGame = state.records.byGame[gameId] ?? emptyGameRecords();

      const newRecords: NewRecordFlags = {
        score: r.score > prevGame.bestScore,
        netWpm: r.netWpm > prevGame.bestNetWpm,
        accuracy: r.accuracy > prevGame.bestAccuracy && r.wordsDestroyed > 0,
        longestCombo: r.maxCombo > prevGame.longestCombo,
      };

      const updatedBucket: ModeRecords =
        gameId === 'typing-arena'
          ? {
              bestScore: Math.max(prevBucket.bestScore, r.score),
              bestNetWpm: Math.max(prevBucket.bestNetWpm, r.netWpm),
              bestNetCpm: Math.max(prevBucket.bestNetCpm, r.netCpm),
              bestAccuracy:
                r.wordsDestroyed > 0
                  ? Math.max(prevBucket.bestAccuracy, r.accuracy)
                  : prevBucket.bestAccuracy,
              longestCombo: Math.max(prevBucket.longestCombo, r.maxCombo),
              longestSurvivalSec: Math.max(prevBucket.longestSurvivalSec, r.durationSec),
              mostTargetsDestroyed: Math.max(prevBucket.mostTargetsDestroyed, r.wordsDestroyed),
              fastestReactionMs:
                r.avgReactionMs !== null
                  ? prevBucket.fastestReactionMs === null
                    ? r.avgReactionMs
                    : Math.min(prevBucket.fastestReactionMs, r.avgReactionMs)
                  : prevBucket.fastestReactionMs,
              gamesPlayed: prevBucket.gamesPlayed + 1,
              totalWordsDestroyed: prevBucket.totalWordsDestroyed + r.wordsDestroyed,
            }
          : prevBucket;

      const updatedGame: GameRecords = {
        bestScore: Math.max(prevGame.bestScore, r.score),
        bestNetWpm: Math.max(prevGame.bestNetWpm, r.netWpm),
        bestNetCpm: Math.max(prevGame.bestNetCpm, r.netCpm),
        bestAccuracy:
          r.wordsDestroyed > 0
            ? Math.max(prevGame.bestAccuracy, r.accuracy)
            : prevGame.bestAccuracy,
        longestCombo: Math.max(prevGame.longestCombo, r.maxCombo),
        longestSurvivalSec: Math.max(prevGame.longestSurvivalSec, r.durationSec),
        mostPromptsCompleted: Math.max(prevGame.mostPromptsCompleted, r.wordsDestroyed),
        fastestReactionMs:
          r.avgReactionMs !== null
            ? prevGame.fastestReactionMs === null
              ? r.avgReactionMs
              : Math.min(prevGame.fastestReactionMs, r.avgReactionMs)
            : prevGame.fastestReactionMs,
        gamesPlayed: prevGame.gamesPlayed + 1,
        totalPromptsCompleted: prevGame.totalPromptsCompleted + r.wordsDestroyed,
        bestDistanceMeters:
          r.gameMetrics?.distanceMeters !== undefined
            ? Math.max(prevGame.bestDistanceMeters ?? 0, r.gameMetrics.distanceMeters)
            : prevGame.bestDistanceMeters,
        bestDepthMeters:
          r.gameMetrics?.maxDepthMeters !== undefined
            ? Math.max(prevGame.bestDepthMeters ?? 0, r.gameMetrics.maxDepthMeters)
            : prevGame.bestDepthMeters,
        bestTopSpeedKmh:
          r.gameMetrics?.topSpeedKmh !== undefined
            ? Math.max(prevGame.bestTopSpeedKmh ?? 0, r.gameMetrics.topSpeedKmh)
            : prevGame.bestTopSpeedKmh,
      };

      const prevMastery = state.contentMastery[contentCategory] ?? {
        promptsCompleted: 0,
        bestWpm: 0,
        bestAccuracy: 0,
        lastPracticedAt: null,
      };
      const nextContentMastery: Record<ContentCategory, ContentMasteryRecord> = {
        ...state.contentMastery,
        [contentCategory]: {
          promptsCompleted: prevMastery.promptsCompleted + r.wordsDestroyed,
          bestWpm: Math.max(prevMastery.bestWpm, r.netWpm),
          bestAccuracy:
            r.wordsDestroyed > 0
              ? Math.max(prevMastery.bestAccuracy, r.accuracy)
              : prevMastery.bestAccuracy,
          lastPracticedAt: r.timestamp,
        },
      };

      const nextRecords: PersonalRecords = {
        ...state.records,
        ...(gameId === 'typing-arena' ? { [bucketKey]: updatedBucket } : {}),
        byGame: {
          ...state.records.byGame,
          [gameId]: updatedGame,
        },
      };

      const nextProfile: PlayerProfile = {
        ...state.profile,
        totalGamesPlayed: state.profile.totalGamesPlayed + 1,
        totalPlaytimeSec: state.profile.totalPlaytimeSec + r.durationSec,
      };

      const unlocked = AchievementEngine.evaluateSession(
        {
          profile: nextProfile,
          records: nextRecords,
          contentMastery: nextContentMastery,
          achievements: state.achievements,
        },
        r,
        r.timestamp
      );

      const summary: SessionSummary = {
        id: r.sessionId ?? `${r.timestamp}-${r.mode}-${r.score}`,
        gameId,
        contentCategory,
        mode: r.mode,
        outcome: r.outcome,
        durationSec: r.durationSec,
        score: r.score,
        netWpm: r.netWpm,
        netCpm: r.netCpm,
        accuracy: r.accuracy,
        maxCombo: r.maxCombo,
        wordsDestroyed: r.wordsDestroyed,
        targetsMissed: r.targetsMissed,
        timestamp: r.timestamp,
      };

      return {
        ...state,
        page: 'RESULTS',
        lastResult: { ...r, gameId, contentCategory },
        newRecordFlags: newRecords,
        profile: nextProfile,
        records: nextRecords,
        contentMastery: nextContentMastery,
        achievements: [...state.achievements, ...unlocked],
        newAchievements: unlocked,
        recentSessions: [summary, ...state.recentSessions].slice(0, MAX_RECENT_SESSIONS),
      };
    }
    case 'UPDATE_SETTINGS':
      return {
        ...state,
        settings: action.settings,
        selectedContentCategory: action.settings.defaultContentCategory,
        selectedGameId: action.settings.lastSelectedGame,
      };
    case 'RESET_SETTINGS':
      return {
        ...state,
        settings: { ...DEFAULT_USER_SETTINGS },
        selectedContentCategory: DEFAULT_USER_SETTINGS.defaultContentCategory,
        selectedGameId: DEFAULT_USER_SETTINGS.lastSelectedGame,
      };
    default:
      return state;
  }
}
