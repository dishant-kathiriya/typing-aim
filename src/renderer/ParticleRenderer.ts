import { ENGINE_CONSTANTS } from '../engine/constants';
import { ARCADE_COLORS } from './EffectsManager';
import type { FloatingText, Particle } from './types';

export class ParticleRenderer {
  public renderParticles(ctx: CanvasRenderingContext2D, particles: readonly Particle[]): void {
    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p || !p.active) {
        continue;
      }
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  public renderFloatingTexts(
    ctx: CanvasRenderingContext2D,
    texts: readonly FloatingText[]
  ): void {
    if (texts.length === 0) {
      return;
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 14px "Cascadia Code", Consolas, monospace';

    for (let i = 0; i < texts.length; i++) {
      const ft = texts[i];
      if (!ft) {
        continue;
      }
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 6;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  public renderCelebrationBanner(
    ctx: CanvasRenderingContext2D,
    banner: string | null,
    timer: number
  ): void {
    if (!banner || timer <= 0) {
      return;
    }
    ctx.save();
    const alpha = Math.min(1, timer * 1.5);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = ARCADE_COLORS.amber;
    ctx.shadowColor = ARCADE_COLORS.purple;
    ctx.shadowBlur = 16;
    ctx.fillText(banner, ENGINE_CONSTANTS.ARENA_WIDTH / 2, 74);
    ctx.restore();
  }
}
