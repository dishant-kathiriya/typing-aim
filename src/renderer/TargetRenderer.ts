import type { TargetEntity } from '../engine/types';
import { ARCADE_COLORS } from './EffectsManager';
import {
  resolveLabelPositions,
  TargetPlateRenderer,
} from './TargetPlateRenderer';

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
  private readonly plateRenderer = new TargetPlateRenderer();

  public render(
    ctx: CanvasRenderingContext2D,
    targets: readonly TargetEntity[],
    lockedTargetId: number | null,
    mistakeTargetId: number | null,
    mistakeFlashTimer: number,
    viewportScale = 1
  ): void {
    if (targets.length === 0) {
      return;
    }

    ctx.save();

    const layoutInputs = targets.map((target) => {
      const isLocked = target.id === lockedTargetId;
      const baseFontSize = isLocked ? 18 : 16;
      const measured = this.plateRenderer.measurePlateSize(
        ctx,
        target.word,
        baseFontSize,
        viewportScale
      );
      return {
        id: target.id,
        anchorX: target.x,
        anchorY: target.y,
        width: measured.width,
        height: measured.height,
        locked: isLocked,
      };
    });

    const resolved = resolveLabelPositions(layoutInputs, {
      iterations: 10,
      minX: 16,
      maxX: 984,
      minY: 72,
      maxY: 640,
      gap: 6,
      skipOffscreenRight: true,
    });

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const pos = resolved[i];
      if (!target || !pos || pos.skippedOffscreen) {
        continue;
      }

      const isLocked = target.id === lockedTargetId;
      const isMistake = target.id === mistakeTargetId && mistakeFlashTimer > 0;
      const accent = getTargetAccentColor(target.kind);
      const badgeText =
        target.kind === 'BONUS'
          ? '+SHIELD'
          : target.kind === 'FAST'
            ? 'FAST'
            : undefined;

      this.renderCraftSilhouette(
        ctx,
        pos.x,
        pos.y - (isLocked ? 22 : 20) - (badgeText ? 14 : 6),
        target.kind,
        accent
      );

      this.plateRenderer.renderPlate(ctx, {
        x: pos.x,
        y: pos.y,
        anchorX: pos.anchorX,
        anchorY: pos.anchorY,
        word: target.word,
        typedIndex: target.typedIndex,
        accentColor: accent,
        isLocked,
        isMistake,
        mistakeTimer: isMistake ? mistakeFlashTimer : 0,
        badgeText,
        badgeColor: accent,
        baseFontSize: isLocked ? 18 : 16,
        viewportScale,
        displacedDist: pos.displacedDist,
      });
    }

    ctx.restore();
  }

  private renderCraftSilhouette(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    kind: TargetEntity['kind'],
    accent: string
  ): void {
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;

    if (kind === 'FAST') {
      // Swept-wing dart
      ctx.beginPath();
      ctx.moveTo(cx, cy + 7);
      ctx.lineTo(cx - 12, cy - 7);
      ctx.lineTo(cx, cy - 3);
      ctx.lineTo(cx + 12, cy - 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'BONUS') {
      // Armored supply pod
      ctx.fillRect(cx - 10, cy - 5, 20, 10);
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 5);
      ctx.lineTo(cx + 10, cy - 5);
      ctx.lineTo(cx + 10, cy + 5);
      ctx.lineTo(cx - 10, cy + 5);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 14, cy - 2, 4, 4);
      ctx.fillRect(cx + 10, cy - 2, 4, 4);
    } else {
      // STANDARD interceptor drone
      ctx.beginPath();
      ctx.moveTo(cx, cy + 6);
      ctx.lineTo(cx - 10, cy - 2);
      ctx.lineTo(cx - 4, cy - 6);
      ctx.lineTo(cx + 4, cy - 6);
      ctx.lineTo(cx + 10, cy - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}
