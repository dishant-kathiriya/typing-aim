# Changelog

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
