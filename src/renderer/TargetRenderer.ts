import type { TargetEntity } from '../engine/types';
import { ARCADE_COLORS } from './EffectsManager';

export function getTargetAccentColor(kind: TargetEntity['kind']): string {
  switch (kind) {
    case 'BONUS':
      return ARCADE_COLORS.purple;
    case 'FAST':
      return ARCADE_COLORS.orange;
    case 'STANDARD':
    default:
      return ARCADE_COLORS.cyan;
  }
}

export class TargetRenderer {
  public render(
    ctx: CanvasRenderingContext2D,
    targets: readonly TargetEntity[],
    lockedTargetId: number | null,
    mistakeTargetId: number | null,
    mistakeFlashTimer: number
  ): void {
    ctx.save();
    ctx.font = '700 18px "Cascadia Code", "Fira Code", Consolas, monospace';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (!target) {
        continue;
      }

      const isLocked = target.id === lockedTargetId;
      const isMistake = target.id === mistakeTargetId && mistakeFlashTimer > 0;
      const accent = isMistake ? ARCADE_COLORS.rose : getTargetAccentColor(target.kind);

      const textWidth = ctx.measureText(target.word).width;
      const padX = 16;
      const boxW = Math.max(68, textWidth + padX * 2);
      const boxH = 34;
      const left = target.x - boxW / 2;
      const top = target.y - boxH / 2;

      // High-contrast backing pill
      ctx.fillStyle = isLocked ? 'rgba(15, 23, 42, 0.95)' : 'rgba(9, 13, 25, 0.88)';
      ctx.strokeStyle = isLocked ? ARCADE_COLORS.lime : accent;
      ctx.lineWidth = isLocked ? 2.5 : 1.5;
      ctx.shadowColor = isLocked ? ARCADE_COLORS.lime : accent;
      ctx.shadowBlur = isLocked ? 14 : 6;

      this.roundRect(ctx, left, top, boxW, boxH, 8);
      ctx.fill();
      ctx.stroke();

      // Special target badge
      if (target.kind !== 'STANDARD') {
        ctx.shadowBlur = 0;
        ctx.fillStyle = accent;
        ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
        const tag = target.kind === 'BONUS' ? '+SHIELD' : 'FAST';
        const tagWidth = ctx.measureText(tag).width;
        ctx.fillText(tag, target.x - tagWidth / 2, top - 8);
        ctx.font = '700 18px "Cascadia Code", "Fira Code", Consolas, monospace';
      }

      // Locked targeting brackets
      if (isLocked) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = ARCADE_COLORS.lime;
        ctx.lineWidth = 2;
        const b = 6;
        // Top-left & bottom-right reticle ticks
        ctx.beginPath();
        ctx.moveTo(left - 5, top + b);
        ctx.lineTo(left - 5, top - 5);
        ctx.lineTo(left + b, top - 5);
        ctx.moveTo(left + boxW - b, top + boxH + 5);
        ctx.lineTo(left + boxW + 5, top + boxH + 5);
        ctx.lineTo(left + boxW + 5, top + boxH - b);
        ctx.stroke();
      }

      // Word text with typed prefix highlighted
      ctx.shadowBlur = 0;
      const typed = target.word.slice(0, target.typedIndex);
      const remaining = target.word.slice(target.typedIndex);
      const startX = target.x - textWidth / 2;

      if (typed.length > 0) {
        ctx.fillStyle = ARCADE_COLORS.lime;
        ctx.fillText(typed, startX, target.y);
      }

      const typedWidth = typed.length > 0 ? ctx.measureText(typed).width : 0;
      ctx.fillStyle = isMistake ? ARCADE_COLORS.rose : ARCADE_COLORS.white;
      ctx.fillText(remaining, startX + typedWidth, target.y);
    }

    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
