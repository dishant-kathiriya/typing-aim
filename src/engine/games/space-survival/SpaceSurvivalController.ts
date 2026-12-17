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
  GameControllerEvent,
  GameControllerEventListener,
  GameHudSnapshot,
  GameRunConfig,
  GameSpecificRenderState,
  IGameController,
  SpaceAbilityRenderState,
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
import { ShipSystems } from './ShipSystems';
import { SpaceWaveDirector } from './SpaceWaveDirector';
import {
  SPACE_ABILITIES,
  SPACE_SURVIVAL_CONSTANTS,
  type SpaceAbilityDefinition,
  type SpaceThreatInternalEntity,
} from './types';

const defaultClock: EngineClock = {
  now: () => Date.now(),
};

const defaultRng: RandomGenerator = {
  next: () => Math.random(),
};

export class SpaceSurvivalController implements IGameController {
  public readonly gameId: GameId = 'space-survival';

  private readonly contentEngine: ContentEngine;
  private readonly scheduler?: FrameScheduler;
  private readonly listeners = new Set<GameControllerEventListener>();
  private readonly projectileManager = new ProjectileManager();
  private readonly powerUpManager = new PowerUpManager();
  private readonly ship = new ShipSystems();
  private readonly waveDirector: SpaceWaveDirector;

  private config: GameRunConfig | null = null;
  private clock: EngineClock = defaultClock;
  private rng: RandomGenerator = defaultRng;
  private stateManager = new GameStateManager(100, 1);
  private sessionManager = new SessionManager('WAVE_CHALLENGE');
  private difficultyManager = new DifficultyManager('NORMAL', 'WAVE_CHALLENGE');
  private typingEngine = new TypingEngine({ allowBackspace: true });
  private scoreManager = new ScoreManager();
  private loop: GameLoop | null = null;

  private abilityIndex = 0;
  private abilityPrompt: string = SPACE_ABILITIES[0]!.commandPrompt;
  private abilityTypedIndex = 0;
  private abilityCooldownSec = 0;
  private abilityLockableAtMs = 0;

  private finalResult: SessionResult | null = null;
  private destroyed = false;

  constructor(contentEngine: ContentEngine = new ContentEngine(), scheduler?: FrameScheduler) {
    this.contentEngine = contentEngine;
    this.scheduler = scheduler;
    this.waveDirector = new SpaceWaveDirector(this.contentEngine);
  }

  public initialize(config: GameRunConfig): void {
    if (this.destroyed) {
      throw new Error('Cannot initialize a destroyed SpaceSurvivalController');
    }
    this.loop?.stop();

    this.config = config;
    this.clock = config.clock ?? defaultClock;
    this.rng = config.rng ?? defaultRng;
    this.stateManager = new GameStateManager(100, 1);
    const durationSec =
      config.mode === 'QUICK_PLAY' && (!Number.isFinite(config.durationSec) || config.durationSec <= 0)
        ? SPACE_SURVIVAL_CONSTANTS.DEFAULT_QUICK_PLAY_SEC
        : config.durationSec;
    const targetWave =
      config.mode === 'WAVE_CHALLENGE' && (!Number.isFinite(config.targetWave) || config.targetWave <= 0)
        ? SPACE_SURVIVAL_CONSTANTS.DEFAULT_TARGET_WAVES
        : config.targetWave;

    this.sessionManager = new SessionManager(config.mode, durationSec, targetWave);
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
    this.waveDirector.startWave(
      1,
      this.config.contentCategory,
      this.config.difficulty,
      diffParams,
      this.clock.now(),
      this.rng,
      this.ship.getX(),
      this.ship.getY(),
      this.getActiveAbilityFirstChar()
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
    this.stateManager.reset();
    this.sessionManager.reset();
    this.scoreManager.reset();
    this.typingEngine.reset();
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.ship.reset();
    this.waveDirector.reset();
    this.abilityIndex = 0;
    this.abilityPrompt = SPACE_ABILITIES[0]!.commandPrompt;
    this.abilityTypedIndex = 0;
    this.abilityCooldownSec = 0;
    this.abilityLockableAtMs = this.clock.now();
    this.finalResult = null;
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
    this.projectileManager.clear();
    this.powerUpManager.clear();
    this.waveDirector.reset();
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

    // Ability cooldown
    if (this.abilityCooldownSec > 0) {
      this.abilityCooldownSec = Math.max(0, this.abilityCooldownSec - dt);
    }

    // Update ship & auto-turret drone
    const rapidActive = this.powerUpManager.isActive('RAPID_CANNON');
    const { autoTurretReady } = this.ship.update(dt, rapidActive);
    if (autoTurretReady) {
      this.fireAutoTurretDrone(nowMs);
    }

    // Update projectiles
    const hits = this.projectileManager.update(dt, (targetId) => {
      const threat = this.waveDirector.findThreatById(targetId);
      return threat ? { x: threat.x, y: threat.y } : null;
    });
    for (const hit of hits) {
      this.emit({ type: 'PROJECTILE_HIT', hit });
    }

    // Update threats & collisions
    const diffParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const timeFreeze = this.powerUpManager.isActive('TIME_FREEZE');
    const magnetActive = this.powerUpManager.isActive('MAGNET_PULSE');

    const { waveCleared, collidedThreats, magnetCollected } = this.waveDirector.update(
      dt,
      this.ship.getX(),
      this.ship.getY(),
      this.config.contentCategory,
      this.config.difficulty,
      diffParams,
      nowMs,
      this.rng,
      timeFreeze,
      magnetActive,
      this.getActiveAbilityFirstChar()
    );

    // Handle magnet-collected pickups
    for (const pickup of magnetCollected) {
      this.handleThreatDestroyed(pickup, false, nowMs, false);
    }

    // Handle collisions
    const neverStop = this.config.mode === 'NEVER_STOP';
    for (const threat of collidedThreats) {
      if (this.typingEngine.getLockedTargetId() === threat.id) {
        this.typingEngine.clearLock();
      }
      if (threat.kind === 'UPGRADE_BEACON' || threat.kind === 'POWER_UP') {
        continue;
      }

      this.sessionManager.recordMiss();
      const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
      this.scoreManager.applyMissPenalty(stats.burstWpm);
      const baseDmg =
        threat.kind === 'ASTEROID_LARGE'
          ? 30
          : threat.kind === 'ENEMY_FIGHTER'
            ? 25
            : threat.kind === 'PLASMA_BOLT'
              ? 15
              : 20;
      const outcome = this.ship.applyIncomingDamage(baseDmg, neverStop);
      this.emit({
        type: 'SPACE_HULL_HIT',
        damagePct: outcome.damagePct,
        hullPct: outcome.hullPct,
        shieldPct: outcome.shieldPct,
        evaded: outcome.evaded,
        shieldAbsorbed: outcome.shieldAbsorbed,
      });

      if (outcome.hullDestroyed) {
        this.finishSession('HULL_DESTROYED', nowMs);
        return;
      }
    }

    // Update session timer & check mode completion
    const completedBySession = this.sessionManager.advanceTime(dt, this.waveDirector.getWave());
    if (completedBySession && (this.config.mode === 'QUICK_PLAY' || this.config.mode === 'WAVE_CHALLENGE')) {
      this.finishSession('COMPLETED', nowMs);
      return;
    }

    // Wave progression
    if (waveCleared) {
      const completedWave = this.waveDirector.getWave();
      const targetWaves = Math.max(1, this.config.targetWave);
      if (this.config.mode === 'WAVE_CHALLENGE' && completedWave >= targetWaves) {
        this.finishSession('COMPLETED', nowMs);
        return;
      }
      const nextWave = completedWave + 1;
      this.waveDirector.startWave(
        nextWave,
        this.config.contentCategory,
        this.config.difficulty,
        diffParams,
        nowMs,
        this.rng,
        this.ship.getX(),
        this.ship.getY(),
        this.getActiveAbilityFirstChar()
      );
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
        this.syncTypedIndicesFromTargets(targetList);
        return;
      case 'BACKSPACE':
        this.syncTypedIndicesFromTargets(targetList);
        return;
      case 'MISTAKE': {
        this.syncTypedIndicesFromTargets(targetList);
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
        this.syncTypedIndicesFromTargets(targetList);

        // Ability Slot hit
        if (outcome.target.id === SPACE_SURVIVAL_CONSTANTS.ABILITY_TARGET_ID) {
          this.emit({
            type: 'KEY_HIT',
            targetId: outcome.target.id,
            char: outcome.char,
            typedIndex: outcome.target.typedIndex,
          });
          if (outcome.completed) {
            this.activateCurrentAbility(nowMs);
          }
          return;
        }

        const threat = this.waveDirector.findThreatById(outcome.target.id);
        if (!threat) {
          return;
        }

        this.ship.aimAt(threat.x, threat.y);
        this.spawnPlayerProjectile(threat, outcome.completed);
        this.emit({
          type: 'KEY_HIT',
          targetId: threat.id,
          char: outcome.char,
          typedIndex: outcome.target.typedIndex,
        });

        if (outcome.completed) {
          this.waveDirector.removeThreatById(threat.id);
          this.handleThreatDestroyed(threat, !threat.hadMistake, nowMs, true);
        }
        return;
      }
    }
  }

  private spawnPlayerProjectile(threat: SpaceThreatInternalEntity, isPayload: boolean): void {
    const sx = this.ship.getX();
    const sy = this.ship.getY();
    const rapid = this.powerUpManager.isActive('RAPID_CANNON');
    const tier = this.ship.getWeaponTier();
    const baseSpeed = rapid ? 1320 : 1020;

    if (!isPayload) {
      const p = this.projectileManager.spawn({
        kind: 'BOLT',
        startX: sx,
        startY: sy,
        targetX: threat.x,
        targetY: threat.y,
        targetId: threat.id,
        speed: baseSpeed,
        color: '#22d3ee',
      });
      if (p) {
        this.emit({ type: 'PROJECTILE_SPAWNED', projectile: { ...p } });
      }
      return;
    }

    const angle = Math.atan2(threat.y - sy, threat.x - sx);
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);

    if (tier === 1) {
      const p = this.projectileManager.spawn({
        kind: 'PLASMA',
        startX: sx,
        startY: sy,
        targetX: threat.x,
        targetY: threat.y,
        targetId: threat.id,
        speed: baseSpeed,
        damage: 2,
        splashRadius: 28,
        color: '#a855f7',
      });
      if (p) this.emit({ type: 'PROJECTILE_SPAWNED', projectile: { ...p } });
    } else if (tier === 2) {
      for (const offset of [-10, 10]) {
        const p = this.projectileManager.spawn({
          kind: 'PLASMA',
          startX: sx + perpX * offset,
          startY: sy + perpY * offset,
          targetX: threat.x,
          targetY: threat.y,
          targetId: threat.id,
          speed: baseSpeed,
          damage: 2,
          splashRadius: 34,
          color: '#22d3ee',
        });
        if (p) this.emit({ type: 'PROJECTILE_SPAWNED', projectile: { ...p } });
      }
    } else {
      // Tier 3 (Spread Cannon) & Tier 4 (Auto-Turret Drone)
      for (const spread of [-0.14, 0, 0.14]) {
        const a = angle + spread;
        const dist = Math.max(80, Math.hypot(threat.x - sx, threat.y - sy));
        const p = this.projectileManager.spawn({
          kind: spread === 0 ? 'HEAVY' : 'PLASMA',
          startX: sx,
          startY: sy,
          targetX: sx + Math.cos(a) * dist,
          targetY: sy + Math.sin(a) * dist,
          targetId: spread === 0 ? threat.id : null,
          speed: baseSpeed * 1.05,
          damage: 3,
          splashRadius: 42,
          color: spread === 0 ? '#fbbf24' : '#a855f7',
        });
        if (p) this.emit({ type: 'PROJECTILE_SPAWNED', projectile: { ...p } });
      }
    }
  }

  private fireAutoTurretDrone(nowMs: number): void {
    const threats = this.waveDirector.getThreats();
    if (threats.length === 0) {
      return;
    }

    let nearest: SpaceThreatInternalEntity | null = null;
    let bestDist = Infinity;
    const sx = this.ship.getX();
    const sy = this.ship.getY();

    for (let i = 0; i < threats.length; i++) {
      const t = threats[i]!;
      if (t.kind === 'UPGRADE_BEACON' || t.kind === 'POWER_UP') {
        continue;
      }
      const d = Math.hypot(t.x - sx, t.y - sy);
      if (d < bestDist) {
        bestDist = d;
        nearest = t;
      }
    }

    if (!nearest) {
      return;
    }

    const dronePos = this.ship.getDronePosition();
    const p = this.projectileManager.spawn({
      kind: 'BOLT',
      startX: dronePos.x,
      startY: dronePos.y,
      targetX: nearest.x,
      targetY: nearest.y,
      targetId: nearest.id,
      speed: 1200,
      color: '#4ade80',
    });
    if (p) {
      this.emit({ type: 'PROJECTILE_SPAWNED', projectile: { ...p } });
    }

    nearest.hp -= 1;
    if (nearest.hp <= 0) {
      if (this.typingEngine.getLockedTargetId() === nearest.id) {
        this.typingEngine.clearLock();
      }
      this.waveDirector.removeThreatById(nearest.id);
      this.handleThreatDestroyed(nearest, false, nowMs, false);
    }
  }

  private handleThreatDestroyed(
    threat: SpaceThreatInternalEntity,
    perfect: boolean,
    nowMs: number,
    allowSplit: boolean
  ): void {
    if (!this.config) {
      return;
    }

    const stats = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const overdriveMult = this.powerUpManager.getScoreMultiplier();
    const targetEntity = this.toTargetEntity(threat);
    const scoreResult = this.scoreManager.awardTarget(
      targetEntity,
      stats.burstWpm,
      overdriveMult
    );
    this.sessionManager.recordWordDestroyed();

    if (threat.kind === 'UPGRADE_BEACON') {
      const upgrade = this.ship.upgradeWeapon();
      if (upgrade.upgraded) {
        this.emit({
          type: 'SPACE_WEAPON_UPGRADED',
          weaponTier: upgrade.tier,
          weaponUpgrade: upgrade.id,
        });
      } else {
        const recharged = this.ship.rechargeShield(25);
        this.emit({
          type: 'SPACE_SHIELD_RECHARGED',
          amountPct: recharged,
          shieldPct: Math.round(this.ship.getShield()),
        });
      }
    } else if (threat.kind === 'POWER_UP' && threat.powerUpId) {
      this.activatePowerUp(threat.powerUpId, nowMs);
    } else if (allowSplit && threat.kind === 'ASTEROID_LARGE') {
      const children = this.waveDirector.splitLargeAsteroid(
        threat,
        this.config.contentCategory,
        this.config.difficulty,
        nowMs,
        this.rng,
        this.ship.getX(),
        this.ship.getY(),
        this.getActiveAbilityFirstChar()
      );
      if (children.length > 0) {
        this.emit({
          type: 'SPACE_ASTEROID_SPLIT',
          x: threat.x,
          y: threat.y,
          childCount: children.length,
        });
      }
    }

    this.emit({
      type: 'TARGET_DESTROYED',
      target: targetEntity,
      pointsAwarded: scoreResult.pointsAwarded,
      perfect,
    });
  }

  private activatePowerUp(powerUpId: PowerUpId, nowMs: number): void {
    const res = this.powerUpManager.activate(powerUpId);
    const duration = res.activePowerUp?.durationSec ?? 0;
    this.emit({ type: 'POWERUP_ACTIVATED', powerUpId, durationSec: duration });

    if (powerUpId === 'SHIELD_REPAIR') {
      const gained = this.ship.rechargeShield(25);
      this.emit({
        type: 'SPACE_SHIELD_RECHARGED',
        amountPct: gained,
        shieldPct: Math.round(this.ship.getShield()),
      });
    } else if (powerUpId === 'EMP_BLAST') {
      this.executeEmpNova(nowMs);
    }
  }

  private activateCurrentAbility(nowMs: number): void {
    const def = this.getCurrentAbilityDef();
    this.abilityTypedIndex = 0;
    this.abilityCooldownSec = SPACE_SURVIVAL_CONSTANTS.ABILITY_COOLDOWN_SEC;

    switch (def.abilityId) {
      case 'SHIELD_RECHARGE': {
        const gained = this.ship.rechargeShield(SPACE_SURVIVAL_CONSTANTS.SHIELD_RECHARGE_AMOUNT);
        this.emit({
          type: 'SPACE_SHIELD_RECHARGED',
          amountPct: gained,
          shieldPct: Math.round(this.ship.getShield()),
        });
        break;
      }
      case 'EMP_NOVA':
        this.executeEmpNova(nowMs);
        break;
      case 'AFTERBURNER_DODGE':
        this.ship.triggerAfterburnerDodge(this.rng);
        break;
    }

    this.emit({
      type: 'SPACE_ABILITY_ACTIVATED',
      abilityId: def.abilityId,
      label: def.label,
    });

    // Rotate to next ability prompt
    this.abilityIndex = (this.abilityIndex + 1) % SPACE_ABILITIES.length;
    this.abilityPrompt = SPACE_ABILITIES[this.abilityIndex]!.commandPrompt;
    this.abilityLockableAtMs = nowMs;
  }

  private executeEmpNova(nowMs: number): void {
    this.ship.triggerEmpFlash();
    const cleared = this.waveDirector.applyEmpNova(this.ship.getX(), this.ship.getY());
    const lockedId = this.typingEngine.getLockedTargetId();
    for (const threat of cleared) {
      if (lockedId === threat.id) {
        this.typingEngine.clearLock();
      }
      this.handleThreatDestroyed(threat, false, nowMs, false);
    }
  }

  private getCurrentAbilityDef(): SpaceAbilityDefinition {
    return SPACE_ABILITIES[this.abilityIndex % SPACE_ABILITIES.length]!;
  }

  private getActiveAbilityFirstChar(): string | null {
    if (this.abilityCooldownSec > 0) {
      return null;
    }
    return this.abilityPrompt[0] ?? null;
  }

  private buildTypingTargets(): TargetEntity[] {
    const targets: TargetEntity[] = this.waveDirector.getThreats().map((t) => this.toTargetEntity(t));
    if (this.abilityCooldownSec <= 0 && this.abilityPrompt.length > 0) {
      targets.push({
        id: SPACE_SURVIVAL_CONSTANTS.ABILITY_TARGET_ID,
        word: this.abilityPrompt,
        typedIndex: this.abilityTypedIndex,
        x: this.ship.getX(),
        y: this.ship.getY() + 62,
        speed: 0,
        kind: 'BONUS',
        hadMistake: false,
        spawnedAtMs: this.abilityLockableAtMs,
        lockableAtMs: this.abilityLockableAtMs,
      });
    }
    return targets;
  }

  private syncTypedIndicesFromTargets(targets: readonly TargetEntity[]): void {
    const lockedId = this.typingEngine.getLockedTargetId();
    for (const target of targets) {
      if (target.id === SPACE_SURVIVAL_CONSTANTS.ABILITY_TARGET_ID) {
        this.abilityTypedIndex = target.typedIndex;
        continue;
      }
      const threat = this.waveDirector.findThreatById(target.id);
      if (threat) {
        threat.typedIndex = target.typedIndex;
        threat.hadMistake = target.hadMistake;
        threat.locked = lockedId === threat.id;
      }
    }
  }

  private toTargetEntity(t: SpaceThreatInternalEntity): TargetEntity {
    return {
      id: t.id,
      word: t.prompt,
      typedIndex: t.typedIndex,
      x: t.x,
      y: t.y,
      speed: t.speed,
      kind:
        t.kind === 'UPGRADE_BEACON' || t.kind === 'POWER_UP'
          ? 'BONUS'
          : t.kind === 'ENEMY_FIGHTER' || t.kind === 'PLASMA_BOLT'
            ? 'FAST'
            : 'STANDARD',
      hadMistake: t.hadMistake,
      spawnedAtMs: t.spawnedAtMs,
      lockableAtMs: t.lockableAtMs,
    };
  }

  private finishSession(outcome: SessionOutcome, nowMs: number): void {
    if (this.finalResult) {
      return;
    }
    this.loop?.stop();
    if (outcome === 'HULL_DESTROYED') {
      this.stateManager.applyShieldDamage(100);
    } else {
      this.stateManager.complete();
    }

    const elapsedSec = this.sessionManager.getElapsedSec();
    const typingStats = this.typingEngine.getStats(elapsedSec, nowMs);

    const result: SessionResult = {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory ?? 'mixed',
      mode: this.config?.mode ?? 'WAVE_CHALLENGE',
      outcome,
      score: this.scoreManager.getScore(),
      netWpm: typingStats.netWpm,
      rawWpm: typingStats.rawWpm,
      netCpm: typingStats.netCpm,
      accuracy: typingStats.accuracy,
      maxCombo: this.scoreManager.getMaxCombo(),
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      targetsMissed: this.sessionManager.getTargetsMissed(),
      mistakes: typingStats.mistakes,
      avgReactionMs: typingStats.avgReactionMs,
      durationSec: Number(elapsedSec.toFixed(2)),
      timestamp: nowMs,
      gameMetrics: {
        maxWaveReached: this.waveDirector.getWave(),
      },
    };

    this.finalResult = result;
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
    this.emit({ type: 'SESSION_ENDED', result });
  }

  public getState(): EngineLifecycleState {
    return this.stateManager.getState();
  }

  public getSnapshot(): GameHudSnapshot {
    const nowMs = this.clock.now();
    const elapsedSec = this.sessionManager.getElapsedSec();
    const typingStats = this.typingEngine.getStats(elapsedSec, nowMs);
    const abilityDef = this.getCurrentAbilityDef();

    return {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory ?? 'mixed',
      state: this.stateManager.getState(),
      mode: this.config?.mode ?? 'WAVE_CHALLENGE',
      difficulty: this.config?.difficulty ?? 'NORMAL',
      wave: this.waveDirector.getWave(),
      score: this.scoreManager.getScore(),
      combo: this.scoreManager.getCombo(),
      maxCombo: this.scoreManager.getMaxCombo(),
      multiplier: this.scoreManager.getMultiplier(),
      shield: Math.round(this.ship.getShield()),
      maxShield: SPACE_SURVIVAL_CONSTANTS.MAX_SHIELD,
      lives: this.ship.getHullPips(),
      maxLives: SPACE_SURVIVAL_CONSTANTS.MAX_HULL_PIPS,
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      mistakes: typingStats.mistakes,
      netWpm: typingStats.netWpm,
      rawWpm: typingStats.rawWpm,
      netCpm: typingStats.netCpm,
      accuracy: typingStats.accuracy,
      elapsedSec,
      timeRemainingSec: this.sessionManager.getTimeRemainingSec(),
      lockedTargetId: this.typingEngine.getLockedTargetId(),
      hullPct: this.ship.getHullPct(),
      shieldPct: Math.round(this.ship.getShield()),
      weaponUpgrade: this.ship.getWeaponUpgrade(),
      abilityLabel: abilityDef.label,
      abilityPrompt: this.abilityPrompt,
      abilityTypedIndex: this.abilityTypedIndex,
      activePowerUps: this.powerUpManager.getHudPowerUps(),
    };
  }

  public getTargets(): readonly TargetEntity[] {
    return this.buildTypingTargets();
  }

  public getRenderState(): GameSpecificRenderState {
    const abilityDef = this.getCurrentAbilityDef();
    const ability: SpaceAbilityRenderState = {
      abilityId: abilityDef.abilityId,
      label: abilityDef.label,
      prompt: this.abilityPrompt,
      typedIndex: this.abilityTypedIndex,
      ready: this.abilityCooldownSec <= 0,
      cooldownSec: Number(this.abilityCooldownSec.toFixed(1)),
    };

    return {
      gameId: 'space-survival',
      snapshot: this.getSnapshot(),
      wave: this.waveDirector.getWave(),
      totalWaves: this.config?.targetWave ?? SPACE_SURVIVAL_CONSTANTS.DEFAULT_TARGET_WAVES,
      hullPct: this.ship.getHullPct(),
      shieldPct: Math.round(this.ship.getShield()),
      ship: this.ship.toRenderState(),
      ability,
      abilityPrompt: this.abilityPrompt,
      abilityTypedIndex: this.abilityTypedIndex,
      threats: this.waveDirector.toRenderEntities(),
      targets: this.getTargets(),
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

  private emit(event: GameControllerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
