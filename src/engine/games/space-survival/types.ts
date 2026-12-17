import type { PowerUpId } from '../../combat/types';
import { ENGINE_CONSTANTS } from '../../constants';
import type {
  SpaceAbilityId,
  SpaceAsteroidVertex,
  SpaceThreatKind,
  SpaceWeaponUpgradeId,
} from '../../core/IGameController';

export const SPACE_SURVIVAL_CONSTANTS = {
  ARENA_WIDTH: ENGINE_CONSTANTS.ARENA_WIDTH,
  ARENA_HEIGHT: ENGINE_CONSTANTS.ARENA_HEIGHT,
  SHIP_START_X: ENGINE_CONSTANTS.ARENA_WIDTH / 2,
  SHIP_START_Y: ENGINE_CONSTANTS.ARENA_HEIGHT / 2 + 10,
  SHIP_RADIUS: 22,
  SHIELD_RADIUS: 42,
  MAX_SHIELD: 100,
  MAX_HULL_PIPS: 4,
  SHIELD_RECHARGE_AMOUNT: 25,
  EMP_NOVA_RADIUS: 340,
  AFTERBURNER_DODGE_SEC: 1.8,
  ABILITY_COOLDOWN_SEC: 2.5,
  ABILITY_TARGET_ID: 900_001,
  AUTO_TURRET_INTERVAL_SEC: 3.2,
  MAX_ACTIVE_THREATS: 9,
  WAVE_CLEAR_PAUSE_SEC: 1.4,
  DEFAULT_QUICK_PLAY_SEC: 90,
  DEFAULT_TARGET_WAVES: 5,
} as const;

export const SPACE_SURVIVAL_POWERUPS: readonly PowerUpId[] = [
  'SHIELD_REPAIR',
  'EMP_BLAST',
  'OVERDRIVE_2X',
  'RAPID_CANNON',
  'TIME_FREEZE',
  'MAGNET_PULSE',
] as const;

export interface WeaponUpgradeInfo {
  readonly tier: 1 | 2 | 3 | 4;
  readonly id: SpaceWeaponUpgradeId;
  readonly label: string;
}

export const SPACE_WEAPON_UPGRADES: readonly WeaponUpgradeInfo[] = [
  { tier: 1, id: 'SINGLE_BLASTER', label: 'Single Blaster' },
  { tier: 2, id: 'DUAL_BLASTERS', label: 'Dual Blasters' },
  { tier: 3, id: 'SPREAD_CANNON', label: 'Spread Cannon' },
  { tier: 4, id: 'AUTO_TURRET_DRONE', label: 'Auto-Turret Drone' },
] as const;

export interface SpaceAbilityDefinition {
  readonly abilityId: SpaceAbilityId;
  readonly label: string;
  readonly commandPrompt: string;
}

export const SPACE_ABILITIES: readonly SpaceAbilityDefinition[] = [
  {
    abilityId: 'SHIELD_RECHARGE',
    label: 'Deflector Shield Recharge',
    commandPrompt: 'shield up',
  },
  {
    abilityId: 'EMP_NOVA',
    label: 'EMP Nova',
    commandPrompt: 'emp blast',
  },
  {
    abilityId: 'AFTERBURNER_DODGE',
    label: 'Afterburner Dodge',
    commandPrompt: 'warp dodge',
  },
] as const;

export interface SpaceThreatInternalEntity {
  id: number;
  kind: SpaceThreatKind;
  prompt: string;
  typedIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  angleRad: number;
  spinRateRad: number;
  hp: number;
  maxHp: number;
  locked: boolean;
  hadMistake: boolean;
  spawnedAtMs: number;
  lockableAtMs: number;
  fireCooldownSec: number;
  weavePhase: number;
  powerUpId?: PowerUpId;
  vertices?: readonly SpaceAsteroidVertex[];
}

export interface SpaceCollisionOutcome {
  collided: boolean;
  evaded: boolean;
  shieldAbsorbed: boolean;
  damagePct: number;
  hullPct: number;
  shieldPct: number;
  hullDestroyed: boolean;
}
