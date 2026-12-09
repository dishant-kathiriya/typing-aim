import { ENGINE_CONSTANTS } from '../constants';

export class MultiplierManager {
  public calculate(burstWpm: number, combo: number): number {
    const speedSpan = ENGINE_CONSTANTS.BURST_WPM_CEILING - ENGINE_CONSTANTS.BURST_WPM_BASELINE;
    const speedRatio =
      speedSpan > 0
        ? Math.min(1, Math.max(0, (burstWpm - ENGINE_CONSTANTS.BURST_WPM_BASELINE) / speedSpan))
        : 0;

    const speedBonus = speedRatio * ENGINE_CONSTANTS.SPEED_MULT_MAX_BONUS;
    const comboBonus = Math.min(
      ENGINE_CONSTANTS.COMBO_MULT_MAX_BONUS,
      Math.floor(combo / ENGINE_CONSTANTS.COMBO_STEP) * 0.15
    );

    const rawMultiplier = ENGINE_CONSTANTS.MIN_MULTIPLIER + speedBonus + comboBonus;
    const clamped = Math.min(
      ENGINE_CONSTANTS.MAX_MULTIPLIER,
      Math.max(ENGINE_CONSTANTS.MIN_MULTIPLIER, rawMultiplier)
    );
    return Math.round(clamped * 100) / 100;
  }
}
