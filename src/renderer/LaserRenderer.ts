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

      // Outer beam (zero shadowBlur)
      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = beam.width * 1.8;
      ctx.beginPath();
      ctx.moveTo(beam.startX, beam.startY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();

      // Crisp bright core
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ARCADE_COLORS.white;
      ctx.lineWidth = Math.max(1, beam.width * 0.65);
      ctx.beginPath();
      ctx.moveTo(beam.startX, beam.startY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();
    }
    ctx.restore();
  }
}
