import type { ProjectileEntity } from '../engine/combat/types';
import { ENGINE_CONSTANTS } from '../engine/constants';
import type {
  GameSpecificRenderState,
  SpaceAbilityRenderState,
  SpaceShipRenderState,
  SpaceThreatRenderEntity,
} from '../engine/core/IGameController';
import { SPACE_SURVIVAL_CONSTANTS } from '../engine/games/space-survival/types';
import { ARCADE_COLORS, type EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { ParticleRenderer } from './ParticleRenderer';
import {
  resolveLabelPositions,
  TargetPlateRenderer,
} from './TargetPlateRenderer';
import { applyWorldTransformAndClip, computeViewportTransform } from './ViewportMath';

interface StarPoint {
  x: number;
  y: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  tint: string;
}

const STAR_COUNT = 84;

export class SpaceSurvivalRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly plateRenderer = new TargetPlateRenderer();
  private readonly stars: StarPoint[] = [];
  private animTime = 0;

  constructor() {
    const tints = ['#eef2f6', '#b8dcf0', '#d8ccf0', '#ebd9a0'];
    for (let i = 0; i < STAR_COUNT; i++) {
      this.stars.push({
        x: (i * 157 + 29) % ENGINE_CONSTANTS.ARENA_WIDTH,
        y: (i * 113 + 41) % ENGINE_CONSTANTS.ARENA_HEIGHT,
        size: 0.8 + (i % 3) * 0.75,
        alpha: 0.32 + (i % 4) * 0.14,
        twinklePhase: i * 0.9,
        tint: tints[i % tints.length]!,
      });
    }
  }

  public updateBackground(dt: number, reducedMotion: boolean): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }
    if (!reducedMotion) {
      this.animTime += dt;
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasWidthPx: number,
    canvasHeightPx: number,
    renderState: GameSpecificRenderState,
    effects: EffectsManager,
    reducedMotion: boolean
  ): void {
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0 || renderState.gameId !== 'space-survival') {
      return;
    }

    const viewport = computeViewportTransform(canvasWidthPx, canvasHeightPx);
    const shake = effects.getShakeOffset();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Full-viewport deep-space backdrop before centered world transform
    const fullGrad = ctx.createLinearGradient(0, 0, 0, canvasHeightPx);
    fullGrad.addColorStop(0, '#040710');
    fullGrad.addColorStop(0.55, '#091022');
    fullGrad.addColorStop(1, '#060a14');
    ctx.fillStyle = fullGrad;
    ctx.fillRect(0, 0, canvasWidthPx, canvasHeightPx);

    applyWorldTransformAndClip(ctx, viewport);
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 1. Deep-space backdrop, planetary limb, radar rings & stationary twinkling stars
    this.renderSpaceBackdrop(ctx, renderState.ship, reducedMotion);

    // 2. Active projectiles
    this.renderProjectiles(ctx, renderState.projectiles);

    // 3. Threats geometry pass
    for (let i = 0; i < renderState.threats.length; i++) {
      this.renderThreatGeometry(ctx, renderState.threats[i]!);
    }

    // 4. Player Orbital Tactical Corvette, directional shield shimmer & cooldown arc
    this.renderStarship(ctx, renderState.ship, renderState.ability, reducedMotion);

    // 5. Radial-resolved TargetPlateRenderer labels (r = 56 ship exclusion, #f8fafc untyped text)
    this.renderThreatPlates(ctx, renderState.threats, renderState.ship, viewport.scale);

    // 6. EffectsManager particles, shockwaves, floating texts, celebration banner
    this.particles.renderParticles(ctx, effects.getParticles());
    this.renderShockwaves(ctx, effects);
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    const celebration = effects.getCelebration();
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderSpaceBackdrop(
    ctx: CanvasRenderingContext2D,
    ship: SpaceShipRenderState,
    reducedMotion: boolean
  ): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const h = ENGINE_CONSTANTS.ARENA_HEIGHT;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#040710');
    grad.addColorStop(0.55, '#091022');
    grad.addColorStop(1, '#060a14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle astronomical dust (alpha <= 0.08)
    if (typeof ctx.createRadialGradient === 'function') {
      const dust = ctx.createRadialGradient(
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_X,
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y,
        24,
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_X,
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y,
        440
      );
      dust.addColorStop(0, 'rgba(56, 189, 248, 0.07)');
      dust.addColorStop(0.55, 'rgba(139, 92, 246, 0.04)');
      dust.addColorStop(1, 'rgba(4, 7, 16, 0)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, 0, w, h);
    }

    // Distant sunlit planetary limb (bottom-right horizon arc)
    ctx.save();
    ctx.fillStyle = '#0b1426';
    ctx.beginPath();
    ctx.arc(880, 920, 340, Math.PI * 1.12, Math.PI * 1.65);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(880, 920, 340, Math.PI * 1.15, Math.PI * 1.62);
    ctx.stroke();
    ctx.restore();

    // Subtle 4% tactical radar range rings (r = 160, 290)
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.04)';
    ctx.lineWidth = 1;
    for (const r of [160, 290]) {
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Stationary twinkling stars
    ctx.save();
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i]!;
      const twinkle = reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(this.animTime * 2.1 + s.twinklePhase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderStarship(
    ctx: CanvasRenderingContext2D,
    ship: SpaceShipRenderState,
    ability: SpaceAbilityRenderState,
    reducedMotion: boolean
  ): void {
    // EMP ring flash
    if (ship.empFlashTimerSec > 0) {
      const progress = 1 - ship.empFlashTimerSec / 0.65;
      ctx.save();
      ctx.strokeStyle = ARCADE_COLORS.purple;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.beginPath();
      ctx.arc(
        ship.x,
        ship.y,
        40 + progress * SPACE_SURVIVAL_CONSTANTS.EMP_NOVA_RADIUS,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    // Subtle ability cooldown arc around ship
    if (!ability.ready && ability.cooldownSec > 0) {
      const maxCd = 18;
      const pct = Math.max(0, Math.min(1, 1 - ability.cooldownSec / maxCd));
      ctx.save();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(
        ship.x,
        ship.y,
        SPACE_SURVIVAL_CONSTANTS.SHIELD_RADIUS + 6,
        -Math.PI / 2,
        -Math.PI / 2 + pct * Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    // Deflector Shield Ring + directional impact shimmer
    if (ship.shieldPct > 0 || ship.invulnerable) {
      ctx.save();
      const ringColor = ship.invulnerable
        ? '#56b8d9'
        : ship.shieldPct > 50
          ? ARCADE_COLORS.cyan
          : ship.shieldPct > 25
            ? ARCADE_COLORS.amber
            : ARCADE_COLORS.rose;
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = ship.invulnerable ? 2.5 : 1.5;
      ctx.globalAlpha = ship.invulnerable ? 0.72 : 0.28 + (ship.shieldPct / 100) * 0.25;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, SPACE_SURVIVAL_CONSTANTS.SHIELD_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      // Directional impact shield shimmer at ship angle
      if (ship.damageFlashTimerSec > 0) {
        ctx.globalAlpha = Math.min(0.85, (ship.damageFlashTimerSec / 0.25) * 0.85);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(
          ship.x,
          ship.y,
          SPACE_SURVIVAL_CONSTANTS.SHIELD_RADIUS,
          ship.angleRad - 0.65,
          ship.angleRad + 0.65
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // Auto-Turret Drone (Tier 4)
    if (ship.weaponTier >= 4) {
      const dx = ship.x + Math.cos(ship.droneAngleRad) * 46;
      const dy = ship.y + Math.sin(ship.droneAngleRad) * 46;
      ctx.save();
      ctx.fillStyle = ARCADE_COLORS.emerald;
      ctx.strokeStyle = '#d1fae5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(dx, dy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Orbital Tactical Corvette Hull
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angleRad);

    // Dual thruster plumes
    const flameLen = reducedMotion
      ? 11
      : 9 + ship.thrusterGlow * 12 + Math.sin(this.animTime * 22) * 2.5;
    ctx.fillStyle = ship.dodging ? ARCADE_COLORS.cyan : '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(-14, -7);
    ctx.lineTo(-14 - flameLen, -4);
    ctx.lineTo(-14, -1);
    ctx.moveTo(-14, 1);
    ctx.lineTo(-14 - flameLen, 4);
    ctx.lineTo(-14, 7);
    ctx.fill();

    // Sculpted corvette chassis (zero solid pink flash)
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = ship.damageFlashTimerSec > 0 ? '#fb7185' : ship.invulnerable ? '#56b8d9' : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(8, -8);
    ctx.lineTo(-14, -16);
    ctx.lineTo(-10, -5);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-10, 5);
    ctx.lineTo(-14, 16);
    ctx.lineTo(8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dorsal spine & bridge canopy
    ctx.fillStyle = '#334155';
    ctx.fillRect(-6, -3, 18, 6);
    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.beginPath();
    ctx.arc(6, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderThreatGeometry(ctx: CanvasRenderingContext2D, threat: SpaceThreatRenderEntity): void {
    ctx.save();
    ctx.translate(threat.x, threat.y);

    if (
      threat.kind === 'ASTEROID_LARGE' ||
      threat.kind === 'ASTEROID_MEDIUM' ||
      threat.kind === 'ASTEROID_MINI'
    ) {
      ctx.save();
      ctx.rotate(threat.angleRad);
      // Directional solar-lit cratered asteroid
      ctx.fillStyle = threat.locked ? '#283548' : '#182234';
      ctx.strokeStyle = threat.locked ? ARCADE_COLORS.cyan : '#7c8ba1';
      ctx.lineWidth = threat.locked ? 2.4 : 1.6;
      const verts = threat.vertices;
      if (verts && verts.length >= 3) {
        ctx.beginPath();
        for (let i = 0; i < verts.length; i++) {
          const v = verts[i]!;
          const vx = Math.cos(v.angle) * threat.radius * v.scale;
          const vy = Math.sin(v.angle) * threat.radius * v.scale;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, threat.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Craters
      ctx.fillStyle = 'rgba(11, 18, 32, 0.55)';
      ctx.beginPath();
      ctx.arc(-threat.radius * 0.28, -threat.radius * 0.18, Math.max(2.5, threat.radius * 0.22), 0, Math.PI * 2);
      ctx.arc(threat.radius * 0.24, threat.radius * 0.25, Math.max(2, threat.radius * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (threat.kind === 'ENEMY_FIGHTER') {
      // Twin-boom enemy interceptor
      ctx.save();
      ctx.rotate(threat.angleRad);
      ctx.fillStyle = '#3b0d1e';
      ctx.strokeStyle = threat.locked ? ARCADE_COLORS.cyan : ARCADE_COLORS.rose;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(-10, -16);
      ctx.lineTo(-16, -12);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-12, 0);
      ctx.lineTo(-8, 4);
      ctx.lineTo(-16, 12);
      ctx.lineTo(-10, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ARCADE_COLORS.rose;
      ctx.fillRect(2, -2, 7, 4);
      ctx.restore();
    } else if (threat.kind === 'PLASMA_BOLT') {
      // Directional PLASMA_BOLT lance
      ctx.save();
      ctx.rotate(threat.angleRad);
      ctx.fillStyle = ARCADE_COLORS.orange;
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(threat.radius + 7, 0);
      ctx.lineTo(-threat.radius, -4);
      ctx.lineTo(-threat.radius - 6, 0);
      ctx.lineTo(-threat.radius, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (threat.kind === 'UPGRADE_BEACON') {
      // Rotating solar UPGRADE_BEACON
      ctx.save();
      ctx.rotate(this.animTime * 0.9);
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-threat.radius - 8, -4, threat.radius * 2 + 16, 8);
      ctx.fillStyle = '#27245e';
      ctx.strokeStyle = ARCADE_COLORS.amber;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, threat.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      // POWER_UP
      ctx.fillStyle = '#0b3b2c';
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, threat.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ARCADE_COLORS.emerald;
      ctx.fillRect(-2, -6, 4, 12);
      ctx.fillRect(-6, -2, 12, 4);
    }

    ctx.restore();
  }

  private renderThreatPlates(
    ctx: CanvasRenderingContext2D,
    threats: readonly SpaceThreatRenderEntity[],
    ship: SpaceShipRenderState,
    viewportScale: number
  ): void {
    if (threats.length === 0) {
      return;
    }

    const layoutInputs = threats.map((threat) => {
      const baseFontSize = threat.locked ? 18 : 15;
      const measured = this.plateRenderer.measurePlateSize(
        ctx,
        threat.prompt,
        baseFontSize,
        viewportScale
      );
      const offsetY =
        threat.y > ENGINE_CONSTANTS.ARENA_HEIGHT - 90
          ? -(threat.radius + 20)
          : threat.radius + 20;
      return {
        id: threat.id,
        anchorX: threat.x,
        anchorY: threat.y + offsetY,
        width: measured.width,
        height: measured.height,
        locked: threat.locked,
      };
    });

    const resolved = resolveLabelPositions(layoutInputs, {
      iterations: 10,
      minX: 16,
      maxX: 984,
      minY: 72,
      maxY: 640,
      gap: 6,
      skipOffscreenRight: false,
      exclusionZones: [{ x: ship.x, y: ship.y, radius: 56 }],
    });

    for (let i = 0; i < threats.length; i++) {
      const threat = threats[i]!;
      const pos = resolved[i];
      if (!pos) {
        continue;
      }

      const isPickup = threat.kind === 'UPGRADE_BEACON' || threat.kind === 'POWER_UP';
      const isHostile = threat.kind === 'ENEMY_FIGHTER' || threat.kind === 'PLASMA_BOLT';
      const accent =
        threat.kind === 'UPGRADE_BEACON'
          ? ARCADE_COLORS.amber
          : threat.kind === 'POWER_UP'
            ? ARCADE_COLORS.emerald
            : isHostile
              ? ARCADE_COLORS.rose
              : '#94a3b8';

      const badgeText = isPickup
        ? threat.kind === 'UPGRADE_BEACON'
          ? '+UPGRADE'
          : '+PWR'
        : isHostile
          ? threat.kind === 'PLASMA_BOLT'
            ? '!BOLT'
            : '!FIGHTER'
          : undefined;

      this.plateRenderer.renderPlate(ctx, {
        x: pos.x,
        y: pos.y,
        anchorX: threat.x,
        anchorY: threat.y,
        word: threat.prompt,
        typedIndex: threat.typedIndex,
        accentColor: accent,
        isLocked: threat.locked,
        isMistake: false,
        badgeText,
        badgeColor: accent,
        baseFontSize: threat.locked ? 18 : 15,
        viewportScale,
        displacedDist: pos.displacedDist,
      });
    }
  }

  private renderProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: readonly ProjectileEntity[]
  ): void {
    ctx.save();
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i]!;
      if (!p.active) continue;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D, effects: EffectsManager): void {
    const waves = effects.getShockwaves();
    if (waves.length === 0) return;
    ctx.save();
    for (let i = 0; i < waves.length; i++) {
      const w = waves[i]!;
      const alpha = Math.max(0, w.life / Math.max(0.01, w.maxLife));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
