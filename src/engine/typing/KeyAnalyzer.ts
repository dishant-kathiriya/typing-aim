import { ENGINE_CONSTANTS } from '../constants';

export class KeyAnalyzer {
  private totalKeystrokes = 0;
  private correctKeystrokes = 0;
  private mistakes = 0;
  private backspaces = 0;
  private readonly recentCorrectTimestampsMs: number[] = [];
  private readonly reactionTimesMs: number[] = [];
  private readonly errorByExpectedChar = new Map<string, number>();

  public recordHit(timestampMs: number, expectedChar?: string): void {
    this.totalKeystrokes++;
    this.correctKeystrokes++;
    this.recentCorrectTimestampsMs.push(timestampMs);
    this.pruneRecent(timestampMs);
    void expectedChar;
  }

  public recordMistake(expectedChar: string | null): void {
    this.totalKeystrokes++;
    this.mistakes++;
    if (expectedChar !== null) {
      const prev = this.errorByExpectedChar.get(expectedChar) ?? 0;
      this.errorByExpectedChar.set(expectedChar, prev + 1);
    }
  }

  public recordBackspace(): void {
    this.backspaces++;
  }

  public recordReactionTime(reactionMs: number): void {
    if (reactionMs >= 0 && Number.isFinite(reactionMs)) {
      this.reactionTimesMs.push(reactionMs);
    }
  }

  public getTotalKeystrokes(): number {
    return this.totalKeystrokes;
  }

  public getCorrectKeystrokes(): number {
    return this.correctKeystrokes;
  }

  public getMistakes(): number {
    return this.mistakes;
  }

  public getBackspaces(): number {
    return this.backspaces;
  }

  public getRecentCorrectTimestamps(nowMs: number): readonly number[] {
    this.pruneRecent(nowMs);
    return this.recentCorrectTimestampsMs;
  }

  public getAverageReactionMs(): number | null {
    if (this.reactionTimesMs.length === 0) {
      return null;
    }
    let sum = 0;
    for (const val of this.reactionTimesMs) {
      sum += val;
    }
    return Math.round(sum / this.reactionTimesMs.length);
  }

  public getErrorCountForChar(char: string): number {
    return this.errorByExpectedChar.get(char) ?? 0;
  }

  public reset(): void {
    this.totalKeystrokes = 0;
    this.correctKeystrokes = 0;
    this.mistakes = 0;
    this.backspaces = 0;
    this.recentCorrectTimestampsMs.length = 0;
    this.reactionTimesMs.length = 0;
    this.errorByExpectedChar.clear();
  }

  private pruneRecent(nowMs: number): void {
    const cutoff = nowMs - ENGINE_CONSTANTS.BURST_WINDOW_MS;
    while (
      this.recentCorrectTimestampsMs.length > 0 &&
      (this.recentCorrectTimestampsMs[0] ?? 0) < cutoff
    ) {
      this.recentCorrectTimestampsMs.shift();
    }
  }
}
