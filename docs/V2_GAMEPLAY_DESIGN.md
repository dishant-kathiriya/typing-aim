# Typing Aim 2.0 — Five-Game Gameplay Design Specification

**Core Principle:** Typing is the primary gameplay control across all 5 games. Every game reuses `TypingEngine`, `ScoreManager`, `DifficultyManager`, and `ContentEngine` while delivering a distinct arcade genre, physics model, and HUD.

---

## 1. Shared Gameplay Mechanics

### 1.1 Typing Engine Integration
- **Lock-on / Active Prompt:** Multi-target games (*Typing Arena*, *Space Survival*, *Deep Dive*) use `TypingEngine.processKey(key, targets, nowMs)` for automatic first-character target lock-on (`Escape` unlocks; `Backspace` corrects if enabled). Single-stream games (*Typing Racer*, *Cyber Runner*) supply a 1-to-3 element active prompt array (e.g., current lane/action prompt + optional nitro/branch prompt) so the exact same `TypingEngine` handles key validation, WPM, CPM, Accuracy, and Reaction Time without duplication.
- **Combo & Multiplier:** Every completed prompt increments `ComboManager`; `MultiplierManager` scales `1.0x -> 4.0x` based on burst WPM (`30..110 WPM`) and combo streak.
- **Difficulty Tiers:** `BEGINNER`, `EASY`, `NORMAL`, `HARD`, `EXPERT`, `ADAPTIVE` scale spawn cadence, movement speed, prompt length, and hazard density.

### 1.2 Shared Power-Up System (`src/engine/combat/PowerUpManager.ts`)
Power-ups drop or trigger from special targets/gates and last `6–10 seconds` (configurable):
- `OVERDRIVE_2X`: Doubles score multiplier for 8s.
- `SHIELD_REPAIR` / `HULL_PATCH` / `OXYGEN_TANK`: Restores +20% primary survival resource.
- `TIME_DILATION`: Slows incoming hazards by 45% for 6s.
- `EMP_SHOCKWAVE`: Instant radial clear of weakest/nearest hazard.

---

## 2. Game 1: Typing Arena (Upgraded Cannon Defense)

- **Genre:** Vertical Arcade Sector Defense (v1.0.0 Flagship, Upgraded)
- **Supported Modes:** `QUICK_PLAY` (60–180s), `ENDLESS`, `TIME_ATTACK` (15–120s), `WAVE_CHALLENGE` (3/5/8 waves), `NEVER_STOP`.
- **v1.0.0 Preservation:** All existing modes, wave scaling, `DEFENSE_LINE_Y = 615`, shield/lives, and target kinds (`STANDARD`, `FAST`, `BONUS`) remain 100% intact.
- **v2.0 Upgrades:**
  1. **Physical Cannon Projectiles (`ProjectileManager`):**
     - Replaces instant laser-only hits with physical plasma/kinetic shells fired from the rotating turret at `(500, 601)` toward the locked target's predicted position.
     - Each `KEY_HIT` fires a rapid light tracer bolt; completing a word fires a heavy **Cannon Payload** projectile with glowing trail, muzzle flash, and impact shockwave.
     - Visual laser lock-on beam remains as a subtle targeting reticle line.
  2. **Explosions & Shockwaves:**
     - Target destruction spawns expanding radial shockwave rings, multi-layered particle bursts, and debris sparks.
  3. **Ammunition Upgrades (Combo-Driven Tiers):**
     - **Tier 1 (0–9 Combo):** *Pulse Cannon* (single cyan bolt).
     - **Tier 2 (10–24 Combo):** *Twin Plasma* (dual parallel bolts + wider impact ring).
     - **Tier 3 (25+ Combo or Power-Up):** *Hyper Railgun* (violet/gold heavy shell + splash damage to nearby target's first char or bonus score).
  4. **Power-Up Capsules:**
     - Periodic `POWERUP` targets (glowing hexagonal pods) grant `RAPID_CANNON`, `SHIELD_REPAIR`, `TIME_DILATION`, or `EMP_SHOCKWAVE` upon word completion.

---

## 3. Game 2: Typing Racer (Futuristic Nitro Street/Circuit Racing)

- **Genre:** High-Speed Top-Down / Pseudo-3D Perspective Arcade Racer
- **Supported Modes:** `QUICK_PLAY` (Circuit Sprint / 90s), `TIME_ATTACK` (Lap/Sector Blitz), `ENDLESS` (Infinite Highway).
- **Core Mechanics:**
  - **Typing = Acceleration:** Every correct keystroke injects throttle (`+RPM`), raising car speed (`0 -> 340 km/h`). Pausing typing causes natural aerodynamic drag/deceleration.
  - **Accuracy & Speed Influence Performance:** High burst WPM increases top speed cap; mistakes trigger a brief *engine misfire* (`-15%` speed dip + spark flash) and reset combo.
  - **Sentence Nitro Activation:** Completing a full **Nitro Gate Sentence** (drawn from `ContentEngine` sentence/code pools or multi-word phrase) fills/triggers **NITRO SURGE** (`+40%` speed, blue/orange afterburner flames, temporary invulnerability to minor road debris).
  - **Tracks & Environments:** 3 selectable futuristic tracks (*Neon Circuit*, *Solar Expressway*, *Cyber Overpass*) with dynamic road curvature, speed lines, and checkpoint arches.
  - **Obstacles & Opponents:**
    - *AI Rival Racers:* 3–5 rival racers with adaptive pace; overtaking them awards overtake bonus points and updates live race rank (`1st / 6`).
    - *Road Obstacles:* Energy barriers, oil slicks, and traffic drones appear ahead with short avoidance words (`SWERVE`, `BOOST`, `CLEAR`, or category words). Completing the word before impact dodges cleanly; hitting an obstacle drains Shield/Hull and slows the car.
  - **Racing Power-Ups:** *Nitro Cell*, *Turbocharger* (auto-accel 6s), *Holo-Shield*.
- **Win / End Conditions:** Complete target laps/distance (in Sprint) or survive timer/hull integrity (in Endless).

---

## 4. Game 3: Deep Dive (Underwater Submarine Adventure)

- **Genre:** Side-Scrolling / Depth-Descent Submarine Exploration
- **Supported Modes:** `QUICK_PLAY` (Depth Expedition), `ENDLESS` (Abyssal Descent), `WAVE_CHALLENGE` (Trench Stages).
- **Core Mechanics:**
  - **Typing = Submarine Control & Sonar:**
    - Active words/phrases appear on **Sonar Pings** (navigation waypoints), **Sea Mines / Hydro-Obstacles**, **Oxygen Pods**, and **Sunken Treasure Chests**.
    - Typing a target steers the submarine smoothly toward/past it, fires a **Sonar Pulse** or **Torpedo**, and advances depth (`0m -> 5,000m+`).
  - **Oxygen System:**
    - Oxygen continuously depletes (`~2.5%/sec`, scaling slightly with depth).
    - Typing **Oxygen Pods** (`O2`) restores `+20%` oxygen. Running out of oxygen ends the dive (`OXYGEN_DEPLETED`).
  - **Obstacles & Hazards:**
    - *Tethered Sea Mines & Thermal Vents:* Must be typed/defused before collision, or they damage Submarine Hull (`-20%`).
    - *Deep-Sea Creatures (e.g., Abyssal Angler / Leviathan):* Fast-moving targets with longer words/phrases.
  - **Treasure & Scoring:**
    - *Sunken Treasure Chests:* Carry longer professional/coding phrases or sentences; unlocking them yields high bonus points and combo boosts.
  - **Underwater Environments:** Depth-reactive color grading (*Sunlit Reef 0–500m* -> *Twilight Trench 500–1500m* -> *Bioluminescent Abyss 1500m+*), rising bubble particles, and volumetric light shafts.

---

## 5. Game 4: Space Survival (360° / Sector Space Arcade)

- **Genre:** Deep-Space Survival & Tactical Navigation
- **Supported Modes:** `ENDLESS` (Survival), `WAVE_CHALLENGE` (Sector Clear), `QUICK_PLAY` (90s Skirmish), `NEVER_STOP`.
- **Core Mechanics:**
  - **Typing = Navigation, Weapons & Survival Abilities:**
    - Player starship sits in a dynamic starfield (center or lower-center tactical orbit).
    - **Asteroids** (slow, medium/heavy words; large asteroids split into 2 mini-asteroids on Expert) and **Enemy Fighters** (fast, erratic trajectories, firing plasma bolts) converge on the ship.
    - Typing a threat's word fires **Thruster-Assisted Plasma** to destroy it.
  - **Ship Abilities (Triggered via Dedicated Ability Prompts):**
    - A secondary **Ability Slot** on the HUD/canvas displays a short command word/phrase (e.g., `SHIELD UP`, `EMP BLAST`, `WARP DODGE`, or a category sentence). Typing it activates:
      - *Deflector Shield Recharge* (+25% Shield)
      - *EMP Nova* (clears all projectiles & damages nearby enemies)
      - *Afterburner Dodge* (brief invulnerability + reposition)
  - **Upgrades:**
    - Collecting debris/cores from destroyed waves unlocks weapon upgrades (*Dual Blasters*, *Spread Cannon*, *Auto-Turret Drone*).
  - **End Condition:** Hull/Shield reaches 0, or target waves/timer completed.

---

## 6. Game 5: Cyber Runner (Endless Neon Rooftop Runner)

- **Genre:** High-Tempo Side-Scrolling Endless Runner
- **Supported Modes:** `ENDLESS` (Distance Run), `QUICK_PLAY` (90s Sprint), `TIME_ATTACK`.
- **Core Mechanics:**
  - **Typing = Parkour Actions (Jump, Slide, Dash, Grapple):**
    - The cyber-runner sprints automatically across neon rooftops/skyways.
    - Incoming obstacles are color-coded and tagged with prompts from `ContentEngine`:
      - **High Laser Gate / Drone (Cyan):** Type prompt -> **SLIDE** underneath.
      - **Gap / Barrier Wall (Orange):** Type prompt -> **JUMP** over.
      - **Armored Firewall / Mech (Purple):** Type prompt -> **CYBER-DASH** through.
      - **Sky-Rail / Grapple (Lime):** Multi-word/sentence prompt -> **HYPER-RAIL GRIND** for massive speed & combo multiplier.
  - **Progressive Environments:**
    - Speed increases with distance (`m`) and combo. Environments transition smoothly across *Neon Downtown*, *Orbital Skybridge*, and *Core Mainframe*.
  - **Mistake & Collision Rules:**
    - Mistyping a character causes a brief stumble spark; failing to complete the obstacle prompt before the runner reaches the trigger zone causes a collision (`-1` Integrity Pip / Shield damage) and resets combo, while the runner recovers and keeps moving (unless Integrity reaches 0).
  - **Runner Power-Ups:** *Mag-Boots* (auto-clear 1 obstacle), *Phase Cloak* (invulnerability 5s), *Overclock* (2x score).
