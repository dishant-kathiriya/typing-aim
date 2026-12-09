import { ENGINE_CONSTANTS } from '../constants';
import type { GameMode, SessionResult } from '../../shared/types';
import type { TypingStats } from '../types';

export class SessionManager {
  private readonly mode: GameMode;
  private readonly timedDurationSec: number;
  private readonly targetWave: number;
  private elapsedSec = 0;
  private wordsDestroyed = 0;
  private targetsMissed = 0;
  private recentMisses = 0;

  constructor(
    mode: GameMode,
    timedDurationSec: number = ENGINE_CONSTANTS.QUICK_PLAY_DURATION_SEC,
    targetWave: number = 5
  ) {
    this.mode = mode;
    this.timedDurationSec = Math.max(10, timedDurationSec);
    this.targetWave = Math.max(2, targetWave);
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public getTimeRemainingSec(): number | null {
    if (this.mode !== 'QUICK_PLAY' && this.mode !== 'TIME_ATTACK') {
      return null;
    }
    return Math.max(0, this.timedDurationSec - this.elapsedSec);
  }

  public getWordsDestroyed(): number {
    return this.wordsDestroyed;
  }

  public getTargetsMissed(): number {
    return this.targetsMissed;
  }

  public getRecentMisses(): number {
    return this.recentMisses;
  }

  public advanceTime(dt: number, currentWave = 1): boolean {
    if (dt <= 0) {
      return false;
    }
    this.elapsedSec += dt;
    this.recentMisses = Math.max(0, this.recentMisses - dt * 0.2);

    if (
      (this.mode === 'QUICK_PLAY' || this.mode === 'TIME_ATTACK') &&
      this.elapsedSec >= this.timedDurationSec
    ) {
      this.elapsedSec = this.timedDurationSec;
      return true;
    }

    if (this.mode === 'WAVE_CHALLENGE' && currentWave > this.targetWave) {
      return true;
    }

    return false;
  }

  public recordWordDestroyed(): void {
    this.wordsDestroyed++;
  }

  public recordMiss(): void {
    this.targetsMissed++;
    this.recentMisses++;
  }

  public buildResult(
    outcome: 'COMPLETED' | 'SHIELD_DEPLETED',
    score: number,
    maxCombo: number,
    stats: TypingStats,
    timestampMs: number
  ): SessionResult {
    return {
      mode: this.mode,
      outcome,
      score,
      netWpm: stats.netWpm,
      rawWpm: stats.rawWpm,
      netCpm: stats.netCpm,
      accuracy: stats.accuracy,
      maxCombo,
      wordsDestroyed: this.wordsDestroyed,
      targetsMissed: this.targetsMissed,
      mistakes: stats.mistakes,
      avgReactionMs: stats.avgReactionMs,
      durationSec: Math.round(this.elapsedSec * 10) / 10,
      timestamp: timestampMs,
    };
  }

  public reset(): void {
    this.elapsedSec = 0;
    this.wordsDestroyed = 0;
    this.targetsMissed = 0;
    this.recentMisses = 0;
  }
}
