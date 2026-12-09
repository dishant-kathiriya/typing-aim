import { DIFFICULTY_PROFILES } from '../constants';
import type { GameMode } from '../../shared/types';
import type { DifficultyLevel, DifficultyParameters } from '../types';

export interface AdaptiveMetrics {
  accuracy: number;
  netWpm: number;
  recentMisses: number;
}

export class DifficultyManager {
  private readonly level: DifficultyLevel;
  private readonly mode: GameMode;
  private adaptivePressure = 0.25; // Smoothly adjusted in [0, 1] for ADAPTIVE mode

  constructor(level: DifficultyLevel, mode: GameMode) {
    this.level = level;
    this.mode = mode;
  }

  public getLevel(): DifficultyLevel {
    return this.level;
  }

  public updateAdaptive(metrics: AdaptiveMetrics, dt: number): void {
    if (this.level !== 'ADAPTIVE' || dt <= 0) {
      return;
    }

    // Target pressure based on accuracy and WPM; misses gently ease pressure
    const wpmFactor = Math.min(1, Math.max(0, (metrics.netWpm - 25) / 80));
    const accFactor = metrics.accuracy >= 92 ? 0.2 : metrics.accuracy < 80 ? -0.25 : 0;
    const missPenalty = Math.min(0.4, metrics.recentMisses * 0.15);
    const desired = Math.min(1, Math.max(0, wpmFactor + accFactor - missPenalty));

    // Smooth exponential approach to avoid sudden difficulty spikes
    const smoothingRate = Math.min(1, dt * 0.35);
    this.adaptivePressure += (desired - this.adaptivePressure) * smoothingRate;
  }

  public getParameters(elapsedSec: number): DifficultyParameters {
    const profile = DIFFICULTY_PROFILES[this.level];
    const rampDurationSec = this.mode === 'QUICK_PLAY' ? 85 : 180;
    const timeProgress = Math.min(1, Math.max(0, elapsedSec / rampDurationSec));

    const effectiveProgress =
      this.level === 'ADAPTIVE'
        ? Math.min(1, timeProgress * 0.55 + this.adaptivePressure * 0.45)
        : timeProgress;

    const wave = Math.max(1, 1 + Math.floor(elapsedSec / 20));
    const spawnIntervalSec =
      profile.spawnIntervalSec -
      (profile.spawnIntervalSec - profile.minSpawnIntervalSec) * effectiveProgress;

    const targetSpeed =
      profile.baseSpeed + (profile.maxSpeed - profile.baseSpeed) * effectiveProgress;

    const maxConcurrentTargets = Math.max(
      2,
      Math.round(
        profile.maxConcurrentTargets * (0.65 + 0.35 * effectiveProgress)
      )
    );

    const minWordLength =
      profile.minWordLength + (effectiveProgress > 0.6 ? 1 : 0);
    const maxWordLength = Math.max(
      minWordLength + 1,
      Math.round(
        profile.minWordLength +
          (profile.maxWordLength - profile.minWordLength) * (0.45 + 0.55 * effectiveProgress)
      )
    );

    return {
      wave,
      spawnIntervalSec: Math.round(spawnIntervalSec * 1000) / 1000,
      targetSpeed: Math.round(targetSpeed * 100) / 100,
      maxConcurrentTargets,
      minWordLength,
      maxWordLength,
      specialTargetChance: profile.specialTargetChance,
      fastTargetChance: profile.fastTargetChance,
      allowPunctuation: profile.allowPunctuation && effectiveProgress >= 0.25,
    };
  }

  public reset(): void {
    this.adaptivePressure = 0.25;
  }
}
