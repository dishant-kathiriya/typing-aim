import type { ProjectileEntity } from '../engine/combat/types';
import { ENGINE_CONSTANTS } from '../engine/constants';
import type {
  DeepDiveEntity,
  DeepDiveSonarRing,
  DeepDiveSubmarineRenderState,
  DeepDiveZoneId,
  GameSpecificRenderState,
} from '../engine/core/IGameController';
import {
  DEEP_DIVE_ZONES,
} from '../engine/games/deep-dive/types';
import { ARCADE_COLORS, type EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { ParticleRenderer } from './ParticleRenderer';
import {
  resolveLabelPositions,
  TargetPlateRenderer,
} from './TargetPlateRenderer';
import { applyWorldTransformAndClip, computeViewportTransform } from './ViewportMath';

interface AmbientBubble {
  x: number;
  y: number;
  radius: number;
  speed: number;
  wobblePhase: number;
  isMarineSnow: boolean;
}

const BUBBLE_COUNT = 34;

export class DeepDiveRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly plateRenderer = new TargetPlateRenderer();
  private readonly bubbles: AmbientBubble[] = [];
  private animTime = 0;

  constructor() {
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const isMarineSnow = i % 3 === 0;
      this.bubbles.push({
        x: (i * 137) % ENGINE_CONSTANTS.ARENA_WIDTH,
        y: (i * 89) % ENGINE_CONSTANTS.ARENA_HEIGHT,
        radius: isMarineSnow ? 1.2 + (i % 2) * 0.6 : 1.6 + (i % 4) * 1.0,
        speed: isMarineSnow ? 10 + (i % 3) * 5 : 24 + (i % 5) * 11,
        wobblePhase: i * 0.7,
        isMarineSnow,
      });
    }
  }

  public updateBackground(dt: number, reducedMotion: boolean): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }
    this.animTime += dt;
    if (reducedMotion) {
      return;
    }

    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i]!;
      b.y += b.isMarineSnow ? b.speed * dt : -b.speed * dt;
      b.wobblePhase = (b.wobblePhase + dt * 2.1) % (Math.PI * 2);
      b.x += Math.sin(b.wobblePhase) * (b.isMarineSnow ? 6 : 10) * dt;
      if (b.y < -12) {
        b.y = ENGINE_CONSTANTS.ARENA_HEIGHT + 12;
        b.x = (b.x + 173) % ENGINE_CONSTANTS.ARENA_WIDTH;
      } else if (b.y > ENGINE_CONSTANTS.ARENA_HEIGHT + 12) {
        b.y = -12;
        b.x = (b.x + 193) % ENGINE_CONSTANTS.ARENA_WIDTH;
      }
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
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0 || renderState.gameId !== 'deep-dive') {
      return;
    }

    const viewport = computeViewportTransform(canvasWidthPx, canvasHeightPx);
    const shake = effects.getShakeOffset();
    const zone = DEEP_DIVE_ZONES[renderState.zone];

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Full-viewport ocean backdrop (no side bands on widescreen viewports)
    const fullGrad = ctx.createLinearGradient(0, 0, 0, canvasHeightPx);
    fullGrad.addColorStop(0, zone.waterTop);
    fullGrad.addColorStop(1, zone.waterBottom);
    ctx.fillStyle = fullGrad;
    ctx.fillRect(0, 0, canvasWidthPx, canvasHeightPx);

    const worldMinX = -viewport.offsetX / viewport.scale;
    const worldMaxX = (canvasWidthPx - viewport.offsetX) / viewport.scale;
    const worldMinY = -viewport.offsetY / viewport.scale;
    const worldMaxY = (canvasHeightPx - viewport.offsetY) / viewport.scale;

    // 1. Full-width 3-plane parallax ocean depth, caustics & rocky seabed
    ctx.save();
    ctx.setTransform(
      viewport.scale,
      0,
      0,
      viewport.scale,
      viewport.offsetX,
      viewport.offsetY
    );
    this.renderOceanBackdrop(
      ctx,
      renderState.zone,
      renderState.depthMeters,
      reducedMotion,
      worldMinX,
      worldMaxX,
      worldMinY,
      worldMaxY
    );

    // 2. Soft marine snow & rising ambient bubbles tiled across full viewport width
    this.renderBubbles(ctx, renderState.zone, worldMinX, worldMaxX);
    ctx.restore();

    // Clip interactive gameplay entities, submarine & plates to centered logical playfield
    applyWorldTransformAndClip(ctx, viewport);
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 3. Sonar rings
    this.renderSonarRings(ctx, renderState.sonarRings);

    // 4. Underwater entities (geometry pass)
    for (let i = 0; i < renderState.entities.length; i++) {
      this.renderEntityGeometry(ctx, renderState.entities[i]!);
    }

    // 5. Active sonar/EMP projectiles
    this.renderProjectiles(ctx, renderState.projectiles);

    // 6. Player Bathyscaphe Submersible
    this.renderSubmarine(ctx, renderState.submarine, reducedMotion);

    // 7. Resolved TargetPlateRenderer labels (zero overlap, clamped to [72..645])
    this.renderEntityPlates(ctx, renderState.entities, viewport.scale);

    // 8. EffectsManager particles, shockwaves, floating texts, celebration banner
    this.particles.renderParticles(ctx, effects.getParticles());
    this.renderShockwaves(ctx, effects);
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    const celebration = effects.getCelebration();
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderOceanBackdrop(
    ctx: CanvasRenderingContext2D,
    zoneId: DeepDiveZoneId,
    depthMeters: number,
    reducedMotion: boolean,
    minX: number = 0,
    maxX: number = ENGINE_CONSTANTS.ARENA_WIDTH,
    minY: number = 0,
    maxY: number = ENGINE_CONSTANTS.ARENA_HEIGHT
  ): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const h = ENGINE_CONSTANTS.ARENA_HEIGHT;
    const spanW = maxX - minX;
    const spanH = maxY - minY;
    const zone = DEEP_DIVE_ZONES[zoneId];
    const grad = ctx.createLinearGradient(0, minY, 0, maxY);
    grad.addColorStop(0, zone.waterTop);
    grad.addColorStop(1, zone.waterBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(minX, minY, spanW, spanH);

    // Subtle deep-water atmospheric vignette
    const depthVignette = ctx.createLinearGradient(0, minY, 0, maxY);
    depthVignette.addColorStop(0, 'rgba(4, 8, 18, 0.08)');
    depthVignette.addColorStop(1, 'rgba(4, 8, 18, 0.36)');
    ctx.fillStyle = depthVignette;
    ctx.fillRect(minX, minY, spanW, spanH);

    // Gentle sunlit caustics fading into twilight navy across full width
    if (zone.lightShaftAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = zone.lightShaftAlpha * 0.65;
      ctx.fillStyle = zone.accentColor;
      const sway = reducedMotion ? 0 : Math.sin(this.animTime * 0.55) * 18;
      const startShaftX = Math.floor((minX - 200) / 230) * 230 + 140;
      for (let baseX = startShaftX; baseX <= maxX + 120; baseX += 230) {
        const topX = baseX + sway;
        ctx.beginPath();
        ctx.moveTo(topX, minY);
        ctx.lineTo(topX + 64, minY);
        ctx.lineTo(topX + 175, maxY);
        ctx.lineTo(topX + 45, maxY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Bioluminescent motes in abyss
    if (zoneId === 'BIOLUMINESCENT_ABYSS' && !reducedMotion) {
      ctx.save();
      const tileStart = Math.floor(minX / w) * w;
      for (let tileX = tileStart; tileX <= maxX; tileX += w) {
        for (let i = 0; i < 14; i++) {
          const sx = tileX + ((i * 193 + this.animTime * 16) % w);
          if (sx < minX - 10 || sx > maxX + 10) continue;
          const sy = 100 + ((i * 71) % 510);
          const pulse = 0.2 + 0.3 * Math.sin(this.animTime * 2.2 + i);
          ctx.globalAlpha = pulse;
          ctx.fillStyle = i % 2 === 0 ? '#3db8aa' : '#7c86db';
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Plane 1 (far trench ridge) spanning full width
    const ridgeLeft = Math.floor(minX / 80) * 80 - 80;
    const ridgeRight = maxX + 80;
    const floorBottom = Math.max(h, maxY);

    ctx.save();
    ctx.fillStyle = 'rgba(7, 15, 32, 0.45)';
    const farScroll = reducedMotion ? 0 : (depthMeters * 0.3) % 240;
    ctx.beginPath();
    ctx.moveTo(ridgeLeft, floorBottom);
    for (let x = ridgeLeft; x <= ridgeRight; x += 80) {
      const ridgeH = 92 + Math.sin((x + farScroll) * 0.018) * 24;
      ctx.lineTo(x, h - ridgeH);
    }
    ctx.lineTo(ridgeRight, floorBottom);
    ctx.closePath();
    ctx.fill();

    // Plane 2 (mid-ground hydrothermal rock formations) spanning full width
    ctx.fillStyle = 'rgba(5, 11, 24, 0.65)';
    const midScroll = reducedMotion ? 0 : (depthMeters * 0.55) % 220;
    const midLeft = Math.floor(minX / 70) * 70 - 70;
    ctx.beginPath();
    ctx.moveTo(midLeft, floorBottom);
    for (let x = midLeft; x <= ridgeRight; x += 70) {
      const ridgeH = 66 + Math.cos((x + midScroll) * 0.024) * 16;
      ctx.lineTo(x, h - ridgeH);
    }
    ctx.lineTo(ridgeRight, floorBottom);
    ctx.closePath();
    ctx.fill();

    // Plane 3 (foreground grounded rocky seabed at y = 638+) spanning full width
    ctx.fillStyle = '#060c18';
    const nearScroll = reducedMotion ? 0 : (depthMeters * 0.9) % 200;
    const nearLeft = Math.floor(minX / 60) * 60 - 60;
    ctx.beginPath();
    ctx.moveTo(nearLeft, floorBottom);
    for (let x = nearLeft; x <= ridgeRight; x += 60) {
      const topY = 642 + Math.sin((x + nearScroll) * 0.032) * 10;
      ctx.lineTo(x, topY);
    }
    ctx.lineTo(ridgeRight, floorBottom);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = nearLeft; x <= ridgeRight; x += 60) {
      const topY = 642 + Math.sin((x + nearScroll) * 0.032) * 10;
      if (x === nearLeft) ctx.moveTo(x, topY);
      else ctx.lineTo(x, topY);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderBubbles(
    ctx: CanvasRenderingContext2D,
    zoneId: DeepDiveZoneId,
    minX: number = 0,
    maxX: number = ENGINE_CONSTANTS.ARENA_WIDTH
  ): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const tileStart = Math.floor(minX / w) * w;
    ctx.save();
    for (let tileX = tileStart; tileX <= maxX; tileX += w) {
      for (let i = 0; i < this.bubbles.length; i++) {
        const b = this.bubbles[i]!;
        const drawX = tileX + b.x;
        if (drawX < minX - 16 || drawX > maxX + 16) {
          continue;
        }
        if (b.isMarineSnow) {
          ctx.fillStyle = 'rgba(203, 213, 225, 0.24)';
          ctx.beginPath();
          ctx.arc(drawX, b.y, b.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle =
            zoneId === 'BIOLUMINESCENT_ABYSS'
              ? 'rgba(61, 184, 170, 0.30)'
              : 'rgba(165, 210, 235, 0.28)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(drawX, b.y, b.radius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private renderSonarRings(
    ctx: CanvasRenderingContext2D,
    rings: readonly DeepDiveSonarRing[]
  ): void {
    if (rings.length === 0) {
      return;
    }
    ctx.save();
    ctx.lineWidth = 2;
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i]!;
      ctx.globalAlpha = Math.max(0, Math.min(1, ring.alpha));
      ctx.strokeStyle = ring.color;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderSubmarine(
    ctx: CanvasRenderingContext2D,
    sub: DeepDiveSubmarineRenderState,
    reducedMotion: boolean
  ): void {
    ctx.save();
    ctx.translate(sub.x, sub.y);
    ctx.rotate(sub.pitchRad);

    // Volumetric dual floodlight cone
    if (sub.headlightActive) {
      const beamGrad = ctx.createLinearGradient(28, 0, 290, 0);
      beamGrad.addColorStop(0, 'rgba(186, 230, 253, 0.22)');
      beamGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(28, -8);
      ctx.lineTo(290, -82);
      ctx.lineTo(290, 20);
      ctx.lineTo(28, -1);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(28, 1);
      ctx.lineTo(290, -20);
      ctx.lineTo(290, 82);
      ctx.lineTo(28, 8);
      ctx.closePath();
      ctx.fill();
    }

    // Shield aura
    if (sub.shieldActive) {
      ctx.save();
      if (typeof ctx.scale === 'function') {
        ctx.scale(1.3, 0.85);
      }
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Propeller blades & shroud
    const propScale = reducedMotion ? 0.8 : Math.abs(Math.sin(sub.propellerPhase));
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-42, -12 * propScale - 2, 7, 24 * propScale + 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-37, -11, 5, 22);

    // Sleek research bathyscaphe hull (zero solid pink flash)
    ctx.save();
    if (typeof ctx.scale === 'function') {
      ctx.scale(1.65, 0.92);
    }
    ctx.fillStyle = '#d9a441';
    ctx.strokeStyle = sub.damageFlashTimerSec > 0 ? '#fb7185' : '#0b1120';
    ctx.lineWidth = sub.damageFlashTimerSec > 0 ? 2.4 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Trim stripe
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-26, 2, 50, 4);

    // Conning tower
    ctx.fillStyle = '#b88428';
    ctx.fillRect(-10, -27, 18, 10);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-8, -25, 4, 4);

    // Viewport dome
    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.beginPath();
    ctx.arc(14, -2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Localized hit sparks + subtle rim pulse instead of solid pink flash
    if (sub.damageFlashTimerSec > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.14, (sub.damageFlashTimerSec / 0.25) * 0.14);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.5;
      if (typeof ctx.scale === 'function') {
        ctx.scale(1.75, 1.02);
      }
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, -12);
      ctx.lineTo(30, -22);
      ctx.moveTo(22, 10);
      ctx.lineTo(34, 18);
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderEntityGeometry(ctx: CanvasRenderingContext2D, entity: DeepDiveEntity): void {
    ctx.save();

    switch (entity.kind) {
      case 'SEA_MINE': {
        // Seabed anchor chain
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.52)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(entity.x, entity.y + entity.radius);
        ctx.lineTo(entity.x, ENGINE_CONSTANTS.ARENA_HEIGHT);
        ctx.stroke();

        // Spikes
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2.5;
        for (let a = 0; a < 8; a++) {
          const ang = (a * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(
            entity.x + Math.cos(ang) * (entity.radius - 4),
            entity.y + Math.sin(ang) * (entity.radius - 4)
          );
          ctx.lineTo(
            entity.x + Math.cos(ang) * (entity.radius + 6),
            entity.y + Math.sin(ang) * (entity.radius + 6)
          );
          ctx.stroke();
        }
        // Riveted mine casing
        ctx.fillStyle = '#162032';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius - 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = ARCADE_COLORS.rose;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'THERMAL_VENT': {
        // Grounded basalt chimney extending smoothly to seabed (y >= 660)
        const baseBottom = Math.max(665, ENGINE_CONSTANTS.ARENA_HEIGHT);
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(entity.x - 14, entity.y);
        ctx.lineTo(entity.x + 14, entity.y);
        ctx.lineTo(entity.x + 28, baseBottom);
        ctx.lineTo(entity.x - 28, baseBottom);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Magma vent core & warm rising plume
        ctx.fillStyle = '#d97b43';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8d274';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'CREATURE': {
        const isLeviathan = entity.creatureVariant === 'LEVIATHAN';
        ctx.save();
        ctx.translate(entity.x, entity.y);
        ctx.fillStyle = isLeviathan ? '#6d28d9' : '#9f1239';
        ctx.strokeStyle = isLeviathan ? '#a78bfa' : '#fb7185';
        ctx.lineWidth = 1.5;

        // Articulated body + tail fin
        ctx.beginPath();
        ctx.moveTo(-entity.radius - 6, 0);
        ctx.lineTo(-4, -entity.radius * 0.6);
        ctx.lineTo(entity.radius + 10, -4);
        ctx.lineTo(entity.radius + 16, -entity.radius * 0.55);
        ctx.lineTo(entity.radius + 16, entity.radius * 0.55);
        ctx.lineTo(entity.radius + 10, 4);
        ctx.lineTo(-4, entity.radius * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (!isLeviathan) {
          // Angler esca lure stalk
          ctx.strokeStyle = '#94a3b8';
          ctx.beginPath();
          ctx.moveTo(-entity.radius * 0.5, -entity.radius * 0.45);
          ctx.lineTo(-entity.radius - 10, -entity.radius * 0.7);
          ctx.stroke();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(-entity.radius - 10, -entity.radius * 0.7, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Eye
        ctx.fillStyle = '#e8d274';
        ctx.beginPath();
        ctx.arc(-entity.radius * 0.45, -3, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'OXYGEN_POD': {
        // Pressurized O2 tank with valve
        ctx.fillStyle = '#0f766e';
        ctx.strokeStyle = '#4fc3b5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(entity.x - 5, entity.y - entity.radius - 5, 10, 5);

        ctx.fillStyle = ARCADE_COLORS.white;
        ctx.font = '800 11px "Cascadia Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('O2', entity.x, entity.y);
        break;
      }
      case 'TREASURE_CHEST': {
        // Brass-bound treasure chest
        ctx.fillStyle = '#78350f';
        ctx.fillRect(entity.x - 20, entity.y - 12, 40, 26);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(entity.x - 20, entity.y - 14, 40, 8);
        ctx.fillStyle = ARCADE_COLORS.amber;
        ctx.fillRect(entity.x - 14, entity.y - 14, 4, 28);
        ctx.fillRect(entity.x + 10, entity.y - 14, 4, 28);
        ctx.fillRect(entity.x - 4, entity.y - 4, 8, 8);
        break;
      }
      case 'POWER_UP': {
        ctx.fillStyle = '#4c1d95';
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ARCADE_COLORS.white;
        ctx.font = '800 12px "Cascadia Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', entity.x, entity.y);
        break;
      }
      case 'SONAR_PING':
      default: {
        ctx.strokeStyle = ARCADE_COLORS.cyan;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(56, 198, 217, 0.16)';
        ctx.fill();
        break;
      }
    }

    // Lock-on reticle
    if (entity.locked) {
      ctx.strokeStyle = '#3db8aa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(entity.x, entity.y, entity.radius + 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderEntityPlates(
    ctx: CanvasRenderingContext2D,
    entities: readonly DeepDiveEntity[],
    viewportScale: number
  ): void {
    if (entities.length === 0) {
      return;
    }

    const layoutInputs = entities.map((entity) => {
      const baseFontSize = entity.locked ? 18 : 15;
      const measured = this.plateRenderer.measurePlateSize(
        ctx,
        entity.prompt,
        baseFontSize,
        viewportScale
      );
      return {
        id: entity.id,
        anchorX: entity.x,
        anchorY: entity.y - entity.radius - 26,
        width: measured.width,
        height: measured.height,
        locked: entity.locked,
      };
    });

    const resolved = resolveLabelPositions(layoutInputs, {
      iterations: 10,
      minX: 16,
      maxX: 984,
      minY: 72,
      maxY: 645,
      gap: 6,
      skipOffscreenRight: true,
    });

    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i]!;
      const pos = resolved[i];
      if (!pos || pos.skippedOffscreen) {
        continue;
      }

      const accent =
        entity.kind === 'OXYGEN_POD'
          ? '#4fc3b5'
          : entity.kind === 'TREASURE_CHEST'
            ? ARCADE_COLORS.amber
            : entity.kind === 'POWER_UP'
              ? '#c084fc'
              : entity.kind === 'SEA_MINE' || entity.kind === 'THERMAL_VENT' || entity.kind === 'CREATURE'
                ? ARCADE_COLORS.rose
                : ARCADE_COLORS.cyan;

      const badgeText =
        entity.kind === 'OXYGEN_POD'
          ? '+O2'
          : entity.kind === 'TREASURE_CHEST'
            ? 'BONUS'
            : entity.kind === 'POWER_UP'
              ? 'PWR'
              : undefined;

      this.plateRenderer.renderPlate(ctx, {
        x: pos.x,
        y: pos.y,
        anchorX: entity.x,
        anchorY: entity.y,
        word: entity.prompt,
        typedIndex: entity.typedIndex,
        accentColor: accent,
        isLocked: entity.locked,
        isMistake: false,
        badgeText,
        badgeColor: accent,
        baseFontSize: entity.locked ? 18 : 15,
        viewportScale,
        displacedDist: pos.displacedDist,
      });
    }
  }

  private renderProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: readonly ProjectileEntity[]
  ): void {
    if (!projectiles || projectiles.length === 0) {
      return;
    }
    ctx.save();
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i]!;
      if (!p.active) {
        continue;
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D, effects: EffectsManager): void {
    const shockwaves = effects.getShockwaves();
    if (shockwaves.length === 0) {
      return;
    }
    ctx.save();
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i]!;
      const alpha = Math.max(0, Math.min(1, sw.life / sw.maxLife));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
