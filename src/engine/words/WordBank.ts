import commonWords from '../../../assets/words/common.json';
import dartWords from '../../../assets/words/dart.json';
import javascriptWords from '../../../assets/words/javascript.json';
import programmingWords from '../../../assets/words/programming.json';
import pythonWords from '../../../assets/words/python.json';
import sentencesWords from '../../../assets/words/sentences.json';
import typescriptWords from '../../../assets/words/typescript.json';
import type { WordPack } from '../../shared/types';
import type { RandomGenerator } from '../types';

export interface WordFilterOptions {
  pack: WordPack;
  minLength: number;
  maxLength: number;
  allowPunctuation: boolean;
  excludeStartingChars?: ReadonlySet<string>;
}

const ALPHA_ONLY_RE = /^[a-zA-Z]+$/;

export class WordBank {
  private readonly standardWords: readonly string[];
  private readonly developerWords: readonly string[];
  private readonly sentenceWords: readonly string[];
  private readonly mixedWords: readonly string[];
  private readonly filterCache = new Map<string, readonly string[]>();

  constructor() {
    this.standardWords = WordBank.dedupe(commonWords.words);
    this.developerWords = WordBank.dedupe([
      ...programmingWords.words,
      ...javascriptWords.words,
      ...typescriptWords.words,
      ...pythonWords.words,
      ...dartWords.words,
    ]);
    this.sentenceWords = WordBank.dedupe(sentencesWords.words);
    this.mixedWords = WordBank.dedupe([
      ...this.standardWords,
      ...this.developerWords,
      ...this.sentenceWords,
    ]);
  }

  private static dedupe(list: readonly string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of list) {
      const trimmed = raw.trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
    return result;
  }

  public getPool(pack: WordPack): readonly string[] {
    switch (pack) {
      case 'standard':
        return this.standardWords;
      case 'developer':
        return this.developerWords;
      case 'sentences':
        return this.sentenceWords;
      case 'mixed':
      default:
        return this.mixedWords;
    }
  }

  public getCandidates(options: WordFilterOptions): string[] {
    const pool = this.getPool(options.pack);
    const isSentencePack = options.pack === 'sentences';
    const effectiveMaxLen = isSentencePack ? Math.max(options.maxLength, 48) : options.maxLength;
    const effectiveMinLen = isSentencePack ? 1 : options.minLength;
    const cacheKey = `${options.pack}:${effectiveMinLen}:${effectiveMaxLen}:${options.allowPunctuation}`;

    let baseMatches = this.filterCache.get(cacheKey);
    if (!baseMatches) {
      const built: string[] = [];
      for (const word of pool) {
        if (word.length < effectiveMinLen || word.length > effectiveMaxLen) {
          continue;
        }
        if (!isSentencePack && !options.allowPunctuation && !ALPHA_ONLY_RE.test(word)) {
          continue;
        }
        built.push(word);
      }
      this.filterCache.set(cacheKey, built);
      baseMatches = built;
    }

    if (!options.excludeStartingChars || options.excludeStartingChars.size === 0) {
      return baseMatches.slice();
    }

    const matches: string[] = [];
    for (const word of baseMatches) {
      if (!options.excludeStartingChars.has(word[0] ?? '')) {
        matches.push(word);
      }
    }
    return matches;
  }

  public pickWord(options: WordFilterOptions, rng: RandomGenerator): string {
    let candidates = this.getCandidates(options);

    // Fallback 1: allow starting character collision if all unique starters are occupied
    if (candidates.length === 0 && options.excludeStartingChars) {
      candidates = this.getCandidates({
        ...options,
        excludeStartingChars: undefined,
      });
    }

    // Fallback 2: relax length bounds while respecting pack
    if (candidates.length === 0) {
      candidates = this.getCandidates({
        pack: options.pack,
        minLength: 1,
        maxLength: 64,
        allowPunctuation: true,
      });
    }

    const index = Math.min(
      candidates.length - 1,
      Math.max(0, Math.floor(rng.next() * candidates.length))
    );
    return candidates[index] ?? 'code';
  }
}
