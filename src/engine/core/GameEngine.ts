import { ENGINE_CONSTANTS } from '../constants';
import type { SessionResult } from '../../shared/types';
import { ScoreManager } from '../scoring/ScoreManager';
import { TypingEngine } from '../typing/TypingEngine';
import type {
  EngineClock,
  EngineConfig,
  EngineEvent,
  EngineEventListener,
  HudSnapshot,
  RandomGenerator,
  TargetEntity,
} from '../types';
import { WordBank } from '../words/WordBank';
import { DifficultyManager } from './DifficultyManager';
import { GameLoop, type FrameScheduler } from './GameLoop';
import { GameStateManager } from './GameStateManager';
import { SessionManager } from './SessionManager';
import { TargetGenerator } from './TargetGenerator';
import { TargetManager } from './TargetManager';

const defaultClock: EngineClock = {
  now: () => Date.now(),
};

const defaultRng: RandomGenerator = {
  next: () => Math.random(),
};

export class GameEngine {
  private readonly config: EngineConfig;
  private readonly clock: EngineClock;
  private readonly rng: RandomGenerator;
  private readonly stateManager: GameStateManager;
  private readonly sessionManager: SessionManager;
  private readonly difficultyManager: DifficultyManager;
  private readonly targetManager: TargetManager;
  private readonly typingEngine: TypingEngine;
  private readonly scoreManager: ScoreManager;
  private readonly loop: GameLoop;
  private readonly listeners = new Set<EngineEventListener>();

  private spawnTimerSec = 0;
  private finalResult: SessionResult | null = null;

  constructor(config: EngineConfig, wordBank?: WordBank, scheduler?: FrameScheduler) {
    this.config = config;
    this.clock = config.clock ?? defaultClock;
    this.rng = config.rng ?? defaultRng;

    this.stateManager = new GameStateManager(config.maxShield, config.maxLives);
    this.sessionManager = new SessionManager(
      config.mode,
      config.quickPlayDurationSec,
      config.targetWave
    );
    this.difficultyManager = new DifficultyManager(config.difficulty, config.mode);
    this.targetManager = new TargetManager(new TargetGenerator(config.wordPack, wordBank));
    this.typingEngine = new TypingEngine({ allowBackspace: config.allowBackspace ?? true });
    this.scoreManager = new ScoreManager();

    this.loop = new GameLoop((dt) => this.tick(dt), this.clock, scheduler);
  }

  public onEvent(listener: EngineEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public start(startLoop: boolean = true): void {
    this.resetAll();
    this.stateManager.start();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });

    // Spawn an immediate opening target so the arena isn't empty at t=0
    this.spawnTarget();
    this.spawnTimerSec = 0;

    if (startLoop) {
      this.loop.start();
    }
  }

  public pause(): boolean {
    if (!this.stateManager.pause()) {
      return false;
    }
    this.loop.stop();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    return true;
  }

  public resume(startLoop: boolean = true): boolean {
    if (!this.stateManager.resume()) {
      return false;
    }
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    if (startLoop) {
      this.loop.start();
    }
    return true;
  }

  public stop(): void {
    this.loop.stop();
    this.stateManager.reset();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
  }

  public finishNow(): void {
    if (!this.stateManager.complete()) {
      return;
    }
    this.finishSession('COMPLETED', this.clock.now());
  }

  public destroy(): void {
    this.loop.stop();
    this.listeners.clear();
  }

  public tick(rawDt: number): void {
    if (!this.stateManager.isRunning()) {
      return;
    }

    const dt = Math.min(Math.max(0, rawDt), ENGINE_CONSTANTS.MAX_DELTA_SEC);
    if (dt === 0) {
      return;
    }

    const nowMs = this.clock.now();
    const preParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const completedByTime = this.sessionManager.advanceTime(dt, preParams.wave);

    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    this.scoreManager.updateMultiplier(stats.burstWpm);
    this.difficultyManager.updateAdaptive(
      {
        accuracy: stats.accuracy,
        netWpm: stats.netWpm,
        recentMisses: this.sessionManager.getRecentMisses(),
      },
      dt
    );

    const diffParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());

    // Advance active targets & resolve defense line breaches
    const breached = this.targetManager.updateMovement(dt);
    for (const target of breached) {
      if (this.typingEngine.getLockedTargetId() === target.id) {
        this.typingEngine.clearLock();
        this.emit({ type: 'TARGET_UNLOCKED', targetId: target.id });
      }
      this.sessionManager.recordMiss();
      this.scoreManager.applyMissPenalty(stats.burstWpm);

      const damage = this.targetManager.getShieldDamage(target);
      if (this.config.mode === 'NEVER_STOP') {
        this.emit({ type: 'TARGET_MISSED', target, shieldDamage: damage });
      } else {
        const health = this.stateManager.applyShieldDamage(damage);
        this.emit({ type: 'TARGET_MISSED', target, shieldDamage: damage });

        if (health.gameOver) {
          this.finishSession('SHIELD_DEPLETED', nowMs);
          return;
        }
      }
    }

    if (completedByTime) {
      this.stateManager.complete();
      this.finishSession('COMPLETED', nowMs);
      return;
    }

    // Spawn new targets on interval
    this.spawnTimerSec += dt;
    if (this.spawnTimerSec >= diffParams.spawnIntervalSec) {
      this.spawnTimerSec -= diffParams.spawnIntervalSec;
      this.spawnTarget();
    }
  }

  public handleKey(key: string): void {
    if (!this.stateManager.isRunning()) {
      return;
    }

    const nowMs = this.clock.now();
    const targets = this.targetManager.getTargets();
    const outcome = this.typingEngine.processKey(key, targets, nowMs);

    switch (outcome.kind) {
      case 'IGNORED':
        return;
      case 'UNLOCKED':
        this.emit({ type: 'TARGET_UNLOCKED', targetId: outcome.targetId });
        return;
      case 'BACKSPACE':
        this.emit({
          type: 'KEY_HIT',
          targetId: outcome.targetId,
          char: 'Backspace',
          typedIndex: outcome.typedIndex,
        });
        return;
      case 'MISTAKE': {
        const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
        this.scoreManager.applyMistakePenalty(stats.burstWpm);
        this.emit({
          type: 'KEY_MISTAKE',
          targetId: outcome.target?.id ?? null,
          char: outcome.char,
        });
        return;
      }
      case 'HIT': {
        if (outcome.lockedNow) {
          this.emit({ type: 'TARGET_LOCKED', targetId: outcome.target.id });
        }
        this.emit({
          type: 'KEY_HIT',
          targetId: outcome.target.id,
          char: outcome.char,
          typedIndex: outcome.target.typedIndex,
        });

        if (outcome.completed) {
          this.targetManager.removeById(outcome.target.id);
          this.sessionManager.recordWordDestroyed();
          const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
          const reward = this.scoreManager.awardTarget(outcome.target, stats.burstWpm);

          if (outcome.target.kind === 'BONUS') {
            this.stateManager.restoreShield(ENGINE_CONSTANTS.SHIELD_REWARD_BONUS);
          }

          this.emit({
            type: 'TARGET_DESTROYED',
            target: outcome.target,
            pointsAwarded: reward.pointsAwarded,
            perfect: reward.perfect,
          });

          // Zero-downtime flow: spawn immediately if the arena is cleared
          if (this.targetManager.getTargets().length === 0) {
            this.spawnTarget();
            this.spawnTimerSec = 0;
          }
        }
        return;
      }
    }
  }

  public getTargets(): readonly TargetEntity[] {
    return this.targetManager.getTargets();
  }

  public getResult(): SessionResult | null {
    return this.finalResult;
  }

  public getSnapshot(): HudSnapshot {
    const nowMs = this.clock.now();
    const elapsedSec = this.sessionManager.getElapsedSec();
    const stats = this.typingEngine.getStats(elapsedSec, nowMs);
    const diffParams = this.difficultyManager.getParameters(elapsedSec);

    return {
      state: this.stateManager.getState(),
      mode: this.config.mode,
      difficulty: this.config.difficulty,
      wave: diffParams.wave,
      score: this.scoreManager.getScore(),
      combo: this.scoreManager.getCombo(),
      maxCombo: this.scoreManager.getMaxCombo(),
      multiplier: this.scoreManager.getMultiplier(),
      shield: this.stateManager.getShield(),
      maxShield: this.stateManager.getMaxShield(),
      lives: this.stateManager.getLives(),
      maxLives: this.stateManager.getMaxLives(),
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      mistakes: stats.mistakes,
      netWpm: stats.netWpm,
      rawWpm: stats.rawWpm,
      netCpm: stats.netCpm,
      accuracy: stats.accuracy,
      elapsedSec: Math.round(elapsedSec * 10) / 10,
      timeRemainingSec: this.sessionManager.getTimeRemainingSec(),
      lockedTargetId: this.typingEngine.getLockedTargetId(),
    };
  }

  private spawnTarget(): void {
    const diffParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const spawned = this.targetManager.spawnIfReady(diffParams, this.clock.now(), this.rng);
    if (spawned) {
      this.emit({ type: 'TARGET_SPAWNED', target: spawned });
    }
  }

  private finishSession(outcome: 'COMPLETED' | 'SHIELD_DEPLETED', nowMs: number): void {
    this.loop.stop();
    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    this.finalResult = this.sessionManager.buildResult(
      outcome,
      this.scoreManager.getScore(),
      this.scoreManager.getMaxCombo(),
      stats,
      nowMs
    );
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    this.emit({ type: 'SESSION_ENDED', result: this.finalResult });
  }

  private resetAll(): void {
    this.loop.stop();
    this.finalResult = null;
    this.spawnTimerSec = 0;
    this.stateManager.reset();
    this.sessionManager.reset();
    this.difficultyManager.reset();
    this.targetManager.reset();
    this.typingEngine.reset();
    this.scoreManager.reset();
  }

  private emit(event: EngineEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
