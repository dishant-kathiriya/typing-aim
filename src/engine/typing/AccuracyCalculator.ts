export class AccuracyCalculator {
  public calculate(correctKeystrokes: number, totalKeystrokes: number): number {
    if (totalKeystrokes <= 0) {
      return 100;
    }
    const ratio = Math.min(1, Math.max(0, correctKeystrokes / totalKeystrokes));
    return Math.round(ratio * 1000) / 10;
  }
}
