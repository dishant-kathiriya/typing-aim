# Typing Aim 2.0 — Data Models, Storage Migration & Compatibility

**Goal:** Evolve `StorageService` (`src/extension/storage/`) from Schema v2 to Schema v3 with zero data loss for existing v1.0.0 users, while preserving 100% offline `globalState` persistence and personal-only records.

---

## 1. Updated Shared Data Models (`src/shared/types.ts`)

### 1.1 New & Extended Identifiers
```ts
export type GameId =
  | 'typing-arena'
  | 'typing-racer'
  | 'deep-dive'
  | 'space-survival'
  | 'cyber-runner';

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
```
`WordPack` (`'standard' | 'developer' | 'sentences' | 'mixed'`) is **preserved** as a legacy alias/setting so v1.0.0 tests and settings payloads remain valid.

### 1.2 Extended `UserSettings`
All existing fields in `UserSettings` remain unchanged. New v2.0 fields have safe defaults:
```ts
export interface UserSettings {
  // v1.0.0 fields (preserved)
  soundEnabled: boolean;
  musicEnabled: boolean;
  masterVolume: number;
  difficulty: DifficultySetting;
  visualEffects: boolean;
  screenShake: boolean;
  reducedMotion: boolean;
  theme: ArcadeTheme;
  keyboardVisualization: boolean;
  wordPack: WordPack;

  // v2.0 additions
  defaultContentCategory: ContentCategory; // Mapped from wordPack on migration
  lastSelectedGame: GameId;                // Default: 'typing-arena'
  autoPauseOnBlur: boolean;                // Default: true
  showComboPopups: boolean;                // Default: true
}
```

### 1.3 Extended `SessionResult` & `SessionSummary`
```ts
export type SessionOutcome =
  | 'COMPLETED'
  | 'SHIELD_DEPLETED'
  | 'OXYGEN_DEPLETED'
  | 'HULL_DESTROYED'
  | 'RACE_FINISHED';

export interface SessionResult {
  sessionId?: string;
  gameId?: GameId;                 // Optional on wire for v1 compat; defaults to 'typing-arena'
  contentCategory?: ContentCategory;
  mode: GameMode;
  outcome: SessionOutcome;
  score: number;
  netWpm: number;
  rawWpm: number;
  netCpm: number;
  accuracy: number;
  maxCombo: number;
  wordsDestroyed: number;          // Prompts completed
  targetsMissed: number;
  mistakes: number;
  avgReactionMs: number | null;
  durationSec: number;
  timestamp: number;
  // Optional game-specific summary metrics
  gameMetrics?: {
    topSpeedKmh?: number;
    raceRank?: number;
    maxDepthMeters?: number;
    treasuresCollected?: number;
    distanceMeters?: number;
    maxWaveReached?: number;
  };
}

export interface SessionSummary {
  id: string;
  gameId?: GameId;                 // Optional for v1 compat; defaults to 'typing-arena'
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
```

### 1.4 Per-Game Records, Content Mastery & Achievements
```ts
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
  // Game-specific personal bests
  bestDistanceMeters?: number;
  bestDepthMeters?: number;
  bestTopSpeedKmh?: number;
}

export interface PersonalRecords {
  // v1.0.0 legacy projections (kept synchronized with typing-arena for backwards compat)
  quickPlay: ModeRecords;
  endless: ModeRecords;
  // v2.0 per-game records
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
```

---

## 2. Storage Schema v3 (`src/extension/storage/StorageSchema.ts`)

```ts
export const STORAGE_KEYS = {
  ROOT_V3: 'typingAim.storage.v3',
  ROOT_V2: 'typingAim.storage.v2',
  LEGACY_V1: 'typingAim.storage.v1',
} as const;

export const STORAGE_SCHEMA_VERSION = 3;

export interface StorageDataV3 {
  schemaVersion: 3;
  settings: UserSettings;
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: SessionSummary[]; // Limit increased from 25 -> 50
  rewardedSessionIds: string[];
  contentMastery: Record<ContentCategory, ContentMasteryRecord>;
  achievements: AchievementUnlock[];
}
```

---

## 3. Lossless Migration Strategy (`StorageMigration.ts`)

When `StorageService.load()` runs:
1. Check `memento.get(STORAGE_KEYS.ROOT_V3)`. If present, sanitize and return `StorageDataV3`.
2. Otherwise check `STORAGE_KEYS.ROOT_V2`, then `STORAGE_KEYS.LEGACY_V1`.
3. **v1/v2 -> v3 Transformation Rules:**
   - **Profile:** Preserve `playerId`, `xp`, `level`, `createdAt`, `currentStreak`, `longestStreak`, `lastPlayedLocalDate`, `totalGamesPlayed`, `totalPlaytimeSec` verbatim (clamped to valid ranges).
   - **Settings:** Preserve all v1/v2 settings. Derive `defaultContentCategory` from `wordPack` (`standard -> general-vocab`, `developer -> prog-terminology`, `sentences -> pro-sentences`, `mixed -> mixed`). Set `lastSelectedGame = 'typing-arena'`.
   - **Records:** Preserve `records.quickPlay` and `records.endless`. Populate `records.byGame['typing-arena']` by merging the max/sum metrics from `quickPlay` and `endless` so existing players keep their Typing Arena career stats! Initialize the other 4 games (`typing-racer`, `deep-dive`, `space-survival`, `cyber-runner`) with empty `GameRecords`.
   - **Recent Sessions:** Tag existing sessions without `gameId` as `gameId: 'typing-arena'` and `contentCategory: 'mixed'`.
   - **Rewarded IDs:** Preserve `rewardedSessionIds` so replaying or re-syncing old sessions never double-awards XP.
   - **Achievements:** Run `AchievementEngine.evaluateRetroactive(migratedData)` on first v3 load so veteran v1.0.0 players immediately receive earned milestones (e.g., *First Launch*, *Level 5 Pilot*, *100 Words Destroyed*).
4. **Non-Destructive Read:** Migration never deletes `ROOT_V2` or `LEGACY_V1` keys from `globalState`, ensuring safe downgrade if ever needed.

---

## 4. Protocol & Command Compatibility (`src/shared/protocol.ts`)

- `isWebviewMessage()` continues to accept v1 payloads:
  - `isUserSettings()` accepts both v1 `UserSettings` (filling v2 defaults on the extension side) and v2 `UserSettings`.
  - `isSessionResult()` accepts `gameId`, `contentCategory`, and v2 `SessionOutcome` values as optional validated fields, defaulting `gameId` to `'typing-arena'`.
- `ExtensionToWebviewMessage` extends payloads non-destructively (new fields are additive so v1 consumers ignore them):
  - `INIT_STATE.payload`: adds optional `achievements?: AchievementUnlock[]` and `contentMastery?: Record<ContentCategory, ContentMasteryRecord>`.
  - `STATE_SYNC.payload`: adds optional `achievements?: AchievementUnlock[]`, `newAchievements?: AchievementUnlock[]`, and `contentMastery?: Record<ContentCategory, ContentMasteryRecord>`.
  - `START_MODE.payload`: `{ mode: GameMode; gameId?: GameId }` (`gameId` defaults to `'typing-arena'` when omitted).
- Existing VS Code commands:
  - `typingAim.openArena` -> opens Webview at Home/Game Hub.
  - `typingAim.quickPlay` -> opens Webview and sends `START_MODE` (`QUICK_PLAY`) for `typing-arena` (or `lastSelectedGame` if configured), preserving v1.0.0 instant-play behavior.
