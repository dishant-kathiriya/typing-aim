import type {
  GameId,
  SessionOutcome,
  SessionResult,
} from '../../../shared/types';
import { PowerUpManager } from '../../combat/PowerUpManager';
import type { PowerUpId } from '../../combat/types';
import { ContentEngine } from '../../content/ContentEngine';
import { DifficultyManager } from '../../core/DifficultyManager';
import { GameLoop, type FrameScheduler } from '../../core/GameLoop';
import { GameStateManager } from '../../core/GameStateManager';
import type {
  GameControllerEvent,
  GameControllerEventListener,
  GameHudSnapshot,
  GameRunConfig,
  GameSpecificRenderState,
  IGameController,
  RunnerObstacleEntity,
} from '../../core/IGameController';
import { SessionManager } from '../../core/SessionManager';
import { ScoreManager } from '../../scoring/ScoreManager';
import { TypingEngine } from '../../typing/TypingEngine';
import type {
  EngineClock,
  EngineLifecycleState,
  RandomGenerator,
  TargetEntity,
} from '../../types';
import { BiomeDirector } from './BiomeDirector';
import { RunnerPhysics } from './RunnerPhysics';
import { CYBER_RUNNER_CONSTANTS, type RunnerObstacleInternal } from './types';

const defaultClock: EngineClock = {
  now: () => Date.now(),
};

const defaultRng: RandomGenerator = {
  next: () => Math.random(),
};

export class CyberRunnerController implements IGameController {
  public readonly gameId: GameId = 'cyber-runner';

  private readonly contentEngine: ContentEngine;
  private readonly scheduler?: FrameScheduler;
  private readonly listeners = new Set<GameControllerEventListener>();
  private readonly powerUpManager = new PowerUpManager();
  private readonly runner = new RunnerPhysics();
  private readonly biomeDirector: BiomeDirector;

  private config: GameRunConfig | null = null;
  private clock: EngineClock = defaultClock;
  private rng: RandomGenerator = defaultRng;
  private stateManager = new GameStateManager(100, 1);
  private sessionManager = new SessionManager('ENDLESS');
  private difficultyManager = new DifficultyManager('NORMAL', 'ENDLESS');
  private typingEngine = new TypingEngine({ allowBackspace: true });
  private scoreManager = new ScoreManager();
  private loop: GameLoop | null = null;

  private finalResult: SessionResult | null = null;
  private destroyed = false;

  constructor(contentEngine: ContentEngine = new ContentEngine(), scheduler?: FrameScheduler) {
    this.contentEngine = contentEngine;
    this.scheduler = scheduler;
    this.biomeDirector = new BiomeDirector(this.contentEngine);
  }

  public initialize(config: GameRunConfig): void {
    if (this.destroyed) {
      throw new Error('Cannot initialize a destroyed CyberRunnerController');
    }
    this.loop?.stop();

    this.config = config;
    this.clock = config.clock ?? defaultClock;
    this.rng = config.rng ?? defaultRng;
    this.stateManager = new GameStateManager(100, 1);

    const durationSec =
      config.mode === 'QUICK_PLAY' && (!Number.isFinite(config.durationSec) || config.durationSec <= 0)
        ? CYBER_RUNNER_CONSTANTS.DEFAULT_QUICK_PLAY_SEC
        : config.mode === 'TIME_ATTACK' && (!Number.isFinite(config.durationSec) || config.durationSec <= 0)
          ? CYBER_RUNNER_CONSTANTS.DEFAULT_TIME_ATTACK_SEC
          : config.durationSec;

    this.sessionManager = new SessionManager(config.mode, durationSec, config.targetWave);
    this.difficultyManager = new DifficultyManager(config.difficulty, config.mode);
    this.typingEngine = new TypingEngine({ allowBackspace: config.allowBackspace ?? true });
    this.scoreManager = new ScoreManager();

    this.resetRunState();
    this.loop = new GameLoop((dt) => this.tick(dt), this.clock, this.scheduler);
  }

  public start(startLoop = true): void {
    if (this.destroyed || !this.config) {
      return;
    }
    this.resetRunState();
    this.stateManager.start();
    const diffParams = this.difficultyManager.getParameters(0);
    this.biomeDirector.spawnInitialWave(
      this.config.contentCategory,
      this.config.difficulty,
      diffParams,
      this.clock.now(),
      this.rng
    );
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    if (startLoop) {
      this.loop?.start();
    }
  }

  public pause(): boolean {
    if (this.destroyed) {
      return false;
    }
    const paused = this.stateManager.pause();
    if (paused) {
      this.loop?.stop();
      this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    }
    return paused;
  }

  public resume(startLoop = true): boolean {
    if (this.destroyed) {
      return false;
    }
    const resumed = this.stateManager.resume();
    if (resumed) {
      this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
      if (startLoop) {
        this.loop?.start();
      }
    }
    return resumed;
  }

  public stop(): void {
    if (this.destroyed) {
      return;
    }
    this.loop?.stop();
    this.stateManager.reset();
    this.resetRunState();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
  }

  public finish(): void {
    if (
      this.destroyed ||
      this.stateManager.isEnded() ||
      (!this.stateManager.isRunning() && this.stateManager.getState() !== 'PAUSED')
    ) {
      return;
    }
    this.stateManager.complete();
    this.finishSession('COMPLETED', this.clock.now());
  }

  public finishNow(): void {
    this.finish();
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.loop?.stop();
    this.destroyed = true;
    this.powerUpManager.clear();
    this.biomeDirector.reset();
    this.listeners.clear();
  }

  public tick(dt: number): void {
    if (
      this.destroyed ||
      !this.config ||
      !this.stateManager.isRunning() ||
      !Number.isFinite(dt) ||
      dt <= 0
    ) {
      return;
    }

    const nowMs = this.clock.now();

    // Update power-ups
    const expired = this.powerUpManager.update(dt);
    for (const powerUpId of expired) {
      this.emit({ type: 'POWERUP_EXPIRED', powerUpId });
    }

    // Update runner speed, distance & parkour physics
    const overclockActive = this.powerUpManager.isActive('OVERDRIVE_2X');
    this.runner.update(
      dt,
      this.scoreManager.getCombo(),
      this.config.difficulty,
      overclockActive
    );

    // Update adaptive difficulty & obstacles / biome progression
    const preStats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    this.difficultyManager.updateAdaptive(
      {
        accuracy: preStats.accuracy,
        netWpm: preStats.netWpm,
        recentMisses: this.sessionManager.getRecentMisses(),
      },
      dt
    );
    const diffParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const timeFreeze = this.powerUpManager.isActive('TIME_FREEZE');
    const magBoots = this.powerUpManager.isActive('MAGNET_PULSE');

    const { collidedObstacles, autoClearedObstacles, expiredOptionalIds, biomeChanged } =
      this.biomeDirector.update(
        dt,
        this.runner.getDistanceMeters(),
        this.runner.getSpeedMps(),
        this.config.contentCategory,
        this.config.difficulty,
        diffParams,
        nowMs,
        this.rng,
        timeFreeze,
        magBoots
      );

    for (const expiredId of expiredOptionalIds) {
      if (this.typingEngine.getLockedTargetId() === expiredId) {
        this.typingEngine.clearLock();
      }
    }

    if (biomeChanged) {
      this.emit({
        type: 'RUNNER_BIOME_CHANGED',
        biomeIndex: biomeChanged.index,
        biomeId: biomeChanged.id,
        biomeName: biomeChanged.name,
        distanceMeters: Math.round(this.runner.getDistanceMeters()),
      });
    }

    // Handle Mag-Boots auto-clear (consumes 1 MAGNET_PULSE per auto-clear)
    for (const obs of autoClearedObstacles) {
      if (this.typingEngine.getLockedTargetId() === obs.id) {
        this.typingEngine.clearLock();
      }
      this.powerUpManager.deactivate('MAGNET_PULSE');
      this.emit({ type: 'POWERUP_EXPIRED', powerUpId: 'MAGNET_PULSE' });
      this.emit({ type: 'RUNNER_POWERUP_AUTO_CLEAR', obstacleId: obs.id });
      this.completeObstacle(obs, false, nowMs);
    }

    // Handle obstacle collisions
    const neverStop = this.config.mode === 'NEVER_STOP';
    const phaseCloakActive = this.powerUpManager.isActive('HOLO_SHIELD');

    for (const obs of collidedObstacles) {
      if (this.typingEngine.getLockedTargetId() === obs.id) {
        this.typingEngine.clearLock();
      }

      const outcome = this.runner.applyCollision(neverStop, phaseCloakActive);
      if (!outcome.shielded) {
        this.sessionManager.recordMiss();
        const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
        this.scoreManager.applyMissPenalty(stats.burstWpm);
      }

      this.emit({
        type: 'RUNNER_COLLISION',
        integrityPips: outcome.integrityPips,
        maxIntegrityPips: outcome.maxIntegrityPips,
        shielded: outcome.shielded,
      });

      this.emit({
        type: 'TARGET_MISSED',
        target: this.toTargetEntity(obs),
        shieldDamage: outcome.shielded ? 0 : 20,
      });

      if (outcome.depleted) {
        this.finishSession('SHIELD_DEPLETED', nowMs);
        return;
      }
    }

    // Update session timer & check mode completion
    const completedByTimer = this.sessionManager.advanceTime(dt, 1);
    if (
      completedByTimer &&
      (this.config.mode === 'QUICK_PLAY' || this.config.mode === 'TIME_ATTACK')
    ) {
      this.finishSession('COMPLETED', nowMs);
      return;
    }
  }

  public handleKey(key: string): void {
    if (this.destroyed || !this.config || !this.stateManager.isRunning()) {
      return;
    }

    const nowMs = this.clock.now();
    const targetList = this.buildTypingTargets();
    const outcome = this.typingEngine.processKey(key, targetList, nowMs);

    switch (outcome.kind) {
      case 'IGNORED':
        return;
      case 'UNLOCKED':
      case 'BACKSPACE':
        this.syncTypedIndicesFromTargets(targetList);
        return;
      case 'MISTAKE': {
        this.syncTypedIndicesFromTargets(targetList);
        const mistakeTargetId = outcome.target?.id ?? this.typingEngine.getLockedTargetId();
        if (mistakeTargetId !== null) {
          const obs = this.biomeDirector.findObstacleById(mistakeTargetId);
          if (obs) {
            obs.hadMistake = true;
          }
        }
        this.runner.triggerStumble();
        const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
        this.scoreManager.applyMistakePenalty(stats.burstWpm);
        this.emit({
          type: 'KEY_MISTAKE',
          targetId: outcome.target?.id ?? null,
          char: outcome.char,
        });
        this.emit({ type: 'RUNNER_STUMBLE', char: outcome.char });
        return;
      }
      case 'HIT': {
        this.syncTypedIndicesFromTargets(targetList);
        const obs = this.biomeDirector.findObstacleById(outcome.target.id);
        if (!obs) {
          return;
        }

        this.emit({
          type: 'KEY_HIT',
          targetId: obs.id,
          char: outcome.char,
          typedIndex: outcome.target.typedIndex,
        });

        if (outcome.completed) {
          this.biomeDirector.removeObstacleById(obs.id);
          this.completeObstacle(obs, !obs.hadMistake, nowMs);
        }
        return;
      }
    }
  }

  public getState(): EngineLifecycleState {
    return this.stateManager.getState();
  }

  public getSnapshot(): GameHudSnapshot {
    const nowMs = this.clock.now();
    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const lockedId = this.typingEngine.getLockedTargetId();
    const obstacles = this.biomeDirector.getObstacles();
    const activeObstacle =
      (lockedId !== null ? obstacles.find((o) => o.id === lockedId) : undefined) ??
      obstacles[0];
    const biome = this.biomeDirector.getCurrentBiome();
    const shieldPct = Math.round(this.runner.getShieldPct());

    return {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory ?? 'mixed',
      state: this.stateManager.getState(),
      mode: this.config?.mode ?? 'ENDLESS',
      difficulty: this.config?.difficulty ?? 'NORMAL',
      wave: biome.index + 1,
      score: this.scoreManager.getScore(),
      combo: this.scoreManager.getCombo(),
      maxCombo: this.scoreManager.getMaxCombo(),
      multiplier:
        this.scoreManager.getMultiplier() * this.powerUpManager.getScoreMultiplier(),
      shield: shieldPct,
      maxShield: 100,
      lives: this.runner.getIntegrityPips(),
      maxLives: this.runner.getMaxIntegrityPips(),
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      mistakes: stats.mistakes,
      netWpm: stats.netWpm,
      rawWpm: stats.rawWpm,
      netCpm: stats.netCpm,
      accuracy: stats.accuracy,
      elapsedSec: Math.round(this.sessionManager.getElapsedSec() * 10) / 10,
      timeRemainingSec: this.sessionManager.getTimeRemainingSec(),
      lockedTargetId: lockedId,
      distanceMeters: Math.round(this.runner.getDistanceMeters()),
      speedKmh: Math.round(this.runner.getSpeedKmh()),
      shieldPct,
      biomeName: biome.name,
      integrityPips: this.runner.getIntegrityPips(),
      maxIntegrityPips: this.runner.getMaxIntegrityPips(),
      activePowerUps: this.powerUpManager.getHudPowerUps(),
      currentPrompt: activeObstacle?.prompt,
      currentPromptTypedIndex: activeObstacle?.typedIndex ?? 0,
    };
  }

  public getTargets(): readonly TargetEntity[] {
    return this.biomeDirector.getObstacles().map((o) => this.toTargetEntity(o));
  }

  public getRenderState(): GameSpecificRenderState {
    const biome = this.biomeDirector.getCurrentBiome();
    const obstacles: RunnerObstacleEntity[] = this.biomeDirector.getObstacles().map((o) => ({
      id: o.id,
      kind: o.kind,
      prompt: o.prompt,
      typedIndex: o.typedIndex,
      requiredAction: o.requiredAction,
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      locked: o.locked,
      powerUpId: o.powerUpId,
    }));

    return {
      gameId: 'cyber-runner',
      snapshot: this.getSnapshot(),
      runnerAction: this.runner.getAction(),
      biomeIndex: biome.index,
      biomeId: biome.id,
      biomeName: biome.name,
      distanceMeters: Math.round(this.runner.getDistanceMeters()),
      speedMps: Math.round(this.runner.getSpeedMps() * 10) / 10,
      speedKmh: Math.round(this.runner.getSpeedKmh()),
      runner: {
        x: this.runner.getX(),
        y: this.runner.getY(),
        groundY: this.runner.getGroundY(),
        vy: this.runner.getVy(),
        action: this.runner.getAction(),
        actionTimerSec: this.runner.getActionTimerSec(),
        stumbleFlashTimerSec: this.runner.getStumbleFlashTimerSec(),
        damageFlashTimerSec: this.runner.getDamageFlashTimerSec(),
        integrityPips: this.runner.getIntegrityPips(),
        maxIntegrityPips: this.runner.getMaxIntegrityPips(),
        phaseCloakActive: this.powerUpManager.isActive('HOLO_SHIELD'),
        overclockActive: this.powerUpManager.isActive('OVERDRIVE_2X'),
        magBootsActive: this.powerUpManager.isActive('MAGNET_PULSE'),
        stridePhase: this.runner.getStridePhase(),
        lockedObstacleId: this.typingEngine.getLockedTargetId(),
      },
      obstacles,
      targets: this.getTargets(),
    };
  }

  public getResult(): SessionResult | null {
    return this.finalResult;
  }

  public onEvent(listener: GameControllerEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private resetRunState(): void {
    this.stateManager.reset();
    this.sessionManager.reset();
    this.difficultyManager.reset();
    this.scoreManager.reset();
    this.typingEngine.reset();
    this.powerUpManager.clear();
    this.runner.reset();
    this.biomeDirector.reset();
    this.finalResult = null;
  }

  private completeObstacle(
    obs: RunnerObstacleInternal,
    perfect: boolean,
    nowMs: number
  ): void {
    this.sessionManager.recordWordDestroyed();
    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const targetEntity = this.toTargetEntity(obs);
    const powerUpMult = this.powerUpManager.getScoreMultiplier();

    const baseAward = this.scoreManager.awardTarget(
      targetEntity,
      stats.burstWpm,
      powerUpMult
    );

    const extraBonus =
      obs.kind === 'SKY_RAIL'
        ? CYBER_RUNNER_CONSTANTS.RAIL_BONUS_POINTS * powerUpMult
        : obs.kind === 'POWER_UP'
          ? CYBER_RUNNER_CONSTANTS.POWERUP_BONUS_POINTS * powerUpMult
          : 0;

    const bonusAwarded = extraBonus > 0 ? this.scoreManager.awardBonusPoints(extraBonus) : 0;
    const totalPoints = baseAward.pointsAwarded + bonusAwarded;

    this.runner.triggerAction(obs.requiredAction);
    this.emit({
      type: 'RUNNER_ACTION_TRIGGERED',
      action: obs.requiredAction,
      obstacleKind: obs.kind,
      distanceMeters: Math.round(this.runner.getDistanceMeters()),
    });

    if (obs.kind === 'POWER_UP' && obs.powerUpId) {
      this.activatePowerUp(obs.powerUpId);
    }

    this.emit({
      type: 'TARGET_DESTROYED',
      target: this.toTargetEntity(obs),
      pointsAwarded: totalPoints,
      perfect,
    });
  }

  private activatePowerUp(powerUpId: PowerUpId): void {
    const result = this.powerUpManager.activate(powerUpId);
    if (powerUpId === 'SHIELD_REPAIR') {
      this.runner.repairIntegrity(1);
    }
    this.emit({
      type: 'POWERUP_ACTIVATED',
      powerUpId,
      durationSec: result.activePowerUp?.durationSec ?? 0,
    });
  }

  private buildTypingTargets(): TargetEntity[] {
    return this.biomeDirector.getObstacles().map((o) => this.toTargetEntity(o));
  }

  private syncTypedIndicesFromTargets(targets: readonly TargetEntity[]): void {
    const lockedId = this.typingEngine.getLockedTargetId();
    for (const t of targets) {
      const obs = this.biomeDirector.findObstacleById(t.id);
      if (obs) {
        obs.typedIndex = t.typedIndex;
        obs.locked = t.id === lockedId;
      }
    }
  }

  private toTargetEntity(obs: RunnerObstacleInternal): TargetEntity {
    return {
      id: obs.id,
      word: obs.prompt,
      typedIndex: obs.typedIndex,
      x: obs.x,
      y: obs.y,
      speed: this.runner.getSpeedMps() * CYBER_RUNNER_CONSTANTS.PX_PER_METER,
      kind: obs.kind === 'SKY_RAIL' ? 'BONUS' : obs.kind === 'POWER_UP' ? 'BONUS' : 'STANDARD',
      spawnedAtMs: obs.spawnedAtMs,
      lockableAtMs: obs.spawnedAtMs,
      hadMistake: obs.hadMistake,
    };
  }

  private finishSession(outcome: SessionOutcome, nowMs: number): void {
    this.loop?.stop();
    if (outcome === 'SHIELD_DEPLETED') {
      this.stateManager.applyShieldDamage(this.stateManager.getShield());
    } else {
      this.stateManager.complete();
    }

    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const baseResult = this.sessionManager.buildResult(
      outcome === 'SHIELD_DEPLETED' ? 'SHIELD_DEPLETED' : 'COMPLETED',
      this.scoreManager.getScore(),
      this.scoreManager.getMaxCombo(),
      stats,
      nowMs
    );

    const result: SessionResult = {
      ...baseResult,
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory,
      outcome,
      gameMetrics: {
        distanceMeters: Math.round(this.runner.getDistanceMeters()),
        topSpeedKmh: Math.round(this.runner.getPeakSpeedKmh()),
      },
    };
    this.finalResult = result;

    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    this.emit({ type: 'SESSION_ENDED', result });
  }

  private emit(event: GameControllerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
