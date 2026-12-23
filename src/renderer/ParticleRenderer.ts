import { ENGINE_CONSTANTS } from '../engine/constants';
import { ARCADE_COLORS } from './EffectsManager';
import { drawMockSafeRoundedRect, MONOSPACE_FONT_STACK } from './TargetPlateRenderer';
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
    ctx.font = `700 13px ${MONOSPACE_FONT_STACK}`;

    for (let i = 0; i < texts.length; i++) {
      const ft = texts[i];
      if (!ft) {
        continue;
      }
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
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
    const duration = 1.1;
    const progress = Math.max(0, Math.min(1, timer / duration));
    const easeOut = 1 - Math.pow(1 - progress, 2);
    const alpha = Math.min(1, easeOut * 1.4);

    const cx = ENGINE_CONSTANTS.ARENA_WIDTH / 2;
    const cy = 18;
    const pillH = 26;
    ctx.font = `700 12px ${MONOSPACE_FONT_STACK}`;
    const textW = ctx.measureText(banner).width;
    const pillW = Math.max(120, textW + 28);
    const left = cx - pillW / 2;
    const top = cy - pillH / 2;

    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(11, 18, 32, 0.92)';
    ctx.strokeStyle = ARCADE_COLORS.amber;
    ctx.lineWidth = 1.25;
    drawMockSafeRoundedRect(ctx, left, top, pillW, pillH, 13);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ARCADE_COLORS.amber;
    ctx.fillText(banner, cx, cy);
    ctx.restore();
  }
}
