import type { ContentCategory, GameId, GameMode, SessionResult } from '../../shared/types';
import type { ActivePowerUpHud, AmmoTier, PowerUpId, ProjectileEntity, ProjectileHitEvent } from '../combat/types';
import type {
  DifficultyLevel,
  EngineClock,
  EngineEvent,
  EngineLifecycleState,
  HudSnapshot,
  RandomGenerator,
  TargetEntity,
} from '../types';

export interface GameRunConfig {
  gameId: GameId;
  mode: GameMode;
  difficulty: DifficultyLevel;
  contentCategory: ContentCategory;
  durationSec: number;
  targetWave: number;
  allowBackspace?: boolean;
  trackId?: string;
  environmentId?: string;
  clock?: EngineClock;
  rng?: RandomGenerator;
}

export interface GameHudSnapshot extends HudSnapshot {
  gameId: GameId;
  contentCategory: ContentCategory;
  speedKmh?: number;
  nitroPct?: number;
  raceProgressPct?: number;
  positionRank?: number;
  oxygenPct?: number;
  depthMeters?: number;
  treasuresCollected?: number;
  hullPct?: number;
  shieldPct?: number;
  distanceMeters?: number;
  activePowerUps?: readonly ActivePowerUpHud[];
  ammoTier?: AmmoTier;
  weaponUpgrade?: SpaceWeaponUpgradeId;
  abilityLabel?: string;
  abilityPrompt?: string;
  abilityTypedIndex?: number;
  biomeName?: string;
  integrityPips?: number;
  maxIntegrityPips?: number;
  currentPrompt?: string;
  currentPromptTypedIndex?: number;
}

export interface RacerRivalEntity {
  id: number;
  name: string;
  lane: number;
  lateralOffset: number;
  progressPct: number;
  distanceMeters: number;
  speedKmh: number;
  accentColor: string;
  nitroActive: boolean;
  rank: number;
}

export type RacerObstacleKind =
  | 'HAZARD'
  | 'NITRO_GATE'
  | 'STEER_LEFT'
  | 'STEER_RIGHT'
  | 'BRAKE_ZONE'
  | 'DRIFT_ZONE'
  | 'POWER_UP';

export interface RacerObstacleEntity {
  id: number;
  prompt: string;
  typedIndex: number;
  lane: number;
  distanceAheadMeters: number;
  kind: RacerObstacleKind;
  powerUpId?: PowerUpId;
  hazardType?: 'BARRIER' | 'OIL_SLICK' | 'DRONE';
}

export interface RacerPlayerRenderState {
  lane: number;
  lateralOffset: number;
  steeringAngleRad: number;
  rpm: number;
  gear: number;
  throttle: number;
  braking: boolean;
  drifting: boolean;
  misfireTimerSec: number;
  shieldActive: boolean;
  distanceMeters: number;
  topSpeedKmh: number;
}

export interface RacerTrackRenderState {
  environmentId: 'neon-city' | 'desert-highway' | 'alpine-circuit';
  curvature: number;
  sectionType: 'STRAIGHT' | 'CURVE_LEFT' | 'CURVE_RIGHT' | 'CHICANE' | 'HAIRPIN';
  upcomingSectionType: 'STRAIGHT' | 'CURVE_LEFT' | 'CURVE_RIGHT' | 'CHICANE' | 'HAIRPIN';
  lap: number;
  totalLaps: number;
  lapProgressPct: number;
  stage: number;
  totalStages: number;
  championshipScore: number;
  personalBestTimeSec: number | null;
  racerMode: 'QUICK_RACE' | 'CHAMPIONSHIP' | 'TIME_TRIAL' | 'ENDLESS_DRIVE';
}

export type RunnerActionState = 'RUN' | 'JUMP' | 'SLIDE' | 'DASH' | 'RAIL';

export type RunnerBiomeId = 'NEON_DOWNTOWN' | 'ORBITAL_SKYBRIDGE' | 'CORE_MAINFRAME';

export type RunnerObstacleKind =
  | 'LASER_GATE'
  | 'BARRIER_WALL'
  | 'FIREWALL_MECH'
  | 'SKY_RAIL'
  | 'POWER_UP';

export interface RunnerObstacleEntity {
  id: number;
  kind: RunnerObstacleKind;
  prompt: string;
  typedIndex: number;
  requiredAction: Exclude<RunnerActionState, 'RUN'>;
  x: number;
  y: number;
  width: number;
  height: number;
  locked: boolean;
  powerUpId?: PowerUpId;
}

export interface RunnerPlayerRenderState {
  x: number;
  y: number;
  groundY: number;
  vy: number;
  action: RunnerActionState;
  actionTimerSec: number;
  stumbleFlashTimerSec: number;
  damageFlashTimerSec: number;
  integrityPips: number;
  maxIntegrityPips: number;
  phaseCloakActive: boolean;
  overclockActive: boolean;
  magBootsActive: boolean;
  stridePhase: number;
  lockedObstacleId: number | null;
}

export type DeepDiveZoneId = 'SUNLIT_REEF' | 'TWILIGHT_TRENCH' | 'BIOLUMINESCENT_ABYSS';

export type DeepDiveEntityKind =
  | 'SONAR_PING'
  | 'SEA_MINE'
  | 'THERMAL_VENT'
  | 'CREATURE'
  | 'OXYGEN_POD'
  | 'TREASURE_CHEST'
  | 'POWER_UP';

export interface DeepDiveEntity {
  id: number;
  kind: DeepDiveEntityKind;
  prompt: string;
  typedIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  locked: boolean;
  powerUpId?: PowerUpId;
  creatureVariant?: 'ANGLER' | 'LEVIATHAN';
  bobPhase: number;
}

export interface DeepDiveSubmarineRenderState {
  x: number;
  y: number;
  targetY: number;
  pitchRad: number;
  propellerPhase: number;
  hullPct: number;
  oxygenPct: number;
  shieldActive: boolean;
  damageFlashTimerSec: number;
  headlightActive: boolean;
}

export interface DeepDiveSonarRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

export type SpaceThreatKind =
  | 'ASTEROID_LARGE'
  | 'ASTEROID_MEDIUM'
  | 'ASTEROID_MINI'
  | 'ENEMY_FIGHTER'
  | 'PLASMA_BOLT'
  | 'UPGRADE_BEACON'
  | 'POWER_UP';

export type SpaceAbilityId = 'SHIELD_RECHARGE' | 'EMP_NOVA' | 'AFTERBURNER_DODGE';

export type SpaceWeaponUpgradeId =
  | 'SINGLE_BLASTER'
  | 'DUAL_BLASTERS'
  | 'SPREAD_CANNON'
  | 'AUTO_TURRET_DRONE';

export interface SpaceAsteroidVertex {
  readonly angle: number;
  readonly scale: number;
}

export interface SpaceThreatRenderEntity {
  id: number;
  kind: SpaceThreatKind;
  prompt: string;
  typedIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angleRad: number;
  hp: number;
  maxHp: number;
  locked: boolean;
  powerUpId?: PowerUpId;
  vertices?: readonly SpaceAsteroidVertex[];
}

export interface SpaceShipRenderState {
  x: number;
  y: number;
  angleRad: number;
  shieldPct: number;
  hullPct: number;
  hullPips: number;
  maxHullPips: number;
  weaponTier: 1 | 2 | 3 | 4;
  weaponUpgrade: SpaceWeaponUpgradeId;
  invulnerable: boolean;
  dodging: boolean;
  damageFlashTimerSec: number;
  empFlashTimerSec: number;
  thrusterGlow: number;
  droneAngleRad: number;
}

export interface SpaceAbilityRenderState {
  abilityId: SpaceAbilityId;
  label: string;
  prompt: string;
  typedIndex: number;
  ready: boolean;
  cooldownSec: number;
}

export type GameSpecificRenderState =
  | {
      gameId: 'typing-arena';
      snapshot: GameHudSnapshot;
      targets: readonly TargetEntity[];
      projectiles: readonly ProjectileEntity[];
      ammoTier: AmmoTier;
    }
  | {
      gameId: 'typing-racer';
      snapshot: GameHudSnapshot;
      speedKmh: number;
      nitroPct: number;
      nitroActive: boolean;
      trackId: string;
      rivals: readonly RacerRivalEntity[];
      obstacles: readonly RacerObstacleEntity[];
      player?: RacerPlayerRenderState;
      track?: RacerTrackRenderState;
    }
  | {
      gameId: 'deep-dive';
      snapshot: GameHudSnapshot;
      depthMeters: number;
      maxDepthMeters: number;
      oxygenPct: number;
      hullPct: number;
      treasuresCollected: number;
      zone: DeepDiveZoneId;
      stage: number;
      totalStages: number;
      submarine: DeepDiveSubmarineRenderState;
      entities: readonly DeepDiveEntity[];
      sonarRings: readonly DeepDiveSonarRing[];
      targets: readonly TargetEntity[];
      projectiles: readonly ProjectileEntity[];
    }
  | {
      gameId: 'space-survival';
      snapshot: GameHudSnapshot;
      wave: number;
      totalWaves: number;
      hullPct: number;
      shieldPct: number;
      ship: SpaceShipRenderState;
      ability: SpaceAbilityRenderState;
      abilityPrompt: string;
      abilityTypedIndex: number;
      threats: readonly SpaceThreatRenderEntity[];
      targets: readonly TargetEntity[];
      projectiles: readonly ProjectileEntity[];
    }
  | {
      gameId: 'cyber-runner';
      snapshot: GameHudSnapshot;
      runnerAction: RunnerActionState;
      biomeIndex: number;
      biomeId: RunnerBiomeId;
      biomeName: string;
      distanceMeters: number;
      speedMps: number;
      speedKmh: number;
      runner: RunnerPlayerRenderState;
      obstacles: readonly RunnerObstacleEntity[];
      targets: readonly TargetEntity[];
    };

export type GameControllerEvent =
  | EngineEvent
  | { type: 'PROJECTILE_SPAWNED'; projectile: ProjectileEntity }
  | { type: 'PROJECTILE_HIT'; hit: ProjectileHitEvent }
  | { type: 'POWERUP_ACTIVATED'; powerUpId: PowerUpId; durationSec: number }
  | { type: 'POWERUP_EXPIRED'; powerUpId: PowerUpId }
  | { type: 'AMMO_TIER_CHANGED'; ammoTier: AmmoTier }
  | { type: 'RACER_NITRO_ACTIVATED'; durationSec: number }
  | { type: 'RACER_COLLISION'; damage: number; shielded: boolean }
  | { type: 'RACER_OVERTAKE'; rivalName: string; newRank: number }
  | { type: 'RACER_STAGE_ADVANCED'; stage: number; totalStages: number; environmentId: string }
  | { type: 'DEEP_DIVE_SONAR_PING'; x: number; y: number }
  | { type: 'DEEP_DIVE_OXYGEN_RESTORED'; amountPct: number; oxygenPct: number }
  | { type: 'DEEP_DIVE_HULL_HIT'; damagePct: number; hullPct: number; shielded: boolean }
  | { type: 'DEEP_DIVE_TREASURE_UNLOCKED'; bonusPoints: number; treasuresCollected: number }
  | { type: 'DEEP_DIVE_ZONE_CHANGED'; zone: DeepDiveZoneId; depthMeters: number }
  | { type: 'SPACE_ABILITY_ACTIVATED'; abilityId: SpaceAbilityId; label: string }
  | { type: 'SPACE_WEAPON_UPGRADED'; weaponTier: 1 | 2 | 3 | 4; weaponUpgrade: SpaceWeaponUpgradeId }
  | { type: 'SPACE_SHIELD_RECHARGED'; amountPct: number; shieldPct: number }
  | {
      type: 'SPACE_HULL_HIT';
      damagePct: number;
      hullPct: number;
      shieldPct: number;
      evaded: boolean;
      shieldAbsorbed: boolean;
    }
  | { type: 'SPACE_ASTEROID_SPLIT'; x: number; y: number; childCount: number }
  | {
      type: 'RUNNER_ACTION_TRIGGERED';
      action: Exclude<RunnerActionState, 'RUN'>;
      obstacleKind: RunnerObstacleKind;
      distanceMeters: number;
    }
  | {
      type: 'RUNNER_COLLISION';
      integrityPips: number;
      maxIntegrityPips: number;
      shielded: boolean;
    }
  | { type: 'RUNNER_STUMBLE'; char: string }
  | {
      type: 'RUNNER_BIOME_CHANGED';
      biomeIndex: number;
      biomeId: RunnerBiomeId;
      biomeName: string;
      distanceMeters: number;
    }
  | { type: 'RUNNER_POWERUP_AUTO_CLEAR'; obstacleId: number };

export type GameControllerEventListener = (event: GameControllerEvent) => void;

export interface IGameController {
  readonly gameId: GameId;
  initialize(config: GameRunConfig): void;
  start(startLoop?: boolean): void;
  pause(): boolean;
  resume(startLoop?: boolean): boolean;
  stop(): void;
  finish(): void;
  destroy(): void;
  tick(dt: number): void;
  handleKey(key: string): void;
  getState(): EngineLifecycleState;
  getSnapshot(): GameHudSnapshot;
  getTargets(): readonly TargetEntity[];
  getRenderState(): GameSpecificRenderState;
  getResult(): SessionResult | null;
  onEvent(listener: GameControllerEventListener): () => void;
}
