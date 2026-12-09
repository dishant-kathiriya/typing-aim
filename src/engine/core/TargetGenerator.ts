import { ENGINE_CONSTANTS } from '../constants';
import type { WordPack } from '../../shared/types';
import type {
  DifficultyParameters,
  RandomGenerator,
  TargetEntity,
  TargetKind,
} from '../types';
import { WordBank } from '../words/WordBank';

export class TargetGenerator {
  private readonly wordBank: WordBank;
  private readonly wordPack: WordPack;
  private nextId = 1;

  constructor(wordPack: WordPack, wordBank: WordBank = new WordBank()) {
    this.wordPack = wordPack;
    this.wordBank = wordBank;
  }

  public generate(
    params: DifficultyParameters,
    activeTargets: readonly TargetEntity[],
    nowMs: number,
    rng: RandomGenerator
  ): TargetEntity {
    const excludeStartingChars = new Set<string>();
    for (const target of activeTargets) {
      const first = target.word[0];
      if (first) {
        excludeStartingChars.add(first);
      }
    }

    const word = this.wordBank.pickWord(
      {
        pack: this.wordPack,
        minLength: params.minWordLength,
        maxLength: params.maxWordLength,
        allowPunctuation: params.allowPunctuation,
        excludeStartingChars,
      },
      rng
    );

    const roll = rng.next();
    let kind: TargetKind = 'STANDARD';
    if (roll < params.specialTargetChance) {
      kind = 'BONUS';
    } else if (roll < params.specialTargetChance + params.fastTargetChance) {
      kind = 'FAST';
    }

    const speedMultiplier = kind === 'FAST' ? 1.32 : kind === 'BONUS' ? 0.92 : 1.0;
    const x = this.pickX(activeTargets, word.length, rng);

    return {
      id: this.nextId++,
      word,
      typedIndex: 0,
      hadMistake: false,
      kind,
      x,
      y: ENGINE_CONSTANTS.SPAWN_Y,
      speed: Math.round(params.targetSpeed * speedMultiplier * 100) / 100,
      spawnedAtMs: nowMs,
      lockableAtMs: nowMs,
    };
  }

  public reset(): void {
    this.nextId = 1;
  }

  private pickX(
    activeTargets: readonly TargetEntity[],
    wordLength: number,
    rng: RandomGenerator
  ): number {
    const minX = Math.max(
      ENGINE_CONSTANTS.TARGET_MARGIN_X,
      Math.min(260, wordLength * 6 + 32)
    );
    const maxX = ENGINE_CONSTANTS.ARENA_WIDTH - minX;
    const span = Math.max(40, maxX - minX);

    let bestX = minX + rng.next() * span;
    let bestMinDist = -1;

    // Sample a few candidate X coordinates to minimize horizontal crowding near the top
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = minX + rng.next() * span;
      let nearestDist = Infinity;
      for (const t of activeTargets) {
        if (t.y < 180) {
          const dist = Math.abs(t.x - candidate);
          if (dist < nearestDist) {
            nearestDist = dist;
          }
        }
      }
      if (nearestDist > bestMinDist) {
        bestMinDist = nearestDist;
        bestX = candidate;
      }
    }

    return Math.round(bestX);
  }
}
