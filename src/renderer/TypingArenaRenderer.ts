import type { ProjectileEntity } from '../engine/combat/types';
import { ENGINE_CONSTANTS } from '../engine/constants';
import type { GameSpecificRenderState } from '../engine/core/IGameController';
import { BackgroundRenderer } from './BackgroundRenderer';
import { ARCADE_COLORS, EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { LaserRenderer } from './LaserRenderer';
import { ParticleRenderer } from './ParticleRenderer';
import { ShieldRenderer } from './ShieldRenderer';
import { TargetRenderer } from './TargetRenderer';
import type { Shockwave } from './types';

export class TypingArenaRenderer implements IGameRenderer {
  private readonly background = new BackgroundRenderer();
  private readonly shield = new ShieldRenderer();
  private readonly targets = new TargetRenderer();
  private readonly lasers = new LaserRenderer();
  private readonly particles = new ParticleRenderer();

  public updateBackground(dt: number, reducedMotion: boolean): void {
    this.background.update(dt, reducedMotion);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasWidthPx: number,
    canvasHeightPx: number,
    renderState: GameSpecificRenderState,
    effects: EffectsManager,
    reducedMotion: boolean
  ): void {
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0 || renderState.gameId !== 'typing-arena') {
      return;
    }

    const scaleX = canvasWidthPx / ENGINE_CONSTANTS.ARENA_WIDTH;
    const scaleY = canvasHeightPx / ENGINE_CONSTANTS.ARENA_HEIGHT;
    const { snapshot, targets, projectiles, ammoTier } = renderState;
    const shake = effects.getShakeOffset();
    const mistake = effects.getMistakeState();
    const celebration = effects.getCelebration();

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    this.background.render(ctx, reducedMotion);

    // Active power-up ambient tint (e.g. TIME_FREEZE frost glow)
    const activePowerUps = snapshot.activePowerUps ?? [];
    if (activePowerUps.some((p) => p.id === 'TIME_FREEZE')) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 198, 217, 0.06)';
      ctx.fillRect(0, 0, ENGINE_CONSTANTS.ARENA_WIDTH, ENGINE_CONSTANTS.ARENA_HEIGHT);
      ctx.restore();
    }

    this.shield.render(
      ctx,
      snapshot.shield,
      snapshot.maxShield,
      effects.getShieldWarningTimer(),
      effects.getTurretAngleRad()
    );

    this.renderAmmoTierBadge(ctx, ammoTier);
    this.renderShockwaves(ctx, effects.getShockwaves());
    this.renderProjectiles(ctx, projectiles);
    this.lasers.render(ctx, effects.getLasers());

    this.targets.render(
      ctx,
      targets,
      snapshot.lockedTargetId,
      mistake.targetId,
      mistake.timer
    );

    this.particles.renderParticles(ctx, effects.getParticles());
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: readonly ProjectileEntity[]
  ): void {
    if (projectiles.length === 0) {
      return;
    }

    ctx.save();
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p || !p.active) {
        continue;
      }

      const speed = Math.hypot(p.vx, p.vy);
      const nx = speed > 0.0001 ? p.vx / speed : 0;
      const ny = speed > 0.0001 ? p.vy / speed : -1;
      const trailLen = Math.min(36, Math.max(14, p.radius * 4.5));

      // Motion trail
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(2, p.radius * 0.9);
      ctx.globalAlpha = 0.48;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.moveTo(p.x - nx * trailLen, p.y - ny * trailLen);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Projectile core
      ctx.globalAlpha = 1;
      ctx.fillStyle = ARCADE_COLORS.white;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();

      // Colored outer halo
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D, shockwaves: readonly Shockwave[]): void {
    if (shockwaves.length === 0) {
      return;
    }

    ctx.save();
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      if (!sw) {
        continue;
      }
      const alpha = Math.max(0, Math.min(0.68, (sw.life / sw.maxLife) * 0.68));
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderAmmoTierBadge(ctx: CanvasRenderingContext2D, ammoTier: 1 | 2 | 3 | 4): void {
    if (ammoTier <= 1) {
      return;
    }
    const color =
      ammoTier === 4
        ? ARCADE_COLORS.amber
        : ammoTier === 3
          ? ARCADE_COLORS.orange
          : ARCADE_COLORS.purple;
    const cx = ENGINE_CONSTANTS.ARENA_WIDTH / 2;
    const cy = ENGINE_CONSTANTS.DEFENSE_LINE_Y + 26;

    ctx.save();
    ctx.font = '700 11px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `TIER ${ammoTier}`;
    const boxW = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(7, 10, 18, 0.82)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.fillRect(cx - boxW / 2, cy - 9, boxW, 18);
    ctx.strokeRect(cx - boxW / 2, cy - 9, boxW, 18);
    ctx.fillStyle = color;
    ctx.fillText(label, cx, cy);
    ctx.restore();
  }
}
