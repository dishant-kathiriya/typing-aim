import type { GameId, SessionOutcome, SessionResult } from '../../../shared/types';
import { PowerUpManager } from '../../combat/PowerUpManager';
import type { PowerUpId } from '../../combat/types';
import { ContentEngine } from '../../content/ContentEngine';
import type { PromptKind } from '../../content/types';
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
  RacerObstacleEntity,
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
import { NitroManager } from './NitroManager';
import { RacingCollisionManager } from './RacingCollisionManager';
import { RacingTrack } from './RacingTrack';
import { RivalAI } from './RivalAI';
import type {
  HazardType,
  RacerEnvironmentId,
  RacerMode,
  TrackEventItem,
} from './types';
import { VehiclePhysics } from './VehiclePhysics';

const defaultClock: EngineClock = {
  now: () => Date.now(),
};

const defaultRng: RandomGenerator = {
  next: () => Math.random(),
};

const RACING_POWERUPS: readonly PowerUpId[] = [
  'NITRO_CELL',
  'TURBOCHARGER',
  'HOLO_SHIELD',
  'GRIP_BOOST',
  'OVERDRIVE',
];

const DRIVE_TARGET_ID = 1;

export class TypingRacerController implements IGameController {
  public readonly gameId: GameId = 'typing-racer';

  private readonly contentEngine: ContentEngine;
  private readonly scheduler?: FrameScheduler;
  private readonly listeners = new Set<GameControllerEventListener>();

  private readonly physics = new VehiclePhysics();
  private readonly nitro = new NitroManager();
  private readonly track = new RacingTrack('neon-city');
  private readonly rivals = new RivalAI();
  private readonly collisionManager = new RacingCollisionManager();
  private readonly powerUpManager = new PowerUpManager();

  private config: GameRunConfig | null = null;
  private clock: EngineClock = defaultClock;
  private rng: RandomGenerator = defaultRng;
  private stateManager = new GameStateManager(100, 1);
  private sessionManager = new SessionManager('QUICK_PLAY');
  private difficultyManager = new DifficultyManager('NORMAL', 'QUICK_PLAY');
  private typingEngine = new TypingEngine({ allowBackspace: true });
  private scoreManager = new ScoreManager();
  private loop: GameLoop | null = null;

  private racerMode: RacerMode = 'QUICK_RACE';
  private totalLaps = 2;
  private totalStages = 1;
  private currentStage = 1;
  private championshipScore = 0;
  private championshipMaxCombo = 0;
  private personalBestTimeSec: number | null = null;
  private playerRank = 1;
  private totalRaceMeters = 2400;

  private drivePrompt = 'accelerate';
  private driveTypedIndex = 0;
  private driveHadMistake = false;
  private driveSpawnedAtMs = 0;

  private trackEvents: TrackEventItem[] = [];
  private nextEventId = 10;
  private nextSpawnDistanceMeters = 110;
  private lastSectionIndex = -1;
  private wordsCompletedCount = 0;

  private finalResult: SessionResult | null = null;
  private destroyed = false;

  constructor(contentEngine: ContentEngine = new ContentEngine(), scheduler?: FrameScheduler) {
    this.contentEngine = contentEngine;
    this.scheduler = scheduler;
  }

  public initialize(config: GameRunConfig): void {
    if (this.destroyed) {
      throw new Error('Cannot initialize a destroyed TypingRacerController');
    }
    this.loop?.stop();

    this.config = config;
    this.clock = config.clock ?? defaultClock;
    this.rng = config.rng ?? defaultRng;

    this.racerMode = this.resolveRacerMode(config);
    this.configureModeParameters(config);

    const envId = RacingTrack.resolveEnvironment(config.environmentId ?? config.trackId);
    this.track.setEnvironment(envId);

    this.stateManager = new GameStateManager(VehiclePhysics.MAX_HULL, 1);
    this.sessionManager = new SessionManager(
      this.racerMode === 'TIME_TRIAL' ? 'TIME_ATTACK' : 'ENDLESS',
      this.racerMode === 'TIME_TRIAL' ? config.durationSec : 0,
      config.targetWave
    );
    this.difficultyManager = new DifficultyManager(config.difficulty, config.mode);
    this.typingEngine = new TypingEngine({ allowBackspace: config.allowBackspace ?? true });
    this.scoreManager = new ScoreManager();
    this.loop = new GameLoop((dt) => this.tick(dt), this.clock, this.scheduler);

    this.resetRaceState();
  }

  public start(startLoop: boolean = false): void {
    if (this.destroyed) {
      return;
    }
    this.requireConfig();
    this.resetRaceState();
    this.stateManager.start();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });

    if (startLoop && this.loop) {
      this.loop.start();
    }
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
    this.stateManager.reset();
    this.powerUpManager.clear();
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });
  }

  public finish(): void {
    if (this.destroyed || this.stateManager.isEnded()) {
      return;
    }
    this.endRace('COMPLETED');
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.loop?.stop();
    this.powerUpManager.clear();
    this.listeners.clear();
  }

  public tick(dt: number): void {
    if (this.destroyed || this.stateManager.getState() !== 'RUNNING') {
      return;
    }
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (safeDt <= 0) {
      return;
    }

    const nowMs = this.clock.now();

    const expiredPowerUps = this.powerUpManager.update(safeDt);
    for (const powerUpId of expiredPowerUps) {
      this.emit({ type: 'POWERUP_EXPIRED', powerUpId });
    }

    this.nitro.update(safeDt);

    const typingSnapshot = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    this.scoreManager.updateMultiplier(typingSnapshot.burstWpm);
    this.difficultyManager.updateAdaptive(
      {
        accuracy: typingSnapshot.accuracy,
        netWpm: typingSnapshot.netWpm,
        recentMisses: this.sessionManager.getRecentMisses(),
      },
      safeDt
    );

    const dist = this.physics.getDistanceMeters();
    const curvature = this.track.getCurvatureAt(dist);

    this.physics.step(safeDt, {
      curvature,
      nitroSpeedMultiplier: this.nitro.getSpeedMultiplier(),
      nitroAccelMultiplier: this.nitro.getAccelerationMultiplier(),
      hasTurbocharger: this.powerUpManager.isActive('TURBOCHARGER'),
      hasGripBoost: this.powerUpManager.isActive('GRIP_BOOST'),
      hasOverdrive: this.powerUpManager.isActive('OVERDRIVE'),
      hasHoloShield: this.powerUpManager.isActive('HOLO_SHIELD'),
      burstWpm: typingSnapshot.burstWpm,
      accuracy: typingSnapshot.accuracy,
    });

    // Sync non-fatal hull changes to stateManager shield; endRace() owns the fatal GAME_OVER transition
    const hull = this.physics.getHull();
    if (hull > 0 && hull < this.stateManager.getShield()) {
      this.stateManager.applyShieldDamage(this.stateManager.getShield() - hull);
    } else if (hull <= 0) {
      this.endRace('SHIELD_DEPLETED');
      return;
    } else if (hull > this.stateManager.getShield()) {
      this.stateManager.restoreShield(hull - this.stateManager.getShield());
    }

    // Spawn upcoming track events & section steering/brake/drift cues
    this.spawnUpcomingEvents();

    // Update AI rivals & compute rank
    const rivalUpdate = this.rivals.update(
      safeDt,
      this.track,
      this.trackEvents,
      this.physics.getDistanceMeters(),
      this.rng
    );
    this.playerRank = rivalUpdate.playerRank;
    for (const rivalName of rivalUpdate.overtakenRivals) {
      this.scoreManager.awardBonusPoints(150);
      this.emit({
        type: 'RACER_OVERTAKE',
        rivalName,
        newRank: this.playerRank,
      });
    }

    // Collision detection
    const collisionResult = this.collisionManager.checkCollisions(
      this.physics.getDistanceMeters(),
      this.physics.getLateralOffset(),
      this.trackEvents,
      this.nitro.isActive(),
      this.powerUpManager.isActive('HOLO_SHIELD')
    );

    if (collisionResult.smashedWithNitroCount > 0) {
      this.scoreManager.awardBonusPoints(120 * collisionResult.smashedWithNitroCount);
    }

    for (const pickup of collisionResult.collectedPowerUps) {
      this.activateRacingPowerUp(pickup.powerUpId);
    }

    if (collisionResult.shieldedHit) {
      this.powerUpManager.deactivate('HOLO_SHIELD');
      this.physics.applyCollision(0, 0.08, true);
      this.emit({ type: 'POWERUP_EXPIRED', powerUpId: 'HOLO_SHIELD' });
      this.emit({ type: 'RACER_COLLISION', damage: 0, shielded: true });
    }

    if (collisionResult.totalDamage > 0) {
      const outcome = this.physics.applyCollision(
        collisionResult.totalDamage,
        0.32,
        false
      );
      if (this.physics.getHull() > 0) {
        this.stateManager.applyShieldDamage(outcome.damageApplied);
      }
      this.sessionManager.recordMiss();
      this.emit({
        type: 'RACER_COLLISION',
        damage: outcome.damageApplied,
        shielded: false,
      });
    }

    // Prune cleared/far-behind events
    this.pruneOldEvents();

    // Update session timer & check end conditions
    const preParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const timeExpired = this.sessionManager.advanceTime(safeDt, preParams.wave);
    if (this.stateManager.getShield() <= 0 || this.physics.getHull() <= 0) {
      this.endRace('SHIELD_DEPLETED');
      return;
    }

    if (this.racerMode === 'ENDLESS_DRIVE') {
      // Endless Drive continues until hull reaches 0 or manual finish
      this.scoreManager.awardBonusPoints(Math.round((this.physics.getSpeedKmh() / 100) * safeDt * 12));
      return;
    }

    if (this.physics.getDistanceMeters() >= this.totalRaceMeters) {
      if (this.racerMode === 'CHAMPIONSHIP' && this.currentStage < this.totalStages) {
        this.advanceChampionshipStage();
        return;
      }
      if (this.racerMode === 'TIME_TRIAL') {
        const elapsed = this.sessionManager.getElapsedSec();
        if (this.personalBestTimeSec === null || elapsed < this.personalBestTimeSec) {
          this.personalBestTimeSec = elapsed;
        }
      }
      this.endRace('RACE_FINISHED');
      return;
    }

    if (timeExpired && this.racerMode === 'TIME_TRIAL') {
      this.endRace('COMPLETED');
    }
  }

  public handleKey(key: string): void {
    if (this.destroyed || this.stateManager.getState() !== 'RUNNING') {
      return;
    }

    const nowMs = this.clock.now();
    const activeTargets = this.buildTypingTargets();
    const outcome = this.typingEngine.processKey(key, activeTargets, nowMs);

    if (outcome.kind === 'IGNORED') {
      return;
    }

    if (outcome.kind === 'UNLOCKED') {
      if (key === 'Backspace') {
        this.syncTypedIndex(outcome.targetId, 0);
      }
      this.emit({ type: 'TARGET_UNLOCKED', targetId: outcome.targetId });
      return;
    }

    if (outcome.kind === 'BACKSPACE') {
      this.syncTypedIndex(outcome.targetId, outcome.typedIndex);
      this.emit({
        type: 'KEY_HIT',
        targetId: outcome.targetId,
        char: 'Backspace',
        typedIndex: outcome.typedIndex,
      });
      return;
    }

    const typingSnap = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const hasTurbo = this.powerUpManager.isActive('TURBOCHARGER');

    if (outcome.kind === 'MISTAKE') {
      if (outcome.target) {
        this.markTargetMistake(outcome.target.id);
      }
      this.physics.applyMistake();
      this.scoreManager.applyMistakePenalty(typingSnap.burstWpm);
      this.emit({
        type: 'KEY_MISTAKE',
        targetId: outcome.target?.id ?? null,
        char: outcome.char,
      });
      return;
    }

    if (outcome.kind === 'HIT') {
      if (outcome.lockedNow) {
        this.emit({ type: 'TARGET_LOCKED', targetId: outcome.target.id });
      }
      this.syncTypedIndex(outcome.target.id, outcome.target.typedIndex);
      this.physics.applyKeyHit(typingSnap.burstWpm, typingSnap.accuracy, hasTurbo);
      this.nitro.charge(2.5);
      this.emit({
        type: 'KEY_HIT',
        targetId: outcome.target.id,
        char: outcome.char,
        typedIndex: outcome.target.typedIndex,
      });

      if (outcome.completed) {
        this.wordsCompletedCount++;
        this.sessionManager.recordWordDestroyed();
        this.physics.applyWordComplete(typingSnap.burstWpm, typingSnap.accuracy, hasTurbo);

        const reward = this.scoreManager.awardTarget(
          outcome.target,
          typingSnap.burstWpm,
          this.powerUpManager.getScoreMultiplier()
        );

        this.handlePromptCompleted(outcome.target.id, outcome.target.word);

        this.emit({
          type: 'TARGET_DESTROYED',
          target: outcome.target,
          pointsAwarded: reward.pointsAwarded,
          perfect: reward.perfect,
        });
      }
    }
  }

  public getState(): EngineLifecycleState {
    return this.stateManager.getState();
  }

  public getSnapshot(): GameHudSnapshot {
    const nowMs = this.clock.now();
    const typingSnap = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const lapInfo = this.track.getLapInfo(this.physics.getDistanceMeters(), this.totalLaps);
    const remaining = this.sessionManager.getTimeRemainingSec();

    const lockedTargetId = this.typingEngine.getLockedTargetId();
    const lockedEvent =
      lockedTargetId !== null && lockedTargetId !== DRIVE_TARGET_ID
        ? this.trackEvents.find((e) => e.id === lockedTargetId && !e.cleared && !e.collided)
        : null;

    const currentPrompt = lockedEvent ? lockedEvent.prompt : this.drivePrompt;
    const currentPromptTypedIndex = lockedEvent
      ? lockedEvent.typedIndex
      : this.driveTypedIndex;

    return {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory ?? 'mixed',
      state: this.stateManager.getState(),
      mode: this.config?.mode ?? 'QUICK_PLAY',
      difficulty: this.difficultyManager.getLevel(),
      wave: this.currentStage,
      score:
        this.racerMode === 'CHAMPIONSHIP'
          ? this.championshipScore + this.scoreManager.getScore()
          : this.scoreManager.getScore(),
      combo: this.scoreManager.getCombo(),
      maxCombo: Math.max(this.championshipMaxCombo, this.scoreManager.getMaxCombo()),
      multiplier: this.scoreManager.getMultiplier(),
      shield: Math.round(this.physics.getHull()),
      maxShield: VehiclePhysics.MAX_HULL,
      hullPct: Math.round(this.physics.getHull()),
      lives: this.stateManager.getLives(),
      maxLives: this.stateManager.getMaxLives(),
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      mistakes: typingSnap.mistakes,
      netWpm: typingSnap.netWpm,
      rawWpm: typingSnap.rawWpm,
      netCpm: typingSnap.netCpm,
      accuracy: typingSnap.accuracy,
      elapsedSec: Math.round(this.sessionManager.getElapsedSec() * 10) / 10,
      timeRemainingSec:
        this.racerMode === 'TIME_TRIAL' && remaining !== null
          ? Math.max(0, Math.round(remaining * 10) / 10)
          : null,
      lockedTargetId,
      speedKmh: Math.round(this.physics.getSpeedKmh()),
      nitroPct: Math.round(this.nitro.getEnergy()),
      raceProgressPct:
        this.racerMode === 'ENDLESS_DRIVE'
          ? Math.round((this.physics.getDistanceMeters() % this.track.getLapLengthMeters()) / this.track.getLapLengthMeters() * 100)
          : Math.round(lapInfo.raceProgressPct),
      positionRank: this.playerRank,
      distanceMeters: Math.round(this.physics.getDistanceMeters()),
      activePowerUps: this.powerUpManager.getHudPowerUps(),
      currentPrompt,
      currentPromptTypedIndex,
    };
  }

  public getTargets(): readonly TargetEntity[] {
    return this.buildTypingTargets();
  }

  public getRenderState(): GameSpecificRenderState {
    const snapshot = this.getSnapshot();
    const dist = this.physics.getDistanceMeters();
    const lapInfo = this.track.getLapInfo(dist, this.totalLaps);
    const currentSection = this.track.getSectionAt(dist);
    const upcomingSection = this.track.getUpcomingSection(dist, 90);

    const visibleObstacles: RacerObstacleEntity[] = [];
    for (let i = 0; i < this.trackEvents.length; i++) {
      const ev = this.trackEvents[i]!;
      if (ev.cleared || ev.collided) {
        continue;
      }
      const ahead = ev.distanceMeters - dist;
      if (ahead >= -5 && ahead <= 220) {
        visibleObstacles.push({
          id: ev.id,
          prompt: ev.prompt,
          typedIndex: ev.typedIndex,
          lane: ev.lane,
          distanceAheadMeters: ahead,
          kind: ev.kind,
          powerUpId: ev.powerUpId,
          hazardType: ev.hazardType,
        });
      }
    }

    return {
      gameId: 'typing-racer',
      snapshot,
      speedKmh: Math.round(this.physics.getSpeedKmh()),
      nitroPct: Math.round(this.nitro.getEnergy()),
      nitroActive: this.nitro.isActive(),
      trackId: this.track.getEnvironmentId(),
      rivals: this.rivals.toRenderEntities(dist, this.totalRaceMeters),
      obstacles: visibleObstacles,
      player: {
        lane: this.physics.getLane(),
        lateralOffset: this.physics.getLateralOffset(),
        steeringAngleRad: this.physics.getSteeringAngleRad(),
        rpm: this.physics.getRpm(),
        gear: this.physics.getGear(),
        throttle: this.physics.getThrottle(),
        braking: this.physics.isBraking(),
        drifting: this.physics.isDrifting(),
        misfireTimerSec: this.physics.getMisfireTimerSec(),
        shieldActive: this.powerUpManager.isActive('HOLO_SHIELD'),
        distanceMeters: dist,
        topSpeedKmh: Math.round(this.physics.getTopSpeedKmh()),
      },
      track: {
        environmentId: this.track.getEnvironmentId(),
        curvature: this.track.getCurvatureAt(dist),
        sectionType: currentSection.type,
        upcomingSectionType: upcomingSection.type,
        lap: lapInfo.lap,
        totalLaps: this.totalLaps,
        lapProgressPct: lapInfo.lapProgressPct,
        stage: this.currentStage,
        totalStages: this.totalStages,
        championshipScore: this.championshipScore + this.scoreManager.getScore(),
        personalBestTimeSec: this.personalBestTimeSec,
        racerMode: this.racerMode,
      },
    };
  }

  public getResult(): SessionResult | null {
    return this.finalResult;
  }

  public onEvent(listener: GameControllerEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getVehiclePhysics(): VehiclePhysics {
    return this.physics;
  }

  public getNitroManager(): NitroManager {
    return this.nitro;
  }

  public getTrack(): RacingTrack {
    return this.track;
  }

  public getPowerUpManager(): PowerUpManager {
    return this.powerUpManager;
  }

  public getRacerMode(): RacerMode {
    return this.racerMode;
  }

  public getChampionshipScore(): number {
    return this.championshipScore + this.scoreManager.getScore();
  }

  public getPersonalBestTimeSec(): number | null {
    return this.personalBestTimeSec;
  }

  private resolveRacerMode(config: GameRunConfig): RacerMode {
    switch (config.mode) {
      case 'WAVE_CHALLENGE':
        return 'CHAMPIONSHIP';
      case 'TIME_ATTACK':
        return 'TIME_TRIAL';
      case 'ENDLESS':
      case 'NEVER_STOP':
        return 'ENDLESS_DRIVE';
      case 'QUICK_PLAY':
      default:
        return 'QUICK_RACE';
    }
  }

  private configureModeParameters(config: GameRunConfig): void {
    const lapLen = this.track.getLapLengthMeters();
    switch (this.racerMode) {
      case 'CHAMPIONSHIP':
        this.totalStages = Math.max(2, Math.min(5, config.targetWave || 3));
        this.totalLaps = 1;
        this.totalRaceMeters = lapLen;
        break;
      case 'TIME_TRIAL':
        this.totalStages = 1;
        this.totalLaps = 1;
        this.totalRaceMeters = lapLen;
        break;
      case 'ENDLESS_DRIVE':
        this.totalStages = 1;
        this.totalLaps = 999;
        this.totalRaceMeters = Number.MAX_SAFE_INTEGER;
        break;
      case 'QUICK_RACE':
      default:
        this.totalStages = 1;
        this.totalLaps = 2;
        this.totalRaceMeters = lapLen * 2;
        break;
    }
  }

  private resetRaceState(): void {
    this.physics.reset(55);
    this.nitro.reset(30);
    this.powerUpManager.clear();
    this.scoreManager.reset();
    this.typingEngine.reset();
    this.sessionManager.reset();
    this.difficultyManager.reset();
    this.finalResult = null;
    this.currentStage = 1;
    this.championshipScore = 0;
    this.championshipMaxCombo = 0;
    this.wordsCompletedCount = 0;
    this.trackEvents = [];
    this.nextEventId = 10;
    this.nextSpawnDistanceMeters = 95;
    this.lastSectionIndex = -1;

    const envId: RacerEnvironmentId =
      this.racerMode === 'CHAMPIONSHIP'
        ? RacingTrack.getEnvironmentForStage(0)
        : RacingTrack.resolveEnvironment(this.config?.environmentId ?? this.config?.trackId);
    this.track.setEnvironment(envId);
    this.configureModeParameters(this.requireConfig());

    const rivalCount = this.racerMode === 'TIME_TRIAL' ? 0 : 4;
    const diffMult = this.getDifficultySpeedMultiplier();
    this.rivals.reset(rivalCount, diffMult);
    this.playerRank = rivalCount + 1;

    this.drivePrompt = this.pickPrompt('WORD', 3, 8);
    this.driveTypedIndex = 0;
    this.driveHadMistake = false;
    this.driveSpawnedAtMs = this.clock.now();
    this.spawnUpcomingEvents();
  }

  private advanceChampionshipStage(): void {
    const rankBonus = Math.max(100, (6 - this.playerRank) * 200);
    this.scoreManager.awardBonusPoints(rankBonus);
    this.championshipScore += this.scoreManager.getScore();
    this.championshipMaxCombo = Math.max(
      this.championshipMaxCombo,
      this.scoreManager.getMaxCombo()
    );
    this.scoreManager.reset();
    this.typingEngine.clearLock();
    this.driveTypedIndex = 0;
    this.driveHadMistake = false;

    this.currentStage += 1;
    const nextEnv = RacingTrack.getEnvironmentForStage(this.currentStage - 1);
    this.track.setEnvironment(nextEnv);
    this.physics.resetStageDistance();
    this.physics.repairHull(30);
    this.nitro.reset(40);
    this.trackEvents = [];
    this.nextSpawnDistanceMeters = 90;
    this.lastSectionIndex = -1;
    this.rivals.reset(4, this.getDifficultySpeedMultiplier() + (this.currentStage - 1) * 0.06);
    this.playerRank = 5;

    this.emit({
      type: 'RACER_STAGE_ADVANCED',
      stage: this.currentStage,
      totalStages: this.totalStages,
      environmentId: nextEnv,
    });
    this.spawnUpcomingEvents();
  }

  private endRace(outcome: SessionOutcome): void {
    if (this.stateManager.isEnded()) {
      return;
    }
    this.loop?.stop();
    if (outcome === 'SHIELD_DEPLETED') {
      this.stateManager.applyShieldDamage(this.stateManager.getShield() + 1);
    } else {
      this.stateManager.complete();
    }
    this.emit({ type: 'STATE_CHANGED', state: this.stateManager.getState() });

    const nowMs = this.clock.now();
    const typingSnap = this.typingEngine.getStats(this.sessionManager.getElapsedSec(), nowMs);
    const totalScore =
      this.racerMode === 'CHAMPIONSHIP'
        ? this.championshipScore + this.scoreManager.getScore()
        : this.scoreManager.getScore();

    this.finalResult = {
      gameId: this.gameId,
      contentCategory: this.config?.contentCategory ?? 'mixed',
      mode: this.config?.mode ?? 'QUICK_PLAY',
      outcome,
      score: totalScore,
      netWpm: typingSnap.netWpm,
      rawWpm: typingSnap.rawWpm,
      netCpm: typingSnap.netCpm,
      accuracy: typingSnap.accuracy,
      maxCombo: Math.max(this.championshipMaxCombo, this.scoreManager.getMaxCombo()),
      wordsDestroyed: this.sessionManager.getWordsDestroyed(),
      targetsMissed: this.sessionManager.getTargetsMissed(),
      mistakes: typingSnap.mistakes,
      avgReactionMs: typingSnap.avgReactionMs,
      durationSec: Math.round(this.sessionManager.getElapsedSec() * 10) / 10,
      timestamp: nowMs,
      gameMetrics: {
        topSpeedKmh: Math.round(this.physics.getTopSpeedKmh()),
        raceRank: this.playerRank,
        distanceMeters: Math.round(this.physics.getDistanceMeters()),
      },
    };

    this.emit({ type: 'SESSION_ENDED', result: this.finalResult });
  }

  private handlePromptCompleted(targetId: number, completedWord: string): void {
    if (targetId === DRIVE_TARGET_ID) {
      // Charge nitro based on prompt length; longer prompts charge more
      const nitroGain = completedWord.length >= 14 ? 32 : 14;
      this.nitro.charge(nitroGain);
      if (this.nitro.getEnergy() >= NitroManager.MAX_ENERGY && this.nitro.canActivate()) {
        if (this.nitro.activate()) {
          this.emit({
            type: 'RACER_NITRO_ACTIVATED',
            durationSec: this.nitro.getActiveDurationSec(),
          });
        }
      }
      this.drivePrompt = this.pickNextDrivePrompt();
      this.driveTypedIndex = 0;
      this.driveHadMistake = false;
      this.driveSpawnedAtMs = this.clock.now();
      return;
    }

    const event = this.trackEvents.find((e) => e.id === targetId);
    if (!event) {
      return;
    }
    event.cleared = true;

    switch (event.kind) {
      case 'NITRO_GATE':
        this.nitro.activateNitroGate();
        this.scoreManager.awardBonusPoints(200);
        this.emit({
          type: 'RACER_NITRO_ACTIVATED',
          durationSec: this.nitro.getActiveDurationSec(),
        });
        break;
      case 'HAZARD':
        // Dodge out of the hazard's lane
        this.physics.steerToLane(event.lane === 1 ? (this.rng.next() < 0.5 ? 0 : 2) : 1);
        this.scoreManager.awardBonusPoints(80);
        break;
      case 'STEER_LEFT':
        this.physics.steerBy(-1);
        this.scoreManager.awardBonusPoints(60);
        break;
      case 'STEER_RIGHT':
        this.physics.steerBy(1);
        this.scoreManager.awardBonusPoints(60);
        break;
      case 'BRAKE_ZONE':
        this.physics.applyBrake(150);
        this.scoreManager.awardBonusPoints(110);
        break;
      case 'DRIFT_ZONE': {
        const curvature = this.track.getCurvatureAt(this.physics.getDistanceMeters());
        this.physics.applyDrift(curvature < 0 ? -1 : 1);
        this.scoreManager.awardBonusPoints(130);
        break;
      }
      case 'POWER_UP':
        if (event.powerUpId) {
          this.activateRacingPowerUp(event.powerUpId);
        }
        break;
    }
  }

  private activateRacingPowerUp(powerUpId: PowerUpId): void {
    const result = this.powerUpManager.activate(powerUpId);
    if (!result.activated) {
      return;
    }
    if (powerUpId === 'NITRO_CELL') {
      this.nitro.charge(55);
      if (this.nitro.canActivate()) {
        this.nitro.activate();
        this.emit({
          type: 'RACER_NITRO_ACTIVATED',
          durationSec: this.nitro.getActiveDurationSec(),
        });
      }
    }
    const def = PowerUpManager.getDefinition(powerUpId);
    this.emit({
      type: 'POWERUP_ACTIVATED',
      powerUpId,
      durationSec: def.durationSec,
    });
  }

  private spawnUpcomingEvents(): void {
    const playerDist = this.physics.getDistanceMeters();
    const horizon = playerDist + 210;

    // Check if entering a new track section for steering / braking / drifting prompts
    const upcomingSection = this.track.getUpcomingSection(playerDist, 75);
    if (upcomingSection.index !== this.lastSectionIndex) {
      this.lastSectionIndex = upcomingSection.index;
      if (upcomingSection.hasBrakingZone && upcomingSection.type === 'HAIRPIN') {
        this.pushTrackEvent('BRAKE_ZONE', playerDist + 75, this.physics.getLane());
      } else if (upcomingSection.hasDriftZone) {
        this.pushTrackEvent('DRIFT_ZONE', playerDist + 80, this.physics.getLane());
      } else if (upcomingSection.type === 'CURVE_LEFT') {
        this.pushTrackEvent('STEER_LEFT', playerDist + 70, 0);
      } else if (upcomingSection.type === 'CURVE_RIGHT') {
        this.pushTrackEvent('STEER_RIGHT', playerDist + 70, 2);
      }
    }

    const diffParams = this.difficultyManager.getParameters(this.sessionManager.getElapsedSec());
    const spacing = Math.max(55, 115 - diffParams.wave * 5);

    while (this.nextSpawnDistanceMeters < horizon) {
      const roll = this.rng.next();
      const lane = Math.floor(this.rng.next() * 3) % 3;

      if (roll < 0.2) {
        this.pushTrackEvent('NITRO_GATE', this.nextSpawnDistanceMeters, 1);
      } else if (roll < 0.34) {
        const pu = RACING_POWERUPS[Math.floor(this.rng.next() * RACING_POWERUPS.length) % RACING_POWERUPS.length]!;
        this.pushTrackEvent('POWER_UP', this.nextSpawnDistanceMeters, lane, pu);
      } else {
        const hazardTypes: readonly HazardType[] = ['BARRIER', 'OIL_SLICK', 'DRONE'];
        const hType = hazardTypes[Math.floor(this.rng.next() * hazardTypes.length) % hazardTypes.length]!;
        this.pushTrackEvent('HAZARD', this.nextSpawnDistanceMeters, lane, undefined, hType);
      }

      this.nextSpawnDistanceMeters += spacing;
    }
  }

  private pushTrackEvent(
    kind: TrackEventItem['kind'],
    distanceMeters: number,
    lane: number,
    powerUpId?: PowerUpId,
    hazardType?: HazardType
  ): void {
    const prompt = this.pickPromptForEvent(kind);
    this.trackEvents.push({
      id: this.nextEventId++,
      kind,
      prompt,
      typedIndex: 0,
      lane: Math.max(0, Math.min(2, lane)),
      distanceMeters,
      powerUpId,
      hazardType,
      cleared: false,
      collided: false,
    });
  }

  private pruneOldEvents(): void {
    const minDist = this.physics.getDistanceMeters() - 25;
    this.trackEvents = this.trackEvents.filter(
      (ev) => !ev.cleared && !ev.collided && ev.distanceMeters >= minDist
    );
  }

  private buildTypingTargets(): TargetEntity[] {
    const nowMs = this.clock.now();
    const playerDist = this.physics.getDistanceMeters();
    const lockedId = this.typingEngine.getLockedTargetId();

    const targets: TargetEntity[] = [
      {
        id: DRIVE_TARGET_ID,
        word: this.drivePrompt,
        typedIndex: this.driveTypedIndex,
        x: 500,
        y: 250,
        speed: 0,
        kind: 'STANDARD',
        spawnedAtMs: this.driveSpawnedAtMs,
        lockableAtMs: this.driveSpawnedAtMs,
        hadMistake: this.driveHadMistake,
      },
    ];

    // Match TypingRacerOverlayRenderer's [0, 185]m visible plate window so invisible
    // behind-car or far-horizon events cannot evict visible plates from targeting.
    // Keep the currently locked obstacle slightly past the car (-2m) to avoid mid-word drops.
    const upcoming = this.trackEvents
      .filter((e) => {
        if (e.cleared || e.collided) {
          return false;
        }
        const ahead = e.distanceMeters - playerDist;
        if (e.id === lockedId) {
          return ahead >= -2 && ahead <= 220;
        }
        return ahead >= 0 && ahead <= 185;
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 2);

    for (const ev of upcoming) {
      const ahead = Math.max(0, ev.distanceMeters - playerDist);
      targets.push({
        id: ev.id,
        word: ev.prompt,
        typedIndex: ev.typedIndex,
        x: 500,
        y: 480 - Math.min(180, ahead),
        speed: 0,
        kind: ev.kind === 'NITRO_GATE' ? 'BONUS' : 'FAST',
        spawnedAtMs: nowMs,
        lockableAtMs: nowMs,
        hadMistake: Boolean(ev.hadMistake),
      });
    }

    return targets;
  }

  private syncTypedIndex(targetId: number, typedIndex: number): void {
    if (targetId === DRIVE_TARGET_ID) {
      this.driveTypedIndex = typedIndex;
      return;
    }
    const ev = this.trackEvents.find((e) => e.id === targetId);
    if (ev) {
      ev.typedIndex = typedIndex;
    }
  }

  private markTargetMistake(targetId: number): void {
    if (targetId === DRIVE_TARGET_ID) {
      this.driveHadMistake = true;
      return;
    }
    const ev = this.trackEvents.find((e) => e.id === targetId);
    if (ev) {
      ev.hadMistake = true;
    }
  }

  private pickNextDrivePrompt(): string {
    const category = this.config?.contentCategory ?? 'mixed';
    const speed = this.physics.getSpeedKmh();
    const maxLen = speed > 240 ? 8 : 11;
    const preferredKind: PromptKind =
      category === 'prog-syntax' ? 'CODE' : 'WORD';
    return this.pickPrompt(preferredKind, 3, maxLen);
  }

  private pickPromptForEvent(kind: TrackEventItem['kind']): string {
    const speed = this.physics.getSpeedKmh();
    const category = this.config?.contentCategory ?? 'mixed';

    if (kind === 'NITRO_GATE') {
      // Full sentence or code prompt capped for readable racing window
      const maxLen = speed > 240 ? 34 : 46;
      const preferredKind: PromptKind =
        category === 'prog-syntax' ? 'CODE' : 'SENTENCE';
      return this.pickPrompt(preferredKind, 12, maxLen, false);
    }

    if (kind === 'BRAKE_ZONE' || kind === 'DRIFT_ZONE') {
      return this.pickPrompt('WORD', 4, 9, true);
    }

    if (kind === 'STEER_LEFT' || kind === 'STEER_RIGHT') {
      return this.pickPrompt('WORD', 3, 6, true);
    }

    if (kind === 'POWER_UP') {
      return this.pickPrompt('WORD', 4, 8, true);
    }

    // HAZARD: short word/phrase adapted to speed
    const maxHazardLen = speed > 230 ? 7 : 10;
    return this.pickPrompt(category === 'prog-syntax' ? 'CODE' : 'WORD', 3, maxHazardLen, true);
  }

  private pickPrompt(
    kind: PromptKind,
    minLength: number,
    maxLength: number,
    useSegment: boolean = true
  ): string {
    const category = this.config?.contentCategory ?? 'mixed';
    const difficulty = this.difficultyManager.getLevel();
    const allowPunctuation =
      category === 'prog-syntax' ||
      category === 'pro-sentences' ||
      category === 'interview-sentences' ||
      category === 'office-comm' ||
      category === 'business-comm' ||
      kind === 'SENTENCE' ||
      kind === 'CODE';

    const disallowedFirstChars = new Set<string>();
    const addDisallowed = (ch: string | undefined) => {
      if (!ch) {
        return;
      }
      disallowedFirstChars.add(ch);
      disallowedFirstChars.add(ch.toLowerCase());
      disallowedFirstChars.add(ch.toUpperCase());
    };
    addDisallowed(this.drivePrompt[0]);
    for (const ev of this.trackEvents) {
      if (!ev.cleared && !ev.collided) {
        addDisallowed(ev.prompt[0]);
      }
    }

    const query = {
      category,
      preferredKind: kind,
      minLength,
      maxLength,
      allowPunctuation,
      difficulty,
      excludeStartingChars: disallowedFirstChars,
    };

    const picked = useSegment
      ? this.contentEngine.pickPromptSegment(query, this.rng)
      : this.contentEngine.pickPrompt(query, this.rng);
    return picked.text;
  }

  private getDifficultySpeedMultiplier(): number {
    switch (this.difficultyManager.getLevel()) {
      case 'BEGINNER':
        return 0.78;
      case 'EASY':
        return 0.88;
      case 'NORMAL':
        return 1.0;
      case 'HARD':
        return 1.12;
      case 'EXPERT':
        return 1.24;
      case 'ADAPTIVE':
      default:
        return 1.0;
    }
  }

  private requireConfig(): GameRunConfig {
    if (!this.config) {
      throw new Error('TypingRacerController must be initialized before starting');
    }
    return this.config;
  }

  private emit(event: GameControllerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
