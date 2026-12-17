import type {
  SpaceShipRenderState,
  SpaceWeaponUpgradeId,
} from '../../core/IGameController';
import type { RandomGenerator } from '../../types';
import {
  SPACE_SURVIVAL_CONSTANTS,
  SPACE_WEAPON_UPGRADES,
  type SpaceCollisionOutcome,
} from './types';

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class ShipSystems {
  private x: number = SPACE_SURVIVAL_CONSTANTS.SHIP_START_X;
  private y: number = SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y;
  private targetX: number = SPACE_SURVIVAL_CONSTANTS.SHIP_START_X;
  private targetY: number = SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y;
  private angleRad = -Math.PI / 2;
  private targetAngleRad = -Math.PI / 2;

  private shield: number = SPACE_SURVIVAL_CONSTANTS.MAX_SHIELD;
  private hullPips: number = SPACE_SURVIVAL_CONSTANTS.MAX_HULL_PIPS;
  private weaponTier: 1 | 2 | 3 | 4 = 1;

  private invulnTimerSec = 0;
  private dodgeTimerSec = 0;
  private damageFlashTimerSec = 0;
  private empFlashTimerSec = 0;
  private thrusterGlow = 0.35;
  private droneAngleRad = 0;
  private autoTurretCooldownSec: number = SPACE_SURVIVAL_CONSTANTS.AUTO_TURRET_INTERVAL_SEC;

  public reset(): void {
    this.x = SPACE_SURVIVAL_CONSTANTS.SHIP_START_X;
    this.y = SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y;
    this.targetX = this.x;
    this.targetY = this.y;
    this.angleRad = -Math.PI / 2;
    this.targetAngleRad = -Math.PI / 2;
    this.shield = SPACE_SURVIVAL_CONSTANTS.MAX_SHIELD;
    this.hullPips = SPACE_SURVIVAL_CONSTANTS.MAX_HULL_PIPS;
    this.weaponTier = 1;
    this.invulnTimerSec = 0;
    this.dodgeTimerSec = 0;
    this.damageFlashTimerSec = 0;
    this.empFlashTimerSec = 0;
    this.thrusterGlow = 0.35;
    this.droneAngleRad = 0;
    this.autoTurretCooldownSec = SPACE_SURVIVAL_CONSTANTS.AUTO_TURRET_INTERVAL_SEC;
  }

  public getX(): number {
    return this.x;
  }

  public getY(): number {
    return this.y;
  }

  public getAngleRad(): number {
    return this.angleRad;
  }

  public getShield(): number {
    return this.shield;
  }

  public getHullPips(): number {
    return this.hullPips;
  }

  public getHullPct(): number {
    return Math.round((this.hullPips / SPACE_SURVIVAL_CONSTANTS.MAX_HULL_PIPS) * 100);
  }

  public getWeaponTier(): 1 | 2 | 3 | 4 {
    return this.weaponTier;
  }

  public getWeaponUpgrade(): SpaceWeaponUpgradeId {
    return SPACE_WEAPON_UPGRADES[this.weaponTier - 1]!.id;
  }

  public isInvulnerable(): boolean {
    return this.invulnTimerSec > 0;
  }

  public isHullDestroyed(): boolean {
    return this.hullPips <= 0;
  }

  public aimAt(tx: number, ty: number): void {
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
      return;
    }
    const dx = tx - this.x;
    const dy = ty - this.y;
    if (Math.hypot(dx, dy) > 1) {
      this.targetAngleRad = Math.atan2(dy, dx);
      this.thrusterGlow = 1;
    }
  }

  public rechargeShield(amountPct: number = SPACE_SURVIVAL_CONSTANTS.SHIELD_RECHARGE_AMOUNT): number {
    const safeAmount = Number.isFinite(amountPct) && amountPct > 0 ? amountPct : 0;
    const before = this.shield;
    this.shield = Math.min(SPACE_SURVIVAL_CONSTANTS.MAX_SHIELD, this.shield + safeAmount);
    return Math.round(this.shield - before);
  }

  public triggerEmpFlash(): void {
    this.empFlashTimerSec = 0.65;
  }

  public triggerAfterburnerDodge(rng: RandomGenerator): void {
    this.invulnTimerSec = Math.max(
      this.invulnTimerSec,
      SPACE_SURVIVAL_CONSTANTS.AFTERBURNER_DODGE_SEC
    );
    this.dodgeTimerSec = 0.65;
    this.thrusterGlow = 1;

    const angle = rng.next() * Math.PI * 2;
    const dist = 55 + rng.next() * 45;
    const cx = SPACE_SURVIVAL_CONSTANTS.SHIP_START_X;
    const cy = SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y;
    this.targetX = Math.max(cx - 110, Math.min(cx + 110, cx + Math.cos(angle) * dist));
    this.targetY = Math.max(cy - 80, Math.min(cy + 80, cy + Math.sin(angle) * dist));
  }

  public upgradeWeapon(): { upgraded: boolean; tier: 1 | 2 | 3 | 4; id: SpaceWeaponUpgradeId } {
    if (this.weaponTier < 4) {
      this.weaponTier = (this.weaponTier + 1) as 1 | 2 | 3 | 4;
      return {
        upgraded: true,
        tier: this.weaponTier,
        id: this.getWeaponUpgrade(),
      };
    }
    return {
      upgraded: false,
      tier: this.weaponTier,
      id: this.getWeaponUpgrade(),
    };
  }

  public applyIncomingDamage(
    shieldDamage: number,
    neverStopMode: boolean
  ): SpaceCollisionOutcome {
    const safeDmg = Number.isFinite(shieldDamage) && shieldDamage > 0 ? shieldDamage : 20;

    if (this.invulnTimerSec > 0) {
      return {
        collided: true,
        evaded: true,
        shieldAbsorbed: false,
        damagePct: 0,
        hullPct: this.getHullPct(),
        shieldPct: Math.round(this.shield),
        hullDestroyed: false,
      };
    }

    this.damageFlashTimerSec = 0.35;

    if (this.shield > 0) {
      this.shield = Math.max(0, this.shield - safeDmg);
      return {
        collided: true,
        evaded: false,
        shieldAbsorbed: true,
        damagePct: safeDmg,
        hullPct: this.getHullPct(),
        shieldPct: Math.round(this.shield),
        hullDestroyed: false,
      };
    }

    // Shields depleted: lose 1 hull pip
    if (neverStopMode) {
      this.hullPips = Math.max(1, this.hullPips - 1);
    } else {
      this.hullPips = Math.max(0, this.hullPips - 1);
    }

    return {
      collided: true,
      evaded: false,
      shieldAbsorbed: false,
      damagePct: 25,
      hullPct: this.getHullPct(),
      shieldPct: 0,
      hullDestroyed: !neverStopMode && this.hullPips <= 0,
    };
  }

  public update(dt: number, rapidCannonActive: boolean): { autoTurretReady: boolean } {
    if (!Number.isFinite(dt) || dt <= 0) {
      return { autoTurretReady: false };
    }

    // Smooth ship rotation
    const diff = normalizeAngle(this.targetAngleRad - this.angleRad);
    this.angleRad = normalizeAngle(this.angleRad + diff * Math.min(1, dt * 14));

    // Smooth reposition during/after dodge
    this.x += (this.targetX - this.x) * Math.min(1, dt * 7);
    this.y += (this.targetY - this.y) * Math.min(1, dt * 7);

    // Timers
    this.invulnTimerSec = Math.max(0, this.invulnTimerSec - dt);
    this.dodgeTimerSec = Math.max(0, this.dodgeTimerSec - dt);
    this.damageFlashTimerSec = Math.max(0, this.damageFlashTimerSec - dt);
    this.empFlashTimerSec = Math.max(0, this.empFlashTimerSec - dt);
    this.thrusterGlow = Math.max(0.32, this.thrusterGlow - dt * 1.4);
    this.droneAngleRad = (this.droneAngleRad + dt * 2.4) % (Math.PI * 2);

    // Auto-turret drone firing cadence when Tier 4 unlocked
    let autoTurretReady = false;
    if (this.weaponTier >= 4) {
      const rate = rapidCannonActive ? 1.8 : 1;
      this.autoTurretCooldownSec -= dt * rate;
      if (this.autoTurretCooldownSec <= 0) {
        this.autoTurretCooldownSec = SPACE_SURVIVAL_CONSTANTS.AUTO_TURRET_INTERVAL_SEC;
        autoTurretReady = true;
      }
    }

    return { autoTurretReady };
  }

  public getDronePosition(): { x: number; y: number } {
    return {
      x: this.x + Math.cos(this.droneAngleRad) * 46,
      y: this.y + Math.sin(this.droneAngleRad) * 46,
    };
  }

  public toRenderState(): SpaceShipRenderState {
    return {
      x: this.x,
      y: this.y,
      angleRad: this.angleRad,
      shieldPct: Math.round(this.shield),
      hullPct: this.getHullPct(),
      hullPips: this.hullPips,
      maxHullPips: SPACE_SURVIVAL_CONSTANTS.MAX_HULL_PIPS,
      weaponTier: this.weaponTier,
      weaponUpgrade: this.getWeaponUpgrade(),
      invulnerable: this.invulnTimerSec > 0,
      dodging: this.dodgeTimerSec > 0,
      damageFlashTimerSec: this.damageFlashTimerSec,
      empFlashTimerSec: this.empFlashTimerSec,
      thrusterGlow: this.thrusterGlow,
      droneAngleRad: this.droneAngleRad,
    };
  }
}
