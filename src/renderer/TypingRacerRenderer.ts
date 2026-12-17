import { ENGINE_CONSTANTS } from '../engine/constants';
import type {
  GameSpecificRenderState,
  RacerObstacleEntity,
  RacerRivalEntity,
} from '../engine/core/IGameController';
import { ENVIRONMENT_THEMES } from '../engine/games/typing-racer/RacingTrack';
import type { TrackEnvironmentTheme } from '../engine/games/typing-racer/types';
import { ARCADE_COLORS, type EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import { ParticleRenderer } from './ParticleRenderer';

const HORIZON_Y = 235;
const ROAD_BOTTOM_Y = 700;
const ROAD_BOTTOM_HALF_WIDTH = 365;
const ROAD_TOP_HALF_WIDTH = 44;
const VISIBLE_RANGE_METERS = 210;

export class TypingRacerRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private scrollPhase = 0;
  private animTime = 0;

  public updateBackground(dt: number, reducedMotion: boolean): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }
    this.animTime += dt;
    if (!reducedMotion) {
      this.scrollPhase = (this.scrollPhase + dt * 2.5) % 1000;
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
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0 || renderState.gameId !== 'typing-racer') {
      return;
    }

    const scaleX = canvasWidthPx / ENGINE_CONSTANTS.ARENA_WIDTH;
    const scaleY = canvasHeightPx / ENGINE_CONSTANTS.ARENA_HEIGHT;
    const { snapshot, speedKmh, nitroPct, nitroActive, rivals, obstacles, player, track } =
      renderState;

    const envId = track?.environmentId ?? 'neon-city';
    const theme = ENVIRONMENT_THEMES[envId] ?? ENVIRONMENT_THEMES['neon-city'];
    const curvature = track?.curvature ?? 0;
    const distanceMeters = player?.distanceMeters ?? snapshot.distanceMeters ?? 0;
    const shake = effects.getShakeOffset();

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 1. Sky & Environment Backdrop
    this.renderSkyAndScenery(ctx, theme, curvature, reducedMotion);

    // 2. Pseudo-3D Curving Road
    this.renderRoad(ctx, theme, curvature, distanceMeters);

    // 3. Speed lines when moving fast or Nitro active
    if (!reducedMotion && (nitroActive || speedKmh > 215)) {
      this.renderSpeedLines(ctx, nitroActive ? ARCADE_COLORS.cyan : theme.accentColor, nitroActive ? 0.38 : 0.18);
    }

    // 4. Projected Obstacles & Nitro Gates (sorted far -> near)
    const sortedObstacles = [...obstacles].sort(
      (a, b) => b.distanceAheadMeters - a.distanceAheadMeters
    );
    for (let i = 0; i < sortedObstacles.length; i++) {
      const obs = sortedObstacles[i]!;
      this.renderObstacle(ctx, obs, curvature);
    }

    // 5. Projected AI Rival Cars (sorted far -> near)
    const sortedRivals = [...rivals].sort((a, b) => b.distanceMeters - a.distanceMeters);
    for (let i = 0; i < sortedRivals.length; i++) {
      const rival = sortedRivals[i]!;
      if (rival.distanceMeters >= -6 && rival.distanceMeters <= VISIBLE_RANGE_METERS) {
        this.renderRivalCar(ctx, rival, curvature);
      }
    }

    // 6. Player Futuristic Racing Car
    this.renderPlayerCar(ctx, renderState, theme, reducedMotion);

    // 7. Particles & Floating Texts from EffectsManager
    this.particles.renderParticles(ctx, effects.getParticles());
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    // 8. Racing HUD (Speedometer, RPM, Nitro, Rank/Lap, Active Prompt)
    this.renderRacingHud(ctx, renderState, theme, speedKmh, nitroPct, nitroActive);

    const celebration = effects.getCelebration();
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderSkyAndScenery(
    ctx: CanvasRenderingContext2D,
    theme: TrackEnvironmentTheme,
    curvature: number,
    reducedMotion: boolean
  ): void {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(0.7, theme.skyBottom);
    skyGrad.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, ENGINE_CONSTANTS.ARENA_WIDTH, HORIZON_Y);

    // Ground plane below horizon with depth gradient
    const groundGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, ROAD_BOTTOM_Y);
    groundGrad.addColorStop(0, theme.groundColor);
    groundGrad.addColorStop(1, '#070a12');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, HORIZON_Y, ENGINE_CONSTANTS.ARENA_WIDTH, ROAD_BOTTOM_Y - HORIZON_Y);

    // Horizon glow line
    ctx.save();
    ctx.strokeStyle = theme.horizonGlow;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 2;
    ctx.shadowColor = theme.horizonGlow;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON_Y);
    ctx.lineTo(ENGINE_CONSTANTS.ARENA_WIDTH, HORIZON_Y);
    ctx.stroke();
    ctx.restore();

    const parallaxX = -curvature * 65;

    if (theme.id === 'neon-city') {
      // Cyberpunk skyline silhouettes
      ctx.fillStyle = theme.landmarkColor;
      const heights = [75, 110, 58, 130, 88, 65, 120, 95, 70, 115, 82];
      for (let i = 0; i < heights.length; i++) {
        const bw = 98;
        const bx = i * 95 + parallaxX * 0.4 - 30;
        const bh = heights[i]!;
        ctx.fillRect(bx, HORIZON_Y - bh, bw - 8, bh);
        if (!reducedMotion) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 198, 217, 0.18)' : 'rgba(157, 111, 232, 0.18)';
          ctx.fillRect(bx + 10, HORIZON_Y - bh + 12, bw - 28, 4);
          ctx.fillStyle = theme.landmarkColor;
        }
      }
    } else if (theme.id === 'desert-highway') {
      // Desert sun + canyon mesas
      ctx.save();
      ctx.fillStyle = 'rgba(232, 139, 79, 0.26)';
      ctx.beginPath();
      ctx.arc(500 + parallaxX * 0.2, HORIZON_Y - 35, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = theme.landmarkColor;
      ctx.beginPath();
      ctx.moveTo(0, HORIZON_Y);
      ctx.lineTo(140 + parallaxX * 0.35, HORIZON_Y - 58);
      ctx.lineTo(260 + parallaxX * 0.35, HORIZON_Y - 58);
      ctx.lineTo(350 + parallaxX * 0.35, HORIZON_Y);
      ctx.lineTo(680 + parallaxX * 0.35, HORIZON_Y);
      ctx.lineTo(760 + parallaxX * 0.35, HORIZON_Y - 72);
      ctx.lineTo(900 + parallaxX * 0.35, HORIZON_Y - 72);
      ctx.lineTo(1000, HORIZON_Y);
      ctx.closePath();
      ctx.fill();
    } else {
      // Alpine Circuit snow peaks
      ctx.fillStyle = theme.landmarkColor;
      const peaks = [
        [0, 120, 95],
        [100, 260, 125],
        [240, 410, 90],
        [590, 760, 130],
        [740, 920, 105],
        [880, 1040, 85],
      ];
      for (const [x1, x2, h] of peaks) {
        const cx = ((x1! + x2!) / 2) + parallaxX * 0.35;
        ctx.beginPath();
        ctx.moveTo(x1! + parallaxX * 0.35, HORIZON_Y);
        ctx.lineTo(cx, HORIZON_Y - h!);
        ctx.lineTo(x2! + parallaxX * 0.35, HORIZON_Y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private renderRoad(
    ctx: CanvasRenderingContext2D,
    theme: TrackEnvironmentTheme,
    curvature: number,
    distanceMeters: number
  ): void {
    const strips = 26;
    const stripeCycle = 18;

    for (let i = 0; i < strips; i++) {
      const t0 = i / strips;
      const t1 = (i + 1) / strips;
      // Non-linear perspective depth
      const p0 = t0 * t0;
      const p1 = t1 * t1;

      const y0 = HORIZON_Y + p0 * (ROAD_BOTTOM_Y - HORIZON_Y);
      const y1 = HORIZON_Y + p1 * (ROAD_BOTTOM_Y - HORIZON_Y);

      const cx0 = 500 + curvature * 165 * (1 - p0) * (1 - p0);
      const cx1 = 500 + curvature * 165 * (1 - p1) * (1 - p1);

      const hw0 = ROAD_TOP_HALF_WIDTH + p0 * (ROAD_BOTTOM_HALF_WIDTH - ROAD_TOP_HALF_WIDTH);
      const hw1 = ROAD_TOP_HALF_WIDTH + p1 * (ROAD_BOTTOM_HALF_WIDTH - ROAD_TOP_HALF_WIDTH);

      const worldDist = distanceMeters + (1 - t0) * VISIBLE_RANGE_METERS;
      const isAlt = Math.floor(worldDist / stripeCycle) % 2 === 0;

      // Rumble strips / shoulders
      const sw0 = hw0 * 1.12;
      const sw1 = hw1 * 1.12;
      ctx.fillStyle = isAlt ? theme.roadShoulderA : theme.roadShoulderB;
      ctx.beginPath();
      ctx.moveTo(cx0 - sw0, y0);
      ctx.lineTo(cx0 + sw0, y0);
      ctx.lineTo(cx1 + sw1, y1);
      ctx.lineTo(cx1 - sw1, y1);
      ctx.closePath();
      ctx.fill();

      // Asphalt surface
      ctx.fillStyle = theme.roadColor;
      ctx.beginPath();
      ctx.moveTo(cx0 - hw0, y0);
      ctx.lineTo(cx0 + hw0, y0);
      ctx.lineTo(cx1 + hw1, y1);
      ctx.lineTo(cx1 - hw1, y1);
      ctx.closePath();
      ctx.fill();

      // Lane dividers (3 lanes -> 2 divider lines at +/- 0.33 halfWidth)
      if (isAlt) {
        ctx.strokeStyle = theme.laneDividerColor;
        ctx.lineWidth = Math.max(1, p1 * 3.5);
        for (const laneSign of [-0.33, 0.33]) {
          ctx.beginPath();
          ctx.moveTo(cx0 + hw0 * laneSign, y0);
          ctx.lineTo(cx1 + hw1 * laneSign, y1);
          ctx.stroke();
        }
      }
    }
  }

  private projectPoint(
    distanceAheadMeters: number,
    lateralOffset: number,
    curvature: number
  ): { x: number; y: number; scale: number; halfWidth: number } {
    const clampedDist = Math.max(0, Math.min(VISIBLE_RANGE_METERS, distanceAheadMeters));
    const t = 1 - clampedDist / VISIBLE_RANGE_METERS; // 0 = horizon, 1 = bottom
    const p = t * t;
    const y = HORIZON_Y + p * (ROAD_BOTTOM_Y - HORIZON_Y);
    const centerX = 500 + curvature * 165 * (1 - p) * (1 - p);
    const halfWidth = ROAD_TOP_HALF_WIDTH + p * (ROAD_BOTTOM_HALF_WIDTH - ROAD_TOP_HALF_WIDTH);
    const x = centerX + lateralOffset * halfWidth;
    const scale = 0.22 + p * 0.95;
    return { x, y, scale, halfWidth };
  }

  private renderObstacle(
    ctx: CanvasRenderingContext2D,
    obs: RacerObstacleEntity,
    curvature: number
  ): void {
    const laneOffset = obs.lane === 0 ? -0.62 : obs.lane === 2 ? 0.62 : 0;
    const proj = this.projectPoint(obs.distanceAheadMeters, laneOffset, curvature);
    const w = 68 * proj.scale;
    const h = 36 * proj.scale;

    ctx.save();
    if (obs.kind === 'NITRO_GATE') {
      // Full-width glowing Nitro Gate arch
      const archHalf = proj.halfWidth * 0.92;
      const archCenter = this.projectPoint(obs.distanceAheadMeters, 0, curvature).x;
      ctx.strokeStyle = ARCADE_COLORS.cyan;
      ctx.lineWidth = Math.max(2, 6 * proj.scale);
      ctx.shadowColor = ARCADE_COLORS.cyan;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(archCenter - archHalf, proj.y);
      ctx.lineTo(archCenter - archHalf, proj.y - 76 * proj.scale);
      ctx.lineTo(archCenter + archHalf, proj.y - 76 * proj.scale);
      ctx.lineTo(archCenter + archHalf, proj.y);
      ctx.stroke();

      this.renderPromptBadge(
        ctx,
        archCenter,
        proj.y - 84 * proj.scale,
        `NITRO: ${obs.prompt}`,
        obs.typedIndex > 0 ? 7 + obs.typedIndex : 0,
        ARCADE_COLORS.cyan,
        proj.scale
      );
      ctx.restore();
      return;
    }

    let color: string = ARCADE_COLORS.rose;
    let labelPrefix = '';
    if (obs.kind === 'POWER_UP') {
      color = ARCADE_COLORS.emerald;
      labelPrefix = 'PWR ';
    } else if (obs.kind === 'STEER_LEFT') {
      color = ARCADE_COLORS.amber;
      labelPrefix = '<< ';
    } else if (obs.kind === 'STEER_RIGHT') {
      color = ARCADE_COLORS.amber;
      labelPrefix = '>> ';
    } else if (obs.kind === 'BRAKE_ZONE') {
      color = ARCADE_COLORS.orange;
      labelPrefix = 'BRAKE ';
    } else if (obs.kind === 'DRIFT_ZONE') {
      color = ARCADE_COLORS.purple;
      labelPrefix = 'DRIFT ';
    }

    ctx.fillStyle = '#111827';
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.roundRect(proj.x - w / 2, proj.y - h, w, h, 6 * proj.scale);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, 2.2 * proj.scale);
    ctx.stroke();

    // Accent strip along top edge of obstacle
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.fillRect(proj.x - w * 0.36, proj.y - h + 4 * proj.scale, w * 0.72, Math.max(2, 4 * proj.scale));

    const fullText = `${labelPrefix}${obs.prompt}`;
    const typedHighlight = obs.typedIndex > 0 ? labelPrefix.length + obs.typedIndex : 0;
    this.renderPromptBadge(
      ctx,
      proj.x,
      proj.y - h - 12 * proj.scale,
      fullText,
      typedHighlight,
      color,
      proj.scale
    );

    ctx.restore();
  }

  private renderRivalCar(
    ctx: CanvasRenderingContext2D,
    rival: RacerRivalEntity,
    curvature: number
  ): void {
    const proj = this.projectPoint(rival.distanceMeters, rival.lateralOffset, curvature);
    const w = 64 * proj.scale;
    const h = 34 * proj.scale;

    ctx.save();
    // Car chassis
    ctx.fillStyle = rival.accentColor;
    ctx.shadowColor = rival.accentColor;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(proj.x - w * 0.5, proj.y);
    ctx.lineTo(proj.x - w * 0.36, proj.y - h);
    ctx.lineTo(proj.x + w * 0.36, proj.y - h);
    ctx.lineTo(proj.x + w * 0.5, proj.y);
    ctx.closePath();
    ctx.fill();

    // Canopy
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#111827';
    ctx.fillRect(proj.x - w * 0.22, proj.y - h * 0.85, w * 0.44, h * 0.42);

    // Taillights
    ctx.fillStyle = ARCADE_COLORS.rose;
    ctx.fillRect(proj.x - w * 0.42, proj.y - h * 0.25, w * 0.16, h * 0.16);
    ctx.fillRect(proj.x + w * 0.26, proj.y - h * 0.25, w * 0.16, h * 0.16);

    if (rival.nitroActive) {
      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y + 4 * proj.scale, 8 * proj.scale, 0, Math.PI * 2);
      ctx.fill();
    }

    if (proj.scale > 0.38) {
      ctx.font = `bold ${Math.round(11 * Math.min(1.1, proj.scale))}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = ARCADE_COLORS.white;
      ctx.fillText(`#${rival.rank} ${rival.name}`, proj.x, proj.y - h - 8 * proj.scale);
    }
    ctx.restore();
  }

  private renderPlayerCar(
    ctx: CanvasRenderingContext2D,
    renderState: Extract<GameSpecificRenderState, { gameId: 'typing-racer' }>,
    theme: TrackEnvironmentTheme,
    reducedMotion: boolean
  ): void {
    const player = renderState.player;
    const lateral = player?.lateralOffset ?? 0;
    const steerAngle = player?.steeringAngleRad ?? 0;
    const carX = 500 + lateral * 260;
    const carY = 588;

    ctx.save();
    ctx.translate(carX, carY);
    ctx.rotate(steerAngle);

    // Nitro afterburner flames
    if (renderState.nitroActive) {
      const flicker = reducedMotion ? 1 : 0.85 + Math.sin(this.animTime * 42) * 0.25;
      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.shadowColor = ARCADE_COLORS.cyan;
      ctx.shadowBlur = 10;
      for (const ex of [-18, 18]) {
        ctx.beginPath();
        ctx.moveTo(ex - 9, 28);
        ctx.lineTo(ex, 28 + 38 * flicker);
        ctx.lineTo(ex + 9, 28);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Wheels
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#070a12';
    ctx.fillRect(-46, -24, 12, 22);
    ctx.fillRect(34, -24, 12, 22);
    ctx.fillRect(-48, 8, 13, 24);
    ctx.fillRect(35, 8, 13, 24);

    // Car body
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = theme.accentColor;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = theme.accentColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(-36, 30);
    ctx.lineTo(-28, -32);
    ctx.lineTo(0, -44);
    ctx.lineTo(28, -32);
    ctx.lineTo(36, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Windshield & neon spine
    ctx.fillStyle = theme.accentColor;
    ctx.beginPath();
    ctx.moveTo(-16, -20);
    ctx.lineTo(0, -32);
    ctx.lineTo(16, -20);
    ctx.lineTo(12, 6);
    ctx.lineTo(-12, 6);
    ctx.closePath();
    ctx.fill();

    // Brake / taillights
    ctx.fillStyle = player?.braking ? '#e55368' : ARCADE_COLORS.rose;
    ctx.shadowColor = '#e55368';
    ctx.shadowBlur = player?.braking ? 10 : 4;
    ctx.fillRect(-30, 22, 16, 6);
    ctx.fillRect(14, 22, 16, 6);

    // Misfire sparks
    if ((player?.misfireTimerSec ?? 0) > 0) {
      ctx.strokeStyle = ARCADE_COLORS.amber;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, 18);
      ctx.lineTo(-34, 34);
      ctx.moveTo(22, 18);
      ctx.lineTo(34, 34);
      ctx.stroke();
    }

    // Holo Shield bubble
    if (player?.shieldActive) {
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.fillStyle = 'rgba(78, 196, 139, 0.10)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -4, 54, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderPromptBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    typedCount: number,
    accentColor: string,
    scale: number
  ): void {
    const fontSize = Math.max(11, Math.round(14 * Math.min(1.15, Math.max(0.7, scale))));
    ctx.save();
    ctx.font = `bold ${fontSize}px monospace`;
    const metrics = ctx.measureText(text);
    const padX = 10;
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + 10;

    ctx.fillStyle = 'rgba(7, 10, 18, 0.92)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const startX = x - metrics.width / 2;
    const typed = text.slice(0, typedCount);
    const remaining = text.slice(typedCount);

    if (typed.length > 0) {
      ctx.fillStyle = ARCADE_COLORS.emerald;
      ctx.fillText(typed, startX, y);
    }
    const typedW = ctx.measureText(typed).width;
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(remaining, startX + typedW, y);
    ctx.restore();
  }

  private renderSpeedLines(ctx: CanvasRenderingContext2D, color: string, alpha: number): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const offset = ((i * 53 + this.scrollPhase * 90) % 420);
      const x1 = 500 + side * (160 + (i % 4) * 75);
      const y1 = 260 + offset;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + side * 26, y1 + 52);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderRacingHud(
    ctx: CanvasRenderingContext2D,
    renderState: Extract<GameSpecificRenderState, { gameId: 'typing-racer' }>,
    theme: TrackEnvironmentTheme,
    speedKmh: number,
    nitroPct: number,
    nitroActive: boolean
  ): void {
    const { snapshot, player, track } = renderState;
    const rpm = player?.rpm ?? 2200;
    const gear = player?.gear ?? 1;

    ctx.save();

    // Top-center race status bar (Position, Lap/Stage, Progress)
    ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
    ctx.strokeStyle = theme.accentColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(240, 14, 520, 48, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 14px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = ARCADE_COLORS.amber;
    const posText =
      track?.racerMode === 'TIME_TRIAL'
        ? `TIME ${snapshot.timeRemainingSec ?? 0}s`
        : `POS ${snapshot.positionRank ?? 1}/5`;
    ctx.fillText(posText, 258, 38);

    ctx.fillStyle = ARCADE_COLORS.white;
    const lapText =
      track?.racerMode === 'ENDLESS_DRIVE'
        ? `DIST ${Math.round(snapshot.distanceMeters ?? 0)}m`
        : track?.racerMode === 'CHAMPIONSHIP'
          ? `STAGE ${track.stage}/${track.totalStages} · LAP ${track.lap}/${track.totalLaps}`
          : `LAP ${track?.lap ?? 1}/${track?.totalLaps ?? 2}`;
    ctx.fillText(lapText, 365, 38);

    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accentColor;
    ctx.fillText(`${theme.name.toUpperCase()} · ${snapshot.raceProgressPct ?? 0}%`, 742, 38);

    // Bottom-right Speedometer & RPM
    ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
    ctx.strokeStyle = nitroActive ? ARCADE_COLORS.cyan : theme.accentColor;
    ctx.beginPath();
    ctx.roundRect(790, 565, 192, 118, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`${speedKmh}`, 925, 608);
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = theme.accentColor;
    ctx.fillText('KM/H', 968, 612);
    ctx.fillStyle = ARCADE_COLORS.amber;
    ctx.fillText(`GEAR ${gear}`, 968, 636);

    // RPM Bar
    const rpmPct = Math.min(1, Math.max(0, (rpm - 900) / 8100));
    ctx.fillStyle = '#161f33';
    ctx.fillRect(808, 654, 158, 10);
    ctx.fillStyle = rpmPct > 0.85 ? ARCADE_COLORS.rose : rpmPct > 0.6 ? ARCADE_COLORS.amber : ARCADE_COLORS.emerald;
    ctx.fillRect(808, 654, 158 * rpmPct, 10);

    // Bottom-left Nitro Meter
    ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
    ctx.strokeStyle = nitroActive ? ARCADE_COLORS.cyan : '#2d3a52';
    ctx.beginPath();
    ctx.roundRect(18, 595, 200, 88, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = nitroActive ? ARCADE_COLORS.cyan : ARCADE_COLORS.white;
    ctx.fillText(nitroActive ? 'NITRO SURGE ACTIVE' : `NITRO ${nitroPct}%`, 32, 620);

    ctx.fillStyle = '#161f33';
    ctx.fillRect(32, 636, 172, 14);
    ctx.fillStyle = nitroActive ? ARCADE_COLORS.cyan : ARCADE_COLORS.orange;
    ctx.fillRect(32, 636, 172 * (Math.min(100, Math.max(0, nitroPct)) / 100), 14);

    // Active Drive Prompt (center bottom)
    if (snapshot.currentPrompt) {
      this.renderPromptBadge(
        ctx,
        500,
        664,
        snapshot.currentPrompt,
        snapshot.currentPromptTypedIndex ?? 0,
        theme.accentColor,
        1.15
      );
    }

    ctx.restore();
  }
}
