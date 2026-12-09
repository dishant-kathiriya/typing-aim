import { ARCADE_COLORS } from './EffectsManager';
import type { LaserBeam } from './types';

export class LaserRenderer {
  public render(ctx: CanvasRenderingContext2D, lasers: readonly LaserBeam[]): void {
    if (lasers.length === 0) {
      return;
    }

    ctx.save();
    for (let i = 0; i < lasers.length; i++) {
      const beam = lasers[i];
      if (!beam) {
        continue;
      }
      const alpha = Math.max(0, Math.min(1, beam.life / beam.maxLife));

      // Outer glow beam
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = beam.color;
      ctx.shadowColor = beam.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = beam.width * 2.1;
      ctx.beginPath();
      ctx.moveTo(beam.startX, beam.startY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();

      // Bright white-hot core
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ARCADE_COLORS.white;
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, beam.width * 0.65);
      ctx.beginPath();
      ctx.moveTo(beam.startX, beam.startY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();
    }
    ctx.restore();
  }
}
