export type ProjectileKind = 'BOLT' | 'PLASMA' | 'HEAVY' | 'SONAR' | 'EMP';

export type AmmoTier = 1 | 2 | 3 | 4;

export interface ProjectileEntity {
  id: number;
  active: boolean;
  kind: ProjectileKind;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetId: number | null;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  damage: number;
  splashRadius: number;
  pierceRemaining: number;
  color: string;
  ageSec: number;
  maxLifeSec: number;
}

export interface SpawnProjectileParams {
  kind: ProjectileKind;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetId?: number | null;
  speed?: number;
  radius?: number;
  damage?: number;
  splashRadius?: number;
  pierceCount?: number;
  color?: string;
  maxLifeSec?: number;
}

export interface ProjectileHitEvent {
  projectileId: number;
  kind: ProjectileKind;
  targetId: number | null;
  x: number;
  y: number;
  damage: number;
  splashRadius: number;
}

export type PowerUpId =
  | 'OVERDRIVE_2X'
  | 'RAPID_CANNON'
  | 'SHIELD_REPAIR'
  | 'TIME_FREEZE'
  | 'NITRO_SURGE'
  | 'OXYGEN_TANK'
  | 'EMP_BLAST'
  | 'MAGNET_PULSE'
  | 'NITRO_CELL'
  | 'TURBOCHARGER'
  | 'HOLO_SHIELD'
  | 'GRIP_BOOST'
  | 'OVERDRIVE';

export interface PowerUpDefinition {
  readonly id: PowerUpId;
  readonly label: string;
  readonly description: string;
  readonly durationSec: number;
  readonly isInstant: boolean;
  readonly accentColor: string;
}

export interface ActivePowerUp {
  readonly id: PowerUpId;
  readonly label: string;
  readonly remainingSec: number;
  readonly durationSec: number;
  readonly accentColor: string;
  readonly stacks: number;
}

export interface ActivePowerUpHud {
  readonly id: PowerUpId;
  readonly label: string;
  readonly remainingSec: number;
  readonly durationSec: number;
}

export interface PowerUpActivationResult {
  readonly id: PowerUpId;
  readonly activated: boolean;
  readonly isInstant: boolean;
  readonly activePowerUp: ActivePowerUp | null;
}
