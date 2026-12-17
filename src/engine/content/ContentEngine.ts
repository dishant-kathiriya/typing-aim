import generalVocabBank from '../../../assets/content/general-vocab.json';
import proVocabBank from '../../../assets/content/pro-vocab.json';
import proSentencesBank from '../../../assets/content/pro-sentences.json';
import officeCommBank from '../../../assets/content/office-comm.json';
import businessCommBank from '../../../assets/content/business-comm.json';
import interviewSentencesBank from '../../../assets/content/interview-sentences.json';
import progTerminologyBank from '../../../assets/content/prog-terminology.json';
import progSyntaxBank from '../../../assets/content/prog-syntax.json';
import mixedBank from '../../../assets/content/mixed.json';

import commonWords from '../../../assets/words/common.json';
import dartWords from '../../../assets/words/dart.json';
import javascriptWords from '../../../assets/words/javascript.json';
import programmingWords from '../../../assets/words/programming.json';
import pythonWords from '../../../assets/words/python.json';
import typescriptWords from '../../../assets/words/typescript.json';

import { ALL_CONTENT_CATEGORIES, type ContentCategory, type WordPack } from '../../shared/types';
import type { DifficultyLevel, RandomGenerator } from '../types';
import type {
  ContentBankFile,
  ContentEngineOptions,
  ContentItem,
  DifficultyWeight,
  PromptKind,
  PromptQuery,
  RawContentEntry,
} from './types';

const PUNCTUATION_RE = /[^a-zA-Z0-9\s]/;
const CODE_HINT_RE = /[{}()[\];=<>|`_]|=>|\.\.|::|\+=|-=/;
const VALID_KINDS = new Set<PromptKind>(['WORD', 'PHRASE', 'SENTENCE', 'CODE']);
const VALID_CATEGORIES = new Set<ContentCategory>(ALL_CONTENT_CATEGORIES);

const DANGLING_END_WORDS = new Set<string>([
  'a',
  'an',
  'the',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'for',
  'with',
  'from',
  'into',
  'onto',
  'and',
  'or',
  'but',
  'as',
  'is',
  'are',
  'was',
  'were',
  'be',
  'our',
  'your',
  'their',
  'its',
  'my',
  'this',
  'that',
]);

const DANGLING_START_WORDS = new Set<string>([
  'and',
  'or',
  'but',
  'of',
  'to',
  'as',
  'by',
]);

const CATEGORY_FALLBACK_ORDER: Record<ContentCategory, readonly ContentCategory[]> = {
  'general-vocab': ['pro-vocab', 'office-comm', 'business-comm'],
  'pro-vocab': ['general-vocab', 'office-comm', 'business-comm', 'pro-sentences', 'interview-sentences'],
  'pro-sentences': ['office-comm', 'business-comm', 'interview-sentences', 'pro-vocab', 'general-vocab'],
  'office-comm': ['business-comm', 'pro-sentences', 'interview-sentences', 'pro-vocab', 'general-vocab'],
  'business-comm': ['office-comm', 'pro-sentences', 'interview-sentences', 'pro-vocab', 'general-vocab'],
  'interview-sentences': ['pro-sentences', 'business-comm', 'office-comm', 'pro-vocab', 'general-vocab'],
  'prog-terminology': ['prog-syntax'],
  'prog-syntax': ['prog-terminology'],
  mixed: [
    'general-vocab',
    'pro-vocab',
    'pro-sentences',
    'office-comm',
    'business-comm',
    'interview-sentences',
    'prog-terminology',
    'prog-syntax',
  ],
};

const PROGRAMMING_SYNTAX_FALLBACK_ITEMS: readonly ContentItem[] = [
  {
    id: 'fallback-syntax-let',
    text: 'let x = 0;',
    category: 'prog-syntax',
    kind: 'CODE',
    difficultyWeight: 1,
    hasPunctuation: true,
    tags: ['fallback'],
  },
  {
    id: 'fallback-syntax-ret',
    text: 'return null;',
    category: 'prog-syntax',
    kind: 'CODE',
    difficultyWeight: 1,
    hasPunctuation: true,
    tags: ['fallback'],
  },
];

const PROGRAMMING_TERM_FALLBACK_ITEMS: readonly ContentItem[] = [
  {
    id: 'fallback-prog-async',
    text: 'async',
    category: 'prog-terminology',
    kind: 'WORD',
    difficultyWeight: 1,
    hasPunctuation: false,
    tags: ['fallback'],
  },
  {
    id: 'fallback-prog-const',
    text: 'const',
    category: 'prog-terminology',
    kind: 'WORD',
    difficultyWeight: 1,
    hasPunctuation: false,
    tags: ['fallback'],
  },
  {
    id: 'fallback-prog-schema',
    text: 'schema',
    category: 'prog-terminology',
    kind: 'WORD',
    difficultyWeight: 1,
    hasPunctuation: false,
    tags: ['fallback'],
  },
];

const DEFAULT_RECENT_HISTORY_SIZE = 30;

const DIFFICULTY_WEIGHTS: Record<DifficultyLevel, ReadonlySet<DifficultyWeight>> = {
  BEGINNER: new Set<DifficultyWeight>([1, 2]),
  EASY: new Set<DifficultyWeight>([1, 2, 3]),
  NORMAL: new Set<DifficultyWeight>([1, 2, 3, 4]),
  HARD: new Set<DifficultyWeight>([2, 3, 4, 5]),
  EXPERT: new Set<DifficultyWeight>([3, 4, 5]),
  ADAPTIVE: new Set<DifficultyWeight>([1, 2, 3, 4, 5]),
};

const BUILTIN_FALLBACK_ITEMS: readonly ContentItem[] = [
  {
    id: 'fallback-code',
    text: 'code',
    category: 'general-vocab',
    kind: 'WORD',
    difficultyWeight: 1,
    hasPunctuation: false,
    tags: ['fallback'],
  },
  {
    id: 'fallback-focus',
    text: 'focus',
    category: 'general-vocab',
    kind: 'WORD',
    difficultyWeight: 1,
    hasPunctuation: false,
    tags: ['fallback'],
  },
  {
    id: 'fallback-signal',
    text: 'signal',
    category: 'general-vocab',
    kind: 'WORD',
    difficultyWeight: 1,
    hasPunctuation: false,
    tags: ['fallback'],
  },
];

export class ContentEngine {
  private readonly pools = new Map<ContentCategory, readonly ContentItem[]>();
  private readonly allItems: readonly ContentItem[];
  private readonly filterCache = new Map<string, readonly ContentItem[]>();
  private readonly recentHistory: string[] = [];
  private readonly recentIdSet = new Set<string>();
  private readonly recentHistorySize: number;

  constructor(options: ContentEngineOptions = {}) {
    this.recentHistorySize = Math.max(1, options.recentHistorySize ?? DEFAULT_RECENT_HISTORY_SIZE);
    const seenGlobalIds = new Set<string>();

    if (options.customBanks) {
      for (const category of ALL_CONTENT_CATEGORIES) {
        const rawEntries = options.customBanks[category];
        if (rawEntries) {
          this.pools.set(
            category,
            ContentEngine.normalizeEntries(rawEntries, category, seenGlobalIds)
          );
        } else {
          this.pools.set(category, []);
        }
      }
    } else {
      const bankFiles: Record<ContentCategory, ContentBankFile> = {
        'general-vocab': generalVocabBank as ContentBankFile,
        'pro-vocab': proVocabBank as ContentBankFile,
        'pro-sentences': proSentencesBank as ContentBankFile,
        'office-comm': officeCommBank as ContentBankFile,
        'business-comm': businessCommBank as ContentBankFile,
        'interview-sentences': interviewSentencesBank as ContentBankFile,
        'prog-terminology': progTerminologyBank as ContentBankFile,
        'prog-syntax': progSyntaxBank as ContentBankFile,
        mixed: mixedBank as ContentBankFile,
      };

      const includeLegacy = options.includeLegacyWords !== false;

      for (const category of ALL_CONTENT_CATEGORIES) {
        if (category === 'mixed') {
          continue;
        }

        const rawItems: RawContentEntry[] = [...(bankFiles[category]?.items ?? [])];

        if (includeLegacy) {
          if (category === 'general-vocab') {
            for (const word of commonWords.words) {
              rawItems.push({ text: word, kind: 'WORD', tags: ['legacy'] });
            }
          } else if (category === 'prog-terminology') {
            for (const word of programmingWords.words) {
              rawItems.push({ text: word, kind: 'WORD', tags: ['legacy'] });
            }
          } else if (category === 'prog-syntax') {
            const langWords = [
              ...javascriptWords.words,
              ...typescriptWords.words,
              ...pythonWords.words,
              ...dartWords.words,
            ];
            for (const word of langWords) {
              rawItems.push({ text: word, tags: ['legacy'] });
            }
          }
        }

        this.pools.set(category, ContentEngine.normalizeEntries(rawItems, category, seenGlobalIds));
      }

      // Build 'mixed' by combining curated mixed.json items with items from all 8 other categories
      const mixedRaw: RawContentEntry[] = [...(bankFiles.mixed?.items ?? [])];
      const normalizedMixed = ContentEngine.normalizeEntries(mixedRaw, 'mixed', seenGlobalIds);
      const seenMixedTexts = new Set(normalizedMixed.map((item) => item.text));
      const combinedMixed: ContentItem[] = [...normalizedMixed];

      for (const category of ALL_CONTENT_CATEGORIES) {
        if (category === 'mixed') {
          continue;
        }
        const categoryPool = this.pools.get(category) ?? [];
        for (const item of categoryPool) {
          if (!seenMixedTexts.has(item.text)) {
            seenMixedTexts.add(item.text);
            combinedMixed.push(item);
          }
        }
      }

      this.pools.set('mixed', combinedMixed);
    }

    const allSeenTexts = new Set<string>();
    const allCollected: ContentItem[] = [];
    for (const category of ALL_CONTENT_CATEGORIES) {
      for (const item of this.pools.get(category) ?? []) {
        if (!allSeenTexts.has(item.text)) {
          allSeenTexts.add(item.text);
          allCollected.push(item);
        }
      }
    }
    this.allItems = allCollected;
  }

  public static resolveWordPackCategory(
    pack: WordPack,
    allowPunctuation = false
  ): ContentCategory {
    switch (pack) {
      case 'standard':
        return 'general-vocab';
      case 'developer':
        return allowPunctuation ? 'prog-syntax' : 'prog-terminology';
      case 'sentences':
        return 'pro-sentences';
      case 'mixed':
      default:
        return 'mixed';
    }
  }

  public getPool(category: ContentCategory): readonly ContentItem[] {
    return this.pools.get(category) ?? [];
  }

  public getCategoryCounts(): Record<ContentCategory, number> {
    const counts = {} as Record<ContentCategory, number>;
    for (const category of ALL_CONTENT_CATEGORIES) {
      counts[category] = (this.pools.get(category) ?? []).length;
    }
    return counts;
  }

  public getRecentIds(): ReadonlySet<string> {
    return this.recentIdSet;
  }

  public clearRecentHistory(): void {
    this.recentHistory.length = 0;
    this.recentIdSet.clear();
  }

  public getCandidates(query: PromptQuery): ContentItem[] {
    const pool = this.pools.get(query.category) ?? [];
    const allowedWeights = DIFFICULTY_WEIGHTS[query.difficulty];
    const minLen = Number.isFinite(query.minLength) ? Math.max(1, Math.floor(query.minLength)) : 1;
    const maxLen = Number.isFinite(query.maxLength)
      ? Math.max(minLen, Math.floor(query.maxLength))
      : Math.max(minLen, 256);
    const preferredKind = query.preferredKind ?? 'ANY';
    const cacheKey = `${query.category}:${preferredKind}:${query.difficulty}:${minLen}:${maxLen}:${query.allowPunctuation}`;

    let baseMatches = this.filterCache.get(cacheKey);
    if (!baseMatches) {
      baseMatches = pool.filter((item) => {
        if (preferredKind !== 'ANY' && item.kind !== preferredKind) {
          return false;
        }
        if (!allowedWeights.has(item.difficultyWeight)) {
          return false;
        }
        if (item.text.length < minLen || item.text.length > maxLen) {
          return false;
        }
        if (!query.allowPunctuation && item.hasPunctuation) {
          return false;
        }
        return true;
      });
      this.filterCache.set(cacheKey, baseMatches);
    }

    const hasStarterExclusions =
      query.excludeStartingChars !== undefined && query.excludeStartingChars.size > 0;
    const hasRecentExclusions = query.recentIds !== undefined && query.recentIds.size > 0;

    if (!hasStarterExclusions && !hasRecentExclusions) {
      return baseMatches.slice();
    }

    return baseMatches.filter((item) => {
      if (hasStarterExclusions && query.excludeStartingChars!.has(item.text[0] ?? '')) {
        return false;
      }
      if (hasRecentExclusions && query.recentIds!.has(item.id)) {
        return false;
      }
      return true;
    });
  }

  public pickPrompt(query: PromptQuery, rng: RandomGenerator): ContentItem {
    const combinedRecentIds = this.mergeRecentIds(query.recentIds);

    // Step 0: Exact match
    let candidates = this.getCandidates({
      ...query,
      recentIds: combinedRecentIds,
    });

    // Step 1: Relax recentIds exclusion
    if (candidates.length === 0 && combinedRecentIds.size > 0) {
      candidates = this.getCandidates({
        ...query,
        recentIds: undefined,
      });
    }

    // Step 2: Relax excludeStartingChars
    if (candidates.length === 0 && query.excludeStartingChars && query.excludeStartingChars.size > 0) {
      candidates = this.getCandidates({
        ...query,
        recentIds: undefined,
        excludeStartingChars: undefined,
      });
    }

    // Step 3: Relax difficulty filter
    if (candidates.length === 0 && query.difficulty !== 'ADAPTIVE') {
      candidates = this.getCandidates({
        ...query,
        difficulty: 'ADAPTIVE',
        recentIds: undefined,
        excludeStartingChars: undefined,
      });
    }

    // Step 4: Relax preferredKind
    if (candidates.length === 0 && query.preferredKind && query.preferredKind !== 'ANY') {
      candidates = this.getCandidates({
        ...query,
        preferredKind: 'ANY',
        difficulty: 'ADAPTIVE',
        recentIds: undefined,
        excludeStartingChars: undefined,
      });
    }

    // Step 5: Relax length & punctuation within the requested category
    if (candidates.length === 0) {
      const categoryPool = this.pools.get(query.category) ?? [];
      if (categoryPool.length > 0) {
        candidates = ContentEngine.selectClosestLengthCandidates(
          categoryPool,
          query.minLength,
          query.maxLength,
          query.allowPunctuation,
          combinedRecentIds,
          query.excludeStartingChars
        );
      }
    }

    // Step 6: Category-suitable cross-category fallback or built-in safe fallback
    if (candidates.length === 0) {
      for (const fallbackCategory of CATEGORY_FALLBACK_ORDER[query.category]) {
        const fallbackPool = this.pools.get(fallbackCategory) ?? [];
        if (fallbackPool.length > 0) {
          candidates = ContentEngine.selectClosestLengthCandidates(
            fallbackPool,
            query.minLength,
            query.maxLength,
            query.allowPunctuation,
            combinedRecentIds,
            query.excludeStartingChars
          );
          if (candidates.length > 0) {
            break;
          }
        }
      }
    }

    if (candidates.length === 0) {
      candidates = ContentEngine.getBuiltinFallbackItems(query.category, query.allowPunctuation);
    }

    const picked =
      ContentEngine.pickFromCandidates(candidates, query.category, rng) ??
      ContentEngine.getBuiltinFallbackItems(query.category, query.allowPunctuation)[0]!;
    this.recordRecentId(picked.id);
    return picked;
  }

  public pickPromptSegment(query: PromptQuery, rng: RandomGenerator): ContentItem {
    const combinedRecentIds = this.mergeRecentIds(query.recentIds);

    // First try finding a full item that already fits [minLength, maxLength]
    let direct = this.getCandidates({
      ...query,
      recentIds: combinedRecentIds,
    });
    if (direct.length === 0 && combinedRecentIds.size > 0) {
      direct = this.getCandidates({ ...query, recentIds: undefined });
    }
    if (direct.length === 0 && query.excludeStartingChars && query.excludeStartingChars.size > 0) {
      direct = this.getCandidates({
        ...query,
        recentIds: undefined,
        excludeStartingChars: undefined,
      });
    }
    if (direct.length === 0 && query.difficulty !== 'ADAPTIVE') {
      direct = this.getCandidates({
        ...query,
        difficulty: 'ADAPTIVE',
        recentIds: undefined,
        excludeStartingChars: undefined,
      });
    }

    if (direct.length > 0) {
      const picked = ContentEngine.pickFromCandidates(direct, query.category, rng)!;
      this.recordRecentId(picked.id);
      return picked;
    }

    // No full item fits maxLength: chunk longer items in the category into natural clauses/phrases
    const categoryPool = this.pools.get(query.category) ?? [];
    let sourcePool: readonly ContentItem[] = categoryPool;
    if (sourcePool.length === 0) {
      for (const fallbackCategory of CATEGORY_FALLBACK_ORDER[query.category]) {
        const fallbackPool = this.pools.get(fallbackCategory) ?? [];
        if (fallbackPool.length > 0) {
          sourcePool = fallbackPool;
          break;
        }
      }
    }
    const minLen = Number.isFinite(query.minLength) ? Math.max(1, Math.floor(query.minLength)) : 1;
    const maxLen = Number.isFinite(query.maxLength)
      ? Math.max(minLen, Math.floor(query.maxLength))
      : Math.max(minLen, 256);
    const allowedWeights = DIFFICULTY_WEIGHTS[query.difficulty];

    const buildSegments = (
      respectDifficulty: boolean,
      respectRecent: boolean,
      respectStarters: boolean
    ): ContentItem[] => {
      const built: ContentItem[] = [];
      for (const item of sourcePool) {
        if (!query.allowPunctuation && item.kind === 'CODE') {
          continue;
        }
        if (respectDifficulty && !allowedWeights.has(item.difficultyWeight)) {
          continue;
        }
        if (respectRecent && combinedRecentIds.has(item.id)) {
          continue;
        }
        const chunks =
          item.kind === 'CODE'
            ? item.text.length >= minLen && item.text.length <= maxLen
              ? [item.text]
              : []
            : ContentEngine.splitIntoSegments(item.text, minLen, maxLen, query.allowPunctuation);
        for (const chunkText of chunks) {
          if (
            respectStarters &&
            query.excludeStartingChars &&
            query.excludeStartingChars.size > 0 &&
            query.excludeStartingChars.has(chunkText[0] ?? '')
          ) {
            continue;
          }
          built.push({
            id: item.id,
            text: chunkText,
            category: item.category,
            kind:
              item.kind === 'CODE'
                ? 'CODE'
                : chunkText.includes(' ')
                  ? 'PHRASE'
                  : 'WORD',
            difficultyWeight: item.difficultyWeight,
            hasPunctuation: PUNCTUATION_RE.test(chunkText),
            tags: item.tags,
          });
        }
      }
      return built;
    };

    let segments = buildSegments(true, true, true);
    if (segments.length === 0) {
      segments = buildSegments(false, true, true);
    }
    if (segments.length === 0) {
      segments = buildSegments(false, false, true);
    }
    if (segments.length === 0) {
      segments = buildSegments(false, false, false);
    }

    if (segments.length > 0) {
      const picked = ContentEngine.pickFromCandidates(segments, query.category, rng)!;
      this.recordRecentId(picked.id);
      return picked;
    }

    return this.pickPrompt(query, rng);
  }

  public pickPromptForWordPack(
    pack: WordPack,
    options: {
      minLength: number;
      maxLength: number;
      allowPunctuation: boolean;
      difficulty?: DifficultyLevel;
      excludeStartingChars?: ReadonlySet<string>;
    },
    rng: RandomGenerator
  ): ContentItem {
    const category = ContentEngine.resolveWordPackCategory(pack, options.allowPunctuation);
    return this.pickPromptSegment(
      {
        category,
        minLength: options.minLength,
        maxLength: options.maxLength,
        allowPunctuation: options.allowPunctuation,
        difficulty: options.difficulty ?? 'NORMAL',
        excludeStartingChars: options.excludeStartingChars,
      },
      rng
    );
  }

  private mergeRecentIds(external?: ReadonlySet<string>): Set<string> {
    const merged = new Set<string>(this.recentIdSet);
    if (external) {
      for (const id of external) {
        merged.add(id);
      }
    }
    return merged;
  }

  private recordRecentId(id: string): void {
    if (this.recentIdSet.has(id)) {
      return;
    }
    this.recentHistory.push(id);
    this.recentIdSet.add(id);
    while (this.recentHistory.length > this.recentHistorySize) {
      const evicted = this.recentHistory.shift();
      if (evicted !== undefined) {
        this.recentIdSet.delete(evicted);
      }
    }
  }

  private static normalizeEntries(
    rawEntries: readonly RawContentEntry[],
    defaultCategory: ContentCategory,
    seenGlobalIds: Set<string>
  ): ContentItem[] {
    const seenTexts = new Set<string>();
    const result: ContentItem[] = [];
    let autoCounter = 1;

    for (const raw of rawEntries) {
      if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string') {
        continue;
      }

      const normalizedText = raw.text.trim().replace(/\s+/g, ' ');
      if (normalizedText.length === 0 || seenTexts.has(normalizedText)) {
        continue;
      }
      seenTexts.add(normalizedText);

      const category: ContentCategory =
        raw.category && VALID_CATEGORIES.has(raw.category) ? raw.category : defaultCategory;

      const hasPunctuation =
        typeof raw.hasPunctuation === 'boolean'
          ? raw.hasPunctuation
          : PUNCTUATION_RE.test(normalizedText);

      const kind: PromptKind =
        raw.kind && VALID_KINDS.has(raw.kind)
          ? raw.kind
          : ContentEngine.inferKind(normalizedText);

      const difficultyWeight: DifficultyWeight = ContentEngine.isValidDifficultyWeight(
        raw.difficultyWeight
      )
        ? raw.difficultyWeight
        : ContentEngine.inferDifficultyWeight(normalizedText, hasPunctuation, kind);

      const tags: string[] = [];
      if (Array.isArray(raw.tags)) {
        const seenTags = new Set<string>();
        for (const tag of raw.tags) {
          if (typeof tag === 'string') {
            const cleanTag = tag.trim();
            if (cleanTag.length > 0 && !seenTags.has(cleanTag)) {
              seenTags.add(cleanTag);
              tags.push(cleanTag);
            }
          }
        }
      }

      let id =
        typeof raw.id === 'string' && raw.id.trim().length > 0
          ? raw.id.trim()
          : `${category}-${autoCounter++}`;
      while (seenGlobalIds.has(id)) {
        id = `${category}-${autoCounter++}`;
      }
      seenGlobalIds.add(id);

      result.push({
        id,
        text: normalizedText,
        category,
        kind,
        difficultyWeight,
        hasPunctuation,
        tags,
      });
    }

    return result;
  }

  private static inferKind(text: string): PromptKind {
    if (CODE_HINT_RE.test(text)) {
      return 'CODE';
    }
    if (/\s/.test(text)) {
      return /[.?!]$/.test(text) ? 'SENTENCE' : 'PHRASE';
    }
    return 'WORD';
  }

  private static isValidDifficultyWeight(val: unknown): val is DifficultyWeight {
    return val === 1 || val === 2 || val === 3 || val === 4 || val === 5;
  }

  private static inferDifficultyWeight(
    text: string,
    hasPunctuation: boolean,
    kind: PromptKind
  ): DifficultyWeight {
    let score = 1;
    if (text.length >= 6) score++;
    if (text.length >= 12) score++;
    if (text.length >= 30) score++;
    if (hasPunctuation || kind === 'CODE') score++;
    return Math.min(5, Math.max(1, score)) as DifficultyWeight;
  }

  private static selectClosestLengthCandidates(
    pool: readonly ContentItem[],
    minLength: number,
    maxLength: number,
    allowPunctuation: boolean,
    recentIds?: ReadonlySet<string>,
    excludeStartingChars?: ReadonlySet<string>
  ): ContentItem[] {
    const safeMin = Number.isFinite(minLength) ? Math.max(1, Math.floor(minLength)) : 1;
    const safeMax = Number.isFinite(maxLength)
      ? Math.max(safeMin, Math.floor(maxLength))
      : Math.max(safeMin, 256);

    const filteredByPunct = allowPunctuation
      ? [...pool]
      : pool.filter((item) => !item.hasPunctuation);
    const activePool = filteredByPunct.length > 0 ? filteredByPunct : [...pool];

    let bestDist = Infinity;
    const best: ContentItem[] = [];

    for (const item of activePool) {
      const len = item.text.length;
      const dist = len < safeMin ? safeMin - len : len > safeMax ? len - safeMax : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best.length = 0;
        best.push(item);
      } else if (dist === bestDist) {
        best.push(item);
      }
    }

    if (best.length <= 1) {
      return best;
    }

    const withoutRecentAndStarters = best.filter(
      (item) =>
        (!recentIds || !recentIds.has(item.id)) &&
        (!excludeStartingChars || !excludeStartingChars.has(item.text[0] ?? ''))
    );
    if (withoutRecentAndStarters.length > 0) {
      return withoutRecentAndStarters;
    }

    const withoutRecent = best.filter((item) => !recentIds || !recentIds.has(item.id));
    if (withoutRecent.length > 0) {
      return withoutRecent;
    }

    return best;
  }

  private static splitIntoSegments(
    text: string,
    minLength: number,
    maxLength: number,
    allowPunctuation: boolean
  ): string[] {
    const rawClauses = text
      .split(/[,;:\u2014]+/)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    const clauses = allowPunctuation
      ? rawClauses
      : rawClauses
          .map((part) =>
            part
              .replace(/[-/_.()[\]{}<>=+*|\\~`]+/g, ' ')
              .replace(/[^a-zA-Z0-9\s]/g, '')
              .trim()
              .replace(/\s+/g, ' ')
          )
          .filter((part) => part.length > 0);

    const naturalResults: string[] = [];
    const fallbackResults: string[] = [];
    const seenNatural = new Set<string>();
    const seenFallback = new Set<string>();

    const pushChunk = (rawChunk: string, isNatural: boolean) => {
      const clean = rawChunk.trim().replace(/\s+/g, ' ');
      if (clean.length < minLength || clean.length > maxLength) {
        return;
      }
      if (isNatural) {
        if (!seenNatural.has(clean)) {
          seenNatural.add(clean);
          naturalResults.push(clean);
        }
      } else if (!seenFallback.has(clean)) {
        seenFallback.add(clean);
        fallbackResults.push(clean);
      }
    };

    for (const clause of clauses) {
      if (clause.length <= maxLength) {
        pushChunk(clause, true);
        continue;
      }

      // Break long clause into natural 2-4 word phrase chunks that fit maxLength
      const words = clause.split(/\s+/).filter((w) => w.length > 0);
      for (let i = 0; i < words.length; i++) {
        const firstWord = words[i] ?? '';
        if (firstWord.length <= maxLength) {
          pushChunk(firstWord, false);
        }

        const firstLower = firstWord.toLowerCase().replace(/[^a-z0-9]/g, '');
        let current = firstWord;
        for (let j = i + 1; j < words.length && j < i + 4; j++) {
          const nextWord = words[j] ?? '';
          const next = `${current} ${nextWord}`;
          if (next.length > maxLength) {
            break;
          }
          current = next;
          const lastLower = nextWord.toLowerCase().replace(/[^a-z0-9]/g, '');
          const isNaturalPhrase =
            !DANGLING_START_WORDS.has(firstLower) && !DANGLING_END_WORDS.has(lastLower);
          pushChunk(current, isNaturalPhrase);
        }
      }
    }

    return naturalResults.length > 0 ? naturalResults : fallbackResults;
  }

  private static getBuiltinFallbackItems(
    category: ContentCategory,
    allowPunctuation: boolean
  ): ContentItem[] {
    if (category === 'prog-syntax') {
      return allowPunctuation
        ? [...PROGRAMMING_SYNTAX_FALLBACK_ITEMS]
        : [...PROGRAMMING_TERM_FALLBACK_ITEMS];
    }
    if (category === 'prog-terminology') {
      return [...PROGRAMMING_TERM_FALLBACK_ITEMS];
    }
    return [...BUILTIN_FALLBACK_ITEMS];
  }

  private static pickFromCandidates(
    candidates: readonly ContentItem[],
    requestedCategory: ContentCategory,
    rng: RandomGenerator
  ): ContentItem | undefined {
    if (candidates.length === 0) {
      return undefined;
    }
    if (requestedCategory !== 'mixed') {
      return ContentEngine.pickFromList(candidates, rng);
    }

    // Balance selection evenly across represented source categories
    const buckets = new Map<ContentCategory, ContentItem[]>();
    for (const item of candidates) {
      const list = buckets.get(item.category);
      if (list) {
        list.push(item);
      } else {
        buckets.set(item.category, [item]);
      }
    }

    if (buckets.size <= 1) {
      return ContentEngine.pickFromList(candidates, rng);
    }

    const bucketList = Array.from(buckets.values());
    const chosenBucket = ContentEngine.pickFromList(bucketList, rng);
    if (!chosenBucket) {
      return ContentEngine.pickFromList(candidates, rng);
    }
    return ContentEngine.pickFromList(chosenBucket, rng);
  }

  private static pickFromList<T>(list: readonly T[], rng: RandomGenerator): T | undefined {
    if (list.length === 0) {
      return undefined;
    }
    const raw = rng.next();
    const clamped = Number.isFinite(raw) ? Math.min(0.999999999, Math.max(0, raw)) : 0;
    const index = Math.floor(clamped * list.length);
    return list[index];
  }
}
