import {
  DEFAULT_USER_SETTINGS,
  type GameMode,
  type ModeRecords,
  type NewRecordFlags,
  type PersonalRecords,
  type PlayerProfile,
  type SessionResult,
  type SessionSummary,
  type UserSettings,
  type XpRewardSummary,
} from '../../shared/types';

export type AppPage = 'HOME' | 'SELECT' | 'ARENA' | 'RESULTS' | 'SETTINGS';

export interface ArenaRunConfig {
  mode: GameMode;
  durationSec: number;
  targetWave: number;
}

export interface AppState {
  connected: boolean;
  page: AppPage;
  runConfig: ArenaRunConfig;
  profile: PlayerProfile;
  settings: UserSettings;
  records: PersonalRecords;
  recentSessions: SessionSummary[];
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
  return {
    connected: false,
    page: 'HOME',
    runConfig: {
      mode: 'QUICK_PLAY',
      durationSec: 90,
      targetWave: 5,
    },
    profile: defaultProfile(),
    settings: {
      ...DEFAULT_USER_SETTINGS,
      ...persistedSettings,
    },
    records: {
      quickPlay: emptyModeRecords(),
      endless: emptyModeRecords(),
    },
    recentSessions: [],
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
      };
    }
  | { type: 'EXPORT_READY'; json: string }
  | { type: 'SET_HOST_VISIBILITY'; visible: boolean }
  | { type: 'NAVIGATE'; page: AppPage }
  | { type: 'START_GAME'; config: ArenaRunConfig }
  | { type: 'COMPLETE_SESSION'; result: SessionResult }
  | { type: 'UPDATE_SETTINGS'; settings: UserSettings }
  | { type: 'RESET_SETTINGS' };

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'INIT_STATE': {
      const nextPage: AppPage = action.payload.initialMode ? 'ARENA' : state.page;
      const nextRunConfig: ArenaRunConfig = action.payload.initialMode
        ? { ...state.runConfig, mode: action.payload.initialMode }
        : state.runConfig;

      return {
        ...state,
        connected: true,
        page: nextPage,
        runConfig: nextRunConfig,
        profile: action.payload.profile,
        settings: action.payload.settings,
        records: action.payload.records,
        recentSessions: action.payload.recentSessions,
      };
    }
    case 'STATE_SYNC':
      return {
        ...state,
        profile: action.payload.profile,
        settings: action.payload.settings,
        records: action.payload.records,
        recentSessions: action.payload.recentSessions,
        newRecordFlags: action.payload.newRecords ?? state.newRecordFlags,
        lastXpReward: action.payload.xpReward ?? state.lastXpReward,
      };
    case 'EXPORT_READY':
      return { ...state, lastExportJson: action.json };
    case 'SET_HOST_VISIBILITY':
      return { ...state, hostVisible: action.visible };
    case 'NAVIGATE':
      return { ...state, page: action.page, lastExportJson: null };
    case 'START_GAME':
      return {
        ...state,
        runConfig: action.config,
        lastXpReward: null,
        page: 'ARENA',
      };
    case 'COMPLETE_SESSION': {
      const r = action.result;
      const bucketKey =
        r.mode === 'ENDLESS' || r.mode === 'WAVE_CHALLENGE' || r.mode === 'NEVER_STOP'
          ? 'endless'
          : 'quickPlay';
      const prevBucket = state.records[bucketKey];
      const newRecords: NewRecordFlags = {
        score: r.score > prevBucket.bestScore,
        netWpm: r.netWpm > prevBucket.bestNetWpm,
        accuracy: r.accuracy > prevBucket.bestAccuracy,
        longestCombo: r.maxCombo > prevBucket.longestCombo,
      };

      const updatedBucket: ModeRecords = {
        bestScore: Math.max(prevBucket.bestScore, r.score),
        bestNetWpm: Math.max(prevBucket.bestNetWpm, r.netWpm),
        bestNetCpm: Math.max(prevBucket.bestNetCpm, r.netCpm),
        bestAccuracy: Math.max(prevBucket.bestAccuracy, r.accuracy),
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
      };

      const summary: SessionSummary = {
        id: r.sessionId ?? `${r.timestamp}-${r.mode}-${r.score}`,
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
        lastResult: r,
        newRecordFlags: newRecords,
        records: {
          ...state.records,
          [bucketKey]: updatedBucket,
        },
        recentSessions: [summary, ...state.recentSessions].slice(0, 25),
      };
    }
    case 'UPDATE_SETTINGS':
      return {
        ...state,
        settings: action.settings,
      };
    case 'RESET_SETTINGS':
      return {
        ...state,
        settings: { ...DEFAULT_USER_SETTINGS },
      };
    default:
      return state;
  }
}
