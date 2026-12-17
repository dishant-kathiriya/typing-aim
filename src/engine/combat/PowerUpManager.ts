import type {
  ActivePowerUp,
  ActivePowerUpHud,
  PowerUpActivationResult,
  PowerUpDefinition,
  PowerUpId,
} from './types';

export const POWER_UP_CATALOG: Record<PowerUpId, PowerUpDefinition> = {
  OVERDRIVE_2X: {
    id: 'OVERDRIVE_2X',
    label: '2x Overdrive',
    description: 'Doubles score points earned while active.',
    durationSec: 10,
    isInstant: false,
    accentColor: '#fbbf24',
  },
  RAPID_CANNON: {
    id: 'RAPID_CANNON',
    label: 'Rapid Cannon',
    description: 'Boosts projectile speed and turret fire rate.',
    durationSec: 8,
    isInstant: false,
    accentColor: '#22d3ee',
  },
  SHIELD_REPAIR: {
    id: 'SHIELD_REPAIR',
    label: 'Shield Repair',
    description: 'Instantly restores hull or shield integrity.',
    durationSec: 0,
    isInstant: true,
    accentColor: '#4ade80',
  },
  TIME_FREEZE: {
    id: 'TIME_FREEZE',
    label: 'Time Freeze',
    description: 'Slows enemy advance and obstacle speed.',
    durationSec: 6,
    isInstant: false,
    accentColor: '#38bdf8',
  },
  NITRO_SURGE: {
    id: 'NITRO_SURGE',
    label: 'Nitro Surge',
    description: 'Triggers a high-velocity speed boost.',
    durationSec: 5,
    isInstant: false,
    accentColor: '#fb923c',
  },
  OXYGEN_TANK: {
    id: 'OXYGEN_TANK',
    label: 'Oxygen Tank',
    description: 'Instantly replenishes submarine oxygen reserves.',
    durationSec: 0,
    isInstant: true,
    accentColor: '#2dd4bf',
  },
  EMP_BLAST: {
    id: 'EMP_BLAST',
    label: 'EMP Blast',
    description: 'Discharges a shockwave that clears nearby threats.',
    durationSec: 0,
    isInstant: true,
    accentColor: '#a855f7',
  },
  MAGNET_PULSE: {
    id: 'MAGNET_PULSE',
    label: 'Magnet Pulse',
    description: 'Attracts nearby pickups and bonus orbs.',
    durationSec: 8,
    isInstant: false,
    accentColor: '#f472b6',
  },
  NITRO_CELL: {
    id: 'NITRO_CELL',
    label: 'Nitro Cell',
    description: 'Immediately restores nitro energy reserves.',
    durationSec: 0,
    isInstant: true,
    accentColor: '#38bdf8',
  },
  TURBOCHARGER: {
    id: 'TURBOCHARGER',
    label: 'Turbocharger',
    description: 'Temporarily increases engine acceleration.',
    durationSec: 7,
    isInstant: false,
    accentColor: '#fb923c',
  },
  HOLO_SHIELD: {
    id: 'HOLO_SHIELD',
    label: 'Holo Shield',
    description: 'Absorbs one obstacle or barrier collision.',
    durationSec: 12,
    isInstant: false,
    accentColor: '#4ade80',
  },
  GRIP_BOOST: {
    id: 'GRIP_BOOST',
    label: 'Grip Boost',
    description: 'Improves cornering stability on sharp curves.',
    durationSec: 8,
    isInstant: false,
    accentColor: '#a855f7',
  },
  OVERDRIVE: {
    id: 'OVERDRIVE',
    label: 'Overdrive',
    description: 'Temporarily increases maximum vehicle speed.',
    durationSec: 6,
    isInstant: false,
    accentColor: '#fbbf24',
  },
};

interface MutablePowerUpState {
  id: PowerUpId;
  label: string;
  remainingSec: number;
  durationSec: number;
  accentColor: string;
  stacks: number;
}

export class PowerUpManager {
  private readonly active = new Map<PowerUpId, MutablePowerUpState>();

  public static getDefinition(id: PowerUpId): PowerUpDefinition {
    return POWER_UP_CATALOG[id];
  }

  public activate(id: PowerUpId, durationOverrideSec?: number): PowerUpActivationResult {
    const def = POWER_UP_CATALOG[id];
    if (def.isInstant) {
      return {
        id,
        activated: true,
        isInstant: true,
        activePowerUp: null,
      };
    }

    const duration = Math.max(
      0.5,
      Number.isFinite(durationOverrideSec) ? (durationOverrideSec as number) : def.durationSec
    );

    const existing = this.active.get(id);
    if (existing) {
      existing.remainingSec = Math.max(existing.remainingSec, duration);
      existing.durationSec = Math.max(existing.durationSec, duration);
      existing.stacks += 1;
      return {
        id,
        activated: true,
        isInstant: false,
        activePowerUp: { ...existing },
      };
    }

    const created: MutablePowerUpState = {
      id,
      label: def.label,
      remainingSec: duration,
      durationSec: duration,
      accentColor: def.accentColor,
      stacks: 1,
    };
    this.active.set(id, created);

    return {
      id,
      activated: true,
      isInstant: false,
      activePowerUp: { ...created },
    };
  }

  public update(dt: number): PowerUpId[] {
    if (!Number.isFinite(dt) || dt <= 0) {
      return [];
    }

    const expired: PowerUpId[] = [];
    for (const [id, state] of this.active.entries()) {
      state.remainingSec -= dt;
      if (state.remainingSec <= 0) {
        this.active.delete(id);
        expired.push(id);
      }
    }
    return expired;
  }

  public deactivate(id: PowerUpId): boolean {
    return this.active.delete(id);
  }

  public isActive(id: PowerUpId): boolean {
    return this.active.has(id);
  }

  public getRemainingSec(id: PowerUpId): number {
    return this.active.get(id)?.remainingSec ?? 0;
  }

  public getScoreMultiplier(): number {
    return this.active.has('OVERDRIVE_2X') ? 2 : 1;
  }

  public getTimeScale(): number {
    return this.active.has('TIME_FREEZE') ? 0.4 : 1;
  }

  public getActivePowerUps(): readonly ActivePowerUp[] {
    return Array.from(this.active.values(), (state) => ({ ...state }));
  }

  public getHudPowerUps(): readonly ActivePowerUpHud[] {
    return Array.from(this.active.values(), (state) => ({
      id: state.id,
      label: state.label,
      remainingSec: state.remainingSec,
      durationSec: state.durationSec,
    }));
  }

  public clear(): void {
    this.active.clear();
  }
}
