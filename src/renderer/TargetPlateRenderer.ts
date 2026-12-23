export const MONOSPACE_FONT_STACK =
  "'Cascadia Mono', 'Consolas', 'SFMono-Regular', ui-monospace, monospace";

export interface LabelLayoutInput {
  id: number | string;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  locked?: boolean;
}

export type LabelExclusionZone =
  | { x: number; y: number; radius: number }
  | { left: number; top: number; right: number; bottom: number };

export interface ResolveLabelOptions {
  iterations?: number;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
  gap?: number;
  skipOffscreenRight?: boolean;
  exclusionZones?: readonly LabelExclusionZone[];
}

export interface ResolvedLabelPosition {
  id: number | string;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  displacedDist: number;
  skippedOffscreen: boolean;
}

export interface TargetPlateDrawOptions {
  x: number;
  y: number;
  anchorX?: number;
  anchorY?: number;
  word: string;
  typedIndex: number;
  accentColor: string;
  isLocked: boolean;
  isMistake: boolean;
  mistakeTimer?: number;
  badgeText?: string;
  badgeColor?: string;
  baseFontSize?: number;
  viewportScale?: number;
  displacedDist?: number;
  minBoxWidth?: number;
  boxHeight?: number;
}

const DEFAULT_MIN_X = 16;
const DEFAULT_MAX_X = 984;
const DEFAULT_MIN_Y = 72;
const DEFAULT_MAX_Y = 640;

export function getEffectivePlateFontSize(
  baseFontSize: number,
  viewportScale = 1
): number {
  if (viewportScale > 0 && viewportScale < 0.65) {
    const floorWorldPx = 10.5 / Math.max(0.2, viewportScale);
    return Math.max(baseFontSize, Math.ceil(floorWorldPx));
  }
  return baseFontSize;
}

export function drawMockSafeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.quadraticCurveTo === 'function' && radius > 0) {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  } else if (radius > 0) {
    // Chamfered fallback for minimal mocks without quadraticCurveTo
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.lineTo(x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.lineTo(x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.lineTo(x, y + h - radius);
    ctx.lineTo(x, y + radius);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
  }
  ctx.closePath();
}

export function resolveLabelPositions(
  items: readonly LabelLayoutInput[],
  options: ResolveLabelOptions = {}
): ResolvedLabelPosition[] {
  const iterations = Math.max(8, Math.min(12, Math.round(options.iterations ?? 10)));
  const minX = options.minX ?? DEFAULT_MIN_X;
  const maxX = options.maxX ?? DEFAULT_MAX_X;
  const minY = options.minY ?? DEFAULT_MIN_Y;
  const maxY = options.maxY ?? DEFAULT_MAX_Y;
  const gap = options.gap ?? 6;
  const skipOffscreenRight = options.skipOffscreenRight ?? true;
  const exclusionZones = options.exclusionZones ?? [];

  const nodes = items.map((item) => {
    const skippedOffscreen = skipOffscreenRight && item.anchorX > 1000;
    return {
      id: item.id,
      x: item.anchorX,
      y: item.anchorY,
      anchorX: item.anchorX,
      anchorY: item.anchorY,
      width: item.width,
      height: item.height,
      locked: Boolean(item.locked),
      skippedOffscreen,
    };
  });

  const clampNode = (node: (typeof nodes)[number]) => {
    if (node.skippedOffscreen) {
      return;
    }
    const halfW = node.width / 2;
    const halfH = node.height / 2;
    const loX = minX + halfW;
    const hiX = maxX - halfW;
    const loY = minY + halfH;
    const hiY = maxY - halfH;

    if (loX <= hiX) {
      node.x = Math.max(loX, Math.min(hiX, node.x));
    } else {
      node.x = (minX + maxX) / 2;
    }
    if (loY <= hiY) {
      node.y = Math.max(loY, Math.min(hiY, node.y));
    } else {
      node.y = (minY + maxY) / 2;
    }
  };

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node) {
      clampNode(node);
    }
  }

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (!a || a.skippedOffscreen) {
        continue;
      }

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        if (!b || b.skippedOffscreen) {
          continue;
        }

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reqX = (a.width + b.width) / 2 + gap;
        const reqY = (a.height + b.height) / 2 + gap;
        const overlapX = reqX - Math.abs(dx);
        const overlapY = reqY - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          const weightA = a.locked && !b.locked ? 0.25 : !a.locked && b.locked ? 0.75 : 0.5;
          const weightB = 1 - weightA;

          if (overlapY <= overlapX) {
            const dir = dy >= 0 ? 1 : -1;
            a.y -= dir * overlapY * weightA;
            b.y += dir * overlapY * weightB;
          } else {
            const dir = dx >= 0 ? 1 : -1;
            a.x -= dir * overlapX * weightA;
            b.x += dir * overlapX * weightB;
          }
        }
      }

      // Exclusion zone projection
      for (let z = 0; z < exclusionZones.length; z++) {
        const zone = exclusionZones[z];
        if (!zone) {
          continue;
        }
        if ('radius' in zone) {
          const dx = a.x - zone.x;
          const dy = a.y - zone.y;
          const halfW = a.width / 2;
          const halfH = a.height / 2;
          const minR = zone.radius + Math.max(halfH, Math.min(halfW, 24));
          const dist = Math.hypot(dx, dy);
          if (dist < minR) {
            const nx = dist > 0.001 ? dx / dist : 0;
            const ny = dist > 0.001 ? dy / dist : -1;
            a.x = zone.x + nx * minR;
            a.y = zone.y + ny * minR;
          }
        } else {
          const zoneCx = (zone.left + zone.right) / 2;
          const zoneCy = (zone.top + zone.bottom) / 2;
          const zoneHalfW = (zone.right - zone.left) / 2;
          const zoneHalfH = (zone.bottom - zone.top) / 2;
          const dx = a.x - zoneCx;
          const dy = a.y - zoneCy;
          const overlapX = a.width / 2 + zoneHalfW + gap - Math.abs(dx);
          const overlapY = a.height / 2 + zoneHalfH + gap - Math.abs(dy);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapY <= overlapX) {
              a.y += (dy >= 0 ? 1 : -1) * overlapY;
            } else {
              a.x += (dx >= 0 ? 1 : -1) * overlapX;
            }
          }
        }
      }

      clampNode(a);
    }
  }

  return nodes.map((n) => ({
    id: n.id,
    x: n.x,
    y: n.y,
    anchorX: n.anchorX,
    anchorY: n.anchorY,
    width: n.width,
    height: n.height,
    displacedDist: n.skippedOffscreen ? 0 : Math.hypot(n.x - n.anchorX, n.y - n.anchorY),
    skippedOffscreen: n.skippedOffscreen,
  }));
}

export class TargetPlateRenderer {
  public measurePlateSize(
    ctx: CanvasRenderingContext2D,
    word: string,
    baseFontSize = 16,
    viewportScale = 1,
    minBoxWidth = 68,
    boxHeight = 34
  ): { width: number; height: number; fontSize: number; textWidth: number } {
    const fontSize = getEffectivePlateFontSize(baseFontSize, viewportScale);
    ctx.font = `600 ${fontSize}px ${MONOSPACE_FONT_STACK}`;
    const textWidth = ctx.measureText(word).width;
    const padX = 16;
    const width = Math.max(minBoxWidth, textWidth + padX * 2);
    const height = Math.max(boxHeight, Math.round(fontSize * 1.9));
    return { width, height, fontSize, textWidth };
  }

  public renderPlate(ctx: CanvasRenderingContext2D, opts: TargetPlateDrawOptions): void {
    const {
      x,
      y,
      anchorX = x,
      anchorY = y,
      word,
      typedIndex,
      accentColor,
      isLocked,
      isMistake,
      mistakeTimer = 0,
      badgeText,
      badgeColor = accentColor,
      baseFontSize = isLocked ? 18 : 16,
      viewportScale = 1,
      displacedDist = Math.hypot(x - anchorX, y - anchorY),
      minBoxWidth = 68,
      boxHeight = 34,
    } = opts;

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const { width: boxW, height: boxH, fontSize, textWidth } = this.measurePlateSize(
      ctx,
      word,
      baseFontSize,
      viewportScale,
      minBoxWidth,
      boxHeight
    );

    // Local 180ms damped horizontal micro-nudge (±3px) on locked plate only
    let nudgeX = 0;
    if (isLocked && isMistake && mistakeTimer > 0) {
      const progress = Math.max(0, Math.min(1, mistakeTimer / 0.18));
      nudgeX = Math.sin(progress * Math.PI * 3) * 3 * progress;
    }

    const drawX = x + nudgeX;
    const drawY = y;

    // Leader line when displaced > 6px
    if (displacedDist > 6) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = isLocked ? '#38bdf8' : accentColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(drawX, drawY);
      ctx.stroke();
      ctx.restore();
    }

    const left = Math.round(drawX - boxW / 2) + 0.5;
    const top = Math.round(drawY - boxH / 2) + 0.5;
    const mistakeBorder = isLocked && isMistake;
    const borderColor = mistakeBorder ? '#fb7185' : isLocked ? '#38bdf8' : accentColor;

    // Outer 1px dark hairline
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.lineWidth = 1;
    drawMockSafeRoundedRect(ctx, left - 1, top - 1, boxW + 2, boxH + 2, 7);
    ctx.stroke();

    // Layered plate fill + semantic border (zero shadowBlur)
    ctx.fillStyle = isLocked ? 'rgba(15, 23, 42, 0.95)' : 'rgba(11, 18, 32, 0.92)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = isLocked ? 2.2 : 1.5;
    drawMockSafeRoundedRect(ctx, left, top, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    // 3px left accent bar
    ctx.fillStyle = borderColor;
    ctx.fillRect(left + 2, top + 5, 3, boxH - 10);

    // Optional micro-tag strictly above/outside the typeable pill
    if (badgeText) {
      ctx.save();
      ctx.fillStyle = badgeColor;
      ctx.font = `700 10px ${MONOSPACE_FONT_STACK}`;
      const tagWidth = ctx.measureText(badgeText).width;
      ctx.fillText(badgeText, drawX - tagWidth / 2, top - 8);
      ctx.restore();
    }

    // Locked targeting corner brackets
    if (isLocked) {
      ctx.save();
      ctx.strokeStyle = mistakeBorder ? '#fb7185' : '#38bdf8';
      ctx.lineWidth = 2;
      const b = 6;
      ctx.beginPath();
      ctx.moveTo(left - 5, top + b);
      ctx.lineTo(left - 5, top - 5);
      ctx.lineTo(left + b, top - 5);
      ctx.moveTo(left + boxW - b, top + boxH + 5);
      ctx.lineTo(left + boxW + 5, top + boxH + 5);
      ctx.lineTo(left + boxW + 5, top + boxH - b);
      ctx.stroke();
      ctx.restore();
    }

    // 3-state character rendering
    ctx.font = `600 ${fontSize}px ${MONOSPACE_FONT_STACK}`;
    const safeIdx = Math.max(0, Math.min(word.length, typedIndex));
    const typed = word.slice(0, safeIdx);
    const remaining = word.slice(safeIdx);
    const startX = drawX - textWidth / 2;

    if (typed.length > 0) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText(typed, startX, drawY);
      ctx.restore();
    }

    const typedWidth = typed.length > 0 ? ctx.measureText(typed).width : 0;
    const nextChar = remaining[0] ?? '';

    if (nextChar.length > 0) {
      const nextCharWidth = Math.max(6, ctx.measureText(nextChar).width);
      const cursorX = startX + typedWidth;
      // Active next-char keycap highlight + 2px underline drawn BEHIND fillText(remaining)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.fillRect(
        cursorX - 1,
        drawY - fontSize * 0.56,
        nextCharWidth + 2,
        fontSize * 1.12
      );
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(cursorX, drawY + fontSize * 0.44, nextCharWidth, 2);
    }

    if (remaining.length > 0) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(remaining, startX + typedWidth, drawY);
    }

    ctx.restore();
  }
}
