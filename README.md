# Typing Aim

**Typing Aim** is an offline-first indie arcade typing defense game built directly inside Visual Studio Code. Take a break from coding, defend your sector from incoming word targets, and naturally sharpen your typing speed, accuracy, and reaction time.

## Features

- **Typing Arena**: Futuristic space-defense arcade gameplay rendered on HTML5 Canvas.
- **Four Game Modes**:
  - **Quick Play**: 60s–180s balanced arcade sprint.
  - **Endless Survival**: Progressive waves until your shields deplete.
  - **Time Attack**: High-intensity 15s–120s speed blitz.
  - **Wave Challenge**: Clear a target number of waves to win.
- **Difficulty Progression**: Beginner, Easy, Normal, Hard, Expert, and Adaptive difficulty.
- **Offline Word Packs**: Standard English, Developer Terminology (JS, TS, Python, Dart, general programming), or Mixed.
- **Synthesized Web Audio SFX**: Zero-dependency procedural laser, hit, combo, shield, and ambient synth audio.
- **Local Persistence**: Settings, personal records, XP/levels, daily streaks, and recent session history stored locally in VS Code `globalState`.
- **Privacy First**: 100% offline. Never monitors editor typing, never reads workspace source files, and makes zero network requests.

## Commands & Keyboard Controls

### VS Code Commands
- `Typing Aim: Open Arena` (`typingAim.openArena`) — Open the Typing Aim dashboard & arena.
- `Typing Aim: Quick Play` (`typingAim.quickPlay`) — Launch directly into Quick Play.

### In-Game Controls
- **Printable Keys**: Lock onto an incoming target starting with the typed character, or fire at the currently locked target.
- **`Backspace`**: Step back one character on the locked target (unlocks at index 0).
- **`Escape`**: Unlock the currently locked target; press `Escape` when unlocked to pause the game.

## Configuration & Data

Open **Settings** inside Typing Aim to configure audio, difficulty, word packs, visual effects, reduced motion, themes (`Neon Arcade`, `Cyber Violet`, `Solar Flare`), keyboard guide, JSON progress export, and scoped data resets.
