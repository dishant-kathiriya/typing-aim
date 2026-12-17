# Typing Aim 2.0 — Product Architecture Specification

**Status:** Phase 1 Planning (Approved Architecture Baseline)  
**Target Version:** 2.0.0 (Backwards-compatible evolution of v1.0.0)  
**Platform:** VS Code Extension (`vscode ^1.85.0`) + React 19 Webview + HTML5 Canvas  
**Constraints:** 100% Offline, Personal-Only Records, Zero Backend Services, Zero External Dependencies

---

## 1. Executive Summary

Typing Aim 2.0 evolves the existing single-game Typing Arena (`v1.0.0`) into a **five-game futuristic arcade platform** inside VS Code where typing is the primary gameplay mechanic across all titles. Professional English, office/business communication, interview prep, and programming syntax/terminology are embedded directly into gameplay prompts rather than isolated in a separate learning app.

Rather than rewriting the proven v1.0.0 core, v2.0 **extracts and generalizes** the existing `GameEngine`, `TypingEngine`, `ScoreManager`, `DifficultyManager`, `StorageService`, and `ArenaAdapter` patterns into a modular **Game Registry + Game Controller + Shared Content Engine** architecture.

---

## 2. Existing v1.0.0 Architecture Assessment

### 2.1 Reusable Modules (Preserve & Extend)

| Module | File Path | v1.0.0 Responsibility | v2.0 Reuse Strategy |
| :--- | :--- | :--- | :--- |
| **TypingEngine** | `src/engine/typing/TypingEngine.ts` | Target lock-on, char/word validation, WPM/CPM/Accuracy/Reaction time | **Reuse directly** as the single typing validator across all 5 games. Extend `WordValidator` / `CharacterValidator` only if multi-word/sentence whitespace handling needs configurable strictness. |
| **KeyAnalyzer & Calculators** | `src/engine/typing/{KeyAnalyzer,WpmCalculator,CpmCalculator,AccuracyCalculator}.ts` | Burst WPM (6s window), Net/Raw WPM, CPM, Accuracy, Reaction ms | **Reuse unchanged.** |
| **ScoreManager & Combo/Multiplier** | `src/engine/scoring/{ScoreManager,ComboManager,MultiplierManager}.ts` | Speed + combo multiplier (`1.0x–4.0x`), mistake/miss penalties | **Reuse as shared scoring core.** Games may add game-specific bonus events (e.g. Nitro, Treasure, Boss) via a shared `awardBonusPoints()` hook. |
| **DifficultyManager** | `src/engine/core/DifficultyManager.ts` | 6 difficulty tiers (`BEGINNER`..`EXPERT`, `ADAPTIVE`) | **Reuse.** Expose normalized `DifficultyParameters` to all 5 game controllers. |
| **GameLoop** | `src/engine/core/GameLoop.ts` | Delta-capped (`MAX_DELTA_SEC = 0.05`) RAF/clock loop | **Reuse** across all 5 games. |
| **GameStateManager** | `src/engine/core/GameStateManager.ts` | `IDLE -> RUNNING -> PAUSED -> GAME_OVER / COMPLETED`, shield & lives | **Reuse** as base lifecycle/health state; games map shield/lives to Hull/Oxygen/Shield/Integrity. |
| **StorageService & Migration** | `src/extension/storage/{StorageService,StorageMigration,StorageSchema}.ts` | `Memento` (`globalState`) persistence, XP/leveling, daily streaks, schema migration | **Extend** from `v2` schema to `v3` schema with per-game records, achievements, and content mastery stats while migrating v1/v2 data losslessly. |
| **TypingAimPanel & Protocol** | `src/extension/TypingAimPanel.ts`, `src/shared/protocol.ts` | CSP-hardened Webview host, runtime message validation (`isWebviewMessage`) | **Extend** protocol payloads with `gameId`, `contentCategory`, and `achievements`, keeping v1 message types valid. |
| **SoundManager & SoundSynth** | `src/webview/audio/{SoundManager,SoundSynth}.ts` | Offline WebAudio procedural SFX | **Reuse & extend** with game-specific synth cues (cannon boom, nitro whoosh, sonar ping, thruster burst, cyber jump). |
| **EffectsManager & ParticleRenderer** | `src/renderer/{EffectsManager,ParticleRenderer}.ts` | Pooled particles (`MAX_PARTICLES = 200`), floating text, screen shake, celebrations | **Reuse** particle pool and floating text renderer across all 5 game renderers. |

### 2.2 Architecture Conflicts & Technical Risks in v1.0.0

1. **Tight Coupling of `GameEngine` to Vertical Falling Targets (`Typing Arena`):**
   - `GameEngine` (`src/engine/core/GameEngine.ts`) hardcodes `TargetManager` + `TargetMovement` (top-to-bottom `y` descent toward `DEFENSE_LINE_Y = 615`) and `ArenaAdapter` (`src/renderer/ArenaAdapter.ts`) hardcodes `GameRenderer` (turret + lasers + shield arc).
   - **Resolution:** Introduce a `GameController` interface (`IGameController`) and a `GameRegistry`. Refactor `GameEngine` (or wrap it) as the `TypingArenaController` so v1.0.0 Typing Arena behavior is 100% preserved, while the other 4 games implement `IGameController` using the shared `TypingEngine`, `ScoreManager`, `DifficultyManager`, and `GameLoop`.
2. **WordBank Limited to 4 Flat Packs:**
   - `WordBank` (`src/engine/words/WordBank.ts`) only supports `'standard' | 'developer' | 'sentences' | 'mixed'` and filters out punctuation/spaces when `!allowPunctuation` and `!isSentencePack`.
   - **Resolution:** Build a `ContentEngine` (`src/engine/content/ContentEngine.ts`) with 9 structured `ContentCategory` providers, supporting single words, multi-word phrases, sentences, and code syntax, while keeping `WordBank` as a backwards-compatible adapter for `WordPack`.
3. **Storage Bucket Collapsing All Modes into `quickPlay` and `endless`:**
   - `StorageService.saveSession` (`src/extension/storage/StorageService.ts#L117-L122`) collapses 5 modes into 2 record buckets (`quickPlay` and `endless`).
   - **Resolution:** Expand `PersonalRecords` in Storage Schema v3 to store per-game records (`recordsByGame: Record<GameId, GameRecords>`) while maintaining `quickPlay` and `endless` legacy projections for v1 compatibility.
4. **Webview Performance in VS Code:**
   - VS Code Webviews run in an Electron iframe where heavy DOM re-renders during 60fps typing hurt input latency.
   - **Resolution:** Keep the v1.0.0 pattern: Canvas renders at 60fps via `requestAnimationFrame` inside a controller adapter, while React HUD updates are throttled (`~85ms` / `~12Hz`) plus immediate updates on discrete events (`KEY_HIT`, `STATE_CHANGED`).
5. **Sentence & Code Syntax Typing Mechanics:**
   - Typing full sentences or code syntax (`const res = await fetch(url);`) requires `TypingEngine` to handle spaces, punctuation, and longer strings without breaking target lock-on or WPM math.
   - **Resolution:** `TypingEngine` already accepts any single-character printable key (`charValidator.isPrintableKey`), including space and punctuation! The only adjustment needed is ensuring `ArenaCanvas` / `GameCanvasHost` captures Space (`' '`) without triggering page scroll (`e.preventDefault()`) and `ContentEngine` provides length-appropriate prompts per game.

---

## 3. Proposed v2.0 Modular Architecture

```
+-----------------------------------------------------------------------+
|                        VS Code Extension Host                         |
|  extension.ts  <-->  TypingAimPanel.ts  <-->  StorageService (v3)     |
|                                                - PlayerProfile        |
|                                                - GameRecords (x5)     |
|                                                - Achievements         |
|                                                - ContentMastery       |
+-----------------------------------+-----------------------------------+
                                    | postMessage (src/shared/protocol.ts)
                                    v
+-----------------------------------------------------------------------+
|                         React 19 Webview Shell                        |
|  App.tsx + appReducer.ts                                              |
|  Pages: HOME (Hub) | SELECT (5 Games) | CONFIG | PLAY | RESULTS |     |
|         PROGRESS (Achievements) | SETTINGS                            |
|                                                                       |
|  GameCanvasHost.tsx  <--->  GameRegistry                              |
+-----------------------------------+-----------------------------------+
                                    |
         +--------------------------+--------------------------+
         v                                                     v
+-----------------------------+               +-------------------------+
|    Shared Core Engine       |               |  Game-Specific Modules  |
|  - TypingEngine (UNCHANGED) |               |  1. TypingArenaCtrl     |
|  - ScoreManager             |               |  2. TypingRacerCtrl     |
|  - DifficultyManager        |               |  3. DeepDiveCtrl        |
|  - GameStateManager         |               |  4. SpaceSurvivalCtrl   |
|  - GameLoop                 |               |  5. CyberRunnerCtrl     |
|  - ContentEngine (9 cats)   |               |                         |
|  - PowerUpSystem            |               |  Each has:              |
|  - ProjectileSystem         |               |  - Controller (logic)   |
+-----------------------------+               |  - Renderer (Canvas)    |
                                              +-------------------------+
```

### 3.1 Core Abstractions

#### `GameId` & `GameRegistry` (`src/engine/registry/GameRegistry.ts`)
```ts
export type GameId =
  | 'typing-arena'
  | 'typing-racer'
  | 'deep-dive'
  | 'space-survival'
  | 'cyber-runner';

export interface GameMetadata {
  id: GameId;
  title: string;
  tagline: string;
  description: string;
  accentColor: string;
  supportedModes: readonly GameMode[];
  defaultMode: GameMode;
  recommendedContent: readonly ContentCategory[];
  controlsSummary: string;
  supportsProjectiles: boolean;
}
```
The `GameRegistry` is the single source of truth for game metadata, factory instantiation (`createController(gameId, config)`), and renderer instantiation (`createRenderer(gameId)`).

#### `IGameController` (`src/engine/core/IGameController.ts`)
Every one of the 5 games implements a uniform lifecycle contract so `GameCanvasHost` and `ArenaAdapter` (generalized to `GameSessionAdapter`) can drive any game without knowing its internals:

```ts
export interface GameRunConfig {
  gameId: GameId;
  mode: GameMode;
  difficulty: DifficultyLevel;
  contentCategory: ContentCategory;
  durationSec: number;
  targetWave: number;
  // Game-specific optional overrides
  trackId?: string;
  environmentId?: string;
}

export interface GameHudSnapshot extends HudSnapshot {
  gameId: GameId;
  contentCategory: ContentCategory;
  // Optional game-specific HUD telemetry
  speedKmh?: number;
  nitroPct?: number;
  raceProgressPct?: number;
  positionRank?: number;
  oxygenPct?: number;
  depthMeters?: number;
  treasuresCollected?: number;
  hullPct?: number;
  distanceMeters?: number;
  activePowerUps?: readonly ActivePowerUpHud[];
  ammoTier?: number;
  currentPrompt?: string;
  currentPromptTypedIndex?: number;
}

export interface ActivePowerUpHud {
  id: string;
  label: string;
  remainingSec: number;
  durationSec: number;
}

export type GameSpecificRenderState =
  | {
      gameId: 'typing-arena';
      snapshot: GameHudSnapshot;
      targets: readonly TargetEntity[];
      projectiles: readonly unknown[];
      ammoTier: number;
    }
  | {
      gameId: 'typing-racer';
      snapshot: GameHudSnapshot;
      speedKmh: number;
      nitroPct: number;
      nitroActive: boolean;
      trackId: string;
      rivals: readonly unknown[];
      obstacles: readonly unknown[];
    }
  | {
      gameId: 'deep-dive';
      snapshot: GameHudSnapshot;
      depthMeters: number;
      oxygenPct: number;
      hullPct: number;
      targets: readonly TargetEntity[];
    }
  | {
      gameId: 'space-survival';
      snapshot: GameHudSnapshot;
      hullPct: number;
      abilityPrompt: string;
      abilityTypedIndex: number;
      targets: readonly TargetEntity[];
    }
  | {
      gameId: 'cyber-runner';
      snapshot: GameHudSnapshot;
      runnerAction: 'RUN' | 'JUMP' | 'SLIDE' | 'DASH' | 'RAIL';
      biomeIndex: number;
      obstacles: readonly unknown[];
    };

export interface IGameController {
  readonly gameId: GameId;
  start(startLoop?: boolean): void;
  pause(): boolean;
  resume(startLoop?: boolean): boolean;
  stop(): void;
  finishNow(): void;
  destroy(): void;
  tick(dt: number): void;
  handleKey(key: string): void;
  getSnapshot(): GameHudSnapshot;
  getTargets(): readonly TargetEntity[];
  getRenderState(): GameSpecificRenderState;
  getResult(): SessionResult | null;
  onEvent(listener: EngineEventListener): () => void;
}
```

#### `IGameRenderer` (`src/renderer/IGameRenderer.ts`)
Each game provides a dedicated Canvas 2D renderer that shares `EffectsManager` (particle pool, floating text, screen shake) and logical coordinate scaling (`1000x700` base):
```ts
export interface IGameRenderer {
  updateBackground(dt: number, reducedMotion: boolean): void;
  render(
    ctx: CanvasRenderingContext2D,
    canvasWidthPx: number,
    canvasHeightPx: number,
    renderState: GameSpecificRenderState,
    effects: EffectsManager,
    reducedMotion: boolean
  ): void;
}
```

---

## 4. Shared Systems Plan

1. **Game Registry (`src/engine/registry/GameRegistry.ts`)**: Maps `GameId` to metadata, controller factory, and renderer factory.
2. **Shared Content Engine (`src/engine/content/`)**: Provides 9 content categories (`general-vocab`, `pro-vocab`, `pro-sentences`, `office-comm`, `business-comm`, `interview-sentences`, `prog-terminology`, `prog-syntax`, `mixed`) with prompt adaptation (word vs. phrase vs. sentence) per game.
3. **Projectile & Power-Up System (`src/engine/combat/`)**:
   - `ProjectileManager`: Physical projectile kinematics (muzzle velocity, travel time, impact detection, splash/pierce).
   - `PowerUpManager`: Timed buffs (`OVERDRIVE_2X`, `RAPID_CANNON`, `SHIELD_REPAIR`, `TIME_FREEZE`, `NITRO_SURGE`, `OXYGEN_TANK`, `EMP_BLAST`, `MAGNET_PULSE`).
4. **Game-Specific Controllers (`src/engine/games/`)**:
   - `TypingArenaController`: Wraps/extends `GameEngine` + `ProjectileManager` + `PowerUpManager`.
   - `TypingRacerController`: Speed physics, gear/acceleration curve, nitro meter, AI opponents, track obstacles.
   - `DeepDiveController`: Submarine buoyancy/depth, oxygen depletion/replenishment, sonar targets, sea mines, treasure chests.
   - `SpaceSurvivalController`: Ship navigation, asteroid waves, enemy fighters, energy shields, weapon/thruster upgrades.
   - `CyberRunnerController`: Runner lane/altitude state (`RUN`, `JUMP`, `SLIDE`, `DASH`), obstacle queue, biome progression.
5. **Shared Statistics, Achievements & Progression (`src/extension/storage/`)**:
   - Unified `SessionResult` extended with `gameId` and `contentCategory`.
   - Offline `AchievementEngine` evaluating milestones across all 5 games and 9 content categories.

---

## 5. Non-Functional & Compliance Checklist

- **Offline-First:** All word/sentence banks bundled as static JSON in `assets/words/` and `assets/content/`. `connect-src 'none'` CSP remains intact.
- **Personal-Only:** No accounts, no telemetry, no remote leaderboards. `StorageService` persists strictly to `context.globalState`.
- **Webview Performance:** Object-pooled particles (`MAX_PARTICLES = 200`), pooled projectiles (`MAX_PROJECTILES = 64`), throttled React HUD updates (`~85ms`), and `reducedMotion` support.
- **v1.0.0 Compatibility:** `typingAim.openArena` and `typingAim.quickPlay` commands continue to work seamlessly; `quickPlay` launches Typing Arena in `QUICK_PLAY` mode.
