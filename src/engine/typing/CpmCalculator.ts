import { ENGINE_CONSTANTS } from '../constants';

export class CpmCalculator {
  private readonly timeFloorSec: number;

  constructor(timeFloorSec: number = ENGINE_CONSTANTS.WPM_TIME_FLOOR_SEC) {
    this.timeFloorSec = timeFloorSec;
  }

  private getEffectiveMinutes(elapsedSec: number): number {
    return Math.max(elapsedSec, this.timeFloorSec) / 60;
  }

  public calculateRawCpm(totalKeystrokes: number, elapsedSec: number): number {
    if (totalKeystrokes <= 0) {
      return 0;
    }
    return Math.round(totalKeystrokes / this.getEffectiveMinutes(elapsedSec));
  }

  public calculateNetCpm(
    correctKeystrokes: number,
    mistakes: number,
    elapsedSec: number
  ): number {
    if (correctKeystrokes <= 0) {
      return 0;
    }
    const effectiveMinutes = this.getEffectiveMinutes(elapsedSec);
    return Math.max(0, Math.round((correctKeystrokes - mistakes * 2.5) / effectiveMinutes));
  }
}
