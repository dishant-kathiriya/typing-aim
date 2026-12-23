import type {
  GameId,
  SessionOutcome,
  SessionResult,
} from '../../../shared/types';
import { PowerUpManager } from '../../combat/PowerUpManager';
import { ProjectileManager } from '../../combat/ProjectileManager';
import type { PowerUpId } from '../../combat/types';
import { ContentEngine } from '../../content/ContentEngine';
import { DifficultyManager } from '../../core/DifficultyManager';
import { GameLoop, type FrameScheduler } from '../../core/GameLoop';
import { GameStateManager } from '../../core/GameStateManager';
import type {
  DeepDiveSonarRing,
  GameControllerEvent,
  GameControllerEventListener,
  GameHudSnapshot,
  GameRunConfig,
  GameSpecificRenderState,
  IGameController,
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
import { OceanDirector } from './OceanDirector';
import { SubmarinePhysics } from './SubmarinePhysics';
import {
  DEEP_DIVE_CONSTANTS,
  DEEP_DIVE_POWERUPS,
  type DeepDiveInternalEntity,
} from './types';

const defaultClock: EngineClock = {
  now: () => Date.now(),
};

const defaultRng: RandomGenerator = {
  next: () => Math.random(),
};

const MAX_SONAR_RINGS = 16;

export class DeepDiveController implements IGameController {
  public readonly gameId: GameId = 'deep-dive';

  private readonly contentEngine: ContentEngine;
  private readonly scheduler?: FrameScheduler;
  private readonly listeners = new Set<GameControllerEventListener>();
  private readonly projectileManager = new ProjectileManager();
  private readonly powerUpManager = new PowerUpManager();
  private readonly submarine = new SubmarinePhysics();
  private readonly ocean: OceanDirector;

  private config: GameRunConfig | null = null;
  private clock: EngineClock = defaultClock;
  private rng: RandomGenerator = defaultRng;
  private stateManager = new GameStateManager();
  private sessionManager = new SessionManager('ENDLESS');
  private difficultyManager = new DifficultyManager('NORMAL', 'ENDLESS');
  private typingEngine = new TypingEngine({ allowBackspace: true });
  private scoreManager = new ScoreManager();
  private loop: GameLoop | null = null;

  private readonly sonarRings: DeepDiveSonarRing[] = [];
  private treasuresCollected = 0;
  private currentStage = 1;
  private finalResult: SessionResult | null = null;
  private destroyed = false;

  constructor(contentEngine: ContentEngine = new ContentEngine(), scheduler?: FrameScheduler) {
    this.contentEngine = contentEngine;
    this.scheduler = scheduler;
    this.ocean = new OceanDirector(this.contentEngine);
  }

  public initialize(config: GameRunConfig): void {
    if (this.destroyed) {
      throw new Error('Cannot initialize a destroyed DeepDiveController');
    }
    this.loop?.stop();

    this.config = config;
    this.clock = config.clock ?? defaultClock;
    this.rng = config.rng ?? defaultRng;
    this.stateManager = new GameStateManager(100, 1);
    this.sessionManager = new SessionManager(
      config.mode,
      config.durationSec,
      config.targetWave
    );
    this.difficultyManager = new DifficultyManager(config.difficulty, config.mode);
    this.typingEngine = new TypingEngine({ allowBackspace: config.allowBackspace ?? true });
    this.scoreManager = new ScoreManager();
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.submarine.reset();
    this.ocean.reset();
    this.sonarRings.length = 0;
    this.treasuresCollected = 0;
    this.currentStage = 1;
    this.finalResult = null;

    this.loop = new GameLoop(
      (dt) => this.tick(dt),
      this.clock,
      this.scheduler
    );
  }

  public start(startLoop = true): void {
    if (this.destroyed || !this.config) {
      return;
    }
    this.resetRunState();
    this.stateManager.start();
    const diffParams = this.difficultyManager.getParameters(0);
    this.ocean.spawnInitialWave(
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

  private resetRunState(): void {
    this.sessionManager.reset();
    this.scoreManager.reset();
    this.typingEngine.reset();
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.submarine.reset();
    this.ocean.reset();
    this.sonarRings.length = 0;
    this.treasuresCollected = 0;
    this.currentStage = 1;
    this.finalResult = null;
  }

  public finish(): void {
    if (this.destroyed || this.stateManager.isEnded()) {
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
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.ocean.reset();
    this.sonarRings.length = 0;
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
    const expiredPowerUps = this.powerUpManager.update(dt);
    for (const powerUpId of expiredPowerUps) {
      this.emit({ type: 'POWERUP_EXPIRED', powerUpId });
    }

    // Update sonar rings
    this.updateSonarRings(dt);

    // Update submarine physics, depth, and oxygen depletion
    const { zoneChanged, currentZone } = this.submarine.update(
      dt,
      this.config.difficulty,
      this.scoreManager.getCombo()
    );
    if (zoneChanged) {
      this.emit({
        type: 'DEEP_DIVE_ZONE_CHANGED',
        zone: currentZone,
        depthMeters: Math.round(this.submarine.getDepthMeters()),
      });
    }

    if (this.submarine.isOxygenDepleted() && this.config.mode !== 'NEVER_STOP') {
      this.finishSession('OXYGEN_DEPLETED', nowMs);
      return;
    }

    // Advance stage based on depth
    this.currentStage = Math.max(
      1,
      1 + Math.floor(this.submarine.getDepthMeters() / DEEP_DIVE_CONSTANTS.STAGE_DEPTH_METERS)
    );

    const completedBySession = this.sessionManager.advanceTime(dt, this.currentStage);

    // Update typing stats & adaptive difficulty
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
    const timeScale = this.powerUpManager.getTimeScale();
    const magnetActive = this.powerUpManager.isActive('MAGNET_PULSE');
    const shieldActive = this.powerUpManager.isActive('HOLO_SHIELD');

    // Move underwater entities & check submarine collisions
    const { collisions, magnetizedPickups, despawned } = this.ocean.updateEntities(
      dt,
      timeScale,
      magnetActive,
      this.submarine.getX(),
      this.submarine.getY(),
      shieldActive
    );

    for (const pickup of magnetizedPickups) {
      if (this.typingEngine.getLockedTargetId() === pickup.id) {
        this.typingEngine.clearLock();
        this.emit({ type: 'TARGET_UNLOCKED', targetId: pickup.id });
      }
      this.applyEntityReward(pickup, stats.burstWpm, false);
    }

    for (const gone of despawned) {
      if (this.typingEngine.getLockedTargetId() === gone.id) {
        this.typingEngine.clearLock();
        this.emit({ type: 'TARGET_UNLOCKED', targetId: gone.id });
      }
    }

    for (const collision of collisions) {
      if (this.typingEngine.getLockedTargetId() === collision.entity.id) {
        this.typingEngine.clearLock();
        this.emit({ type: 'TARGET_UNLOCKED', targetId: collision.entity.id });
      }
      this.sessionManager.recordMiss();
      this.scoreManager.applyMissPenalty(stats.burstWpm);

      const damageResult = this.submarine.applyHullDamage(
        collision.hullDamage,
        shieldActive
      );
      if (shieldActive) {
        this.powerUpManager.deactivate('HOLO_SHIELD');
      }

      this.emit({
        type: 'TARGET_MISSED',
        target: collision.entity.target,
        shieldDamage: damageResult.actualDamage,
      });
      this.emit({
        type: 'DEEP_DIVE_HULL_HIT',
        damagePct: damageResult.actualDamage,
        hullPct: damageResult.hullPct,
        shielded: damageResult.shielded,
      });

      if (damageResult.destroyed && this.config.mode !== 'NEVER_STOP') {
        this.finishSession('HULL_DESTROYED', nowMs);
        return;
      }
    }

    // Update projectiles
    const activeTargets = this.ocean.getTargets();
    const hits = this.projectileManager.update(
      dt,
      (targetId) => {
        const found = activeTargets.find((t) => t.id === targetId);
        return found ? { x: found.x, y: found.y } : null;
      },
      activeTargets
    );
    for (const hit of hits) {
      this.emit({ type: 'PROJECTILE_HIT', hit });
    }

    // Check mode completion (QUICK_PLAY timer or WAVE_CHALLENGE target stages)
    if (completedBySession) {
      this.stateManager.complete();
      this.finishSession('COMPLETED', nowMs);
      return;
    }

    // Spawn new entities
    const spawned = this.ocean.tickSpawning(
      dt,
      this.config.contentCategory,
      this.config.difficulty,
      diffParams,
      this.submarine.getOxygenPct(),
      this.submarine.getDepthMeters(),
      nowMs,
      this.rng
    );
    if (spawned) {
      this.emit({ type: 'TARGET_SPAWNED', target: spawned.target });
    }
  }

  public handleKey(key: string): void {
    if (this.destroyed || !this.config || !this.stateManager.isRunning()) {
      return;
    }

    const nowMs = this.clock.now();
    const prevLockedId = this.typingEngine.getLockedTargetId();
    const targets = this.ocean.getTargets();
    const outcome = this.typingEngine.processKey(key, targets, nowMs);
    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);

    switch (outcome.kind) {
      case 'IGNORED':
        return;
      case 'UNLOCKED':
        this.emit({ type: 'TARGET_UNLOCKED', targetId: outcome.targetId });
        return;
      case 'BACKSPACE':
        return;
      case 'MISTAKE':
        if (prevLockedId !== null && this.typingEngine.getLockedTargetId() === null) {
          this.emit({ type: 'TARGET_UNLOCKED', targetId: prevLockedId });
        }
        this.scoreManager.applyMistakePenalty(stats.burstWpm);
        this.emit({
          type: 'KEY_MISTAKE',
          targetId: outcome.target?.id ?? null,
          char: outcome.char,
        });
        return;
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

        // Steer submarine smoothly toward locked target and emit sonar ring only on lock / completion
        this.submarine.steerToward(outcome.target.y);
        if (outcome.lockedNow || outcome.completed) {
          this.spawnSonarRing(
            this.submarine.getX() + 34,
            this.submarine.getY(),
            outcome.completed ? 120 : 65,
            outcome.completed ? '#2dd4bf' : '#38bdf8'
          );
        }

        const projectile = this.projectileManager.spawn({
          kind: outcome.completed ? 'EMP' : 'SONAR',
          startX: this.submarine.getX() + 34,
          startY: this.submarine.getY(),
          targetX: outcome.target.x,
          targetY: outcome.target.y,
          targetId: outcome.target.id,
          speed: outcome.completed ? 1200 : 980,
          radius: outcome.completed ? 7 : 4.5,
          damage: outcome.completed ? 2 : 1,
          splashRadius: outcome.completed ? 42 : 0,
          color: outcome.completed ? '#2dd4bf' : '#38bdf8',
        });
        if (projectile) {
          this.emit({ type: 'PROJECTILE_SPAWNED', projectile });
        }
        this.emit({
          type: 'DEEP_DIVE_SONAR_PING',
          x: this.submarine.getX() + 34,
          y: this.submarine.getY(),
        });

        if (outcome.completed) {
          const entity = this.ocean.removeById(outcome.target.id);
          if (entity) {
            this.applyEntityReward(entity, stats.burstWpm, true);
          }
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
    const elapsedSec = this.sessionManager.getElapsedSec();
    const stats = this.typingEngine.getStats(elapsedSec, nowMs);
    const lockedId = this.typingEngine.getLockedTargetId();
    const lockedEntity = lockedId !== null ? this.ocean.findById(lockedId) : undefined;
    const hull = Math.round(this.submarine.getHullPct());
    const oxygen = Math.round(this.submarine.getOxygenPct());
    const depth = Math.round(this.submarine.getDepthMeters());

    return {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory ?? 'mixed',
      state: this.stateManager.getState(),
      mode: this.config?.mode ?? 'ENDLESS',
      difficulty: this.config?.difficulty ?? 'NORMAL',
      wave: this.currentStage,
      score: this.scoreManager.getScore(),
      combo: this.scoreManager.getCombo(),
      maxCombo: this.scoreManager.getMaxCombo(),
      multiplier: this.scoreManager.getMultiplier(),
      shield: hull,
      maxShield: DEEP_DIVE_CONSTANTS.MAX_HULL,
      lives: Math.max(0, Math.ceil(hull / 34)),
      maxLives: 3,
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      mistakes: stats.mistakes,
      netWpm: stats.netWpm,
      rawWpm: stats.rawWpm,
      netCpm: stats.netCpm,
      accuracy: stats.accuracy,
      elapsedSec,
      timeRemainingSec: this.sessionManager.getTimeRemainingSec(),
      lockedTargetId: lockedId,
      oxygenPct: oxygen,
      depthMeters: depth,
      treasuresCollected: this.treasuresCollected,
      hullPct: hull,
      activePowerUps: this.powerUpManager.getHudPowerUps(),
      currentPrompt: lockedEntity?.target.word,
      currentPromptTypedIndex: lockedEntity?.target.typedIndex,
    };
  }

  public getTargets(): readonly TargetEntity[] {
    return this.ocean.getTargets();
  }

  public getRenderState(): GameSpecificRenderState {
    const snapshot = this.getSnapshot();
    const lockedId = this.typingEngine.getLockedTargetId();
    return {
      gameId: 'deep-dive',
      snapshot,
      depthMeters: this.submarine.getDepthMeters(),
      maxDepthMeters: this.submarine.getMaxDepthMeters(),
      oxygenPct: this.submarine.getOxygenPct(),
      hullPct: this.submarine.getHullPct(),
      treasuresCollected: this.treasuresCollected,
      zone: this.submarine.getZone(),
      stage: this.currentStage,
      totalStages: this.config?.targetWave ?? 5,
      submarine: this.submarine.getRenderState(this.powerUpManager.isActive('HOLO_SHIELD')),
      entities: this.ocean.getRenderEntities(lockedId),
      sonarRings: this.sonarRings.map((r) => ({ ...r })),
      targets: this.ocean.getTargets(),
      projectiles: this.projectileManager.getActiveProjectiles(),
    };
  }

  public getResult(): SessionResult | null {
    return this.finalResult;
  }

  public onEvent(listener: GameControllerEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private applyEntityReward(
    entity: DeepDiveInternalEntity,
    burstWpm: number,
    typedCompletion: boolean
  ): void {
    const scoreMult = this.powerUpManager.getScoreMultiplier();
    const award = this.scoreManager.awardTarget(entity.target, burstWpm, scoreMult);
    let totalPoints = award.pointsAwarded;

    if (typedCompletion) {
      this.sessionManager.recordWordDestroyed();
    }

    switch (entity.kind) {
      case 'OXYGEN_POD': {
        const restored = this.submarine.restoreOxygen(
          DEEP_DIVE_CONSTANTS.OXYGEN_POD_RESTORE_PCT
        );
        this.emit({
          type: 'DEEP_DIVE_OXYGEN_RESTORED',
          amountPct: restored,
          oxygenPct: this.submarine.getOxygenPct(),
        });
        break;
      }
      case 'SONAR_PING': {
        this.submarine.advanceDepth(DEEP_DIVE_CONSTANTS.SONAR_DEPTH_BOOST_METERS);
        break;
      }
      case 'TREASURE_CHEST': {
        this.treasuresCollected++;
        this.submarine.advanceDepth(DEEP_DIVE_CONSTANTS.TREASURE_DEPTH_BOOST_METERS);
        const bonus = this.scoreManager.awardBonusPoints(
          DEEP_DIVE_CONSTANTS.TREASURE_BONUS_POINTS * scoreMult
        );
        totalPoints += bonus;
        // Grant a helpful buff from treasure chest
        const chestPowerUp =
          DEEP_DIVE_POWERUPS[
            Math.floor(this.rng.next() * DEEP_DIVE_POWERUPS.length) %
              DEEP_DIVE_POWERUPS.length
          ]!;
        this.activatePowerUp(chestPowerUp);
        this.emit({
          type: 'DEEP_DIVE_TREASURE_UNLOCKED',
          bonusPoints: bonus,
          treasuresCollected: this.treasuresCollected,
        });
        break;
      }
      case 'POWER_UP': {
        const powerUpId = entity.powerUpId ?? 'OXYGEN_TANK';
        this.activatePowerUp(powerUpId);
        break;
      }
      default:
        break;
    }

    this.emit({
      type: 'TARGET_DESTROYED',
      target: entity.target,
      pointsAwarded: totalPoints,
      perfect: award.perfect,
    });
  }

  private activatePowerUp(powerUpId: PowerUpId): void {
    const activation = this.powerUpManager.activate(powerUpId);
    const def = PowerUpManager.getDefinition(powerUpId);
    this.emit({
      type: 'POWERUP_ACTIVATED',
      powerUpId,
      durationSec: def.durationSec,
    });

    if (powerUpId === 'OXYGEN_TANK') {
      const restored = this.submarine.restoreOxygen(
        DEEP_DIVE_CONSTANTS.OXYGEN_TANK_RESTORE_PCT
      );
      this.emit({
        type: 'DEEP_DIVE_OXYGEN_RESTORED',
        amountPct: restored,
        oxygenPct: this.submarine.getOxygenPct(),
      });
    } else if (powerUpId === 'SHIELD_REPAIR') {
      this.submarine.repairHull(DEEP_DIVE_CONSTANTS.SHIELD_REPAIR_PCT);
      this.powerUpManager.activate('HOLO_SHIELD');
    } else if (powerUpId === 'EMP_BLAST') {
      const cleared = this.ocean.clearHazards(this.typingEngine.getLockedTargetId());
      for (const hazard of cleared) {
        const bonus = this.scoreManager.awardBonusPoints(
          45 * this.powerUpManager.getScoreMultiplier()
        );
        this.emit({
          type: 'TARGET_DESTROYED',
          target: hazard.target,
          pointsAwarded: bonus,
          perfect: true,
        });
      }
      this.spawnSonarRing(this.submarine.getX(), this.submarine.getY(), 320, '#a855f7');
    } else if (!activation.isInstant) {
      // Timed buff (OVERDRIVE_2X, TIME_FREEZE, MAGNET_PULSE) handled by PowerUpManager
    }
  }

  private spawnSonarRing(x: number, y: number, maxRadius: number, color: string): void {
    if (this.sonarRings.length >= MAX_SONAR_RINGS) {
      this.sonarRings.shift();
    }
    this.sonarRings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      alpha: 0.9,
      color,
    });
  }

  private updateSonarRings(dt: number): void {
    for (let i = this.sonarRings.length - 1; i >= 0; i--) {
      const ring = this.sonarRings[i]!;
      ring.radius += 260 * dt;
      ring.alpha = Math.max(0, 1 - ring.radius / ring.maxRadius);
      if (ring.radius >= ring.maxRadius) {
        this.sonarRings.splice(i, 1);
      }
    }
  }

  private finishSession(outcome: SessionOutcome, nowMs: number): void {
    if (this.finalResult) {
      return;
    }
    this.loop?.stop();
    if (outcome === 'OXYGEN_DEPLETED' || outcome === 'HULL_DESTROYED') {
      this.stateManager.applyShieldDamage(100);
    }
    const elapsedSec = this.sessionManager.getElapsedSec();
    const stats = this.typingEngine.getStats(elapsedSec, nowMs);

    this.finalResult = {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory,
      mode: this.config?.mode ?? 'ENDLESS',
      outcome,
      score: this.scoreManager.getScore(),
      netWpm: stats.netWpm,
      rawWpm: stats.rawWpm,
      netCpm: stats.netCpm,
      accuracy: stats.accuracy,
      maxCombo: this.scoreManager.getMaxCombo(),
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      targetsMissed: this.sessionManager.getTargetsMissed(),
      mistakes: stats.mistakes,
      avgReactionMs: stats.avgReactionMs,
      durationSec: Math.round(elapsedSec * 10) / 10,
      timestamp: nowMs,
      gameMetrics: {
        maxDepthMeters: Math.round(this.submarine.getMaxDepthMeters()),
        treasuresCollected: this.treasuresCollected,
        maxWaveReached: this.currentStage,
      },
    };

    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    this.emit({ type: 'SESSION_ENDED', result: this.finalResult });
  }

  private emit(event: GameControllerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
