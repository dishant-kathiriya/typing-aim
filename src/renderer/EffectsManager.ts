import { POWER_UP_CATALOG } from '../engine/combat/PowerUpManager';
import { ENGINE_CONSTANTS } from '../engine/constants';
import type { GameControllerEvent, GameHudSnapshot } from '../engine/core/IGameController';
import type { EngineEvent, HudSnapshot, TargetEntity } from '../engine/types';
import type { FloatingText, LaserBeam, Particle, RendererOptions, Shockwave } from './types';

export const MAX_PARTICLES = 200;
export const MAX_FLOATING_TEXTS = 6;
const MAX_SHAKE_PX = 3.5;
const MAX_SHAKE_DURATION_SEC = 0.18;
const MIN_FLOATING_TEXT_DY = 20;
const TURRET_X = ENGINE_CONSTANTS.ARENA_WIDTH / 2;
const TURRET_Y = ENGINE_CONSTANTS.DEFENSE_LINE_Y;

export const ARCADE_COLORS = {
  bgDeep: '#070a12',
  bgNavy: '#0e1526',
  cyan: '#38c6d9',
  purple: '#9d6fe8',
  orange: '#e88b4f',
  lime: '#94c954',
  emerald: '#4ec48b',
  rose: '#e56b7d',
  amber: '#e5b34c',
  white: '#eef2f6',
} as const;

export class EffectsManager {
  private readonly particlePool: Particle[] = [];
  private readonly lasers: LaserBeam[] = [];
  private readonly floatingTexts: FloatingText[] = [];
  private readonly shockwaves: Shockwave[] = [];

  private options: RendererOptions;
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private shieldWarningTimer = 0;
  private mistakeFlashTimer = 0;
  private mistakeTargetId: number | null = null;
  private turretAngleRad = -Math.PI / 2;
  private celebrationBanner: string | null = null;
  private celebrationTimer = 0;
  private personalBestCelebrated = false;

  constructor(options: Partial<RendererOptions> = {}) {
    this.options = {
      visualEffects: options.visualEffects ?? true,
      screenShake: options.screenShake ?? true,
      reducedMotion: options.reducedMotion ?? false,
      personalBestScore: options.personalBestScore ?? 0,
      showComboPopups: options.showComboPopups ?? true,
      calmEffectsMode: options.calmEffectsMode ?? false,
    };

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 2,
        color: ARCADE_COLORS.cyan,
        life: 0,
        maxLife: 1,
      });
    }
  }

  public updateOptions(options: Partial<RendererOptions>): void {
    this.options = { ...this.options, ...options };
  }

  public getParticles(): readonly Particle[] {
    return this.particlePool;
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (let i = 0; i < this.particlePool.length; i++) {
      if (this.particlePool[i]?.active) {
        count++;
      }
    }
    return count;
  }

  public getLasers(): readonly LaserBeam[] {
    return this.lasers;
  }

  public getFloatingTexts(): readonly FloatingText[] {
    return this.floatingTexts;
  }

  public getShockwaves(): readonly Shockwave[] {
    return this.shockwaves;
  }

  public getShakeOffset(): { x: number; y: number } {
    return { x: this.shakeOffsetX, y: this.shakeOffsetY };
  }

  public getShieldWarningTimer(): number {
    return this.shieldWarningTimer;
  }

  public getMistakeState(): { targetId: number | null; timer: number } {
    return { targetId: this.mistakeTargetId, timer: this.mistakeFlashTimer };
  }

  public getTurretAngleRad(): number {
    return this.turretAngleRad;
  }

  public getCelebration(): { banner: string | null; timer: number } {
    return { banner: this.celebrationBanner, timer: this.celebrationTimer };
  }

  public handleControllerEvent(
    event: GameControllerEvent,
    snapshot: GameHudSnapshot,
    targets: readonly TargetEntity[]
  ): void {
    switch (event.type) {
      case 'PROJECTILE_SPAWNED':
        this.aimTurretAt(event.projectile.targetX, event.projectile.targetY);
        this.spawnBurst(
          event.projectile.startX,
          event.projectile.startY,
          2,
          event.projectile.color,
          80,
          0.18
        );
        break;
      case 'PROJECTILE_HIT': {
        const hit = event.hit;
        const color =
          hit.kind === 'EMP'
            ? ARCADE_COLORS.amber
            : hit.kind === 'HEAVY'
              ? ARCADE_COLORS.orange
              : hit.kind === 'PLASMA'
                ? ARCADE_COLORS.purple
                : ARCADE_COLORS.cyan;
        this.spawnBurst(hit.x, hit.y, hit.splashRadius > 0 ? 6 : 3, color, 140, 0.35);
        if (hit.splashRadius > 0) {
          this.spawnShockwave(hit.x, hit.y, hit.splashRadius, color, 0.32);
        }
        break;
      }
      case 'POWERUP_ACTIVATED': {
        const def = POWER_UP_CATALOG[event.powerUpId];
        this.triggerCelebration(`${def.label.toUpperCase()}!`);
        if (event.powerUpId === 'EMP_BLAST') {
          this.spawnShockwave(TURRET_X, TURRET_Y - 14, 520, def.accentColor, 0.55);
        }
        break;
      }
      case 'POWERUP_EXPIRED':
        return;
      case 'AMMO_TIER_CHANGED':
        if (event.ammoTier > 1) {
          this.spawnFloatingText(
            TURRET_X,
            TURRET_Y - 46,
            `CANNON TIER ${event.ammoTier}`,
            ARCADE_COLORS.amber,
            1.1,
            1.05
          );
        }
        break;
      case 'RACER_NITRO_ACTIVATED':
        this.triggerCelebration('NITRO SURGE!');
        this.spawnBurst(500, 610, 7, ARCADE_COLORS.cyan, 210, 0.45);
        break;
      case 'RACER_COLLISION':
        if (event.shielded) {
          this.triggerCelebration('SHIELD ABSORBED!');
          this.spawnShockwave(500, 588, 120, ARCADE_COLORS.emerald, 0.35);
        } else {
          this.triggerShake(3.5);
          this.spawnBurst(500, 588, 8, ARCADE_COLORS.rose, 220, 0.5);
        }
        break;
      case 'RACER_OVERTAKE':
        this.spawnFloatingText(
          500,
          470,
          `OVERTAKE! P${event.newRank}`,
          ARCADE_COLORS.amber,
          1.0,
          1.05
        );
        break;
      case 'RACER_STAGE_ADVANCED':
        this.triggerCelebration(`STAGE ${event.stage}/${event.totalStages}!`);
        break;
      case 'KEY_HIT': {
        const target = targets.find((t) => t.id === event.targetId);
        if (target) {
          this.aimTurretAt(target.x, target.y);
        }
        break;
      }
      case 'TARGET_DESTROYED': {
        this.aimTurretAt(event.target.x, event.target.y);
        const burstColor =
          event.target.kind === 'BONUS'
            ? ARCADE_COLORS.purple
            : event.target.kind === 'FAST'
              ? ARCADE_COLORS.orange
              : ARCADE_COLORS.lime;
        const sparkCount = snapshot.gameId === 'cyber-runner' ? 4 : 8;
        this.spawnBurst(event.target.x, event.target.y, sparkCount, burstColor, 190, 0.55);
        const label = event.perfect
          ? `+${event.pointsAwarded} PERFECT`
          : `+${event.pointsAwarded}`;
        this.spawnFloatingText(
          event.target.x,
          event.target.y - 12,
          label,
          event.perfect ? ARCADE_COLORS.lime : ARCADE_COLORS.cyan,
          0.95,
          1.0
        );

        if (snapshot.combo > 0 && snapshot.combo % 10 === 0) {
          this.triggerCelebration(`COMBO x${snapshot.combo}!`);
        } else if (
          !this.personalBestCelebrated &&
          this.options.personalBestScore > 0 &&
          snapshot.score > this.options.personalBestScore
        ) {
          this.personalBestCelebrated = true;
          this.triggerCelebration('NEW PERSONAL BEST!');
        }
        break;
      }
      case 'DEEP_DIVE_SONAR_PING':
        break;
      case 'DEEP_DIVE_OXYGEN_RESTORED':
        this.spawnFloatingText(
          205,
          310,
          `+${Math.round(event.amountPct)}% O2`,
          '#4fc3b5',
          0.9,
          1.0
        );
        break;
      case 'DEEP_DIVE_HULL_HIT':
        if (event.shielded) {
          this.spawnFloatingText(175, 310, 'SHIELDED!', ARCADE_COLORS.emerald, 0.9, 1.0);
        } else {
          this.triggerShake(3.2);
          this.spawnFloatingText(
            175,
            310,
            `-${Math.round(event.damagePct)}% HULL`,
            ARCADE_COLORS.rose,
            0.9,
            1.0
          );
        }
        break;
      case 'DEEP_DIVE_TREASURE_UNLOCKED':
        this.triggerCelebration(`TREASURE +${event.bonusPoints}!`);
        break;
      case 'DEEP_DIVE_ZONE_CHANGED':
        this.triggerCelebration(`${event.zone.replace('_', ' ')} (${event.depthMeters}m)`);
        break;
      case 'SPACE_ABILITY_ACTIVATED':
        this.triggerCelebration(`${event.label.toUpperCase()}!`);
        if (event.abilityId === 'EMP_NOVA') {
          this.spawnShockwave(500, 370, 340, ARCADE_COLORS.purple, 0.55);
        }
        break;
      case 'SPACE_WEAPON_UPGRADED':
        this.triggerCelebration(`${event.weaponUpgrade.replace(/_/g, ' ')}!`);
        break;
      case 'SPACE_SHIELD_RECHARGED':
        this.spawnFloatingText(500, 315, `+${Math.round(event.amountPct)}% SHIELD`, ARCADE_COLORS.cyan, 0.9, 1.0);
        break;
      case 'SPACE_HULL_HIT':
        if (event.evaded) {
          this.spawnFloatingText(500, 315, 'EVADED!', ARCADE_COLORS.cyan, 0.85, 1.0);
        } else if (event.shieldAbsorbed) {
          this.spawnFloatingText(500, 315, `-${Math.round(event.damagePct)}% SHIELD`, ARCADE_COLORS.amber, 0.85, 1.0);
        } else {
          this.triggerShake(3.5);
          this.spawnFloatingText(500, 315, 'HULL HIT!', ARCADE_COLORS.rose, 0.95, 1.05);
        }
        break;
      case 'SPACE_ASTEROID_SPLIT':
        this.spawnBurst(event.x, event.y, 6, ARCADE_COLORS.orange, 170, 0.45);
        break;
      case 'RUNNER_ACTION_TRIGGERED': {
        const actionColor =
          event.action === 'SLIDE'
            ? ARCADE_COLORS.cyan
            : event.action === 'JUMP'
              ? ARCADE_COLORS.orange
              : event.action === 'RAIL'
                ? ARCADE_COLORS.lime
                : ARCADE_COLORS.purple;
        this.spawnBurst(180, 515, 4, actionColor, 165, 0.35);
        this.spawnFloatingText(180, 460, event.action, actionColor, 0.85, 1.0);
        break;
      }
      case 'RUNNER_COLLISION':
        if (event.shielded) {
          this.spawnFloatingText(180, 450, 'PHASE CLOAK!', ARCADE_COLORS.emerald, 0.9, 1.0);
          this.spawnShockwave(180, 510, 110, ARCADE_COLORS.emerald, 0.3);
        } else {
          this.triggerShake(3.5);
          this.spawnBurst(180, 510, 7, ARCADE_COLORS.rose, 200, 0.45);
          this.spawnFloatingText(180, 450, '-1 INTEGRITY', ARCADE_COLORS.rose, 0.95, 1.05);
        }
        break;
      case 'RUNNER_STUMBLE':
        this.spawnBurst(180, 520, 3, ARCADE_COLORS.amber, 120, 0.25);
        break;
      case 'RUNNER_BIOME_CHANGED':
        this.triggerCelebration(`${event.biomeName.toUpperCase()} (${event.distanceMeters}m)!`);
        break;
      case 'RUNNER_POWERUP_AUTO_CLEAR':
        this.spawnFloatingText(210, 450, 'MAG-BOOTS CLEAR!', ARCADE_COLORS.amber, 0.9, 1.0);
        break;
      default:
        this.handleEngineEvent(event, snapshot, targets);
        break;
    }
  }

  public handleEngineEvent(
    event: EngineEvent,
    snapshot: HudSnapshot,
    targets: readonly TargetEntity[]
  ): void {
    switch (event.type) {
      case 'STATE_CHANGED':
        if (event.state === 'RUNNING' && snapshot.elapsedSec === 0) {
          this.reset();
        }
        break;
      case 'TARGET_LOCKED': {
        const target = targets.find((t) => t.id === event.targetId);
        if (target) {
          this.aimTurretAt(target.x, target.y);
        }
        break;
      }
      case 'KEY_HIT': {
        const target = targets.find((t) => t.id === event.targetId);
        if (target) {
          this.aimTurretAt(target.x, target.y);
          this.spawnLaser(target.x, target.y, ARCADE_COLORS.cyan, 0.11, 2.2);
          this.spawnBurst(target.x, target.y, 2, ARCADE_COLORS.lime, 90, 0.25);
        }
        break;
      }
      case 'KEY_MISTAKE':
        this.mistakeTargetId = event.targetId;
        this.mistakeFlashTimer = 0.18;
        break;
      case 'TARGET_DESTROYED': {
        this.aimTurretAt(event.target.x, event.target.y);
        const beamColor =
          event.target.kind === 'BONUS'
            ? ARCADE_COLORS.purple
            : ARCADE_COLORS.orange;
        this.spawnLaser(event.target.x, event.target.y, beamColor, 0.22, 4.5);

        const burstColor =
          event.target.kind === 'BONUS'
            ? ARCADE_COLORS.purple
            : event.target.kind === 'FAST'
              ? ARCADE_COLORS.orange
              : ARCADE_COLORS.lime;
        this.spawnBurst(event.target.x, event.target.y, 8, burstColor, 190, 0.55);

        const label = event.perfect
          ? `+${event.pointsAwarded} PERFECT`
          : `+${event.pointsAwarded}`;
        this.spawnFloatingText(
          event.target.x,
          event.target.y - 12,
          label,
          event.perfect ? ARCADE_COLORS.lime : ARCADE_COLORS.cyan,
          0.95,
          1.0
        );

        if (snapshot.combo > 0 && snapshot.combo % 10 === 0) {
          this.triggerCelebration(`COMBO x${snapshot.combo}!`);
        } else if (
          !this.personalBestCelebrated &&
          this.options.personalBestScore > 0 &&
          snapshot.score > this.options.personalBestScore
        ) {
          this.personalBestCelebrated = true;
          this.triggerCelebration('NEW PERSONAL BEST!');
        }
        break;
      }
      case 'TARGET_MISSED':
        this.shieldWarningTimer = 0.2;
        this.triggerShake(3.2);
        this.spawnBurst(event.target.x, TURRET_Y - 6, 6, ARCADE_COLORS.rose, 150, 0.45);
        this.spawnFloatingText(
          event.target.x,
          TURRET_Y - 26,
          `-${event.shieldDamage} SHIELD`,
          ARCADE_COLORS.rose,
          1.0,
          1.05
        );
        break;
      case 'SESSION_ENDED':
        if (event.result.outcome === 'SHIELD_DEPLETED') {
          this.shieldWarningTimer = 0.2;
        }
        break;
      default:
        break;
    }
  }

  public update(dt: number): void {
    if (dt <= 0) {
      return;
    }

    // Update pooled particles in-place
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p || !p.active) {
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }

    // Update lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      if (!l) {
        continue;
      }
      l.life -= dt;
      if (l.life <= 0) {
        this.lasers.splice(i, 1);
      }
    }

    // Update floating score/warning texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      if (!ft) {
        continue;
      }
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      if (!sw) {
        continue;
      }
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * progress;
    }

    // Timers
    if (this.shieldWarningTimer > 0) {
      this.shieldWarningTimer = Math.max(0, this.shieldWarningTimer - dt);
    }
    if (this.mistakeFlashTimer > 0) {
      this.mistakeFlashTimer = Math.max(0, this.mistakeFlashTimer - dt);
      if (this.mistakeFlashTimer === 0) {
        this.mistakeTargetId = null;
      }
    }
    if (this.celebrationTimer > 0) {
      this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);
      if (this.celebrationTimer === 0) {
        this.celebrationBanner = null;
      }
    }

    // Screen shake decay (<= 3.5px, <= 180ms)
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (
      this.shakeTimer > 0 &&
      this.shakeIntensity > 0.05 &&
      this.options.screenShake &&
      !this.options.reducedMotion &&
      !this.options.calmEffectsMode
    ) {
      const decay = this.shakeTimer / MAX_SHAKE_DURATION_SEC;
      const amp = Math.min(MAX_SHAKE_PX, this.shakeIntensity * decay);
      this.shakeOffsetX = Math.max(-MAX_SHAKE_PX, Math.min(MAX_SHAKE_PX, (Math.random() * 2 - 1) * amp));
      this.shakeOffsetY = Math.max(-MAX_SHAKE_PX, Math.min(MAX_SHAKE_PX, (Math.random() * 2 - 1) * amp));
    } else {
      this.shakeIntensity = 0;
      this.shakeTimer = 0;
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }
  }

  public spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    maxSpeed: number,
    maxLife: number
  ): void {
    if (!this.options.visualEffects) {
      return;
    }
    const actualCount = this.options.reducedMotion ? Math.min(4, count) : count;
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < actualCount; i++) {
      const p = this.particlePool[i];
      if (!p || p.active) {
        continue;
      }
      const angle = (Math.PI * 2 * spawned) / actualCount + Math.random() * 0.4;
      const speed = (0.35 + Math.random() * 0.65) * maxSpeed;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.radius = 1.8 + Math.random() * 2.4;
      p.color = color;
      p.maxLife = maxLife;
      p.life = maxLife;
      spawned++;
    }
  }

  public spawnLaser(
    endX: number,
    endY: number,
    color: string,
    maxLife: number,
    width: number
  ): void {
    if (!this.options.visualEffects) {
      return;
    }
    this.lasers.push({
      startX: TURRET_X,
      startY: TURRET_Y - 14,
      endX,
      endY,
      color,
      life: maxLife,
      maxLife,
      width,
    });
  }

  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    maxLife: number,
    scale: number
  ): void {
    if (this.options.showComboPopups === false || this.options.calmEffectsMode === true) {
      return;
    }
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      this.floatingTexts.shift();
    }
    let adjustedY = y;
    for (let attempt = 0; attempt < MAX_FLOATING_TEXTS; attempt++) {
      const conflict = this.floatingTexts.find(
        (existing) =>
          Math.abs(existing.x - x) < 80 &&
          Math.abs(existing.y - adjustedY) < MIN_FLOATING_TEXT_DY
      );
      if (!conflict) {
        break;
      }
      adjustedY = conflict.y - MIN_FLOATING_TEXT_DY;
    }
    this.floatingTexts.push({
      x,
      y: adjustedY,
      vy: -36,
      text,
      color,
      life: maxLife,
      maxLife,
      scale,
    });
  }

  public spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    maxLife: number
  ): void {
    if (!this.options.visualEffects) {
      return;
    }
    this.shockwaves.push({
      x,
      y,
      radius: 4,
      maxRadius,
      color,
      life: maxLife,
      maxLife,
    });
  }

  public reset(): void {
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (p) {
        p.active = false;
      }
    }
    this.lasers.length = 0;
    this.floatingTexts.length = 0;
    this.shockwaves.length = 0;
    this.shakeIntensity = 0;
    this.shakeTimer = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
    this.shieldWarningTimer = 0;
    this.mistakeFlashTimer = 0;
    this.mistakeTargetId = null;
    this.turretAngleRad = -Math.PI / 2;
    this.celebrationBanner = null;
    this.celebrationTimer = 0;
    this.personalBestCelebrated = false;
  }

  private aimTurretAt(x: number, y: number): void {
    this.turretAngleRad = Math.atan2(y - (TURRET_Y - 14), x - TURRET_X);
  }

  private triggerShake(intensity: number): void {
    if (
      this.options.screenShake &&
      !this.options.reducedMotion &&
      !this.options.calmEffectsMode
    ) {
      this.shakeIntensity = Math.min(MAX_SHAKE_PX, Math.max(this.shakeIntensity, intensity));
      this.shakeTimer = MAX_SHAKE_DURATION_SEC;
    }
  }

  private triggerCelebration(text: string): void {
    if (this.options.calmEffectsMode === true || this.options.showComboPopups === false) {
      return;
    }
    this.celebrationBanner = text;
    this.celebrationTimer = 1.1;
  }
}
