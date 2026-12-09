import { ENGINE_CONSTANTS } from '../constants';

export class WpmCalculator {
  private readonly timeFloorSec: number;
  private readonly burstWindowMs: number;

  constructor(
    timeFloorSec: number = ENGINE_CONSTANTS.WPM_TIME_FLOOR_SEC,
    burstWindowMs: number = ENGINE_CONSTANTS.BURST_WINDOW_MS
  ) {
    this.timeFloorSec = timeFloorSec;
    this.burstWindowMs = burstWindowMs;
  }

  private getEffectiveMinutes(elapsedSec: number): number {
    return Math.max(elapsedSec, this.timeFloorSec) / 60;
  }

  public calculateRawWpm(totalKeystrokes: number, elapsedSec: number): number {
    if (totalKeystrokes <= 0) {
      return 0;
    }
    return Math.round((totalKeystrokes / 5) / this.getEffectiveMinutes(elapsedSec));
  }

  public calculateNetWpm(
    correctKeystrokes: number,
    mistakes: number,
    elapsedSec: number
  ): number {
    if (correctKeystrokes <= 0) {
      return 0;
    }
    const effectiveMinutes = this.getEffectiveMinutes(elapsedSec);
    const adjustedWords = correctKeystrokes / 5 - mistakes * 0.5;
    return Math.max(0, Math.round(adjustedWords / effectiveMinutes));
  }

  public calculateBurstWpm(recentCorrectTimestampsMs: readonly number[], nowMs: number): number {
    if (recentCorrectTimestampsMs.length === 0) {
      return 0;
    }
    const cutoff = nowMs - this.burstWindowMs;
    let count = 0;
    for (let i = recentCorrectTimestampsMs.length - 1; i >= 0; i--) {
      if ((recentCorrectTimestampsMs[i] ?? 0) >= cutoff) {
        count++;
      } else {
        break;
      }
    }
    if (count === 0) {
      return 0;
    }
    const windowMinutes = this.burstWindowMs / 60000;
    return Math.round((count / 5) / windowMinutes);
  }
}
