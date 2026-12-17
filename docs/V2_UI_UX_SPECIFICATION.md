# Typing Aim 2.0 — UI/UX Specification

**Visual Direction:** Premium Futuristic Arcade ("Cyber-Tactical Neon"). Built for VS Code Webview ergonomics: high contrast, crisp monospace/geometric typography, zero clutter during active typing, and full theme support (`neon-arcade`, `cyber-violet`, `solar-flare`).

---

## 1. Navigation Architecture

### 1.1 Updated `AppPage` Union
```ts
export type AppPage =
  | 'HOME'          // Home / Game Hub
  | 'SELECT'        // 5-Game Visual Selection Gallery
  | 'CONFIG'        // Game-Specific Pre-Game Configuration
  | 'PLAY'          // Active Gameplay Canvas + Game-Specific HUD
  | 'RESULTS'       // Post-Game Results Dashboard
  | 'PROGRESS'      // Personal Progress, Stats & Achievements
  | 'SETTINGS';     // Settings, Theme, Audio & Data Management
```
> **Compatibility Note:** v1.0.0 uses `'ARENA'` as the active gameplay page ID (asserted in `tests/unit/webviewApp.test.ts`). In Phase 2I, either update `webviewApp.test.ts` to assert `'PLAY'` or treat `'ARENA'` as a reducer alias for `'PLAY'` during transition.

### 1.2 Navigation Flow
```
  [HOME / HUB] <---> [SELECT (5 Games)] ---> [CONFIG (Game + Content + Mode)]
       |   ^                                              |
       |   |                                              v
       |   +--------- [RESULTS] <-------------------- [PLAY (HUD + Canvas)]
       |
       +---> [PROGRESS & ACHIEVEMENTS]
       +---> [SETTINGS]
```
- **Quick Play Shortcut:** Clicking "Play Now" on Home or running `typingAim.quickPlay` launches directly into `PLAY` with the user's last-played game (default: `typing-arena`) and current content category.

---

## 2. Screen-by-Screen Specifications

### 2.1 Screen 1: Home / Game Hub (`HomePage.tsx`)
- **Top Bar:** Brand mark (`TYPING AIM 2.0`), Offline/VS Code Ready badge, Pilot Level & XP progress bar, Daily Streak pill, quick navigation buttons (`Games`, `Progress`, `Settings`), and primary `Quick Play` CTA.
- **Hero Featured Strip:** Highlights the last-played or recommended game with a quick-launch button and active Content Category pill (e.g., `Content: Programming Syntax`).
- **5-Game Quick Grid:** Compact interactive cards for all 5 games showing custom SVG/Canvas mini-illustration, personal best WPM/Score for that game, and 1-click `Configure` or `Play`.
- **Right Rail (`PlayerStats`):** Pilot Level, Total Words/Prompts, Best WPM, Recent 5 Sessions across all games.

### 2.2 Screen 2: Game Selection (`GameSelectionPage.tsx`)
- **Layout:** Responsive 2- or 3-column showcase grid of **5 bespoke Game Cards**.
- **Unique Visual Previews (Custom Artwork / Illustrations):**
  Each card MUST render a bespoke, crisp **inline SVG + CSS animated preview illustration** (offline, zero external image requests, CSP-safe) that immediately communicates the game's actual mechanics:
  1. **Typing Arena:** Rotating plasma turret at defense arc, glowing projectile trajectory, exploding target word nodes (`async`, `buffer`).
  2. **Typing Racer:** Perspective neon highway, twin-turbo cyber car with nitro flame trail, rival cars, and a glowing `NITRO GATE` sentence arch.
  3. **Deep Dive:** Submarine silhouette with sonar rings, rising bubbles, oxygen gauge icon, sea mine, and glowing treasure chest.
  4. **Space Survival:** Starfighter surrounded by faceted asteroids, orbital shield ring, enemy scout, and warp stars.
  5. **Cyber Runner:** Neon rooftop skyline, cyber-runner mid-jump over an orange barrier and sliding under a cyan laser gate.
- **Card Metadata:** Game Title, 1-line genre hook, key mechanics badges (e.g. `Projectiles · Power-Ups`), Personal Best Score & WPM, and `Select & Configure` CTA.

### 2.3 Screen 3: Game-Specific Pre-Game Configuration (`GameConfigPage.tsx`)
Opened after selecting a game (or clicking Configure):
- **Left Column — Game Preview & Rules:** Mini illustration, controls summary, and how typing drives this specific game.
- **Right Column — Configuration Controls:**
  1. **Shared Content Selector (All 5 Games):**
     9-tile visual selector grouped cleanly:
     - *English:* `General English Vocabulary`, `Professional English Vocabulary`, `Professional English Sentences`
     - *Workplace:* `Office Communication`, `Business Communication`, `Interview Sentences`
     - *Code:* `Programming Terminology`, `Programming Syntax`
     - *Blend:* `Mixed Practice`
     Includes a live 1-line sample prompt preview for the selected category!
  2. **Game Mode Selector:** Filtered to `GameMetadata.supportedModes` (e.g., *Quick Play*, *Endless*, *Time Attack*, *Wave Challenge*, *Never Stop*).
  3. **Game-Specific Options:**
     - *Typing Arena:* Duration (`60s/90s/120s/180s`) or Target Waves (`3/5/8`).
     - *Typing Racer:* Track selector (*Neon Circuit*, *Solar Expressway*, *Cyber Overpass*) + Race Length.
     - *Deep Dive:* Expedition Depth Target or Endless Abyss.
     - *Space Survival:* Sector Mode + Difficulty.
     - *Cyber Runner:* Starting Biome (*Neon Downtown*, *Orbital Skybridge*, *Core Mainframe*).
  4. **Difficulty Override:** Quick pill (`BEGINNER` .. `EXPERT`, `ADAPTIVE`).
- **Footer CTA:** `Launch Mission` (starts `PLAY`).

### 2.4 Screen 4: Gameplay HUDs (`GameCanvasHost.tsx` + Game-Specific HUDs)
Consistent outer frame (`arena-root` with `Esc: Pause/Unlock`, `Sound`, `Finish & Save` for endless modes), but **distinct game-specific HUDs**:

1. **Typing Arena HUD:**
   - Top bar: `SCORE`, `WPM`, `ACCURACY`, `COMBO + MULTIPLIER`, `TIME / SURVIVAL`.
   - Left rail: `SHIELD %`, `LIVES (3 pips)`, `WAVE`, `AMMO TIER (Pulse / Twin / Hyper)` + Active Power-Up timers.
   - Bottom bar: `TARGET LOCK` word progress.
2. **Typing Racer HUD:**
   - Top bar: `POSITION (e.g. 2/6)`, `SPEED (km/h)`, `WPM`, `ACCURACY`, `LAP / DISTANCE`.
   - Side/Overlay gauge: **Digital Tachometer + NITRO Bar (`0–100%`)** + Hull Integrity.
   - Bottom bar: Active road prompt + highlighted **Nitro Gate Sentence** bar when available.
3. **Deep Dive HUD:**
   - Top bar: `DEPTH (m)`, `SCORE`, `WPM`, `TREASURE`, `COMBO`.
   - Left rail: **OXYGEN (`O2 %` with low-oxygen pulse warning)**, `HULL %`, `SONAR RANGE`.
   - Bottom bar: Locked Sonar/Treasure prompt.
4. **Space Survival HUD:**
   - Top bar: `SECTOR WAVE`, `SCORE`, `WPM`, `ACCURACY`, `SURVIVAL TIME`.
   - Left rail: `DEFLECTOR SHIELD %`, `HULL PIPS`, `ACTIVE UPGRADES`.
   - Bottom bar: Primary Target Lock + **Ability Command Prompt** (`[EMP]`, `[SHIELD]`, `[WARP]`).
5. **Cyber Runner HUD:**
   - Top bar: `DISTANCE (m)`, `SPEED (x1.0..x3.0)`, `WPM`, `ACCURACY`, `SCORE`.
   - Left rail: `INTEGRITY (3 pips)`, `BIOME`, `ACTIVE POWER-UP`.
   - Bottom bar: Upcoming Action Prompt Queue (`[JUMP]`, `[SLIDE]`, `[DASH]`) with color-coded action badges.

### 2.5 Screen 5: Results Dashboard (`ResultsPage.tsx`)
- **Header:** Game Badge + Mode + Content Category practiced + Outcome (`MISSION COMPLETE` / `SHIELD DEPLETED` / `OXYGEN DEPLETED` / `RACE FINISHED`).
- **Hero Metrics:** `Score`, `Net WPM`, `Accuracy %`, `Max Combo`, plus game-specific highlight (e.g., *Top Speed / Rank* for Racer, *Max Depth / Treasures* for Deep Dive, *Distance* for Cyber Runner).
- **New Personal Best Badges:** Highlighted pills for any broken record (`NEW SCORE`, `NEW WPM`, `NEW ACCURACY`, `NEW COMBO`).
- **XP & Achievement Unlocks:** Animated XP bar delta, Level-Up banner if triggered, and newly unlocked Achievement cards.
- **Actions:** `Play Again`, `Change Content / Config`, `Return Home`.

### 2.6 Screen 6: Personal Progress & Achievements (`ProgressPage.tsx`)
- **Overview Tab:** Lifetime XP, Level, Current & Longest Daily Streak, Total Playtime, Total Words/Sentences Typed, Overall Average WPM & Accuracy.
- **Per-Game Breakdown:** 5 game tabs/cards showing games played, best score, best WPM, best accuracy, and recent sessions filtered by game.
- **Content Mastery Grid:** Shows words/sentences completed across each of the 9 `ContentCategory` tracks (e.g., *Interview Sentences: 42 completed*, *Programming Syntax: 128 completed*).
- **Achievements Gallery:** Offline personal milestones (e.g., *First Launch*, *Speed Demon 80+ WPM*, *Polyglot: Play all 9 Content Categories*, *Arcade Explorer: Play all 5 Games*, *Deep Diver 2000m*, *Nitro Master*).

### 2.7 Screen 7: Settings (`SettingsPage.tsx`)
- Preserves all v1.0.0 settings (`soundEnabled`, `musicEnabled`, `masterVolume`, `difficulty`, `visualEffects`, `screenShake`, `reducedMotion`, `theme`, `keyboardVisualization`, `wordPack` mapped to `defaultContentCategory`).
- Adds v2.0 settings: `defaultContentCategory`, `lastSelectedGame`, `showComboPopups`, `autoPauseOnBlur`.
- Preserves `Export JSON` and scoped resets (`RECORDS`, `HISTORY`, `PROGRESSION`, `ALL`).
