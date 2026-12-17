import { contentCategoryToWordPack, type GameId, type SessionResult } from '../../../shared/types';
import { PowerUpManager } from '../../combat/PowerUpManager';
import { ProjectileManager } from '../../combat/ProjectileManager';
import type { AmmoTier, PowerUpId, ProjectileKind } from '../../combat/types';
import { ENGINE_CONSTANTS } from '../../constants';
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
} from '../../core/IGameController';
import { SessionManager } from '../../core/SessionManager';
import { TargetGenerator } from '../../core/TargetGenerator';
import { TargetManager } from '../../core/TargetManager';
import { ScoreManager } from '../../scoring/ScoreManager';
import { TypingEngine } from '../../typing/TypingEngine';
import type {
  EngineClock,
  EngineLifecycleState,
  RandomGenerator,
  TargetEntity,
} from '../../types';
import { WordBank } from '../../words/WordBank';

const defaultClock: EngineClock = {
  now: () => Date.now(),
};

const defaultRng: RandomGenerator = {
  next: () => Math.random(),
};

interface AmmoSpec {
  tier: AmmoTier;
  kind: ProjectileKind;
  speed: number;
  radius: number;
  damage: number;
  splashRadius: number;
  pierceCount: number;
  color: string;
}

const AMMO_SPECS: Record<AmmoTier, AmmoSpec> = {
  1: {
    tier: 1,
    kind: 'BOLT',
    speed: 1150,
    radius: 4,
    damage: 1,
    splashRadius: 0,
    pierceCount: 0,
    color: '#22d3ee',
  },
  2: {
    tier: 2,
    kind: 'PLASMA',
    speed: 1250,
    radius: 5.5,
    damage: 1,
    splashRadius: 48,
    pierceCount: 0,
    color: '#a855f7',
  },
  3: {
    tier: 3,
    kind: 'HEAVY',
    speed: 1350,
    radius: 7,
    damage: 2,
    splashRadius: 72,
    pierceCount: 1,
    color: '#fb923c',
  },
  4: {
    tier: 4,
    kind: 'EMP',
    speed: 1500,
    radius: 8.5,
    damage: 2,
    splashRadius: 100,
    pierceCount: 2,
    color: '#fbbf24',
  },
};

const BONUS_POWERUPS: readonly PowerUpId[] = [
  'OVERDRIVE_2X',
  'RAPID_CANNON',
  'TIME_FREEZE',
  'EMP_BLAST',
];

export function computeAmmoTierForCombo(combo: number): AmmoTier {
  if (combo >= 50) {
    return 4;
  }
  if (combo >= 25) {
    return 3;
  }
  if (combo >= 10) {
    return 2;
  }
  return 1;
}

export class TypingArenaController implements IGameController {
  public readonly gameId: GameId = 'typing-arena';

  private readonly wordBank: WordBank;
  private readonly scheduler?: FrameScheduler;
  private readonly listeners = new Set<GameControllerEventListener>();
  private readonly projectileManager = new ProjectileManager();
  private readonly powerUpManager = new PowerUpManager();

  private config: GameRunConfig | null = null;
  private clock: EngineClock = defaultClock;
  private rng: RandomGenerator = defaultRng;
  private stateManager = new GameStateManager();
  private sessionManager = new SessionManager('QUICK_PLAY');
  private difficultyManager = new DifficultyManager('NORMAL', 'QUICK_PLAY');
  private targetManager = new TargetManager(new TargetGenerator('mixed'));
  private typingEngine = new TypingEngine({ allowBackspace: true });
  private scoreManager = new ScoreManager();
  private loop: GameLoop | null = null;

  private spawnTimerSec = 0;
  private currentAmmoTier: AmmoTier = 1;
  private finalResult: SessionResult | null = null;
  private destroyed = false;

  constructor(wordBank: WordBank = new WordBank(), scheduler?: FrameScheduler) {
    this.wordBank = wordBank;
    this.scheduler = scheduler;
  }

  public initialize(config: GameRunConfig): void {
    if (this.destroyed) {
      throw new Error('Cannot initialize a destroyed TypingArenaController');
    }
    this.loop?.stop();

    this.config = config;
    this.clock = config.clock ?? defaultClock;
    this.rng = config.rng ?? defaultRng;

    const wordPack = contentCategoryToWordPack(config.contentCategory);
    this.stateManager = new GameStateManager(
      ENGINE_CONSTANTS.DEFAULT_MAX_SHIELD,
      ENGINE_CONSTANTS.DEFAULT_LIVES
    );
    this.sessionManager = new SessionManager(config.mode, config.durationSec, config.targetWave);
    this.difficultyManager = new DifficultyManager(config.difficulty, config.mode);
    this.targetManager = new TargetManager(new TargetGenerator(wordPack, this.wordBank));
    this.typingEngine = new TypingEngine({ allowBackspace: config.allowBackspace ?? true });
    this.scoreManager = new ScoreManager();
    this.loop = new GameLoop((dt) => this.tick(dt), this.clock, this.scheduler);

    this.resetCombatState();
  }

  public start(startLoop: boolean = false): void {
    if (this.destroyed) {
      return;
    }
    const config = this.requireConfig();
    this.resetAll();
    this.stateManager.start();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });

    this.spawnTarget();
    this.spawnTimerSec = 0;

    if (startLoop && this.loop) {
      this.loop.start();
    }
    void config;
  }

  public pause(): boolean {
    if (this.destroyed || !this.stateManager.pause()) {
      return false;
    }
    this.loop?.stop();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    return true;
  }

  public resume(startLoop: boolean = false): boolean {
    if (this.destroyed || !this.stateManager.resume()) {
      return false;
    }
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    if (startLoop && this.loop) {
      this.loop.start();
    }
    return true;
  }

  public stop(): void {
    if (this.destroyed) {
      return;
    }
    this.loop?.stop();
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.stateManager.reset();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
  }

  public finish(): void {
    if (this.destroyed || !this.stateManager.complete()) {
      return;
    }
    this.finishSession('COMPLETED', this.clock.now());
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.loop?.stop();
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.listeners.clear();
  }

  public tick(rawDt: number): void {
    if (this.destroyed || !this.stateManager.isRunning()) {
      return;
    }

    if (!Number.isFinite(rawDt) || rawDt <= 0) {
      return;
    }
    const dt = Math.min(rawDt, ENGINE_CONSTANTS.MAX_DELTA_SEC);

    const config = this.requireConfig();
    const nowMs = this.clock.now();

    // Update active power-ups and emit expirations
    const expiredPowerUps = this.powerUpManager.update(dt);
    for (const powerUpId of expiredPowerUps) {
      this.emit({ type: 'POWERUP_EXPIRED', powerUpId });
    }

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

    // Advance targets scaled by TIME_FREEZE power-up
    const timeScale = this.powerUpManager.getTimeScale();
    const breached = this.targetManager.updateMovement(dt * timeScale);
    for (const target of breached) {
      if (this.typingEngine.getLockedTargetId() === target.id) {
        this.typingEngine.clearLock();
        this.emit({ type: 'TARGET_UNLOCKED', targetId: target.id });
      }
      this.sessionManager.recordMiss();
      this.scoreManager.applyMissPenalty(stats.burstWpm);
      this.syncAmmoTier();

      const damage = this.targetManager.getShieldDamage(target);
      if (config.mode === 'NEVER_STOP') {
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

    // Advance physical projectiles and resolve impacts + piercing + splash knockback
    const activeTargets = this.targetManager.getTargets();
    const hits = this.projectileManager.update(
      dt,
      (targetId) => {
        const target = activeTargets.find((t) => t.id === targetId);
        return target ? { x: target.x, y: target.y } : null;
      },
      activeTargets
    );

    for (const hit of hits) {
      this.emit({ type: 'PROJECTILE_HIT', hit });
      if (hit.splashRadius > 0) {
        this.applySplashKnockback(hit.x, hit.y, hit.splashRadius, hit.targetId);
      }
    }

    if (completedByTime) {
      this.stateManager.complete();
      this.finishSession('COMPLETED', nowMs);
      return;
    }

    // Spawn new targets on interval (slowed slightly during TIME_FREEZE)
    this.spawnTimerSec += dt * timeScale;
    if (this.spawnTimerSec >= diffParams.spawnIntervalSec) {
      this.spawnTimerSec -= diffParams.spawnIntervalSec;
      this.spawnTarget();
    }
  }

  public handleKey(key: string): void {
    if (this.destroyed || !this.stateManager.isRunning()) {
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
        this.syncAmmoTier();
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

        this.spawnProjectileForHit(outcome.target, outcome.completed);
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
          const reward = this.scoreManager.awardTarget(
            outcome.target,
            stats.burstWpm,
            this.powerUpManager.getScoreMultiplier()
          );

          this.syncAmmoTier();

          this.emit({
            type: 'TARGET_DESTROYED',
            target: outcome.target,
            pointsAwarded: reward.pointsAwarded,
            perfect: reward.perfect,
          });

          if (outcome.target.kind === 'BONUS') {
            this.stateManager.restoreShield(ENGINE_CONSTANTS.SHIELD_REWARD_BONUS);
            this.triggerBonusPowerUp();
          } else if (reward.combo > 0 && reward.combo % 15 === 0) {
            this.activatePowerUp(reward.combo % 30 === 0 ? 'OVERDRIVE_2X' : 'RAPID_CANNON');
          }

          if (this.targetManager.getTargets().length === 0) {
            this.spawnTarget();
            this.spawnTimerSec = 0;
          }
        }
        return;
      }
    }
  }

  public activatePowerUp(powerUpId: PowerUpId, durationOverrideSec?: number): void {
    if (this.destroyed || !this.stateManager.isRunning()) {
      return;
    }
    const result = this.powerUpManager.activate(powerUpId, durationOverrideSec);
    if (!result.activated) {
      return;
    }

    if (powerUpId === 'SHIELD_REPAIR') {
      this.stateManager.restoreShield(25);
    } else if (powerUpId === 'EMP_BLAST') {
      this.applyEmpShockwave();
    }

    const durationSec = result.activePowerUp?.durationSec ?? 0;
    this.emit({ type: 'POWERUP_ACTIVATED', powerUpId, durationSec });
  }

  public getAmmoTier(): AmmoTier {
    return this.currentAmmoTier;
  }

  public getState(): EngineLifecycleState {
    return this.stateManager.getState();
  }

  public getTargets(): readonly TargetEntity[] {
    return this.targetManager.getTargets();
  }

  public getSnapshot(): GameHudSnapshot {
    const config = this.config;
    const nowMs = this.clock.now();
    const elapsedSec = this.sessionManager.getElapsedSec();
    const stats = this.typingEngine.getStats(elapsedSec, nowMs);
    const diffParams = this.difficultyManager.getParameters(elapsedSec);
    const lockedId = this.typingEngine.getLockedTargetId();
    const lockedTarget =
      lockedId !== null ? this.targetManager.getTargets().find((t) => t.id === lockedId) ?? null : null;

    return {
      gameId: this.gameId,
      contentCategory: config?.contentCategory ?? 'mixed',
      state: this.stateManager.getState(),
      mode: config?.mode ?? 'QUICK_PLAY',
      difficulty: config?.difficulty ?? 'NORMAL',
      wave: diffParams.wave,
      score: this.scoreManager.getScore(),
      combo: this.scoreManager.getCombo(),
      maxCombo: this.scoreManager.getMaxCombo(),
      multiplier: this.scoreManager.getMultiplier() * this.powerUpManager.getScoreMultiplier(),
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
      lockedTargetId: lockedId,
      activePowerUps: this.powerUpManager.getHudPowerUps(),
      ammoTier: this.currentAmmoTier,
      currentPrompt: lockedTarget?.word,
      currentPromptTypedIndex: lockedTarget?.typedIndex,
    };
  }

  public getRenderState(): GameSpecificRenderState {
    return {
      gameId: 'typing-arena',
      snapshot: this.getSnapshot(),
      targets: this.targetManager.getTargets(),
      projectiles: this.projectileManager.getActiveProjectiles(),
      ammoTier: this.currentAmmoTier,
    };
  }

  public getResult(): SessionResult | null {
    return this.finalResult;
  }

  public onEvent(listener: GameControllerEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private requireConfig(): GameRunConfig {
    if (!this.config) {
      throw new Error('TypingArenaController must be initialized before use');
    }
    return this.config;
  }

  private spawnTarget(): void {
    const diffParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const spawned = this.targetManager.spawnIfReady(diffParams, this.clock.now(), this.rng);
    if (spawned) {
      this.emit({ type: 'TARGET_SPAWNED', target: spawned });
    }
  }

  private spawnProjectileForHit(target: TargetEntity, isFinishingShot: boolean): void {
    const spec = AMMO_SPECS[this.currentAmmoTier];
    const rapidBoost = this.powerUpManager.isActive('RAPID_CANNON') ? 1.45 : 1;

    const projectile = this.projectileManager.spawn({
      kind: spec.kind,
      startX: ENGINE_CONSTANTS.ARENA_WIDTH / 2,
      startY: ENGINE_CONSTANTS.DEFENSE_LINE_Y - 14,
      targetX: target.x,
      targetY: target.y,
      targetId: target.id,
      speed: spec.speed * rapidBoost,
      radius: isFinishingShot ? spec.radius + 1.5 : Math.max(3, spec.radius - 1),
      damage: isFinishingShot ? spec.damage : 1,
      splashRadius: isFinishingShot ? spec.splashRadius : 0,
      pierceCount: isFinishingShot ? spec.pierceCount : 0,
      color: spec.color,
    });

    if (projectile) {
      this.emit({ type: 'PROJECTILE_SPAWNED', projectile });
    }
  }

  private applySplashKnockback(
    hitX: number,
    hitY: number,
    splashRadius: number,
    excludeTargetId: number | null
  ): void {
    const targets = this.targetManager.getTargets();
    for (const target of targets) {
      if (target.id === excludeTargetId) {
        continue;
      }
      const dist = Math.hypot(target.x - hitX, target.y - hitY);
      if (dist <= splashRadius + 28) {
        target.y = Math.max(ENGINE_CONSTANTS.SPAWN_Y, target.y - 24);
      }
    }
  }

  private applyEmpShockwave(): void {
    const targets = this.targetManager.getTargets();
    for (const target of targets) {
      target.y = Math.max(ENGINE_CONSTANTS.SPAWN_Y, target.y - 140);
    }
  }

  private triggerBonusPowerUp(): void {
    if (this.stateManager.getShield() < this.stateManager.getMaxShield() * 0.6) {
      this.activatePowerUp('SHIELD_REPAIR');
      return;
    }
    const idx = Math.min(
      BONUS_POWERUPS.length - 1,
      Math.floor(this.rng.next() * BONUS_POWERUPS.length)
    );
    const chosen = BONUS_POWERUPS[idx] ?? 'OVERDRIVE_2X';
    this.activatePowerUp(chosen);
  }

  private syncAmmoTier(): void {
    const nextTier = computeAmmoTierForCombo(this.scoreManager.getCombo());
    if (nextTier !== this.currentAmmoTier) {
      this.currentAmmoTier = nextTier;
      this.emit({ type: 'AMMO_TIER_CHANGED', ammoTier: nextTier });
    }
  }

  private finishSession(outcome: 'COMPLETED' | 'SHIELD_DEPLETED', nowMs: number): void {
    this.loop?.stop();
    const config = this.requireConfig();
    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const baseResult = this.sessionManager.buildResult(
      outcome,
      this.scoreManager.getScore(),
      this.scoreManager.getMaxCombo(),
      stats,
      nowMs
    );
    this.finalResult = {
      ...baseResult,
      gameId: this.gameId,
      contentCategory: config.contentCategory,
    };
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    this.emit({ type: 'SESSION_ENDED', result: this.finalResult });
  }

  private resetCombatState(): void {
    this.finalResult = null;
    this.spawnTimerSec = 0;
    this.currentAmmoTier = 1;
    this.projectileManager.clear();
    this.powerUpManager.clear();
  }

  private resetAll(): void {
    this.loop?.stop();
    this.resetCombatState();
    this.stateManager.reset();
    this.sessionManager.reset();
    this.difficultyManager.reset();
    this.targetManager.reset();
    this.typingEngine.reset();
    this.scoreManager.reset();
  }

  private emit(event: GameControllerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
