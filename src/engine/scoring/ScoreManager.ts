import { ENGINE_CONSTANTS } from '../constants';
import type { TargetEntity } from '../types';
import { ComboManager } from './ComboManager';
import { MultiplierManager } from './MultiplierManager';

export class ScoreManager {
  private readonly comboManager = new ComboManager();
  private readonly multiplierManager = new MultiplierManager();
  private score = 0;
  private currentMultiplier: number = ENGINE_CONSTANTS.MIN_MULTIPLIER;

  public getScore(): number {
    return this.score;
  }

  public getCombo(): number {
    return this.comboManager.getCombo();
  }

  public getMaxCombo(): number {
    return this.comboManager.getMaxCombo();
  }

  public getMultiplier(): number {
    return this.currentMultiplier;
  }

  public updateMultiplier(burstWpm: number): number {
    this.currentMultiplier = this.multiplierManager.calculate(
      burstWpm,
      this.comboManager.getCombo()
    );
    return this.currentMultiplier;
  }

  public awardTarget(
    target: TargetEntity,
    burstWpm: number,
    externalMultiplier: number = 1
  ): {
    pointsAwarded: number;
    perfect: boolean;
    combo: number;
    multiplier: number;
  } {
    const combo = this.comboManager.increment();
    const multiplier = this.updateMultiplier(burstWpm);
    const perfect = !target.hadMistake;

    const basePoints = target.word.length * ENGINE_CONSTANTS.BASE_CHAR_POINTS;
    const perfectBonus = perfect ? ENGINE_CONSTANTS.PERFECT_WORD_BONUS : 0;
    const specialBonus =
      target.kind === 'BONUS'
        ? ENGINE_CONSTANTS.SPECIAL_TARGET_BONUS
        : target.kind === 'FAST'
          ? ENGINE_CONSTANTS.FAST_TARGET_BONUS
          : 0;
    const comboBonus = this.comboManager.getComboBonus();
    const effectiveExternal = Number.isFinite(externalMultiplier) && externalMultiplier > 0 ? externalMultiplier : 1;

    const pointsAwarded = Math.round(
      (basePoints + perfectBonus + specialBonus + comboBonus) * multiplier * effectiveExternal
    );
    this.score += pointsAwarded;

    return {
      pointsAwarded,
      perfect,
      combo,
      multiplier,
    };
  }

  public applyMistakePenalty(burstWpm: number): void {
    this.comboManager.breakCombo();
    this.score = Math.max(0, this.score - ENGINE_CONSTANTS.MISTAKE_SCORE_PENALTY);
    this.updateMultiplier(burstWpm);
  }

  public applyMissPenalty(burstWpm: number): void {
    this.comboManager.breakCombo();
    this.score = Math.max(0, this.score - ENGINE_CONSTANTS.MISS_SCORE_PENALTY);
    this.updateMultiplier(burstWpm);
  }

  public awardBonusPoints(points: number): number {
    if (!Number.isFinite(points) || points <= 0) {
      return 0;
    }
    const rounded = Math.round(points);
    this.score += rounded;
    return rounded;
  }

  public reset(): void {
    this.score = 0;
    this.comboManager.reset();
    this.currentMultiplier = ENGINE_CONSTANTS.MIN_MULTIPLIER;
  }
}
