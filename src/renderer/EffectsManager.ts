import { ENGINE_CONSTANTS } from '../engine/constants';
import type { EngineEvent, HudSnapshot, TargetEntity } from '../engine/types';
import type { FloatingText, LaserBeam, Particle, RendererOptions } from './types';

export const MAX_PARTICLES = 200;
const TURRET_X = ENGINE_CONSTANTS.ARENA_WIDTH / 2;
const TURRET_Y = ENGINE_CONSTANTS.DEFENSE_LINE_Y;

export const ARCADE_COLORS = {
  bgDeep: '#060913',
  bgNavy: '#0c1428',
  cyan: '#22d3ee',
  purple: '#a855f7',
  orange: '#fb923c',
  lime: '#84cc16',
  emerald: '#4ade80',
  rose: '#fb7185',
  amber: '#fbbf24',
  white: '#f8fafc',
} as const;

export class EffectsManager {
  private readonly particlePool: Particle[] = [];
  private readonly lasers: LaserBeam[] = [];
  private readonly floatingTexts: FloatingText[] = [];

  private options: RendererOptions;
  private shakeIntensity = 0;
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
          this.spawnBurst(target.x, target.y, 4, ARCADE_COLORS.lime, 90, 0.25);
        }
        break;
      }
      case 'KEY_MISTAKE':
        this.mistakeTargetId = event.targetId;
        this.mistakeFlashTimer = 0.22;
        this.triggerShake(4);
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
        this.spawnBurst(event.target.x, event.target.y, 18, burstColor, 190, 0.55);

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
        this.triggerShake(event.target.kind === 'BONUS' ? 7 : 4.5);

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
        this.shieldWarningTimer = 0.5;
        this.triggerShake(9);
        this.spawnBurst(event.target.x, TURRET_Y - 6, 12, ARCADE_COLORS.rose, 150, 0.45);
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
          this.shieldWarningTimer = 0.8;
          this.triggerShake(12);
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

    // Screen shake decay
    if (this.shakeIntensity > 0.1 && this.options.screenShake && !this.options.reducedMotion) {
      this.shakeOffsetX = (Math.random() * 2 - 1) * this.shakeIntensity;
      this.shakeOffsetY = (Math.random() * 2 - 1) * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.04, dt);
    } else {
      this.shakeIntensity = 0;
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
    this.floatingTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      life: maxLife,
      maxLife,
      scale,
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
    this.shakeIntensity = 0;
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
    if (this.options.screenShake && !this.options.reducedMotion) {
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    }
  }

  private triggerCelebration(text: string): void {
    this.celebrationBanner = text;
    this.celebrationTimer = 1.6;
  }
}
