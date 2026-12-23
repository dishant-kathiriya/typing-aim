import { ENGINE_CONSTANTS } from '../engine/constants';
import { ARCADE_COLORS } from './EffectsManager';

export class ShieldRenderer {
  public render(
    ctx: CanvasRenderingContext2D,
    shield: number,
    maxShield: number,
    warningTimer: number,
    turretAngleRad: number,
    ammoTier: 1 | 2 | 3 | 4 = 1
  ): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const h = ENGINE_CONSTANTS.ARENA_HEIGHT;
    const lineY = ENGINE_CONSTANTS.DEFENSE_LINE_Y;
    const ratio = maxShield > 0 ? Math.max(0, Math.min(1, shield / maxShield)) : 0;

    ctx.save();

    // Segmented emitter barrier along defense line (zero shadowBlur)
    const barrierColor =
      warningTimer > 0
        ? ARCADE_COLORS.rose
        : ratio < 0.3
          ? ARCADE_COLORS.orange
          : ARCADE_COLORS.cyan;

    const segCount = 12;
    const leftX = 24;
    const rightX = w - 24;
    const span = rightX - leftX;
    const segStep = span / segCount;

    ctx.strokeStyle = barrierColor;
    ctx.lineWidth = warningTimer > 0 ? 2.5 : 1.75;
    for (let i = 0; i < segCount; i++) {
      const sx1 = leftX + i * segStep + 4;
      const sx2 = leftX + (i + 1) * segStep - 4;
      ctx.globalAlpha = i / segCount <= ratio ? 0.85 : 0.22;
      ctx.beginPath();
      ctx.moveTo(sx1, lineY);
      ctx.lineTo(sx2, lineY);
      ctx.stroke();

      // Emitter node
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx1 - 3, lineY - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // Subtle 1.5px perimeter rim pulse (alpha <= 0.14, 200ms)
    if (warningTimer > 0) {
      const pulseAlpha = Math.min(0.14, (warningTimer / 0.2) * 0.14);
      ctx.save();
      ctx.globalAlpha = pulseAlpha;
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(2, 2);
      ctx.lineTo(w - 2, 2);
      ctx.lineTo(w - 2, h - 2);
      ctx.lineTo(2, h - 2);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Armored railgun / plasma turret mount
    const cx = w / 2;
    const cy = lineY;

    // Stabilizer struts
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 42, cy + 12);
    ctx.lineTo(cx - 24, cy - 2);
    ctx.lineTo(cx - 18, cy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + 42, cy + 12);
    ctx.lineTo(cx + 24, cy - 2);
    ctx.lineTo(cx + 18, cy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Armored turret housing
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = barrierColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy + 4, 24, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tier LED indicators along base
    for (let t = 0; t < 4; t++) {
      const ledX = cx - 12 + t * 8;
      const lit = t < ammoTier;
      ctx.fillStyle = lit ? ARCADE_COLORS.cyan : '#1e293b';
      ctx.fillRect(ledX - 2, cy - 1, 4, 4);
    }

    // Axial recoil-damped railgun barrel
    ctx.translate(cx, cy - 8);
    ctx.rotate(turretAngleRad);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, -5, 26, 3);
    ctx.fillRect(0, 2, 26, 3);
    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.fillRect(4, -1.5, 24, 3);

    ctx.restore();
  }
}
