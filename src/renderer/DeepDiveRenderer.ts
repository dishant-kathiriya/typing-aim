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
  DEEP_DIVE_CONSTANTS,
  DEEP_DIVE_ZONES,
} from '../engine/games/deep-dive/types';
import { ARCADE_COLORS, type EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { ParticleRenderer } from './ParticleRenderer';

interface AmbientBubble {
  x: number;
  y: number;
  radius: number;
  speed: number;
  wobblePhase: number;
}

const BUBBLE_COUNT = 28;

export class DeepDiveRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly bubbles: AmbientBubble[] = [];
  private animTime = 0;

  constructor() {
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      this.bubbles.push({
        x: ((i * 137) % ENGINE_CONSTANTS.ARENA_WIDTH),
        y: ((i * 89) % ENGINE_CONSTANTS.ARENA_HEIGHT),
        radius: 1.5 + (i % 4) * 1.1,
        speed: 24 + (i % 5) * 11,
        wobblePhase: i * 0.7,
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
      b.y -= b.speed * dt;
      b.wobblePhase = (b.wobblePhase + dt * 2.1) % (Math.PI * 2);
      b.x += Math.sin(b.wobblePhase) * 10 * dt;
      if (b.y < -12) {
        b.y = ENGINE_CONSTANTS.ARENA_HEIGHT + 12;
        b.x = (b.x + 173) % ENGINE_CONSTANTS.ARENA_WIDTH;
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

    const scaleX = canvasWidthPx / ENGINE_CONSTANTS.ARENA_WIDTH;
    const scaleY = canvasHeightPx / ENGINE_CONSTANTS.ARENA_HEIGHT;
    const shake = effects.getShakeOffset();

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 1. Depth-reactive ocean backdrop & light shafts
    this.renderOceanBackdrop(ctx, renderState.zone, renderState.depthMeters, reducedMotion);

    // 2. Rising ambient bubbles
    this.renderBubbles(ctx, renderState.zone);

    // 3. Sonar rings
    this.renderSonarRings(ctx, renderState.sonarRings);

    // 4. Underwater entities (mines, vents, creatures, O2 pods, chests, sonar pings, power-ups)
    for (let i = 0; i < renderState.entities.length; i++) {
      this.renderEntity(ctx, renderState.entities[i]!);
    }

    // 5. Active sonar/EMP projectiles
    this.renderProjectiles(ctx, renderState.projectiles);

    // 6. Player Submarine
    this.renderSubmarine(ctx, renderState.submarine, reducedMotion);

    // 7. EffectsManager particles, shockwaves, floating texts, celebration banner
    this.particles.renderParticles(ctx, effects.getParticles());
    this.renderShockwaves(ctx, effects);
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    // 8. Underwater HUD
    this.renderUnderwaterHud(ctx, renderState);

    const celebration = effects.getCelebration();
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderOceanBackdrop(
    ctx: CanvasRenderingContext2D,
    zoneId: DeepDiveZoneId,
    depthMeters: number,
    reducedMotion: boolean
  ): void {
    const zone = DEEP_DIVE_ZONES[zoneId];
    const grad = ctx.createLinearGradient(0, 0, 0, ENGINE_CONSTANTS.ARENA_HEIGHT);
    grad.addColorStop(0, zone.waterTop);
    grad.addColorStop(1, zone.waterBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ENGINE_CONSTANTS.ARENA_WIDTH, ENGINE_CONSTANTS.ARENA_HEIGHT);

    // Subtle deep-water atmospheric vignette
    const depthVignette = ctx.createLinearGradient(0, 0, 0, ENGINE_CONSTANTS.ARENA_HEIGHT);
    depthVignette.addColorStop(0, 'rgba(4, 8, 18, 0.08)');
    depthVignette.addColorStop(1, 'rgba(4, 8, 18, 0.34)');
    ctx.fillStyle = depthVignette;
    ctx.fillRect(0, 0, ENGINE_CONSTANTS.ARENA_WIDTH, ENGINE_CONSTANTS.ARENA_HEIGHT);

    // Volumetric light shafts
    if (zone.lightShaftAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = zone.lightShaftAlpha * 0.78;
      ctx.fillStyle = zone.accentColor;
      const sway = reducedMotion ? 0 : Math.sin(this.animTime * 0.6) * 22;
      for (let i = 0; i < 4; i++) {
        const topX = 140 + i * 230 + sway;
        ctx.beginPath();
        ctx.moveTo(topX, 0);
        ctx.lineTo(topX + 70, 0);
        ctx.lineTo(topX + 185, ENGINE_CONSTANTS.ARENA_HEIGHT);
        ctx.lineTo(topX + 45, ENGINE_CONSTANTS.ARENA_HEIGHT);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Bioluminescent spores in abyss
    if (zoneId === 'BIOLUMINESCENT_ABYSS' && !reducedMotion) {
      ctx.save();
      for (let i = 0; i < 14; i++) {
        const sx = ((i * 193 + this.animTime * 18) % ENGINE_CONSTANTS.ARENA_WIDTH);
        const sy = 100 + ((i * 71) % 520);
        const pulse = 0.25 + 0.35 * Math.sin(this.animTime * 2.5 + i);
        ctx.globalAlpha = pulse;
        ctx.fillStyle = i % 2 === 0 ? '#3db8aa' : '#7c86db';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Seafloor / trench ridge silhouette
    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 18, 0.74)';
    const scroll = reducedMotion ? 0 : (depthMeters * 0.8) % 200;
    ctx.beginPath();
    ctx.moveTo(0, ENGINE_CONSTANTS.ARENA_HEIGHT);
    for (let x = -40; x <= ENGINE_CONSTANTS.ARENA_WIDTH + 80; x += 80) {
      const h = 38 + Math.sin((x + scroll) * 0.025) * 18;
      ctx.lineTo(x, ENGINE_CONSTANTS.ARENA_HEIGHT - h);
    }
    ctx.lineTo(ENGINE_CONSTANTS.ARENA_WIDTH, ENGINE_CONSTANTS.ARENA_HEIGHT);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderBubbles(ctx: CanvasRenderingContext2D, zoneId: DeepDiveZoneId): void {
    ctx.save();
    ctx.strokeStyle =
      zoneId === 'BIOLUMINESCENT_ABYSS'
        ? 'rgba(61, 184, 170, 0.30)'
        : 'rgba(165, 210, 235, 0.28)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i]!;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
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

    // Headlight beam cone
    if (sub.headlightActive) {
      const beamGrad = ctx.createLinearGradient(28, 0, 270, 0);
      beamGrad.addColorStop(0, 'rgba(186, 230, 253, 0.20)');
      beamGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(28, -4);
      ctx.lineTo(270, -74);
      ctx.lineTo(270, 74);
      ctx.lineTo(28, 4);
      ctx.closePath();
      ctx.fill();
    }

    // Shield aura
    if (sub.shieldActive) {
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 28, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Propeller blades
    const propScale = reducedMotion ? 0.8 : Math.abs(Math.sin(sub.propellerPhase));
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-40, -11 * propScale - 2, 7, 22 * propScale + 4);

    // Main hull body
    ctx.fillStyle = sub.damageFlashTimerSec > 0 ? ARCADE_COLORS.rose : '#d9a441';
    ctx.strokeStyle = '#0b1120';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Conning tower
    ctx.fillStyle = '#b88428';
    ctx.fillRect(-10, -27, 18, 10);
    ctx.strokeRect(-10, -27, 18, 10);

    // Viewport dome
    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.beginPath();
    ctx.arc(14, -2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  private renderEntity(ctx: CanvasRenderingContext2D, entity: DeepDiveEntity): void {
    ctx.save();

    switch (entity.kind) {
      case 'SEA_MINE': {
        // Tether chain
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(entity.x, entity.y + entity.radius);
        ctx.lineTo(entity.x, ENGINE_CONSTANTS.ARENA_HEIGHT);
        ctx.stroke();

        // Spikes
        ctx.strokeStyle = ARCADE_COLORS.rose;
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
        ctx.fillStyle = '#162032';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius - 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#d95367';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, 6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'THERMAL_VENT': {
        ctx.fillStyle = '#d97b43';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8d274';
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'CREATURE': {
        const isLeviathan = entity.creatureVariant === 'LEVIATHAN';
        ctx.fillStyle = isLeviathan ? '#8660c9' : '#c93b5b';
        ctx.beginPath();
        ctx.ellipse(entity.x, entity.y, entity.radius + 6, entity.radius * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        // Glowing lure/eye
        ctx.fillStyle = '#e8d274';
        ctx.beginPath();
        ctx.arc(entity.x - entity.radius * 0.5, entity.y - 3, 4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'OXYGEN_POD': {
        ctx.fillStyle = '#0f766e';
        ctx.strokeStyle = '#4fc3b5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = ARCADE_COLORS.white;
        ctx.font = '800 11px "Cascadia Code", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('O2', entity.x, entity.y);
        break;
      }
      case 'TREASURE_CHEST': {
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = ARCADE_COLORS.amber;
        ctx.lineWidth = 2;
        ctx.fillRect(entity.x - 20, entity.y - 14, 40, 28);
        ctx.strokeRect(entity.x - 20, entity.y - 14, 40, 28);
        ctx.fillStyle = ARCADE_COLORS.amber;
        ctx.fillRect(entity.x - 4, entity.y - 4, 8, 8);
        break;
      }
      case 'POWER_UP': {
        ctx.fillStyle = '#5b3aa8';
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(entity.x, entity.y, entity.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ARCADE_COLORS.white;
        ctx.font = '800 12px "Cascadia Code", Consolas, monospace';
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
        ctx.fillStyle = 'rgba(56, 198, 217, 0.18)';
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

    // Word / prompt badge above entity
    this.renderPromptBadge(ctx, entity);

    ctx.restore();
  }

  private renderPromptBadge(ctx: CanvasRenderingContext2D, entity: DeepDiveEntity): void {
    const prompt = entity.prompt;
    const typed = prompt.slice(0, entity.typedIndex);
    const remaining = prompt.slice(entity.typedIndex);

    ctx.font = '700 14px "Cascadia Code", Consolas, monospace';
    const totalWidth = ctx.measureText(prompt).width;
    const boxW = totalWidth + 16;
    const boxH = 24;
    const bx = entity.x - boxW / 2;
    const by = entity.y - entity.radius - 32;

    ctx.fillStyle = entity.locked ? 'rgba(7, 10, 18, 0.94)' : 'rgba(7, 10, 18, 0.86)';
    ctx.strokeStyle = entity.locked
      ? '#3db8aa'
      : entity.kind === 'OXYGEN_POD'
        ? '#4fc3b5'
        : entity.kind === 'TREASURE_CHEST'
          ? ARCADE_COLORS.amber
          : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = entity.locked ? 2 : 1;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const textX = bx + 8;
    const textY = by + boxH / 2;

    if (typed.length > 0) {
      ctx.fillStyle = ARCADE_COLORS.emerald;
      ctx.fillText(typed, textX, textY);
    }
    const typedWidth = ctx.measureText(typed).width;
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(remaining, textX + typedWidth, textY);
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

  private renderUnderwaterHud(
    ctx: CanvasRenderingContext2D,
    renderState: Extract<GameSpecificRenderState, { gameId: 'deep-dive' }>
  ): void {
    const { snapshot, depthMeters, oxygenPct, hullPct, treasuresCollected, zone } = renderState;
    const zoneLabel = DEEP_DIVE_ZONES[zone].label;
    const lowOxygen = oxygenPct <= DEEP_DIVE_CONSTANTS.LOW_OXYGEN_THRESHOLD_PCT;

    ctx.save();
    ctx.fillStyle = 'rgba(5, 9, 18, 0.86)';
    ctx.fillRect(16, 14, ENGINE_CONSTANTS.ARENA_WIDTH - 32, 54);
    ctx.strokeStyle = lowOxygen ? ARCADE_COLORS.rose : 'rgba(56, 198, 217, 0.28)';
    ctx.lineWidth = lowOxygen ? 2 : 1;
    ctx.strokeRect(16, 14, ENGINE_CONSTANTS.ARENA_WIDTH - 32, 54);

    ctx.font = '700 13px "Cascadia Code", Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    // DEPTH
    ctx.fillStyle = '#56b8d9';
    ctx.fillText(`DEPTH ${Math.round(depthMeters)}m (${zoneLabel})`, 30, 41);

    // O2 %
    ctx.fillStyle = lowOxygen ? ARCADE_COLORS.rose : '#4fc3b5';
    ctx.fillText(
      `O2 ${Math.round(oxygenPct)}%${lowOxygen ? ' !LOW!' : ''}`,
      340,
      41
    );

    // HULL %
    ctx.fillStyle = hullPct <= 30 ? ARCADE_COLORS.rose : ARCADE_COLORS.amber;
    ctx.fillText(`HULL ${Math.round(hullPct)}%`, 515, 41);

    // TREASURE
    ctx.fillStyle = '#e5c454';
    ctx.fillText(`TREASURE ${treasuresCollected}`, 655, 41);

    // COMBO & SCORE
    ctx.textAlign = 'right';
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(`x${snapshot.combo} | ${snapshot.score}`, ENGINE_CONSTANTS.ARENA_WIDTH - 30, 41);

    ctx.restore();
  }
}
