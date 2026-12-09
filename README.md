<div align="center">
  <img src="assets/icon.png" alt="Typing Aim Icon" width="128" height="128" />
  <h1>Typing Aim</h1>
  <p><strong>An offline-first, indie space-defense arcade typing game built inside Visual Studio Code.</strong></p>
  <p>Take a break from coding, defend your sector from incoming word &amp; code targets, and naturally sharpen your typing speed, accuracy, and reaction time — with zero editor interference.</p>
</div>

---

## Why Typing Aim?

Typing Aim is **not** a traditional plain-text typing test. It is a self-contained HTML5 Canvas arcade game inside VS Code designed for developers:

- **100% Offline & Private**: Zero network requests (`connect-src 'none'`), zero telemetry, no account required.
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

### Visuals, Themes & Synthesized Audio
- **HTML5 Canvas Space Arena**: 3-layer parallax starfield, cyber-grid, rotating defense turret, glowing laser beams, pooled particle explosions, floating score popups, and screen shake.
- **3 Arcade Themes**: `Neon Arcade`, `Cyber Violet`, and `Solar Flare`.
- **Web Audio Synthesizer**: Zero-dependency procedural SFX (laser, hit, mistake, destruction, combo, shield damage, game over, UI clicks) and optional ambient synth music.
- **Accessibility**: Reduced Motion toggle (respects OS `prefers-reduced-motion`), Visual Effects toggle, Screen Shake toggle, and optional on-screen Keyboard Guide.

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
code --install-extension typing-aim-1.0.0.vsix
```

---

## License

MIT License — see [LICENSE](LICENSE) for details.
