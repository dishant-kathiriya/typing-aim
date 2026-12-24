# Changelog

## [3.2.0] - 2026-12-24

### Added
- **Native VS Code Home Screen:** Redesigned the Home screen using VS Code theme colors and fonts with full Light and Dark theme support, a single accent color, plain labels (`Typing Aim`, `Your stats`, `Games`, `Play`, `Configure`, `Progress`, `Settings`), a single horizontal stats row, and 5 large game cards in a non-overlapping layout.
- **Local 16:9 WebP Thumbnails (`assets/thumbnails/`):** Captured clean, HUD-free, text-free `640×360` WebP thumbnails for all 5 games (`typing-racer`, `deep-dive`, `space-survival`, `cyber-runner`, `typing-arena`), each under 20 KB, loaded locally via `asWebviewUri`.
- Added a **Configure** button beside **Play** on each Home game card and preserved keyboard shortcuts (`1–5`, `C`, `G`, `P`, `S`, `Esc`).

### Fixed
- **Typing Racer stuck at 100% progress:** Prevented `GameStateManager.applyShieldDamage()` inside `tick()` from prematurely locking out `endRace('SHIELD_DEPLETED')`, ensuring `STATE_CHANGED` and `SESSION_ENDED` always fire and open Results.
- **Typing Racer Quick Race timer & WPM calculation:** Passed `'ENDLESS'` to `SessionManager` for non-Time-Trial races so `elapsedSec` no longer freezes at `10s` (preventing inflated WPM/CPM values that failed `isSessionResult` validation).
- **Typing Racer target selection:** Matched `buildTypingTargets()` to the overlay renderer's `[0, 185]m` window so invisible behind-car obstacles cannot evict visible plates, and prioritized closer visible obstacles over `drivePrompt` on first-char ties.
- **Typing Racer 3D road flashing black rectangles:** Raised `camera.near` from `0.1` to `0.5`, separated road/decal/shadow planes with explicit `renderOrder` (`0..6`) and stepped `polygonOffset`, switched deprecated `PCFSoftShadowMap` to `PCFShadowMap`, added shadow biases on headlights/directional light, and guarded decal planes against missing textures.
- **Deep Dive full-width canvas:** Extended ocean depth gradient, caustics, parallax trench ridges, seabed, seabed rim line, and ambient bubbles across the full viewport width on widescreen panels while keeping gameplay entities centered and unstretched.
- **Dark `VS Code Adaptive` text contrast:** Switched `--accent-cyan` text accent from button blue (`#0078d4`, `2.87:1`) to `--vscode-textLink-foreground` (`#3794ff`) while keeping `.btn-primary` on native `--vscode-button-background`.

## [3.1.0] - 2026-12-24

### Added
- **3D Typing Racer (`Three.js` WebGL):** Upgraded Typing Racer to a realistic night city highway with `CarConcept.glb` (Meshopt + WebP compressed, decoded locally via `MeshoptDecoder`), Poly Haven CC0 1K PBR wet asphalt textures, and `modern_buildings_night_1k.hdr` environment reflections.
- Dual outer red tail lights with wet-road reflections, soft under-car contact shadows, night city skyline with subtle varied windows, street lamps, light fog, 4 recolored rival cars, flickering blue-white/orange nitro flames, and edge-only speed lines.
- **Low graphics** setting disabling bloom, HDRI reflections, dynamic shadows, speed lines, and camera shake, adding neutral hemisphere + rear fill lighting, reducing skyline/lamp density, and capping WebGL DPR at `1x` while keeping 2D typing overlays crisp.
- Automatic fallback to the 2D `TypingRacerRenderer` when WebGL is unavailable.
- Bundled `assets/racer/ATTRIBUTION.md` and `LicenseRef-LegalMark-Khronos.txt`.

### Changed
- Updated Webview CSP to allow local `asWebviewUri` loading for `GLTFLoader`, `RGBELoader`, and `MeshoptDecoder` WASM (`connect-src ${webview.cspSource} blob: data:`, `img-src ${webview.cspSource} data: blob:`, `script-src 'nonce-...' 'wasm-unsafe-eval'`, `worker-src ${webview.cspSource} blob:`) with zero external CDN requests.
- Excluded unused `assets/icons.png` from `.vsix` packaging to reduce extension size.
- Updated `README.md` and `CHANGELOG.md` for v3.1.0.

## [3.0.1] - 2026-12-23

### Fixed
- Fixed dark-theme native `<select>` dropdown popups rendering white-on-white.
- Fixed `.sponsor-banner` overlapping the bottom row of game cards on `HOME`.
- Moved the Buy Me a Coffee support card (`https://buymeacoffee.com/dishnat`) to the `HOME` placement.

## [3.0.0] - 2026-12-18

### Added
- **Studio Cockpit UI & Calm VFX:** Introduced `ViewportMath`, `TargetPlateRenderer` with ligature-safe monospace typography and 2D label collision resolution, zero typing/kill screen shake (`screenShake: false` default), `calmEffectsMode`, `hudDensity` (`compact` / `standard`), `keystrokeSound` profiles (`tactile` / `arcade` / `off`), and `VS Code Adaptive` Light/Dark/High-Contrast theme.
- Removed duplicate in-canvas HUDs across all 5 games, fixed live telemetry readouts (`RacerHud`, `RunnerHud`, `ArenaHud`, `SpaceHud`), upgraded `KeyboardVisualizer` (Spacebar, shifted symbols, `Shift`), and added keyboard shortcuts across all 7 Webview screens.
- Added additive Schema v3.1 settings (`lastRunByGame`), offline `SponsorBanner` (`assets/sponsors.json`), and safe `https://`-only `OPEN_EXTERNAL_URL` handling.

## [2.0.0] - 2026-12-17

### Added
- **5-Game Offline Arcade Platform:** Added `Typing Racer`, `Deep Dive`, `Space Survival`, and `Cyber Runner` alongside upgraded `Typing Arena 2.0` (physical projectiles, 4 combo-driven ammo tiers, power-ups) on a shared `IGameController`, `GameRegistry`, and `GameSessionAdapter` architecture.
- **`ContentEngine` & 9 Offline Content Categories:** General & Professional English vocabulary, Professional/Office/Business/Interview sentences, Programming terminology & syntax, and Mixed practice while preserving `WordBank` compatibility.
- **Storage Schema v3 & `AchievementEngine`:** Lossless `v1`/`v2` → `v3` migration with per-game records, content mastery tracking, and offline retroactive/live achievements.
- 7-screen Webview interface with bespoke inline SVG game previews and refined color grading across all 3 arcade themes.

## [1.0.0] - 2026-12-09

### Added
- Pure TypeScript `GameEngine` with deterministic clock/RNG support, Raw/Net/Burst WPM, CPM, Accuracy, Reaction Time, and Adaptive Difficulty.
- HTML5 Canvas space-defense renderer with parallax starfield, rotating defense turret, lasers, pooled particles, screen shake, and reduced-motion support.
- Complete React Webview UI: Home Dashboard, Game Mode Selection (Quick Play, Endless Survival, Time Attack, Wave Challenge), Arena HUD, Results Debrief, and Settings.
- Zero-dependency Web Audio API synthesizer (`SoundSynth` / `SoundManager`).
- Local persistence via VS Code `globalState` (`StorageService`) with schema migration, personal records, XP/levels, daily streaks, session history, JSON export, and scoped resets.
- Activity Bar launcher view, Status Bar shortcut, and strict Content Security Policy.
