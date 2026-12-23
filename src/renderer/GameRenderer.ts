import { BackgroundRenderer } from './BackgroundRenderer';
import { EffectsManager } from './EffectsManager';
import { LaserRenderer } from './LaserRenderer';
import { ParticleRenderer } from './ParticleRenderer';
import { ShieldRenderer } from './ShieldRenderer';
import { TargetRenderer } from './TargetRenderer';
import type { RenderFrameState } from './types';
import { applyWorldTransformAndClip, computeViewportTransform } from './ViewportMath';

export class GameRenderer {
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
    frameState: RenderFrameState,
    effects: EffectsManager,
    reducedMotion: boolean
  ): void {
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0) {
      return;
    }

    const viewport = computeViewportTransform(canvasWidthPx, canvasHeightPx);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070a12';
    ctx.fillRect(0, 0, canvasWidthPx, canvasHeightPx);

    applyWorldTransformAndClip(ctx, viewport);

    // Subtle screen shake in logical coordinates
    if (frameState.shakeOffsetX !== 0 || frameState.shakeOffsetY !== 0) {
      ctx.translate(frameState.shakeOffsetX, frameState.shakeOffsetY);
    }

    this.background.render(ctx, reducedMotion);
    this.shield.render(
      ctx,
      frameState.shield,
      frameState.maxShield,
      frameState.shieldWarningTimer,
      frameState.turretAngleRad
    );
    this.lasers.render(ctx, effects.getLasers());
    this.targets.render(
      ctx,
      frameState.targets,
      frameState.lockedTargetId,
      frameState.mistakeTargetId,
      frameState.mistakeFlashTimer,
      viewport.scale
    );
    this.particles.renderParticles(ctx, effects.getParticles());
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());
    this.particles.renderCelebrationBanner(
      ctx,
      frameState.celebrationBanner,
      frameState.celebrationTimer
    );

    ctx.restore();
  }
}
