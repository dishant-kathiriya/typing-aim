import { ENGINE_CONSTANTS } from '../engine/constants';
import { ARCADE_COLORS } from './EffectsManager';
import type { Star } from './types';

export class BackgroundRenderer {
  private readonly stars: Star[] = [];
  private gridOffset = 0;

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
    this.gridOffset = (this.gridOffset + dt * 24) % 48;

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

  public render(ctx: CanvasRenderingContext2D, reducedMotion: boolean): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const h = ENGINE_CONSTANTS.ARENA_HEIGHT;

    // Deep navy-charcoal space gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, ARCADE_COLORS.bgDeep);
    grad.addColorStop(0.65, ARCADE_COLORS.bgNavy);
    grad.addColorStop(1, '#130f26');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle electric purple nebula glow near the bottom defense zone
    const glow = ctx.createRadialGradient(w / 2, h * 0.92, 20, w / 2, h * 0.92, 460);
    glow.addColorStop(0, 'rgba(168, 85, 247, 0.16)');
    glow.addColorStop(0.6, 'rgba(34, 211, 238, 0.05)');
    glow.addColorStop(1, 'rgba(6, 9, 19, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Lightweight cyber-grid
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.05)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    const yStart = reducedMotion ? 0 : this.gridOffset;
    for (let y = yStart; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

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
  }
}
