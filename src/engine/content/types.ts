import type { ContentCategory } from '../../shared/types';
import type { DifficultyLevel } from '../types';

export type PromptKind = 'WORD' | 'PHRASE' | 'SENTENCE' | 'CODE';

export type DifficultyWeight = 1 | 2 | 3 | 4 | 5;

export interface RawContentEntry {
  id?: string;
  text: string;
  category?: ContentCategory;
  kind?: PromptKind;
  difficultyWeight?: DifficultyWeight;
  hasPunctuation?: boolean;
  tags?: readonly string[];
}

export interface ContentBankFile {
  category?: ContentCategory;
  version?: number;
  items: readonly RawContentEntry[];
}

export interface ContentItem {
  id: string;
  text: string;
  category: ContentCategory;
  kind: PromptKind;
  difficultyWeight: DifficultyWeight; // 1 = Beginner, 5 = Expert
  hasPunctuation: boolean;
  tags: readonly string[];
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

export interface ContentEngineOptions {
  /** Optional custom banks for testing or overrides (keyed by ContentCategory) */
  customBanks?: Partial<Record<ContentCategory, readonly RawContentEntry[]>>;
  /** Whether to also include legacy assets/words/*.json pools (default: true when customBanks is not provided) */
  includeLegacyWords?: boolean;
  /** Maximum number of recent IDs tracked by the internal anti-repeat ring buffer (default: 30) */
  recentHistorySize?: number;
}
