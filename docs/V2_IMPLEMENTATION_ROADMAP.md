# Typing Aim 2.0 — Implementation Roadmap & Dependency Map

**Approach:** Incremental, test-driven phases. Each phase builds on the previous one, keeps `npm run typecheck` and `npm run test:unit` green at every step, and avoids breaking v1.0.0 Typing Arena.

---

## 1. Implementation Dependency Map

```
[Phase 2A: Shared Types, Protocol & Storage v3 Migration]
          |
          +-------------------------------+
          |                               |
          v                               v
[Phase 2B: ContentEngine & 9 Asset Banks] [Phase 2C: IGameController, GameRegistry & PowerUp/Projectile Core]
          |                               |
          +---------------+---------------+
                          |
                          v
        [Phase 2D: Game 1 — Typing Arena v2.0 Upgrade (Projectiles, Explosions, Ammo Tiers)]
                          |
          +---------------+---------------+---------------+---------------+
          |                               |               |               |
          v                               v               v               v
[Phase 2E: Game 2]              [Phase 2F: Game 3] [Phase 2G: Game 4] [Phase 2H: Game 5]
  Typing Racer                    Deep Dive         Space Survival     Cyber Runner
          |                               |               |               |
          +---------------+---------------+---------------+---------------+
                          |
                          v
        [Phase 2I: Webview v2.0 UI/UX (Hub, 5-Game Cards + SVG Art, Config, HUDs, Progress, Achievements)]
                          |
                          v
        [Phase 2J: Integration Testing, Performance Profiling & VSIX Packaging]
```

---

## 2. File-by-File Implementation Plan

### New Files to Create
- **Shared & Storage:**
  - `src/engine/achievements/AchievementEngine.ts` (offline milestone definitions & evaluator)
- **Content Engine:**
  - `src/engine/content/types.ts`
  - `src/engine/content/ContentEngine.ts`
  - `assets/content/pro-vocab.json`
  - `assets/content/pro-sentences.json`
  - `assets/content/office-comm.json`
  - `assets/content/business-comm.json`
  - `assets/content/interview-sentences.json`
  - `assets/content/prog-terminology.json`
  - `assets/content/prog-syntax.json`
- **Core Game Abstractions & Combat:**
  - `src/engine/core/IGameController.ts`
  - `src/engine/registry/GameRegistry.ts`
  - `src/engine/combat/ProjectileManager.ts`
  - `src/engine/combat/PowerUpManager.ts`
- **Five Game Controllers & Renderers:**
  - `src/engine/games/TypingArenaController.ts` + `src/renderer/games/ArenaProjectileRenderer.ts`
  - `src/engine/games/TypingRacerController.ts` + `src/renderer/games/RacerRenderer.ts`
  - `src/engine/games/DeepDiveController.ts` + `src/renderer/games/DeepDiveRenderer.ts`
  - `src/engine/games/SpaceSurvivalController.ts` + `src/renderer/games/SpaceSurvivalRenderer.ts`
  - `src/engine/games/CyberRunnerController.ts` + `src/renderer/games/CyberRunnerRenderer.ts`
  - `src/renderer/IGameRenderer.ts`
  - `src/renderer/GameSessionAdapter.ts` (generalizes `ArenaAdapter` for any `IGameController` + `IGameRenderer`)
- **Webview UI/UX:**
  - `src/webview/components/GamePreviewArt.tsx` (bespoke inline SVG illustrations for all 5 games)
  - `src/webview/components/GameCanvasHost.tsx` (replaces/wraps `ArenaCanvas` with game-specific HUDs)
  - `src/webview/components/huds/{ArenaHud,RacerHud,DeepDiveHud,SpaceHud,RunnerHud}.tsx`
  - `src/webview/pages/GameConfigPage.tsx` (9-category Content Selector + game-specific config)
  - `src/webview/pages/ProgressPage.tsx` (per-game stats, content mastery, achievements)

### Existing Files to Extend (Backwards-Compatible)
- `src/shared/types.ts` — Add `GameId`, `ContentCategory`, `GameRecords`, `AchievementUnlock`, extend `UserSettings` & `SessionResult`.
- `src/shared/protocol.ts` — Extend validators for optional v2 fields while keeping v1 payloads valid.
- `src/extension/storage/{StorageKeys,StorageSchema,StorageMigration,StorageService}.ts` — Upgrade to Schema v3 + per-game stats + achievements.
- `src/extension/extension.ts` — Pass achievements & content mastery in `INIT_STATE` / `STATE_SYNC`.
- `src/renderer/{EffectsManager,GameRenderer}.ts` — Add projectile/shockwave rendering hooks for Typing Arena.
- `src/webview/{App.tsx,stores/appReducer.ts,styles/main.css}` — Add `CONFIG`, `PROGRESS` pages and v2.0 state.
- `src/webview/pages/{HomePage,GameSelectionPage,ResultsPage,SettingsPage}.tsx` — Upgrade to 5-game hub, visual cards, content mastery results, and v2 settings.
- `src/webview/audio/SoundSynth.ts` — Add synthesized cues for cannon, nitro, sonar, thruster, jump/slide.

---

## 3. Phased Execution Plan & Test Gates

| Phase | Scope | Key Deliverables | Verification Gate (Vitest) |
| :--- | :--- | :--- | :--- |
| **2A** | Data Models, Protocol & Storage v3 | `types.ts`, `protocol.ts`, `StorageService` v3, `AchievementEngine` | `storage.test.ts`, `protocol.test.ts` + new v2->v3 migration & achievement tests |
| **2B** | Shared Content Engine & 9 Asset Packs | `ContentEngine.ts` + 7 new JSON packs + `WordBank` compatibility | `contentEngine.test.ts` (all 9 categories, chunking, anti-repeat, fallbacks) |
| **2C** | Registry, `IGameController`, Combat Core | `IGameController`, `GameRegistry`, `ProjectileManager`, `PowerUpManager`, `GameSessionAdapter` | `combat.test.ts`, `registry.test.ts` |
| **2D** | Game 1: Typing Arena v2.0 Upgrade | `TypingArenaController`, physical projectiles, ammo tiers, power-ups, explosions | `gameEngine.test.ts`, `simulation.test.ts`, `arenaUpgrade.test.ts` |
| **2E** | Game 2: Typing Racer | `TypingRacerController` + `RacerRenderer` (accel, nitro sentences, rivals, obstacles) | `typingRacer.test.ts` |
| **2F** | Game 3: Deep Dive | `DeepDiveController` + `DeepDiveRenderer` (oxygen, sonar, mines, treasure) | `deepDive.test.ts` |
| **2G** | Game 4: Space Survival | `SpaceSurvivalController` + `SpaceSurvivalRenderer` (asteroids, enemies, abilities) | `spaceSurvival.test.ts` |
| **2H** | Game 5: Cyber Runner | `CyberRunnerController` + `CyberRunnerRenderer` (jump/slide/dash, biomes) | `cyberRunner.test.ts` |
| **2I** | Webview v2.0 UI/UX & Audio | All 7 screens, 5 SVG game cards, 5 game HUDs, `SoundSynth` cues | `webviewApp.test.ts` + React state/navigation tests |
| **2J** | Full Verification & VSIX Build | `npm run typecheck`, `npm run test:unit`, `npm run test:integration`, `npm run package:vsix` | 100% pass across unit + VS Code integration suites |

---

## 4. Key Risks & Mitigations

1. **Risk: Typing full sentences/code in action games feels punishing if timers are too tight.**
   - *Mitigation:* Sentence/code prompts are reserved for high-reward events (Nitro Gates, Treasure Chests, Shield Overcharge, Bosses) or chunked into 2–4 word clauses for fast obstacles, with `DifficultyManager` scaling time windows.
2. **Risk: Spacebar & punctuation keys triggering browser scroll or VS Code shortcuts in Webview.**
   - *Mitigation:* `GameCanvasHost` calls `e.preventDefault()` on all printable keys (including `' '`), `Backspace`, and `Escape` while `state === 'RUNNING'`, while ignoring `Ctrl/Meta/Alt` combos so VS Code shortcuts still work.
3. **Risk: Canvas CPU usage across 5 distinct renderers inside VS Code.**
   - *Mitigation:* Reuse pooled `EffectsManager` particles (`MAX_PARTICLES = 200`), avoid per-frame allocations/gradients where static caches suffice, and honor `reducedMotion` and `HOST_VISIBILITY` auto-pause.
