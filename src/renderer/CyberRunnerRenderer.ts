import { ENGINE_CONSTANTS } from '../engine/constants';
import type {
  GameSpecificRenderState,
  RunnerActionState,
  RunnerObstacleEntity,
  RunnerObstacleKind,
  RunnerPlayerRenderState,
} from '../engine/core/IGameController';
import {
  CYBER_RUNNER_CONSTANTS,
  RUNNER_BIOMES,
  type RunnerBiomeDefinition,
} from '../engine/games/cyber-runner/types';
import { ARCADE_COLORS, type EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { ParticleRenderer } from './ParticleRenderer';
import { TargetPlateRenderer } from './TargetPlateRenderer';
import { applyWorldTransformAndClip, computeViewportTransform } from './ViewportMath';

interface SkylineBuilding {
  x: number;
  width: number;
  height: number;
  layer: 0 | 1 | 2;
}

const BUILDING_COUNT = 21;
const BUILDING_SPACING = 76;
const BUILDING_SPAN = BUILDING_COUNT * BUILDING_SPACING;
const FLOOR_JOINT_SPACING = 64;

export class CyberRunnerRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly plateRenderer = new TargetPlateRenderer();
  private readonly buildings: SkylineBuilding[] = [];
  private skylineFarOffset = 0;
  private skylineMidOffset = 0;
  private skylineNearOffset = 0;
  private floorGridOffset = 0;
  private lastSpeedMps: number = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
  private animTime = 0;

  constructor() {
    for (let i = 0; i < BUILDING_COUNT; i++) {
      this.buildings.push({
        x: i * BUILDING_SPACING,
        width: 46 + ((i * 29) % 42),
        height: 85 + ((i * 53) % 185),
        layer: (i % 3) as 0 | 1 | 2,
      });
    }
  }

  public updateBackground(dt: number, reducedMotion: boolean): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }
    if (reducedMotion) {
      return;
    }
    this.animTime += dt;
    const basePxPerSec = 220 * Math.max(1, this.lastSpeedMps / CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS);
    this.skylineFarOffset = (this.skylineFarOffset + dt * basePxPerSec * 0.22) % BUILDING_SPAN;
    this.skylineMidOffset = (this.skylineMidOffset + dt * basePxPerSec * 0.44) % BUILDING_SPAN;
    this.skylineNearOffset = (this.skylineNearOffset + dt * basePxPerSec * 0.68) % BUILDING_SPAN;
    this.floorGridOffset = (this.floorGridOffset + dt * basePxPerSec * 1.4) % FLOOR_JOINT_SPACING;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasWidthPx: number,
    canvasHeightPx: number,
    renderState: GameSpecificRenderState,
    effects: EffectsManager,
    reducedMotion: boolean
  ): void {
    if (
      canvasWidthPx <= 0 ||
      canvasHeightPx <= 0 ||
      renderState.gameId !== 'cyber-runner'
    ) {
      return;
    }

    const viewport = computeViewportTransform(canvasWidthPx, canvasHeightPx);
    const shake = effects.getShakeOffset();
    const biome = RUNNER_BIOMES[renderState.biomeIndex] ?? RUNNER_BIOMES[0]!;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Full-viewport architectural sky backdrop before centered world transform
    const fullGrad = ctx.createLinearGradient(0, 0, 0, canvasHeightPx);
    fullGrad.addColorStop(0, biome.skyTop);
    fullGrad.addColorStop(0.75, biome.skyBottom);
    fullGrad.addColorStop(1, '#060913');
    ctx.fillStyle = fullGrad;
    ctx.fillRect(0, 0, canvasWidthPx, canvasHeightPx);

    applyWorldTransformAndClip(ctx, viewport);
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 1. 3-layer architectural skyline & steel-and-concrete rooftop track
    if (Number.isFinite(renderState.speedMps) && renderState.speedMps > 0) {
      this.lastSpeedMps = renderState.speedMps;
    }
    this.renderBiomeBackdrop(ctx, biome, reducedMotion);

    // 2. Grounded industrial obstacles & clamped TargetPlateRenderer pills (when obs.x <= 1000)
    for (let i = 0; i < renderState.obstacles.length; i++) {
      this.renderObstacle(ctx, renderState.obstacles[i]!, viewport.scale);
    }

    // 3. Articulated multi-segment parkour runner
    this.renderRunner(ctx, renderState.runner, biome, reducedMotion);

    // 4. Particles, shockwaves, floating text & celebration banner
    this.particles.renderParticles(ctx, effects.getParticles());
    this.renderShockwaves(ctx, effects);
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    const celebration = effects.getCelebration();
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderBiomeBackdrop(
    ctx: CanvasRenderingContext2D,
    biome: RunnerBiomeDefinition,
    reducedMotion: boolean
  ): void {
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const h = ENGINE_CONSTANTS.ARENA_HEIGHT;
    const groundY = CYBER_RUNNER_CONSTANTS.GROUND_Y;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, biome.skyTop);
    grad.addColorStop(0.75, biome.skyBottom);
    grad.addColorStop(1, '#060913');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Biome 1 (Orbital Skybridge) distant planet arc
    if (biome.index === 1) {
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = biome.accentColor;
      ctx.beginPath();
      ctx.arc(760, 175, 115, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3-layer architectural skyline
    for (let layer = 0; layer <= 2; layer++) {
      const layerOffset =
        layer === 0
          ? this.skylineFarOffset
          : layer === 1
            ? this.skylineMidOffset
            : this.skylineNearOffset;
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i]!;
        if (b.layer !== layer) continue;
        const rawX = b.x - layerOffset;
        const x = rawX < -b.width ? rawX + BUILDING_SPAN : rawX;
        const y = groundY - b.height;

        ctx.save();
        ctx.globalAlpha = layer === 0 ? 0.36 : layer === 1 ? 0.56 : 0.78;
        ctx.fillStyle = biome.skylineColor;
        ctx.fillRect(x, y, b.width, b.height);

        // Subtle architectural cornice & window bands
        ctx.globalAlpha = layer === 0 ? 0.14 : layer === 1 ? 0.24 : 0.36;
        ctx.fillStyle = biome.accentColor;
        ctx.fillRect(x + 4, y + 6, Math.max(8, b.width - 8), 2.5);
        if (layer >= 1) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
          for (let wy = y + 18; wy < groundY - 24; wy += 22) {
            ctx.fillRect(x + 8, wy, Math.max(6, b.width - 16), 3);
          }
        }
        ctx.restore();
      }
    }

    // Foreground steel-and-concrete rooftop track at GROUND_Y = 540
    ctx.fillStyle = '#0b111e';
    ctx.fillRect(0, groundY, w, h - groundY);

    // Concrete deck slab & caution striping
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, groundY, w, 14);
    ctx.fillStyle = biome.gridColor;
    ctx.fillRect(0, groundY, w, 3);

    // Caution stripe segments along deck edge
    const shift = reducedMotion ? 0 : this.floorGridOffset;
    ctx.save();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
    for (let sx = -shift; sx <= w + FLOOR_JOINT_SPACING; sx += FLOOR_JOINT_SPACING) {
      ctx.fillRect(sx, groundY + 6, 22, 4);
    }

    // Expansion joints across rooftop deck
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.5;
    for (let gx = -shift; gx <= w + FLOOR_JOINT_SPACING; gx += FLOOR_JOINT_SPACING) {
      ctx.beginPath();
      ctx.moveTo(gx, groundY + 14);
      ctx.lineTo(gx - 48, h);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderObstacle(
    ctx: CanvasRenderingContext2D,
    obs: RunnerObstacleEntity,
    viewportScale: number
  ): void {
    const color = this.colorForObstacle(obs.kind);
    const badge = this.actionLabelForObstacle(obs);

    ctx.save();
    if (obs.kind === 'LASER_GATE') {
      // Overhead industrial gantry emitter + downward laser curtain
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(obs.x, obs.y, obs.width, 20);
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 4, obs.y + 4, obs.width - 8, 4);

      ctx.globalAlpha = 0.45;
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 14, obs.y + 20, obs.width - 28, obs.height - 20);
      ctx.globalAlpha = 1;
      ctx.fillRect(obs.x + 22, obs.y + 20, 4, obs.height - 20);
      ctx.fillRect(obs.x + obs.width - 26, obs.y + 20, 4, obs.height - 20);
    } else if (obs.kind === 'BARRIER_WALL') {
      // Grounded concrete/steel industrial barrier with caution stripe
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = '#334155';
      ctx.fillRect(obs.x, obs.y, obs.width, 8);
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 4, obs.y + 12, obs.width - 8, 7);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(obs.x + 6, obs.y + obs.height - 8, obs.width - 12, 8);
    } else if (obs.kind === 'FIREWALL_MECH') {
      // Articulated security mech unit
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(obs.x + 6, obs.y + 6, obs.width - 12, obs.height - 24);
      ctx.fillStyle = '#334155';
      ctx.fillRect(obs.x + 12, obs.y + obs.height - 18, 10, 18);
      ctx.fillRect(obs.x + obs.width - 22, obs.y + obs.height - 18, 10, 18);
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 14, obs.y + 14, obs.width - 28, 8);
    } else if (obs.kind === 'SKY_RAIL') {
      // Suspended monorail beam with support stanchions
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(obs.x + 14, obs.y + obs.height, 6, CYBER_RUNNER_CONSTANTS.GROUND_Y - (obs.y + obs.height));
      ctx.fillRect(obs.x + obs.width - 20, obs.y + obs.height, 6, CYBER_RUNNER_CONSTANTS.GROUND_Y - (obs.y + obs.height));
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 4, obs.y + 6, obs.width - 8, 5);
    } else {
      // Power-up supply canister
      const cx = obs.x + obs.width / 2;
      const cy = obs.y + obs.height / 2;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, obs.width / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(cx - 2, cy - 7, 4, 14);
      ctx.fillRect(cx - 7, cy - 2, 14, 4);
    }
    ctx.restore();

    // Separate directional arrow badge above TargetPlateRenderer pill clamped to [12, 988] only once obs.x <= 1000
    if (obs.x <= 1000) {
      const baseFontSize = obs.locked ? 18 : 15;
      const measured = this.plateRenderer.measurePlateSize(
        ctx,
        obs.prompt,
        baseFontSize,
        viewportScale
      );
      const halfW = measured.width / 2;
      const minCenter = 12 + halfW;
      const maxCenter = 988 - halfW;
      const rawCenter = obs.x + obs.width / 2;
      const clampedX =
        minCenter <= maxCenter
          ? Math.max(minCenter, Math.min(maxCenter, rawCenter))
          : 500;
      const pillY = Math.max(72, Math.min(640, obs.y - 26));

      this.plateRenderer.renderPlate(ctx, {
        x: clampedX,
        y: pillY,
        anchorX: rawCenter,
        anchorY: obs.y,
        word: obs.prompt,
        typedIndex: obs.typedIndex,
        accentColor: color,
        isLocked: obs.locked,
        isMistake: false,
        badgeText: badge,
        badgeColor: color,
        baseFontSize,
        viewportScale,
      });
    }
  }

  private renderRunner(
    ctx: CanvasRenderingContext2D,
    runner: RunnerPlayerRenderState,
    biome: RunnerBiomeDefinition,
    reducedMotion: boolean
  ): void {
    const x = runner.x;
    const y = runner.y;
    const action: RunnerActionState = runner.action;

    ctx.save();

    // Phase Cloak / Holo-Shield aura
    if (runner.phaseCloakActive) {
      ctx.save();
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y - 34, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const accent =
      runner.damageFlashTimerSec > 0
        ? ARCADE_COLORS.rose
        : runner.stumbleFlashTimerSec > 0
          ? ARCADE_COLORS.amber
          : action === 'DASH'
            ? ARCADE_COLORS.purple
            : action === 'RAIL'
              ? ARCADE_COLORS.lime
              : biome.accentColor;

    // Motion scarf / trail
    if (!reducedMotion) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = action === 'DASH' || action === 'RAIL' ? 0.65 : 0.35;
      ctx.lineWidth = action === 'DASH' ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 48);
      ctx.lineTo(x - (action === 'DASH' ? 64 : 34), y - 44 + Math.sin(this.animTime * 16) * 4);
      ctx.stroke();
      ctx.restore();
    }

    // Articulated multi-segment parkour runner
    ctx.strokeStyle = accent;
    ctx.fillStyle = '#0f172a';
    ctx.lineCap = 'round';

    if (action === 'SLIDE') {
      // Low baseball-slide pose
      ctx.lineWidth = 4;
      // Extended front leg & bent rear leg
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 12);
      ctx.lineTo(x + 24, y - 4);
      ctx.moveTo(x - 4, y - 12);
      ctx.lineTo(x - 20, y - 4);
      ctx.stroke();
      // Reclined torso
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 12);
      ctx.lineTo(x - 20, y - 24);
      ctx.stroke();
      // Head + visor
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(x - 22, y - 32, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.fillRect(x - 19, y - 34, 6, 4);
    } else {
      const bob = action === 'RUN' && !reducedMotion ? Math.sin(runner.stridePhase * 2) * 2.5 : 0;
      const lean = action === 'DASH' ? 12 : action === 'RAIL' ? 5 : action === 'JUMP' ? 4 : 6;
      const hipX = x - 2;
      const hipY = y - 26 + bob;
      const shoulderX = hipX + lean;
      const shoulderY = hipY - 22;

      // Legs (articulated thigh + shin)
      const stride =
        action === 'JUMP'
          ? 0.85
          : action === 'RAIL'
            ? 0.45
            : reducedMotion
              ? 0.35
              : Math.sin(runner.stridePhase);

      ctx.lineWidth = 4.5;
      // Front leg
      const frontKneeX = hipX + stride * 12 + 4;
      const frontKneeY = hipY + 13;
      const frontFootX = frontKneeX + stride * 6 - 2;
      const frontFootY = action === 'JUMP' ? hipY + 19 : y;
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(frontKneeX, frontKneeY);
      ctx.lineTo(frontFootX, frontFootY);
      ctx.stroke();

      // Rear leg
      const rearKneeX = hipX - stride * 12;
      const rearKneeY = hipY + 13;
      const rearFootX = rearKneeX - stride * 8 - 2;
      const rearFootY = action === 'JUMP' ? hipY + 16 : y;
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(rearKneeX, rearKneeY);
      ctx.lineTo(rearFootX, rearFootY);
      ctx.stroke();

      // Torso jacket
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(shoulderX, shoulderY);
      ctx.stroke();

      ctx.lineWidth = 2;
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(shoulderX, shoulderY);
      ctx.stroke();

      // Articulated swinging arm
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY + 2);
      ctx.lineTo(shoulderX - stride * 10 + 4, shoulderY + 12);
      ctx.lineTo(shoulderX - stride * 4 + 12, shoulderY + 16);
      ctx.stroke();

      // Helmet/Head + visor
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(shoulderX + 2, shoulderY - 9, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.fillRect(shoulderX + 4, shoulderY - 12, 7, 4);
    }

    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D, effects: EffectsManager): void {
    const shockwaves = effects.getShockwaves();
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i]!;
      const alpha = Math.max(0, sw.life / Math.max(0.001, sw.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private colorForObstacle(kind: RunnerObstacleKind): string {
    switch (kind) {
      case 'LASER_GATE':
        return ARCADE_COLORS.cyan;
      case 'BARRIER_WALL':
        return ARCADE_COLORS.orange;
      case 'FIREWALL_MECH':
        return ARCADE_COLORS.purple;
      case 'SKY_RAIL':
        return ARCADE_COLORS.lime;
      case 'POWER_UP':
        return ARCADE_COLORS.amber;
    }
  }

  private actionLabelForObstacle(obs: RunnerObstacleEntity): string {
    if (obs.kind === 'POWER_UP') {
      return obs.powerUpId ? `+ ${obs.powerUpId.replace(/_/g, ' ')}` : '+ POWER-UP';
    }
    switch (obs.requiredAction) {
      case 'SLIDE':
        return 'v SLIDE';
      case 'JUMP':
        return '^ JUMP';
      case 'RAIL':
        return '=> RAIL';
      case 'DASH':
      default:
        return '>> DASH';
    }
  }
}
