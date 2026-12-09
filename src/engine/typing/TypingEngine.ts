import type { TargetEntity, TypingStats } from '../types';
import { AccuracyCalculator } from './AccuracyCalculator';
import { CharacterValidator } from './CharacterValidator';
import { CpmCalculator } from './CpmCalculator';
import { KeyAnalyzer } from './KeyAnalyzer';
import { WordValidator } from './WordValidator';
import { WpmCalculator } from './WpmCalculator';

export type KeyOutcome =
  | { kind: 'IGNORED' }
  | { kind: 'UNLOCKED'; targetId: number }
  | { kind: 'BACKSPACE'; targetId: number; typedIndex: number }
  | { kind: 'HIT'; target: TargetEntity; char: string; lockedNow: boolean; completed: boolean }
  | { kind: 'MISTAKE'; target: TargetEntity | null; char: string };

export interface TypingEngineOptions {
  allowBackspace?: boolean;
}

export class TypingEngine {
  private readonly charValidator = new CharacterValidator();
  private readonly wordValidator = new WordValidator();
  private readonly wpmCalculator = new WpmCalculator();
  private readonly cpmCalculator = new CpmCalculator();
  private readonly accuracyCalculator = new AccuracyCalculator();
  private readonly keyAnalyzer = new KeyAnalyzer();
  private readonly allowBackspace: boolean;

  private lockedTargetId: number | null = null;

  constructor(options: TypingEngineOptions = {}) {
    this.allowBackspace = options.allowBackspace ?? true;
  }

  public getLockedTargetId(): number | null {
    return this.lockedTargetId;
  }

  public clearLock(): number | null {
    const prev = this.lockedTargetId;
    this.lockedTargetId = null;
    return prev;
  }

  public processKey(
    key: string,
    targets: readonly TargetEntity[],
    nowMs: number
  ): KeyOutcome {
    if (key === 'Escape') {
      if (this.lockedTargetId !== null) {
        const unlockedId = this.lockedTargetId;
        this.lockedTargetId = null;
        return { kind: 'UNLOCKED', targetId: unlockedId };
      }
      return { kind: 'IGNORED' };
    }

    if (key === 'Backspace') {
      return this.handleBackspace(targets);
    }

    if (!this.charValidator.isPrintableKey(key)) {
      return { kind: 'IGNORED' };
    }

    let lockedTarget = this.findLockedTarget(targets);

    // If the previously locked target no longer exists, clear lock
    if (this.lockedTargetId !== null && !lockedTarget) {
      this.lockedTargetId = null;
    }

    let lockedNow = false;
    if (!lockedTarget) {
      lockedTarget = this.acquireTarget(key, targets);
      if (!lockedTarget) {
        this.keyAnalyzer.recordMistake(null);
        return { kind: 'MISTAKE', target: null, char: key };
      }
      this.lockedTargetId = lockedTarget.id;
      lockedNow = true;
    }

    const expectedChar = this.wordValidator.nextChar(lockedTarget.word, lockedTarget.typedIndex);
    if (expectedChar === null || !this.charValidator.isMatch(expectedChar, key)) {
      lockedTarget.hadMistake = true;
      this.keyAnalyzer.recordMistake(expectedChar);
      return { kind: 'MISTAKE', target: lockedTarget, char: key };
    }

    if (lockedTarget.typedIndex === 0) {
      this.keyAnalyzer.recordReactionTime(nowMs - lockedTarget.lockableAtMs);
    }

    lockedTarget.typedIndex++;
    this.keyAnalyzer.recordHit(nowMs, expectedChar);

    const completed = this.wordValidator.isComplete(lockedTarget.word, lockedTarget.typedIndex);
    if (completed) {
      this.lockedTargetId = null;
    }

    return {
      kind: 'HIT',
      target: lockedTarget,
      char: key,
      lockedNow,
      completed,
    };
  }

  public getStats(elapsedSec: number, nowMs: number): TypingStats {
    const totalKeystrokes = this.keyAnalyzer.getTotalKeystrokes();
    const correctKeystrokes = this.keyAnalyzer.getCorrectKeystrokes();
    const mistakes = this.keyAnalyzer.getMistakes();

    return {
      totalKeystrokes,
      correctKeystrokes,
      mistakes,
      backspaces: this.keyAnalyzer.getBackspaces(),
      rawWpm: this.wpmCalculator.calculateRawWpm(totalKeystrokes, elapsedSec),
      netWpm: this.wpmCalculator.calculateNetWpm(correctKeystrokes, mistakes, elapsedSec),
      burstWpm: this.wpmCalculator.calculateBurstWpm(
        this.keyAnalyzer.getRecentCorrectTimestamps(nowMs),
        nowMs
      ),
      rawCpm: this.cpmCalculator.calculateRawCpm(totalKeystrokes, elapsedSec),
      netCpm: this.cpmCalculator.calculateNetCpm(correctKeystrokes, mistakes, elapsedSec),
      accuracy: this.accuracyCalculator.calculate(correctKeystrokes, totalKeystrokes),
      avgReactionMs: this.keyAnalyzer.getAverageReactionMs(),
    };
  }

  public reset(): void {
    this.lockedTargetId = null;
    this.keyAnalyzer.reset();
  }

  private handleBackspace(targets: readonly TargetEntity[]): KeyOutcome {
    if (!this.allowBackspace || this.lockedTargetId === null) {
      return { kind: 'IGNORED' };
    }
    const target = this.findLockedTarget(targets);
    if (!target) {
      this.lockedTargetId = null;
      return { kind: 'IGNORED' };
    }
    if (target.typedIndex > 0) {
      target.typedIndex--;
      this.keyAnalyzer.recordBackspace();
      if (target.typedIndex === 0) {
        this.lockedTargetId = null;
        return { kind: 'UNLOCKED', targetId: target.id };
      }
      return { kind: 'BACKSPACE', targetId: target.id, typedIndex: target.typedIndex };
    }
    return { kind: 'IGNORED' };
  }

  private findLockedTarget(targets: readonly TargetEntity[]): TargetEntity | undefined {
    if (this.lockedTargetId === null) {
      return undefined;
    }
    return targets.find((t) => t.id === this.lockedTargetId);
  }

  private acquireTarget(key: string, targets: readonly TargetEntity[]): TargetEntity | undefined {
    let best: TargetEntity | undefined;
    for (const target of targets) {
      const firstChar = this.wordValidator.nextChar(target.word, target.typedIndex);
      if (firstChar !== null && this.charValidator.isMatch(firstChar, key)) {
        if (!best || target.y > best.y) {
          best = target;
        }
      }
    }
    return best;
  }
}
