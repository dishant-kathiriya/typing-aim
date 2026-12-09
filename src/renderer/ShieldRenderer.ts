import { ENGINE_CONSTANTS } from '../engine/constants';
import { ARCADE_COLORS } from './EffectsManager';

export class ShieldRenderer {
  public render(
    ctx: CanvasRenderingContext2D,
    shield: number,
    maxShield: number,
    warningTimer: number,
    turretAngleRad: number
  ): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const lineY = ENGINE_CONSTANTS.DEFENSE_LINE_Y;
    const ratio = maxShield > 0 ? Math.max(0, Math.min(1, shield / maxShield)) : 0;

    ctx.save();

    // Defense zone barrier gradient
    const barrierColor =
      warningTimer > 0
        ? ARCADE_COLORS.rose
        : ratio < 0.3
          ? ARCADE_COLORS.orange
          : ARCADE_COLORS.cyan;

    ctx.strokeStyle = barrierColor;
    ctx.lineWidth = warningTimer > 0 ? 3.5 : 2;
    ctx.shadowColor = barrierColor;
    ctx.shadowBlur = warningTimer > 0 ? 18 : 10;

    ctx.beginPath();
    ctx.moveTo(24, lineY);
    ctx.lineTo(w - 24, lineY);
    ctx.stroke();

    // Warning flash overlay on defense zone
    if (warningTimer > 0) {
      const alpha = Math.min(0.32, warningTimer * 0.6);
      const warnGrad = ctx.createLinearGradient(0, lineY - 60, 0, ENGINE_CONSTANTS.ARENA_HEIGHT);
      warnGrad.addColorStop(0, 'rgba(251, 113, 133, 0)');
      warnGrad.addColorStop(1, `rgba(251, 113, 133, ${alpha})`);
      ctx.fillStyle = warnGrad;
      ctx.fillRect(0, lineY - 60, w, ENGINE_CONSTANTS.ARENA_HEIGHT - (lineY - 60));
    }

    // Central defense turret
    const cx = w / 2;
    const cy = lineY;

    // Turret base dome
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#131d36';
    ctx.strokeStyle = ARCADE_COLORS.purple;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy + 4, 24, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rotating barrel
    ctx.translate(cx, cy - 8);
    ctx.rotate(turretAngleRad);
    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.shadowColor = ARCADE_COLORS.cyan;
    ctx.shadowBlur = 12;
    ctx.fillRect(0, -3.5, 24, 7);

    ctx.restore();
  }
}
