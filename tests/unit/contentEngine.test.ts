import { describe, expect, it } from 'vitest';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import type { RawContentEntry } from '../../src/engine/content/types';
import type { RandomGenerator } from '../../src/engine/types';
import { WordBank } from '../../src/engine/words/WordBank';
import {
  ALL_CONTENT_CATEGORIES,
  wordPackToContentCategory,
  type ContentCategory,
} from '../../src/shared/types';

function createSeqRng(values: readonly number[]): RandomGenerator {
  let idx = 0;
  return {
    next() {
      const val = values[idx % values.length] ?? 0.5;
      idx++;
      return val;
    },
  };
}

function createSeededRng(seed: number): RandomGenerator {
  let state = seed >>> 0;
  return {
    next() {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 0x100000000;
    },
  };
}

describe('ContentEngine', () => {
  it('loads all nine offline content categories with valid, deduplicated items', () => {
    const engine = new ContentEngine();
    const counts = engine.getCategoryCounts();

    for (const category of ALL_CONTENT_CATEGORIES) {
      expect(counts[category]).toBeGreaterThanOrEqual(20);
      const pool = engine.getPool(category);
      const seenTexts = new Set<string>();
      for (const item of pool) {
        expect(item.text.length).toBeGreaterThan(0);
        expect(item.id.length).toBeGreaterThan(0);
        expect(item.difficultyWeight).toBeGreaterThanOrEqual(1);
        expect(item.difficultyWeight).toBeLessThanOrEqual(5);
        expect(seenTexts.has(item.text)).toBe(false);
        seenTexts.add(item.text);
      }
    }

    // Also verify standalone curated banks (without legacy assets/words) are populated
    const curatedOnly = new ContentEngine({ includeLegacyWords: false });
    for (const category of ALL_CONTENT_CATEGORIES) {
      expect(curatedOnly.getPool(category).length).toBeGreaterThanOrEqual(30);
    }
  });

  it('filters by category, difficulty, prompt length, punctuation, and kind', () => {
    const engine = new ContentEngine({ includeLegacyWords: false });

    const beginnerWords = engine.getCandidates({
      category: 'general-vocab',
      preferredKind: 'WORD',
      minLength: 3,
      maxLength: 5,
      allowPunctuation: false,
      difficulty: 'BEGINNER',
    });
    expect(beginnerWords.length).toBeGreaterThan(0);
    expect(
      beginnerWords.every(
        (item) =>
          item.kind === 'WORD' &&
          item.text.length >= 3 &&
          item.text.length <= 5 &&
          !item.hasPunctuation &&
          item.difficultyWeight <= 2
      )
    ).toBe(true);

    const expertCode = engine.getCandidates({
      category: 'prog-syntax',
      preferredKind: 'CODE',
      minLength: 10,
      maxLength: 60,
      allowPunctuation: true,
      difficulty: 'EXPERT',
    });
    expect(expertCode.length).toBeGreaterThan(0);
    expect(
      expertCode.every(
        (item) =>
          item.kind === 'CODE' &&
          item.text.length >= 10 &&
          item.text.length <= 60 &&
          item.difficultyWeight >= 3
      )
    ).toBe(true);
  });

  it('selects sentences and code snippets with punctuation when requested', () => {
    const engine = new ContentEngine({ includeLegacyWords: false });
    const rng = createSeededRng(42);

    const proSentence = engine.pickPrompt(
      {
        category: 'pro-sentences',
        preferredKind: 'SENTENCE',
        minLength: 20,
        maxLength: 90,
        allowPunctuation: true,
        difficulty: 'NORMAL',
      },
      rng
    );
    expect(proSentence.kind).toBe('SENTENCE');
    expect(proSentence.text.length).toBeGreaterThanOrEqual(20);
    expect(proSentence.text.length).toBeLessThanOrEqual(90);

    const interviewSentence = engine.pickPrompt(
      {
        category: 'interview-sentences',
        preferredKind: 'SENTENCE',
        minLength: 20,
        maxLength: 90,
        allowPunctuation: true,
        difficulty: 'HARD',
      },
      rng
    );
    expect(interviewSentence.kind).toBe('SENTENCE');
    expect(interviewSentence.category).toBe('interview-sentences');

    const codePrompt = engine.pickPrompt(
      {
        category: 'prog-syntax',
        preferredKind: 'CODE',
        minLength: 8,
        maxLength: 60,
        allowPunctuation: true,
        difficulty: 'NORMAL',
      },
      rng
    );
    expect(codePrompt.kind).toBe('CODE');
    expect(codePrompt.hasPunctuation).toBe(true);
  });

  it('chunks long sentences into short/medium segments for fast gameplay via pickPromptSegment', () => {
    const engine = new ContentEngine({ includeLegacyWords: false });
    const rng = createSeededRng(101);

    for (let i = 0; i < 15; i++) {
      const segment = engine.pickPromptSegment(
        {
          category: 'interview-sentences',
          minLength: 4,
          maxLength: 18,
          allowPunctuation: false,
          difficulty: 'NORMAL',
        },
        rng
      );
      expect(segment.text.length).toBeGreaterThanOrEqual(4);
      expect(segment.text.length).toBeLessThanOrEqual(18);
      expect(segment.hasPunctuation).toBe(false);
    }
  });

  it('prevents recent prompt repetition using recent-ID ring buffer and respects external recentIds', () => {
    const engine = new ContentEngine({
      recentHistorySize: 3,
      customBanks: {
        'general-vocab': [
          { id: 'w1', text: 'alpha', kind: 'WORD', difficultyWeight: 1 },
          { id: 'w2', text: 'bravo', kind: 'WORD', difficultyWeight: 1 },
          { id: 'w3', text: 'charlie', kind: 'WORD', difficultyWeight: 1 },
          { id: 'w4', text: 'delta', kind: 'WORD', difficultyWeight: 1 },
        ],
      },
    });

    const query = {
      category: 'general-vocab' as ContentCategory,
      minLength: 3,
      maxLength: 10,
      allowPunctuation: false,
      difficulty: 'BEGINNER' as const,
    };

    const alwaysFirstRng = createSeqRng([0]);
    const pickedIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      pickedIds.push(engine.pickPrompt(query, alwaysFirstRng).id);
    }

    // Because recentHistorySize is 3 and there are 4 items, all 4 distinct items must be picked
    expect(new Set(pickedIds)).toEqual(new Set(['w1', 'w2', 'w3', 'w4']));

    // After 4 picks, w1 was evicted from the size-3 ring buffer, so w1 can be picked again
    const fifth = engine.pickPrompt(query, alwaysFirstRng);
    expect(fifth.id).toBe('w1');

    engine.clearRecentHistory();
    expect(engine.getRecentIds().size).toBe(0);

    // External recentIds excludes w1 and w2
    const externalExcluded = engine.pickPrompt(
      { ...query, recentIds: new Set(['w1', 'w2']) },
      alwaysFirstRng
    );
    expect(externalExcluded.id).toBe('w3');
  });

  it('executes graceful fallbacks when starting chars, difficulty, or length constraints cannot be met', () => {
    const engine = new ContentEngine({
      customBanks: {
        'pro-vocab': [
          { id: 'p1', text: 'alignment', kind: 'WORD', difficultyWeight: 4 },
          { id: 'p2', text: 'roadmap', kind: 'WORD', difficultyWeight: 2 },
        ],
      },
    });

    // Exclude all starting letters ('a', 'r') -> falls back by relaxing excludeStartingChars
    const starterFallback = engine.pickPrompt(
      {
        category: 'pro-vocab',
        minLength: 5,
        maxLength: 12,
        allowPunctuation: false,
        difficulty: 'NORMAL',
        excludeStartingChars: new Set(['a', 'r']),
      },
      createSeqRng([0])
    );
    expect(['alignment', 'roadmap']).toContain(starterFallback.text);

    // Request impossible length (99..100) -> falls back to closest length in category
    const lengthFallback = engine.pickPrompt(
      {
        category: 'pro-vocab',
        minLength: 99,
        maxLength: 100,
        allowPunctuation: false,
        difficulty: 'BEGINNER',
      },
      createSeqRng([0])
    );
    expect(lengthFallback.text).toBe('alignment'); // length 9 is closest to 99
  });

  it('handles empty and missing content banks safely without throwing', () => {
    const emptyEngine = new ContentEngine({
      customBanks: {
        'general-vocab': [],
      },
    });

    for (const category of ALL_CONTENT_CATEGORIES) {
      expect(emptyEngine.getPool(category)).toEqual([]);
      const fallback = emptyEngine.pickPrompt(
        {
          category,
          minLength: 3,
          maxLength: 10,
          allowPunctuation: false,
          difficulty: 'NORMAL',
        },
        createSeqRng([0.5])
      );
      expect(fallback.text.length).toBeGreaterThan(0);
      expect(fallback.tags).toContain('fallback');
    }

    // Cross-category fallback when requested category is empty but another category has items
    const partialEngine = new ContentEngine({
      customBanks: {
        'office-comm': [{ id: 'oc-1', text: 'standup', kind: 'WORD', difficultyWeight: 1 }],
      },
    });
    const crossFallback = partialEngine.pickPrompt(
      {
        category: 'business-comm',
        minLength: 3,
        maxLength: 15,
        allowPunctuation: false,
        difficulty: 'NORMAL',
      },
      createSeqRng([0])
    );
    expect(crossFallback.text).toBe('standup');
  });

  it('sanitizes and skips invalid content entries gracefully', () => {
    const malformedEntries = [
      null,
      undefined,
      { text: '' },
      { text: '   \t\n  ' },
      { text: 12345 },
      { id: 'dup', text: '  alpha   beta  ', difficultyWeight: 99, kind: 'INVALID', tags: [' ok ', '', 42] },
      { id: 'dup', text: 'alpha beta', difficultyWeight: 2 }, // duplicate normalized text -> skipped
      { id: 'dup', text: 'gamma', difficultyWeight: 3 }, // duplicate ID -> auto-reassigned unique ID
    ] as unknown as RawContentEntry[];

    const engine = new ContentEngine({
      customBanks: {
        'general-vocab': malformedEntries,
      },
    });

    const pool = engine.getPool('general-vocab');
    expect(pool).toHaveLength(2);

    const first = pool[0]!;
    expect(first.id).toBe('dup');
    expect(first.text).toBe('alpha beta');
    expect(first.kind).toBe('PHRASE');
    expect(first.difficultyWeight).toBeGreaterThanOrEqual(1);
    expect(first.difficultyWeight).toBeLessThanOrEqual(5);
    expect(first.tags).toEqual(['ok']);

    const second = pool[1]!;
    expect(second.id).not.toBe('dup');
    expect(second.text).toBe('gamma');
    expect(second.difficultyWeight).toBe(3);
  });

  it('preserves legacy WordPack compatibility and WordBank behavior', () => {
    expect(wordPackToContentCategory('standard')).toBe('general-vocab');
    expect(wordPackToContentCategory('developer')).toBe('prog-terminology');
    expect(wordPackToContentCategory('sentences')).toBe('pro-sentences');
    expect(wordPackToContentCategory('mixed')).toBe('mixed');

    expect(ContentEngine.resolveWordPackCategory('developer', false)).toBe('prog-terminology');
    expect(ContentEngine.resolveWordPackCategory('developer', true)).toBe('prog-syntax');

    const engine = new ContentEngine({ includeLegacyWords: false });
    const rng = createSeededRng(7);

    const standardPrompt = engine.pickPromptForWordPack(
      'standard',
      { minLength: 3, maxLength: 10, allowPunctuation: false },
      rng
    );
    expect(standardPrompt.category).toBe('general-vocab');

    const devSyntaxPrompt = engine.pickPromptForWordPack(
      'developer',
      { minLength: 6, maxLength: 50, allowPunctuation: true },
      rng
    );
    expect(devSyntaxPrompt.category).toBe('prog-syntax');

    // Legacy WordBank remains intact
    const bank = new WordBank();
    expect(bank.getPool('standard').length).toBeGreaterThan(20);
  });

  it('produces deterministic selections when given a deterministic RNG', () => {
    const engineA = new ContentEngine({ includeLegacyWords: false });
    const engineB = new ContentEngine({ includeLegacyWords: false });
    const rngA = createSeededRng(123456);
    const rngB = createSeededRng(123456);

    const query = {
      category: 'mixed' as ContentCategory,
      minLength: 4,
      maxLength: 50,
      allowPunctuation: true,
      difficulty: 'NORMAL' as const,
    };

    const seqA = Array.from({ length: 10 }, () => engineA.pickPrompt(query, rngA).id);
    const seqB = Array.from({ length: 10 }, () => engineB.pickPrompt(query, rngB).id);
    expect(seqA).toEqual(seqB);
  });

  it('splits hyphenated/slashed/code tokens cleanly without gluing words when allowPunctuation is false', () => {
    const engine = new ContentEngine({
      customBanks: {
        'interview-sentences': [
          {
            id: 'int-1',
            text: 'We owned end-to-end delivery and CI/CD pipelines.',
            kind: 'SENTENCE',
            difficultyWeight: 2,
          },
        ],
      },
    });

    const rng = createSeededRng(17);
    for (let i = 0; i < 12; i++) {
      const seg = engine.pickPromptSegment(
        {
          category: 'interview-sentences',
          minLength: 3,
          maxLength: 14,
          allowPunctuation: false,
          difficulty: 'EASY',
        },
        rng
      );
      expect(seg.text).not.toContain('endtoend');
      expect(seg.text).not.toContain('CICD');
      expect(seg.hasPunctuation).toBe(false);
    }
  });

  it('respects difficulty during pickPromptSegment chunking and anti-repetition in closest-length fallback', () => {
    const engine = new ContentEngine({
      customBanks: {
        'pro-sentences': [
          {
            id: 'easy-sent',
            text: 'Ship small updates daily to reduce risk.',
            kind: 'SENTENCE',
            difficultyWeight: 1,
          },
          {
            id: 'hard-sent',
            text: 'Orchestrate distributed consensus across regions.',
            kind: 'SENTENCE',
            difficultyWeight: 5,
          },
        ],
        'pro-vocab': [
          { id: 'tie-1', text: 'roadmap', kind: 'WORD', difficultyWeight: 2 },
          { id: 'tie-2', text: 'backlog', kind: 'WORD', difficultyWeight: 2 },
        ],
      },
    });

    const seg = engine.pickPromptSegment(
      {
        category: 'pro-sentences',
        minLength: 4,
        maxLength: 14,
        allowPunctuation: false,
        difficulty: 'BEGINNER',
      },
      createSeqRng([0])
    );
    expect(seg.id).toBe('easy-sent');

    // Both 'roadmap' and 'backlog' have length 7 (closest to 99); anti-repetition should rotate them
    const first = engine.pickPrompt(
      {
        category: 'pro-vocab',
        minLength: 99,
        maxLength: 100,
        allowPunctuation: false,
        difficulty: 'NORMAL',
      },
      createSeqRng([0])
    );
    const second = engine.pickPrompt(
      {
        category: 'pro-vocab',
        minLength: 99,
        maxLength: 100,
        allowPunctuation: false,
        difficulty: 'NORMAL',
      },
      createSeqRng([0])
    );
    expect(new Set([first.id, second.id])).toEqual(new Set(['tie-1', 'tie-2']));
  });

  it('sanitizes non-finite minLength/maxLength bounds in getCandidates', () => {
    const engine = new ContentEngine({
      customBanks: {
        'general-vocab': [
          { id: 'short', text: 'hi', kind: 'WORD', difficultyWeight: 1 },
          { id: 'long', text: 'architecture', kind: 'WORD', difficultyWeight: 2 },
        ],
      },
    });

    const matches = engine.getCandidates({
      category: 'general-vocab',
      minLength: Number.NaN,
      maxLength: 5,
      allowPunctuation: false,
      difficulty: 'NORMAL',
    });
    expect(matches.map((m) => m.id)).toEqual(['short']);
  });

  it('preserves natural phrase boundaries in sentence segmentation and avoids dangling fragments', () => {
    const engine = new ContentEngine({
      customBanks: {
        'pro-sentences': [
          {
            id: 'nat-1',
            text: 'We aligned the quarterly roadmap with client priorities.',
            kind: 'SENTENCE',
            difficultyWeight: 2,
          },
        ],
      },
    });

    const rng = createSeededRng(2026);
    for (let i = 0; i < 20; i++) {
      const seg = engine.pickPromptSegment(
        {
          category: 'pro-sentences',
          minLength: 8,
          maxLength: 22,
          allowPunctuation: false,
          difficulty: 'NORMAL',
        },
        rng
      );
      expect(seg.text).not.toMatch(/\b(the|a|an|with|to|of|for|and)$/i);
      expect(seg.text).not.toMatch(/^(and|or|but|of|to)\b/i);
    }
  });

  it('preserves exact programming syntax punctuation and characters in pickPromptSegment', () => {
    const engine = new ContentEngine({
      customBanks: {
        'prog-syntax': [
          {
            id: 'syn-1',
            text: 'fn(a, b) => a + b',
            kind: 'CODE',
            difficultyWeight: 2,
          },
          {
            id: 'syn-2',
            text: 'let x = 0;',
            kind: 'CODE',
            difficultyWeight: 1,
          },
        ],
      },
    });

    const rng = createSeededRng(77);
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const seg = engine.pickPromptSegment(
        {
          category: 'prog-syntax',
          minLength: 6,
          maxLength: 25,
          allowPunctuation: true,
          difficulty: 'NORMAL',
        },
        rng
      );
      expect(seg.kind).toBe('CODE');
      expect(['fn(a, b) => a + b', 'let x = 0;']).toContain(seg.text);
      seen.add(seg.text);
    }
    expect(seen).toEqual(new Set(['fn(a, b) => a + b', 'let x = 0;']));
  });

  it('never falls back from prog-syntax to ordinary English vocabulary', () => {
    // Case 1: prog-syntax empty, prog-terminology and general-vocab populated -> must pick prog-terminology
    const withProgTerm = new ContentEngine({
      customBanks: {
        'general-vocab': [
          { id: 'gv-1', text: 'apple', kind: 'WORD', difficultyWeight: 1 },
          { id: 'gv-2', text: 'table', kind: 'WORD', difficultyWeight: 1 },
        ],
        'prog-terminology': [
          { id: 'pt-1', text: 'closure', kind: 'WORD', difficultyWeight: 2 },
        ],
      },
    });

    const pickedTerm = withProgTerm.pickPrompt(
      {
        category: 'prog-syntax',
        minLength: 3,
        maxLength: 20,
        allowPunctuation: true,
        difficulty: 'NORMAL',
      },
      createSeqRng([0])
    );
    expect(pickedTerm.category).toBe('prog-terminology');
    expect(pickedTerm.text).toBe('closure');

    // Case 2: only general-vocab populated -> prog-syntax must use programming built-in fallback, not general-vocab
    const onlyEnglish = new ContentEngine({
      customBanks: {
        'general-vocab': [
          { id: 'gv-1', text: 'apple', kind: 'WORD', difficultyWeight: 1 },
          { id: 'gv-2', text: 'window', kind: 'WORD', difficultyWeight: 1 },
        ],
      },
    });

    const pickedSyntaxFallback = onlyEnglish.pickPrompt(
      {
        category: 'prog-syntax',
        minLength: 3,
        maxLength: 20,
        allowPunctuation: true,
        difficulty: 'NORMAL',
      },
      createSeqRng([0])
    );
    expect(pickedSyntaxFallback.category).toBe('prog-syntax');
    expect(pickedSyntaxFallback.tags).toContain('fallback');
    expect(['apple', 'window']).not.toContain(pickedSyntaxFallback.text);
  });

  it('balances mixed-category selection across source categories instead of biasing toward the largest bank', () => {
    const largeGeneralBank: RawContentEntry[] = Array.from({ length: 200 }, (_, i) => ({
      id: `gv-${i}`,
      text: `word${String(i).padStart(3, '0')}`,
      kind: 'WORD',
      difficultyWeight: 1,
    }));

    const engine = new ContentEngine({
      recentHistorySize: 1,
      customBanks: {
        'general-vocab': largeGeneralBank,
        'pro-vocab': [{ id: 'pv-1', text: 'roadmap', kind: 'WORD', difficultyWeight: 1 }],
        'prog-terminology': [{ id: 'pt-1', text: 'closure', kind: 'WORD', difficultyWeight: 1 }],
        mixed: [
          ...largeGeneralBank.map((e) => ({ ...e, category: 'general-vocab' as const })),
          { id: 'pv-1', text: 'roadmap', category: 'pro-vocab' as const, kind: 'WORD', difficultyWeight: 1 },
          { id: 'pt-1', text: 'closure', category: 'prog-terminology' as const, kind: 'WORD', difficultyWeight: 1 },
        ],
      },
    });

    const rng = createSeededRng(999);
    const counts: Record<string, number> = {
      'general-vocab': 0,
      'pro-vocab': 0,
      'prog-terminology': 0,
    };

    const trials = 300;
    for (let i = 0; i < trials; i++) {
      const picked = engine.pickPrompt(
        {
          category: 'mixed',
          minLength: 3,
          maxLength: 20,
          allowPunctuation: false,
          difficulty: 'NORMAL',
        },
        rng
      );
      counts[picked.category] = (counts[picked.category] ?? 0) + 1;
    }

    // With 3 balanced buckets (~100 each out of 300), each should be well above 50 (unbalanced would give ~1-2 each for pro-vocab & prog-terminology)
    expect(counts['pro-vocab']).toBeGreaterThan(60);
    expect(counts['prog-terminology']).toBeGreaterThan(60);
    expect(counts['general-vocab']).toBeGreaterThan(60);
  });
});
