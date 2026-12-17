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

interface SkylineBuilding {
  x: number;
  width: number;
  height: number;
  layer: 0 | 1;
}

const BUILDING_COUNT = 18;
const BUILDING_SPACING = 82;
const BUILDING_SPAN = BUILDING_COUNT * BUILDING_SPACING;
const FLOOR_GRID_SPACING = 64;

export class CyberRunnerRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly buildings: SkylineBuilding[] = [];
  private skylineFarOffset = 0;
  private skylineNearOffset = 0;
  private floorGridOffset = 0;
  private lastSpeedMps: number = CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
  private animTime = 0;

  constructor() {
    for (let i = 0; i < BUILDING_COUNT; i++) {
      this.buildings.push({
        x: i * BUILDING_SPACING,
        width: 48 + ((i * 29) % 44),
        height: 95 + ((i * 53) % 190),
        layer: i % 2 === 0 ? 0 : 1,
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
    const basePxPerSec = 220 * Math.max(1, this.lastSpeedMps / CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS);
    this.skylineFarOffset = (this.skylineFarOffset + dt * basePxPerSec * 0.35) % BUILDING_SPAN;
    this.skylineNearOffset = (this.skylineNearOffset + dt * basePxPerSec * 0.65) % BUILDING_SPAN;
    this.floorGridOffset = (this.floorGridOffset + dt * basePxPerSec * 1.4) % FLOOR_GRID_SPACING;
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

    const scaleX = canvasWidthPx / ENGINE_CONSTANTS.ARENA_WIDTH;
    const scaleY = canvasHeightPx / ENGINE_CONSTANTS.ARENA_HEIGHT;
    const shake = effects.getShakeOffset();
    const biome = RUNNER_BIOMES[renderState.biomeIndex] ?? RUNNER_BIOMES[0]!;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 1. Biome skyline & neon rooftop track
    if (Number.isFinite(renderState.speedMps) && renderState.speedMps > 0) {
      this.lastSpeedMps = renderState.speedMps;
    }
    this.renderBiomeBackdrop(ctx, biome, reducedMotion);

    // 2. Obstacles & prompt badges
    for (let i = 0; i < renderState.obstacles.length; i++) {
      this.renderObstacle(ctx, renderState.obstacles[i]!);
    }

    // 3. Animated cyber-runner
    this.renderRunner(ctx, renderState.runner, biome, reducedMotion);

    // 4. Particles, shockwaves, floating text & celebration banner
    this.particles.renderParticles(ctx, effects.getParticles());
    this.renderShockwaves(ctx, effects);
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    // 5. Runner HUD
    this.renderRunnerHud(ctx, renderState, biome);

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
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = biome.accentColor;
      ctx.beginPath();
      ctx.arc(760, 175, 115, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Parallax neon skyline
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      const layerOffset = b.layer === 0 ? this.skylineFarOffset : this.skylineNearOffset;
      const rawX = b.x - layerOffset;
      const x = rawX < -b.width ? rawX + BUILDING_SPAN : rawX;
      const y = groundY - b.height;

      ctx.save();
      ctx.globalAlpha = b.layer === 0 ? 0.45 : 0.70;
      ctx.fillStyle = biome.skylineColor;
      ctx.fillRect(x, y, b.width, b.height);

      ctx.strokeStyle = biome.gridColor;
      ctx.globalAlpha = b.layer === 0 ? 0.12 : 0.22;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, b.width, b.height);

      // Neon rooftop strip
      ctx.globalAlpha = b.layer === 0 ? 0.20 : 0.42;
      ctx.fillStyle = biome.accentColor;
      ctx.fillRect(x + 4, y + 6, Math.max(8, b.width - 8), 3);
      ctx.restore();
    }

    // Rooftop track surface
    ctx.fillStyle = '#090e1c';
    ctx.fillRect(0, groundY, w, h - groundY);

    // Neon deck edge
    ctx.save();
    ctx.strokeStyle = biome.gridColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();

    // Scrolling perspective floor grid lines
    ctx.globalAlpha = 0.20;
    ctx.lineWidth = 1;
    const shift = reducedMotion ? 0 : this.floorGridOffset;
    for (let gx = -shift; gx <= w + FLOOR_GRID_SPACING; gx += FLOOR_GRID_SPACING) {
      ctx.beginPath();
      ctx.moveTo(gx, groundY);
      ctx.lineTo(gx - 90, h);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderObstacle(ctx: CanvasRenderingContext2D, obs: RunnerObstacleEntity): void {
    const color = this.colorForObstacle(obs.kind);
    const badge = this.actionLabelForObstacle(obs);

    ctx.save();
    if (obs.kind === 'LASER_GATE') {
      // Overhead drone emitter + downward cyan laser barrier
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.fillRect(obs.x, obs.y, obs.width, 22);
      ctx.strokeRect(obs.x, obs.y, obs.width, 22);

      ctx.globalAlpha = 0.58;
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 10, obs.y + 22, obs.width - 20, obs.height - 22);
    } else if (obs.kind === 'BARRIER_WALL') {
      // Orange neon barrier wall
      ctx.fillStyle = '#21140d';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.strokeRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 6, obs.y + 8, obs.width - 12, 6);
    } else if (obs.kind === 'FIREWALL_MECH') {
      // Purple armored firewall mech
      ctx.fillStyle = '#1c122b';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.strokeRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(obs.x + 12, obs.y + 14, obs.width - 24, 10);
    } else if (obs.kind === 'SKY_RAIL') {
      // Lime elevated grind rail
      ctx.fillStyle = '#0c2419';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.strokeRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = color;
      ctx.fillRect(obs.x + 8, obs.y + 7, obs.width - 16, 6);
    } else {
      // Power-up cyber-pod
      const cx = obs.x + obs.width / 2;
      const cy = obs.y + obs.height / 2;
      ctx.fillStyle = '#19172b';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, obs.width / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Action tag + prompt pill above obstacle
    const labelX = obs.x + obs.width / 2;
    const labelY = obs.y - 30;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(badge, labelX, labelY - 16);

    ctx.font = '700 14px "JetBrains Mono", monospace';
    const textWidth = Math.max(46, ctx.measureText(obs.prompt).width + 20);
    const pillX = labelX - textWidth / 2;
    const pillY = labelY - 6;
    ctx.fillStyle = obs.locked ? 'rgba(11, 16, 30, 0.96)' : 'rgba(7, 10, 18, 0.90)';
    ctx.strokeStyle = obs.locked ? ARCADE_COLORS.amber : color;
    ctx.lineWidth = obs.locked ? 2.5 : 1.5;
    ctx.fillRect(pillX, pillY, textWidth, 24);
    ctx.strokeRect(pillX, pillY, textWidth, 24);

    // Typed prefix vs remaining text
    const typed = obs.prompt.slice(0, obs.typedIndex);
    const remaining = obs.prompt.slice(obs.typedIndex);
    const fullW = ctx.measureText(obs.prompt).width;
    const startX = labelX - fullW / 2;
    ctx.textAlign = 'left';
    if (typed.length > 0) {
      ctx.fillStyle = ARCADE_COLORS.emerald;
      ctx.fillText(typed, startX, pillY + 12);
    }
    const typedW = ctx.measureText(typed).width;
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(remaining, startX + typedW, pillY + 12);

    ctx.restore();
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
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - 34, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Stumble or collision flash tint
    const bodyColor =
      runner.damageFlashTimerSec > 0
        ? ARCADE_COLORS.rose
        : runner.stumbleFlashTimerSec > 0
          ? ARCADE_COLORS.amber
          : action === 'DASH'
            ? ARCADE_COLORS.purple
            : action === 'RAIL'
              ? ARCADE_COLORS.lime
              : biome.accentColor;

    // Cyber-scarf / speed trail
    if (!reducedMotion) {
      ctx.save();
      ctx.strokeStyle = bodyColor;
      ctx.globalAlpha = action === 'DASH' || action === 'RAIL' ? 0.75 : 0.42;
      ctx.lineWidth = action === 'DASH' ? 6 : 4;
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 44);
      ctx.lineTo(x - (action === 'DASH' ? 68 : 38), y - 40 + Math.sin(this.animTime * 16) * 5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = bodyColor;
    ctx.fillStyle = '#111827';
    ctx.lineWidth = 3;

    if (action === 'SLIDE') {
      // Low slide pose
      ctx.fillRect(x - 24, y - 24, 46, 18);
      ctx.strokeRect(x - 24, y - 24, 46, 18);
      // Visor
      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.fillRect(x + 12, y - 21, 10, 6);
    } else {
      const bob = action === 'RUN' && !reducedMotion ? Math.sin(runner.stridePhase * 2) * 3 : 0;
      const lean = action === 'DASH' ? 10 : action === 'RAIL' ? 4 : 0;

      // Torso
      ctx.fillRect(x - 13 + lean * 0.4, y - 52 + bob, 26, 30);
      ctx.strokeRect(x - 13 + lean * 0.4, y - 52 + bob, 26, 30);

      // Head + Neon Visor
      ctx.fillRect(x - 10 + lean * 0.6, y - 72 + bob, 22, 18);
      ctx.strokeRect(x - 10 + lean * 0.6, y - 72 + bob, 22, 18);
      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.fillRect(x + 2 + lean * 0.6, y - 67 + bob, 10, 6);

      // Animated legs
      const legSwing =
        action === 'JUMP' || action === 'RAIL' || reducedMotion
          ? 0
          : Math.sin(runner.stridePhase) * 11;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 22 + bob);
      ctx.lineTo(x - 8 + legSwing, y);
      ctx.moveTo(x + 4, y - 22 + bob);
      ctx.lineTo(x + 8 - legSwing, y);
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderRunnerHud(
    ctx: CanvasRenderingContext2D,
    renderState: Extract<GameSpecificRenderState, { gameId: 'cyber-runner' }>,
    biome: RunnerBiomeDefinition
  ): void {
    const { snapshot, runner, obstacles } = renderState;
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;

    ctx.save();
    // Top HUD strip
    ctx.fillStyle = 'rgba(7, 10, 18, 0.86)';
    ctx.fillRect(16, 14, w - 32, 56);
    ctx.strokeStyle = biome.gridColor;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 14, w - 32, 56);
    ctx.globalAlpha = 1;

    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    ctx.fillStyle = '#94a3b8';
    ctx.fillText('DISTANCE', 32, 22);
    ctx.fillText('SPEED', 155, 22);
    ctx.fillText('WPM', 280, 22);
    ctx.fillText('ACCURACY', 370, 22);
    ctx.fillText('BIOME', 490, 22);
    ctx.fillText('INTEGRITY', 690, 22);

    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(`${renderState.distanceMeters} m`, 32, 40);
    ctx.fillStyle = biome.gridColor;
    ctx.fillText(`${renderState.speedKmh} km/h`, 155, 40);
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(`${snapshot.netWpm}`, 280, 40);
    ctx.fillText(`${snapshot.accuracy}%`, 370, 40);
    ctx.fillStyle = biome.accentColor;
    ctx.fillText(biome.name.toUpperCase(), 490, 40);

    // Integrity Pips
    for (let i = 0; i < runner.maxIntegrityPips; i++) {
      const pipX = 690 + i * 24;
      const active = i < runner.integrityPips;
      ctx.fillStyle = active ? ARCADE_COLORS.emerald : '#182234';
      ctx.fillRect(pipX, 42, 18, 12);
      ctx.strokeStyle = active ? '#7ddbb0' : '#3b485e';
      ctx.lineWidth = 1;
      ctx.strokeRect(pipX, 42, 18, 12);
    }

    // Action Queue preview at bottom-left
    const nextObs =
      obstacles.find((o) => o.x + o.width >= runner.x - 20) ?? obstacles[0];
    if (nextObs) {
      const queueText = `ACTION QUEUE: ${nextObs.requiredAction} -> "${nextObs.prompt}"`;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      const boxWidth = Math.max(
        340,
        Math.min(w - 32, ctx.measureText(queueText).width + 24)
      );
      ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
      ctx.fillRect(16, ENGINE_CONSTANTS.ARENA_HEIGHT - 54, boxWidth, 38);
      ctx.strokeStyle = this.colorForObstacle(nextObs.kind);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(16, ENGINE_CONSTANTS.ARENA_HEIGHT - 54, boxWidth, 38);

      ctx.fillStyle = this.colorForObstacle(nextObs.kind);
      ctx.fillText(
        queueText,
        28,
        ENGINE_CONSTANTS.ARENA_HEIGHT - 40
      );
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
      return obs.powerUpId ? `POWER-UP: ${obs.powerUpId.replace(/_/g, ' ')}` : 'POWER-UP';
    }
    return obs.requiredAction;
  }
}
