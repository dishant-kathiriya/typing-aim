import type {
  GameSpecificRenderState,
  RacerObstacleEntity,
} from '../engine/core/IGameController';
import { ARCADE_COLORS, type EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { TargetPlateRenderer } from './TargetPlateRenderer';
import { applyWorldTransformAndClip, computeViewportTransform } from './ViewportMath';

const VISIBLE_RANGE_METERS = 185;
const MAX_PLATE_Y = 340;
const MIN_PLATE_VERTICAL_GAP = 44;

export class TypingRacerOverlayRenderer implements IGameRenderer {
  private readonly plateRenderer = new TargetPlateRenderer();
  private lowGraphics = false;
  private animTime = 0;

  public setLowGraphics(enabled: boolean): void {
    this.lowGraphics = enabled;
  }

  public updateBackground(dt: number, reducedMotion: boolean): void {
    // 3D background is driven by TypingRacer3DRenderer
    if (!reducedMotion && Number.isFinite(dt) && dt > 0) {
      this.animTime += Math.min(dt, 0.1);
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasWidthPx: number,
    canvasHeightPx: number,
    renderState: GameSpecificRenderState,
    _effects: EffectsManager,
    reducedMotion: boolean
  ): void {
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0) {
      return;
    }

    // Transparent overlay: clear with clearRect (never draw an opaque background)
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasWidthPx, canvasHeightPx);

    if (renderState.gameId !== 'typing-racer') {
      ctx.restore();
      return;
    }

    const viewport = computeViewportTransform(canvasWidthPx, canvasHeightPx);
    applyWorldTransformAndClip(ctx, viewport);

    const { snapshot, obstacles, track } = renderState;
    const curvature = track?.curvature ?? 0;

    // Subtle peripheral speed-lines / motion-blur overlay during Nitro
    if (renderState.nitroActive && !this.lowGraphics && !reducedMotion) {
      this.renderNitroSpeedLines(ctx);
    }

    this.renderUpcomingPlates(
      ctx,
      obstacles,
      curvature,
      snapshot.lockedTargetId,
      viewport.scale
    );

    ctx.restore();
  }

  private renderNitroSpeedLines(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    const linesPerSide = 8;

    for (let i = 0; i < linesPerSide * 2; i++) {
      const isLeft = i % 2 === 0;
      const sideIdx = Math.floor(i / 2);
      const t = (sideIdx + ((this.animTime * 2.6 + i * 0.17) % 1)) / linesPerSide;

      // Distribute vertically across the outer margins only
      const yBase = 110 + t * 500;
      const tilt = ((yBase - 350) / 350) * 18;
      const len = 48 + (i % 3) * 26;

      // Strictly confined to outer screen margins: x < 180 (left) or x > 820 (right)
      const inset = (i % 4) * 18;
      let x1: number;
      let x2: number;
      if (isLeft) {
        x1 = 8 + inset;
        x2 = Math.min(176, x1 + len);
      } else {
        x1 = 992 - inset;
        x2 = Math.max(824, x1 - len);
      }
      const y1 = yBase;
      const y2 = yBase + tilt * 0.5;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(56, 189, 248, 0.20)' : 'rgba(224, 242, 254, 0.14)';
      ctx.lineWidth = i % 3 === 0 ? 1.6 : 1.1;
      ctx.stroke();
    }

    ctx.restore();
  }

  private getObstacleVisuals(obs: RacerObstacleEntity): { color: string; actionChip: string } {
    switch (obs.kind) {
      case 'NITRO_GATE':
        return { color: ARCADE_COLORS.cyan, actionChip: 'NITRO' };
      case 'POWER_UP':
        return { color: ARCADE_COLORS.emerald, actionChip: 'PWR' };
      case 'STEER_LEFT':
        return { color: ARCADE_COLORS.amber, actionChip: 'STEER <<' };
      case 'STEER_RIGHT':
        return { color: ARCADE_COLORS.amber, actionChip: 'STEER >>' };
      case 'BRAKE_ZONE':
        return { color: ARCADE_COLORS.orange, actionChip: 'BRAKE' };
      case 'DRIFT_ZONE':
        return { color: ARCADE_COLORS.purple, actionChip: 'DRIFT' };
      case 'HAZARD':
      default:
        return {
          color: ARCADE_COLORS.rose,
          actionChip:
            obs.hazardType === 'OIL_SLICK'
              ? 'OIL SLICK'
              : obs.hazardType === 'DRONE'
                ? 'DRONE'
                : 'BARRIER',
        };
    }
  }

  private renderUpcomingPlates(
    ctx: CanvasRenderingContext2D,
    obstacles: readonly RacerObstacleEntity[],
    curvature: number,
    lockedTargetId: number | null,
    viewportScale: number
  ): void {
    const candidates = obstacles
      .filter((o) => o.distanceAheadMeters >= 0 && o.distanceAheadMeters <= VISIBLE_RANGE_METERS)
      .sort((a, b) => a.distanceAheadMeters - b.distanceAheadMeters)
      .slice(0, 2);

    if (candidates.length === 0) {
      return;
    }

    const laidOut = candidates.map((obs) => {
      const laneOffset =
        obs.kind === 'NITRO_GATE' ? 0 : obs.lane === 0 ? -0.62 : obs.lane === 2 ? 0.62 : 0;
      const t = 1 - Math.max(0, Math.min(1, obs.distanceAheadMeters / VISIBLE_RANGE_METERS));
      const spreadX = 180 + t * 140;
      const x = Math.max(
        140,
        Math.min(860, 500 + curvature * 90 * (1 - t) + laneOffset * spreadX)
      );
      // Position plates strictly above the 3D road & car (y: 115..245, clamped <= 340)
      const y = Math.max(115, Math.min(MAX_PLATE_Y, Math.min(245, 130 + t * 110)));
      const { color, actionChip } = this.getObstacleVisuals(obs);
      return {
        obs,
        x,
        y,
        color,
        actionChip,
      };
    });

    // Enforce >= 44px vertical separation (>= 32px requirement) and y <= 340
    if (laidOut.length === 2) {
      const near = laidOut[0]!;
      const far = laidOut[1]!;
      if (Math.abs(near.y - far.y) < MIN_PLATE_VERTICAL_GAP) {
        far.y = near.y >= 165 ? near.y - 48 : near.y + 48;
      }
      far.y = Math.max(110, Math.min(MAX_PLATE_Y, far.y));
      near.y = Math.max(110, Math.min(MAX_PLATE_Y, near.y));
    }

    // Draw far -> near so nearest plate renders on top
    for (let i = laidOut.length - 1; i >= 0; i--) {
      const item = laidOut[i]!;
      const isLocked = item.obs.id === lockedTargetId;
      this.plateRenderer.renderPlate(ctx, {
        x: item.x,
        y: item.y,
        word: item.obs.prompt,
        typedIndex: item.obs.typedIndex,
        accentColor: item.color,
        isLocked,
        isMistake: false,
        badgeText: item.actionChip,
        badgeColor: item.color,
        baseFontSize: isLocked ? 21 : 18,
        viewportScale,
        minBoxWidth: 96,
        boxHeight: 40,
      });
    }
  }
}
