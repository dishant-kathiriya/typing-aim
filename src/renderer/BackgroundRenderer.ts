import { ENGINE_CONSTANTS } from '../engine/constants';
import { ARCADE_COLORS } from './EffectsManager';
import type { Star } from './types';

export class BackgroundRenderer {
  private readonly stars: Star[] = [];

  constructor(starCount = 72) {
    // Deterministic seeded-like distribution so background renders cleanly on frame 1
    for (let i = 0; i < starCount; i++) {
      const layer = (i % 3) + 1;
      const hashA = ((i * 73 + 19) % 997) / 997;
      const hashB = ((i * 137 + 43) % 991) / 991;
      this.stars.push({
        x: hashA * ENGINE_CONSTANTS.ARENA_WIDTH,
        y: hashB * ENGINE_CONSTANTS.ARENA_HEIGHT,
        size: layer === 1 ? 1.0 : layer === 2 ? 1.5 : 2.1,
        layer,
        alpha: 0.25 + layer * 0.18,
        twinklePhase: i * 0.7,
      });
    }
  }

  public update(dt: number, reducedMotion: boolean): void {
    if (reducedMotion || dt <= 0) {
      return;
    }

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (!s) {
        continue;
      }
      s.y += s.layer * 11 * dt;
      s.twinklePhase += dt * (1.2 + s.layer * 0.4);
      if (s.y > ENGINE_CONSTANTS.ARENA_HEIGHT) {
        s.y = -4;
      }
    }
  }

  public renderBackdrop(
    ctx: CanvasRenderingContext2D,
    widthPx: number,
    heightPx: number
  ): void {
    // Exosphere-to-stratosphere horizon gradient
    const grad = ctx.createLinearGradient(0, 0, 0, heightPx);
    grad.addColorStop(0, '#040711');
    grad.addColorStop(0.62, '#0a1224');
    grad.addColorStop(1, '#111f3d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, widthPx, heightPx);
  }

  public render(ctx: CanvasRenderingContext2D, reducedMotion: boolean): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const h = ENGINE_CONSTANTS.ARENA_HEIGHT;

    this.renderBackdrop(ctx, w, h);

    // Subtle upper-atmosphere horizon glow
    if (typeof ctx.createRadialGradient === 'function') {
      const glow = ctx.createRadialGradient(w / 2, h * 0.96, 30, w / 2, h * 0.96, 520);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.12)');
      glow.addColorStop(0.55, 'rgba(30, 64, 175, 0.06)');
      glow.addColorStop(1, 'rgba(4, 7, 17, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }

    // Parallax stars
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (!s) {
        continue;
      }
      const twinkle = reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(s.twinklePhase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.layer === 3 ? ARCADE_COLORS.cyan : ARCADE_COLORS.white;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle curved planetary limb arc (y = 590..700)
    ctx.save();
    ctx.fillStyle = '#091224';
    ctx.beginPath();
    ctx.arc(w / 2, 1520, 920, Math.PI * 1.28, Math.PI * 1.72);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w / 2, 1520, 920, Math.PI * 1.32, Math.PI * 1.68);
    ctx.stroke();

    // Faint 3% tactical rangefinder arcs centered on the orbital defense battery
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.03)';
    ctx.lineWidth = 1;
    const turretY = ENGINE_CONSTANTS.DEFENSE_LINE_Y;
    for (const radius of [180, 320, 460]) {
      ctx.beginPath();
      ctx.arc(w / 2, turretY, radius, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();
    }
    ctx.restore();
  }
}
