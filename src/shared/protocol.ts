import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  type AchievementUnlock,
  type ArcadeTheme,
  type ContentCategory,
  type ContentMasteryRecord,
  type DifficultySetting,
  type GameId,
  type GameMode,
  type HudDensity,
  type KeystrokeSoundProfile,
  type LastGameRunPreset,
  type NewRecordFlags,
  type PersonalRecords,
  type PlayerProfile,
  type ResetScope,
  type SessionOutcome,
  type SessionResult,
  type SessionSummary,
  type UserSettings,
  type WordPack,
  type XpRewardSummary,
} from './types';

export type WebviewToExtensionMessage =
  | { type: 'READY' }
  | { type: 'LOAD_STATE' }
  | { type: 'SAVE_SESSION'; payload: SessionResult }
  | { type: 'UPDATE_SETTINGS'; payload: UserSettings }
  | { type: 'SAVE_SETTINGS'; payload: UserSettings }
  | { type: 'RESET_RECORDS'; payload?: { scope: ResetScope } }
  | { type: 'EXPORT_DATA' }
  | { type: 'OPEN_EXTERNAL_URL'; payload: { url: string } };

export type ExtensionToWebviewMessage =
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
  | {
      type: 'EXPORT_READY';
      payload: {
        filename: string;
        json: string;
      };
    }
  | {
      type: 'HOST_VISIBILITY';
      payload: {
        visible: boolean;
        active: boolean;
      };
    }
  | {
      type: 'START_MODE';
      payload: {
        mode: GameMode;
        gameId?: GameId;
        contentCategory?: ContentCategory;
      };
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWordPack(value: unknown): value is WordPack {
  return (
    value === 'standard' ||
    value === 'developer' ||
    value === 'sentences' ||
    value === 'mixed'
  );
}

function isDifficultySetting(value: unknown): value is DifficultySetting {
  return (
    value === 'BEGINNER' ||
    value === 'EASY' ||
    value === 'NORMAL' ||
    value === 'HARD' ||
    value === 'EXPERT' ||
    value === 'ADAPTIVE'
  );
}

function isArcadeTheme(value: unknown): value is ArcadeTheme {
  return (
    value === 'neon-arcade' ||
    value === 'cyber-violet' ||
    value === 'solar-flare' ||
    value === 'vscode-adaptive'
  );
}

function isKeystrokeSoundProfile(value: unknown): value is KeystrokeSoundProfile {
  return value === 'tactile' || value === 'arcade' || value === 'off';
}

function isHudDensity(value: unknown): value is HudDensity {
  return value === 'compact' || value === 'standard';
}

function isLastGameRunPreset(value: unknown): value is LastGameRunPreset {
  if (!isRecord(value)) {
    return false;
  }
  if (
    value.trackId !== undefined &&
    (typeof value.trackId !== 'string' || value.trackId.length === 0 || value.trackId.length > 64)
  ) {
    return false;
  }
  if (
    value.environmentId !== undefined &&
    (typeof value.environmentId !== 'string' ||
      value.environmentId.length === 0 ||
      value.environmentId.length > 64)
  ) {
    return false;
  }
  return (
    isGameMode(value.mode) &&
    isContentCategory(value.contentCategory) &&
    isFiniteRange(value.durationSec, 15, 600) &&
    isFiniteRange(value.targetWave, 1, 20) &&
    isDifficultySetting(value.difficulty)
  );
}

function isLastRunByGame(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  for (const key of Object.keys(value)) {
    if (!isGameId(key)) {
      return false;
    }
    const entry = value[key];
    if (entry !== undefined && !isLastGameRunPreset(entry)) {
      return false;
    }
  }
  return true;
}

function isSafeExternalUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    return false;
  }
  if (!value.startsWith('https://')) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isGameMode(value: unknown): value is GameMode {
  return (
    value === 'QUICK_PLAY' ||
    value === 'ENDLESS' ||
    value === 'TIME_ATTACK' ||
    value === 'WAVE_CHALLENGE' ||
    value === 'NEVER_STOP'
  );
}

function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && (ALL_GAME_IDS as readonly string[]).includes(value);
}

function isContentCategory(value: unknown): value is ContentCategory {
  return typeof value === 'string' && (ALL_CONTENT_CATEGORIES as readonly string[]).includes(value);
}

function isSessionOutcome(value: unknown): value is SessionOutcome {
  return (
    value === 'COMPLETED' ||
    value === 'SHIELD_DEPLETED' ||
    value === 'OXYGEN_DEPLETED' ||
    value === 'HULL_DESTROYED' ||
    value === 'RACE_FINISHED'
  );
}

function isResetScope(value: unknown): value is ResetScope {
  return (
    value === 'RECORDS' ||
    value === 'HISTORY' ||
    value === 'PROGRESSION' ||
    value === 'ALL'
  );
}

function isFiniteRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isSessionGameMetrics(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  const checks: Array<[unknown, number, number]> = [
    [value.topSpeedKmh, 0, 1000],
    [value.raceRank, 1, 100],
    [value.maxDepthMeters, 0, 100_000],
    [value.treasuresCollected, 0, 100_000],
    [value.distanceMeters, 0, 10_000_000],
    [value.maxWaveReached, 0, 100_000],
  ];
  for (const [field, min, max] of checks) {
    if (field !== undefined && !isFiniteRange(field, min, max)) {
      return false;
    }
  }
  return true;
}

export function isUserSettings(value: unknown): value is UserSettings {
  if (!isRecord(value)) {
    return false;
  }
  const v1Valid =
    typeof value.soundEnabled === 'boolean' &&
    typeof value.musicEnabled === 'boolean' &&
    isFiniteRange(value.masterVolume, 0, 1) &&
    isDifficultySetting(value.difficulty) &&
    typeof value.visualEffects === 'boolean' &&
    typeof value.screenShake === 'boolean' &&
    typeof value.reducedMotion === 'boolean' &&
    isArcadeTheme(value.theme) &&
    typeof value.keyboardVisualization === 'boolean' &&
    isWordPack(value.wordPack);

  if (!v1Valid) {
    return false;
  }

  // Optional v2 fields (absent in v1 payloads, validated if present)
  if (
    value.defaultContentCategory !== undefined &&
    !isContentCategory(value.defaultContentCategory)
  ) {
    return false;
  }
  if (value.lastSelectedGame !== undefined && !isGameId(value.lastSelectedGame)) {
    return false;
  }
  if (value.autoPauseOnBlur !== undefined && typeof value.autoPauseOnBlur !== 'boolean') {
    return false;
  }
  if (value.showComboPopups !== undefined && typeof value.showComboPopups !== 'boolean') {
    return false;
  }

  // Optional v3.1 fields (absent in v1/v2 payloads, validated if present)
  if (value.calmEffectsMode !== undefined && typeof value.calmEffectsMode !== 'boolean') {
    return false;
  }
  if (value.keystrokeSound !== undefined && !isKeystrokeSoundProfile(value.keystrokeSound)) {
    return false;
  }
  if (value.hudDensity !== undefined && !isHudDensity(value.hudDensity)) {
    return false;
  }
  if (value.lastRunByGame !== undefined && !isLastRunByGame(value.lastRunByGame)) {
    return false;
  }
  if (value.lowGraphics !== undefined && typeof value.lowGraphics !== 'boolean') {
    return false;
  }

  return true;
}

export function isSessionResult(value: unknown): value is SessionResult {
  if (!isRecord(value)) {
    return false;
  }
  if (
    value.sessionId !== undefined &&
    (typeof value.sessionId !== 'string' || value.sessionId.length === 0 || value.sessionId.length > 64)
  ) {
    return false;
  }
  if (value.gameId !== undefined && !isGameId(value.gameId)) {
    return false;
  }
  if (value.contentCategory !== undefined && !isContentCategory(value.contentCategory)) {
    return false;
  }
  if (value.gameMetrics !== undefined && !isSessionGameMetrics(value.gameMetrics)) {
    return false;
  }
  return (
    isGameMode(value.mode) &&
    isSessionOutcome(value.outcome) &&
    isFiniteRange(value.score, 0, 10_000_000) &&
    isFiniteRange(value.netWpm, 0, 500) &&
    isFiniteRange(value.rawWpm, 0, 500) &&
    isFiniteRange(value.netCpm, 0, 2500) &&
    isFiniteRange(value.accuracy, 0, 100) &&
    isFiniteRange(value.maxCombo, 0, 100_000) &&
    isFiniteRange(value.wordsDestroyed, 0, 100_000) &&
    isFiniteRange(value.targetsMissed, 0, 100_000) &&
    isFiniteRange(value.mistakes, 0, 100_000) &&
    (value.avgReactionMs === null || isFiniteRange(value.avgReactionMs, 0, 600_000)) &&
    isFiniteRange(value.durationSec, 0, 86_400) &&
    isFiniteRange(value.timestamp, 0, 9_999_999_999_999)
  );
}

/** Runtime validator for untrusted messages arriving from the Webview sandbox. */
export function isWebviewMessage(value: unknown): value is WebviewToExtensionMessage {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return false;
  }

  switch (value.type) {
    case 'READY':
    case 'LOAD_STATE':
    case 'EXPORT_DATA':
      return true;
    case 'RESET_RECORDS':
      if (value.payload === undefined) {
        return true;
      }
      return isRecord(value.payload) && isResetScope(value.payload.scope);
    case 'UPDATE_SETTINGS':
    case 'SAVE_SETTINGS':
      return isUserSettings(value.payload);
    case 'SAVE_SESSION':
      return isSessionResult(value.payload);
    case 'OPEN_EXTERNAL_URL':
      return isRecord(value.payload) && isSafeExternalUrl(value.payload.url);
    default:
      return false;
  }
}
