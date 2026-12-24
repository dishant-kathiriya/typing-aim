<div align="center">
  <img src="assets/icon.png" alt="Typing Aim Icon" width="128" height="128" />
  <h1>Typing Aim</h1>
  <p><strong>An offline-first 5-game typing cockpit built inside Visual Studio Code.</strong></p>
  <p>Take a break from coding, play five typing games with real-world English &amp; code content, and sharpen your typing speed, accuracy, and reaction time — with zero editor interference.</p>
</div>

<p align="center">
  <img src="docs/screenshots/home-dark.png" alt="Typing Aim Home Screen (Dark Theme)" width="49%" />
  <img src="docs/screenshots/home-light.png" alt="Typing Aim Home Screen (Light Theme)" width="49%" />
</p>

---

## Why Typing Aim?

Typing Aim is **not** a traditional plain-text typing test. It is a self-contained HTML5 Canvas arcade game inside VS Code designed for developers:

- **100% Local & Private**: Zero external internet/CDN requests, zero telemetry, no account required. All 3D libraries and assets are bundled locally and loaded via `asWebviewUri` (`connect-src ${webview.cspSource} blob: data:`, `img-src ${webview.cspSource} data: blob:`, `script-src 'nonce-...' 'wasm-unsafe-eval'`, `worker-src ${webview.cspSource} blob:`).
- **Zero Editor Interference**: Never monitors your normal code typing, never reads workspace source files, and never hijacks editor shortcuts.
- **11,275+ Offline Words & Sentences**: Includes English vocabulary, general programming, JavaScript, TypeScript, Python, Dart/Flutter, and full coding/English sentences.

---

## Game Modes

| Mode | Description | Options |
| :--- | :--- | :--- |
| **Quick Play** | Balanced arcade defense sprint against the clock. | 60s, 90s, 120s, 180s |
| **Endless Survival** | Progressive waves that scale until your shields deplete. | Continuous until Game Over |
| **Time Attack** | High-intensity speed blitz for maximum WPM. | 15s, 30s, 60s, 120s |
| **Wave Challenge** | Survive a target number of escalating waves to clear the sector. | 3, 5, or 8 Waves |
| **Never Stop** | Continuous Zen Endless typing flow with zero game-over interruptions. | Finish &amp; Save anytime |

---

## Core Features

### Arcade Gameplay & Engine
- **Target Locking**: Type the first character of any incoming target to lock on (closest threat to the defense line is prioritized).
- **Zero-Downtime Flow**: Clearing all targets on screen immediately spawns the next target so fast typists never wait.
- **Special Targets**:
  - `STANDARD` (Cyan) — Classic word/phrase targets.
  - `FAST` (Orange) — High-speed targets with bonus points.
  - `BONUS` (Electric Purple) — Restores `+10` shield energy and awards extra points.
- **Combos & Multipliers**: Consecutive accurate words build combos and burst-WPM speed multipliers (`1.0x` up to `4.0x`), plus Perfect-Word bonuses.
- **6 Difficulty Presets**: `BEGINNER`, `EASY`, `NORMAL`, `HARD`, `EXPERT`, and `ADAPTIVE` (smoothly adjusts to your live WPM, accuracy, and misses).

### Word & Sentence Packs (`11,275` Unique Entries)
- **Mixed**: Combines English words, developer terminology, and sentences.
- **Standard English**: `6,996` common and advanced English words.
- **Developer Terms**: Programming, JavaScript, TypeScript, Python, and Dart/Flutter terminology (including syntax like `=>`, `Pick<T, K>`, `__init__`, `State<T>`).
- **Sentences & Phrases**: `770` full English and code phrases (e.g., `const sum = (a, b) => a + b`, `git commit -m 'fix edge case'`).

### 3D Typing Racer (`Three.js` WebGL)
- **Realistic Night City Highway**: Perspective 3D road with Poly Haven CC0 1K PBR wet asphalt textures, dark navy sky gradient, night city HDRI reflections (`modern_buildings_night_1k.hdr`), street lamps, light fog, and parallax skyscrapers with subtle lit windows.
- **Sports Cars & Nitro**: Player and 4 colored rival cars powered by `CarConcept.glb` with dual red tail lights, soft wet-road reflections, under-car contact shadows, flickering blue-white/orange nitro flames, edge-only speed lines, and subtle camera shake.
- **Selective Bloom & `Low graphics` Setting**: `UnrealBloomPass` highlights headlights, tail lights, and reflectors. Enabling **Low graphics** in Settings disables bloom, HDRI reflections, dynamic shadows, speed lines, and camera shake, adds a neutral hemisphere + rear fill light for clear visibility, reduces skyline/lamp density, and caps the WebGL canvas DPR at `1x` while keeping the 2D typing text overlay sharp.
- **Automatic 2D Fallback**: Gracefully falls back to the 2D Canvas renderer if WebGL is unavailable.

### Visuals, Themes & Synthesized Audio
- **5 Arcade Games**: `Typing Arena`, `Typing Racer` (3D), `Deep Dive`, `Space Survival`, and `Cyber Runner` on a shared `IGameController` / `GameSessionAdapter` architecture.
- **Themes**: `VS Code Adaptive`, `Studio Dark` (`Neon Arcade`), `Midnight Slate` (`Cyber Violet`), and `Warm Amber` (`Solar Flare`).
- **Web Audio Synthesizer**: Zero-dependency procedural SFX with `Tactile Soft`, `Arcade Synth`, and `Off` keystroke profiles plus optional ambient synth music.
- **Accessibility**: **Low graphics (Typing Racer 3D)** toggle, **Calm Cockpit Mode**, Reduced Motion toggle (respects OS `prefers-reduced-motion`), Visual Effects toggle, Screen Shake toggle, `Compact`/`Standard` HUD density, and optional on-screen Keyboard Guide.

### Third-Party Asset Credits
- **Sports Car Model (`assets/racer/CarConcept.glb`)**: [CarConcept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) from Khronos Group `glTF-Sample-Assets`, licensed under **CC BY 4.0** (© 2024 Darmstadt Graphics Group GmbH / Eric Chadwick; original base model by Unity Fan, CC0). Modified for this extension (compressed with Meshopt + WebP, logos hidden, rival cars recolored).
- **Textures & HDRI**: Poly Haven [`asphalt_02`](https://polyhaven.com/a/asphalt_02) and [`modern_buildings_night`](https://polyhaven.com/a/modern_buildings_night) (**CC0 1.0**).
- Full attribution and Khronos trademark notices are bundled in [`assets/racer/ATTRIBUTION.md`](assets/racer/ATTRIBUTION.md).

### Local Persistence & Progression
Stored strictly on your local machine using VS Code's `globalState`:
- **Player Profile**: Local Player ID, XP, Level progression, Daily Activity Streaks, Total Missions, and Total Playtime.
- **Personal Records**: Highest Score, Best Net WPM, Best Net CPM, Best Accuracy, Longest Combo, Longest Survival, Most Targets Destroyed, and Fastest Reaction Time.
- **Session History**: Last 25 completed runs with full stats.
- **Data Control**: One-click JSON Progress Export and two-step confirmed Scoped Resets (`Personal Records`, `Session History`, `XP & Streaks`, or `All Data`).

---

## Commands & Controls

### Launching Typing Aim
- **Command Palette** (`Ctrl+Shift+P` / `Cmd+Shift+P`):
  - `Typing Aim: Open Arena` (`typingAim.openArena`)
  - `Typing Aim: Quick Play` (`typingAim.quickPlay`)
- **Activity Bar**: Click the **Typing Aim** target icon in the left Activity Bar.
- **Status Bar**: Click `Typing Aim` in the bottom-right VS Code Status Bar.

### In-Game Keyboard Controls
| Key | Action |
| :--- | :--- |
| **Printable Keys** | Lock onto a matching target or fire the next character |
| `Backspace` | Step back one character on the locked target (unlocks at start) |
| `Escape` | Unlock the current target; press `Escape` when unlocked to pause |

---

## Development & Building from Source

```bash
# Install dependencies
npm install

# Typecheck Extension Host + Webview
npm run typecheck

# Production build (esbuild)
npm run build:prod

# Run unit tests (Vitest)
npm run test:unit

# Run unit tests with coverage
npm run test:coverage

# Package VSIX locally
npm run package:vsix
```

### Installing the Local VSIX
```bash
code --install-extension typing-aim-3.2.0.vsix
```

---

## License

MIT License — see [LICENSE](LICENSE) for details.
