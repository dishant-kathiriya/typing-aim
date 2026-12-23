import { ENGINE_CONSTANTS } from '../engine/constants';

export interface ViewportTransform {
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function clampDpr(dpr?: number): number {
  const value = typeof dpr === 'number' && Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return Math.min(value, 2);
}

export function computeViewportTransform(
  canvasWidthPx: number,
  canvasHeightPx: number,
  worldWidth: number = ENGINE_CONSTANTS.ARENA_WIDTH,
  worldHeight: number = ENGINE_CONSTANTS.ARENA_HEIGHT
): ViewportTransform {
  const w = Math.max(1, Number.isFinite(canvasWidthPx) ? canvasWidthPx : 1);
  const h = Math.max(1, Number.isFinite(canvasHeightPx) ? canvasHeightPx : 1);
  const ww = Math.max(1, worldWidth);
  const wh = Math.max(1, worldHeight);
  const scale = Math.min(w / ww, h / wh);
  const offsetX = (w - ww * scale) / 2;
  const offsetY = (h - wh * scale) / 2;

  return {
    width: w,
    height: h,
    worldWidth: ww,
    worldHeight: wh,
    scale,
    offsetX,
    offsetY,
  };
}

export function applyWorldTransformAndClip(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportTransform
): void {
  if (typeof ctx.rect === 'function' && typeof ctx.clip === 'function') {
    ctx.beginPath();
    ctx.rect(
      viewport.offsetX,
      viewport.offsetY,
      viewport.worldWidth * viewport.scale,
      viewport.worldHeight * viewport.scale
    );
    ctx.clip();
  }

  ctx.setTransform(
    viewport.scale,
    0,
    0,
    viewport.scale,
    viewport.offsetX,
    viewport.offsetY
  );
}

export function snapHalfPixel(coord: number): number {
  return Math.round(coord) + 0.5;
}
