# Typing Aim 2.0 — Shared Content Engine Design

**Purpose:** Define the unified, offline-first content system that powers all five games with General English, Professional English, Office/Business Communication, Interview Prep, and Programming Terminology/Syntax — embedded directly into gameplay.

---

## 1. Design Principles

1. **No Separate Learning Dashboard:** Content is selected in pre-game configuration (or quick-switched in Settings) and appears naturally as targets, race segments, sonar pings, asteroid tags, and cyber obstacles.
2. **Single Source of Truth:** All 5 games request prompts from `ContentEngine`. No game hardcodes its own word lists.
3. **100% Offline:** All datasets are bundled JSON files under `assets/content/` (plus existing `assets/words/*.json` preserved).
4. **Prompt-Shape Adaptation:** Different games have different spatial constraints. A short obstacle in *Cyber Runner* cannot display an 80-character sentence, while *Typing Racer* thrives on full sentences for Nitro boosts. `ContentEngine` adapts delivery via `PromptQuery` constraints.

---

## 2. The Nine Content Categories

```ts
export type ContentCategory =
  | 'general-vocab'        // 1. General English vocabulary
  | 'pro-vocab'            // 2. Professional English vocabulary
  | 'pro-sentences'        // 3. Professional English sentences
  | 'office-comm'          // 4. Office communication
  | 'business-comm'        // 5. Business communication
  | 'interview-sentences'  // 6. Interview sentences
  | 'prog-terminology'     // 7. Programming terminology
  | 'prog-syntax'          // 8. Programming syntax
  | 'mixed';               // 9. Mixed practice
```

### 2.1 Category Specifications & Assets

| Category ID | Display Name | Asset Source(s) | Item Type | Typical Length | Example Prompts |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `general-vocab` | General English Vocabulary | `assets/words/common.json` | Single words | 3–10 chars | `horizon`, `clarity`, `momentum` |
| `pro-vocab` | Professional English Vocabulary | `assets/content/pro-vocab.json` | Single words / hyphenated | 5–14 chars | `stakeholder`, `deliverable`, `synergy`, `benchmark` |
| `pro-sentences` | Professional English Sentences | `assets/content/pro-sentences.json` | Complete sentences | 25–75 chars | `We aligned the quarterly roadmap with client priorities.` |
| `office-comm` | Office Communication | `assets/content/office-comm.json` | Short Slack/email phrases & sentences | 18–65 chars | `Could you review this PR before standup?`, `Looping in design for feedback.` |
| `business-comm` | Business Communication | `assets/content/business-comm.json` | Executive & client sentences | 25–80 chars | `Please find the revised proposal attached for your review.` |
| `interview-sentences` | Interview Sentences | `assets/content/interview-sentences.json` | Behavioral & technical answers | 25–80 chars | `I resolved the bottleneck by introducing request batching.` |
| `prog-terminology` | Programming Terminology | `assets/words/programming.json` + `assets/content/prog-terminology.json` | Single terms & identifiers | 4–16 chars | `polymorphism`, `idempotent`, `middleware`, `closure` |
| `prog-syntax` | Programming Syntax | `assets/words/{javascript,typescript,python,dart}.json` + `assets/content/prog-syntax.json` | Code snippets & expressions | 10–55 chars | `const res = await fetch(url);`, `type Result<T> = Ok<T> \| Err;` |
| `mixed` | Mixed Practice | Weighted blend of all 8 categories above | Words + Phrases + Sentences + Code | 3–75 chars | Dynamic rotation across categories |

---

## 3. Content Engine Architecture

### 3.1 Core Interfaces (`src/engine/content/types.ts`)

```ts
export type PromptKind = 'WORD' | 'PHRASE' | 'SENTENCE' | 'CODE';

export interface ContentItem {
  id: string;
  text: string;
  category: ContentCategory;
  kind: PromptKind;
  difficultyWeight: 1 | 2 | 3 | 4 | 5; // 1 = Beginner, 5 = Expert
  hasPunctuation: boolean;
  tags?: readonly string[];
}

export interface PromptQuery {
  category: ContentCategory;
  preferredKind?: PromptKind | 'ANY';
  minLength: number;
  maxLength: number;
  allowPunctuation: boolean;
  difficulty: DifficultyLevel;
  excludeStartingChars?: ReadonlySet<string>;
  recentIds?: ReadonlySet<string>; // Anti-repeat ring buffer
}
```

### 3.2 `ContentEngine` (`src/engine/content/ContentEngine.ts`)

Responsibilities:
1. **Indexing & Deduplication:** Loads all JSON banks once at startup, normalizes whitespace, computes `hasPunctuation` and `difficultyWeight` if not explicitly tagged, and caches indexed `ContentItem[]` per category.
2. **Smart Filtering & Fallbacks:**
   - Filters by `category`, `minLength`, `maxLength`, `allowPunctuation`, and `excludeStartingChars` (preventing ambiguous target lock-on in multi-target games like *Typing Arena* and *Space Survival*).
   - Uses a per-session `recentIds` ring buffer (last 30 items) to prevent immediate repeats.
   - **Graceful 3-step fallback:**
     1. Relax `recentIds` exclusion.
     2. Relax `excludeStartingChars` if all starting letters are occupied on screen.
     3. Relax `maxLength` / `allowPunctuation` (essential when the user selects a sentence category like `interview-sentences` in a fast-paced game).
3. **Sentence Chunking for Action Games:**
   - When a user selects a sentence category (`pro-sentences`, `office-comm`, `business-comm`, `interview-sentences`) in a single-target/short-window game like *Cyber Runner* or *Typing Arena* (Standard targets), `ContentEngine.pickPromptSegment()` can either:
     - Return a **meaningful clause/phrase** (split on `,` / `;` / natural 2–4 word chunks) for quick obstacles, OR
     - Return the **full sentence** for special high-reward events (e.g., *Typing Racer* Nitro Gate, *Deep Dive* Treasure Chest, *Space Survival* Shield Recharge, *Typing Arena* Boss/Bonus target).

### 3.3 How Each Game Integrates Content Naturally

| Game | Standard / Fast Gameplay Prompt | High-Value / Special Gameplay Prompt |
| :--- | :--- | :--- |
| **1. Typing Arena** | Incoming enemy ships carry `WORD` or `PHRASE` targets from the selected category. | Bonus/Supply ships & Bosses carry full `SENTENCE` or `CODE` lines for ammo upgrades & shield restore. |
| **2. Typing Racer** | Road acceleration segments use `WORD` / `PHRASE` prompts to build RPM and speed. | **Nitro Boost Gates** require completing a full `SENTENCE` / `CODE` snippet from the selected category to trigger Nitro Surge. |
| **3. Deep Dive** | Sonar navigation pings & sea-mine defusal use `WORD` / `PHRASE` prompts. | **Sunken Treasure Chests** & **Oxygen Pods** use `SENTENCE` / `CODE` prompts for big score + O2 refill. |
| **4. Space Survival** | Incoming asteroids & scout drones carry `WORD` / `PHRASE` tags. | **Shield Overcharge / EMP / Upgrade Beacons** use `SENTENCE` / `CODE` prompts. |
| **5. Cyber Runner** | Jump/Slide/Dash gates carry crisp `WORD` / short `PHRASE` triggers (matched to reaction window). | **Hyper-Rail Bonus Zones** chain 2–3 clauses of a `SENTENCE` or `CODE` block for combo multipliers. |

---

## 4. Backwards Compatibility with v1.0.0 `WordBank`

- `WordPack` (`'standard' | 'developer' | 'sentences' | 'mixed'`) remains valid in `src/shared/types.ts` and maps cleanly to `ContentCategory`:
  - `'standard'` -> `'general-vocab'`
  - `'developer'` -> `'prog-terminology'` (or `'prog-syntax'` when `allowPunctuation` is true)
  - `'sentences'` -> `'pro-sentences'`
  - `'mixed'` -> `'mixed'`
- Existing `WordBank` class (`src/engine/words/WordBank.ts`) is preserved and can delegate to `ContentEngine` or remain intact so all existing v1.0.0 unit tests (`tests/unit/typing.test.ts`, `tests/unit/simulation.test.ts`) continue to pass without modification.
