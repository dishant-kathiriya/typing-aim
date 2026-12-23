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
import { TargetPlateRenderer } from './TargetPlateRenderer';
import { applyWorldTransformAndClip, computeViewportTransform } from './ViewportMath';

const HORIZON_Y = 235;
const ROAD_BOTTOM_Y = 700;
const ROAD_BOTTOM_HALF_WIDTH = 365;
const ROAD_TOP_HALF_WIDTH = 44;
const VISIBLE_RANGE_METERS = 210;

export class TypingRacerRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly plateRenderer = new TargetPlateRenderer();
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

    const viewport = computeViewportTransform(canvasWidthPx, canvasHeightPx);
    const { snapshot, speedKmh, nitroActive, rivals, obstacles, player, track } =
      renderState;

    const envId = track?.environmentId ?? 'neon-city';
    const theme = ENVIRONMENT_THEMES[envId] ?? ENVIRONMENT_THEMES['neon-city'];
    const curvature = track?.curvature ?? 0;
    const distanceMeters = player?.distanceMeters ?? snapshot.distanceMeters ?? 0;
    const shake = effects.getShakeOffset();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Full-viewport atmospheric backdrop before world transform
    const fullSkyGrad = ctx.createLinearGradient(0, 0, 0, canvasHeightPx);
    fullSkyGrad.addColorStop(0, theme.skyTop);
    fullSkyGrad.addColorStop(0.45, theme.skyBottom);
    fullSkyGrad.addColorStop(1, '#070a12');
    ctx.fillStyle = fullSkyGrad;
    ctx.fillRect(0, 0, canvasWidthPx, canvasHeightPx);

    applyWorldTransformAndClip(ctx, viewport);

    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    // 1. Sky, Atmospheric Horizon Haze & Environment Landmarks
    this.renderSkyAndScenery(ctx, theme, curvature, reducedMotion);

    // 2. GT Circuit Road (textured asphalt, curbs, Armco guardrails, roadside poles)
    this.renderRoad(ctx, theme, curvature, distanceMeters, Boolean(player?.drifting));

    // 3. Speed lines when moving fast or Nitro active
    if (!reducedMotion && (nitroActive || speedKmh > 215)) {
      this.renderSpeedLines(ctx, nitroActive ? ARCADE_COLORS.cyan : theme.accentColor, nitroActive ? 0.34 : 0.16);
    }

    // 4. Projected Obstacles & Nitro Gates (sorted far -> near)
    const sortedObstacles = [...obstacles].sort(
      (a, b) => b.distanceAheadMeters - a.distanceAheadMeters
    );
    for (let i = 0; i < sortedObstacles.length; i++) {
      const obs = sortedObstacles[i]!;
      this.renderObstacleGeometry(ctx, obs, curvature);
    }

    // 5. Projected AI Rival GT Cars (sorted far -> near)
    const sortedRivals = [...rivals].sort((a, b) => b.distanceMeters - a.distanceMeters);
    for (let i = 0; i < sortedRivals.length; i++) {
      const rival = sortedRivals[i]!;
      if (rival.distanceMeters >= -6 && rival.distanceMeters <= VISIBLE_RANGE_METERS) {
        this.renderRivalCar(ctx, rival, curvature);
      }
    }

    // 6. Player GT Racing Car
    this.renderPlayerCar(ctx, renderState, theme, reducedMotion);

    // 7. Capped Road Threat Badges (nearest 2 upcoming threats <= 165m, >= 32px vertical separation)
    this.renderUpcomingObstacleBadges(
      ctx,
      obstacles,
      curvature,
      snapshot.lockedTargetId,
      viewport.scale
    );

    // 8. Particles & Floating Texts from EffectsManager
    this.particles.renderParticles(ctx, effects.getParticles());
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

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
    const w = ENGINE_CONSTANTS.ARENA_WIDTH;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(0.75, theme.skyBottom);
    skyGrad.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, HORIZON_Y);

    // Ground plane below horizon with depth gradient
    const groundGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, ROAD_BOTTOM_Y);
    groundGrad.addColorStop(0, theme.groundColor);
    groundGrad.addColorStop(1, '#070a12');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, HORIZON_Y, w, ROAD_BOTTOM_Y - HORIZON_Y);

    const parallaxX = -curvature * 65;

    if (theme.id === 'neon-city') {
      // Architectural skyline silhouettes + subtle window bands
      ctx.fillStyle = theme.landmarkColor;
      const heights = [75, 110, 58, 130, 88, 65, 120, 95, 70, 115, 82];
      for (let i = 0; i < heights.length; i++) {
        const bw = 98;
        const bx = i * 95 + parallaxX * 0.4 - 30;
        const bh = heights[i]!;
        ctx.fillRect(bx, HORIZON_Y - bh, bw - 8, bh);
        if (!reducedMotion) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 198, 217, 0.14)' : 'rgba(148, 163, 184, 0.12)';
          ctx.fillRect(bx + 10, HORIZON_Y - bh + 12, bw - 28, 3);
          ctx.fillRect(bx + 10, HORIZON_Y - bh + 22, bw - 36, 2);
          ctx.fillStyle = theme.landmarkColor;
        }
      }
    } else if (theme.id === 'desert-highway') {
      // Atmospheric desert sun + canyon mesas
      ctx.save();
      ctx.fillStyle = 'rgba(232, 139, 79, 0.22)';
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
      ctx.lineTo(w, HORIZON_Y);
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

    // Atmospheric horizon haze (replaces glowing neon line, zero shadowBlur)
    const hazeGrad = ctx.createLinearGradient(0, HORIZON_Y - 22, 0, HORIZON_Y + 26);
    hazeGrad.addColorStop(0, 'rgba(148, 163, 184, 0)');
    hazeGrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.16)');
    hazeGrad.addColorStop(1, 'rgba(7, 10, 18, 0)');
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, HORIZON_Y - 22, w, 48);
  }

  private renderRoad(
    ctx: CanvasRenderingContext2D,
    theme: TrackEnvironmentTheme,
    curvature: number,
    distanceMeters: number,
    drifting: boolean
  ): void {
    const strips = 26;
    const stripeCycle = 18;

    for (let i = 0; i < strips; i++) {
      const t0 = i / strips;
      const t1 = (i + 1) / strips;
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

      // Metallic Armco guardrails outside shoulders
      const railW0 = hw0 * 1.18;
      const railW1 = hw1 * 1.18;
      ctx.strokeStyle = isAlt ? '#64748b' : '#475569';
      ctx.lineWidth = Math.max(1.2, p1 * 3.2);
      ctx.beginPath();
      ctx.moveTo(cx0 - railW0, y0);
      ctx.lineTo(cx1 - railW1, y1);
      ctx.moveTo(cx0 + railW0, y0);
      ctx.lineTo(cx1 + railW1, y1);
      ctx.stroke();

      // FIA curbs / rumble strips
      const sw0 = hw0 * 1.09;
      const sw1 = hw1 * 1.09;
      ctx.fillStyle = isAlt ? theme.roadShoulderA : theme.roadShoulderB;
      ctx.beginPath();
      ctx.moveTo(cx0 - sw0, y0);
      ctx.lineTo(cx0 + sw0, y0);
      ctx.lineTo(cx1 + sw1, y1);
      ctx.lineTo(cx1 - sw1, y1);
      ctx.closePath();
      ctx.fill();

      // Textured asphalt surface
      ctx.fillStyle = isAlt ? theme.roadColor : '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx0 - hw0, y0);
      ctx.lineTo(cx0 + hw0, y0);
      ctx.lineTo(cx1 + hw1, y1);
      ctx.lineTo(cx1 - hw1, y1);
      ctx.closePath();
      ctx.fill();

      // Drift tire marks on high curvature or active drift
      if (drifting || Math.abs(curvature) > 0.35) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = Math.max(1, p1 * 4);
        ctx.beginPath();
        ctx.moveTo(cx0 - hw0 * 0.18, y0);
        ctx.lineTo(cx1 - hw1 * 0.18, y1);
        ctx.moveTo(cx0 + hw0 * 0.18, y0);
        ctx.lineTo(cx1 + hw1 * 0.18, y1);
        ctx.stroke();
      }

      // Roadside infrastructure (light poles / mileage markers on alternating strips)
      if (isAlt && i % 4 === 0) {
        const poleH0 = 14 + p0 * 52;
        const sideOffset0 = hw0 * 1.24;
        ctx.fillStyle = '#334155';
        ctx.fillRect(cx0 - sideOffset0, y0 - poleH0, Math.max(1.5, p0 * 4), poleH0);
        ctx.fillRect(cx0 + sideOffset0, y0 - poleH0, Math.max(1.5, p0 * 4), poleH0);
        if (theme.id === 'neon-city') {
          ctx.fillStyle = theme.accentColor;
          ctx.fillRect(cx0 - sideOffset0, y0 - poleH0, Math.max(3, p0 * 10), Math.max(1.5, p0 * 3));
          ctx.fillRect(cx0 + sideOffset0 - Math.max(3, p0 * 10), y0 - poleH0, Math.max(3, p0 * 10), Math.max(1.5, p0 * 3));
        }
      }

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

  private getObstacleVisuals(obs: RacerObstacleEntity): { color: string; actionChip: string } {
    switch (obs.kind) {
      case 'NITRO_GATE':
        return { color: ARCADE_COLORS.cyan, actionChip: 'NITRO' };
      case 'POWER_UP':
        return { color: ARCADE_COLORS.emerald, actionChip: 'PWR' };
      case 'STEER_LEFT':
        return { color: ARCADE_COLORS.amber, actionChip: 'STEER <<' };
      case 'STEER_RIGHT':
        return { color: ARCADE_COLORS.amber, actionChip: 'STEER >>' };
      case 'BRAKE_ZONE':
        return { color: ARCADE_COLORS.orange, actionChip: 'BRAKE' };
      case 'DRIFT_ZONE':
        return { color: ARCADE_COLORS.purple, actionChip: 'DRIFT' };
      case 'HAZARD':
      default:
        return {
          color: ARCADE_COLORS.rose,
          actionChip:
            obs.hazardType === 'OIL_SLICK'
              ? 'OIL SLICK'
              : obs.hazardType === 'DRONE'
                ? 'DRONE'
                : 'BARRIER',
        };
    }
  }

  private renderObstacleGeometry(
    ctx: CanvasRenderingContext2D,
    obs: RacerObstacleEntity,
    curvature: number
  ): void {
    const laneOffset = obs.lane === 0 ? -0.62 : obs.lane === 2 ? 0.62 : 0;
    const proj = this.projectPoint(obs.distanceAheadMeters, laneOffset, curvature);
    const w = 68 * proj.scale;
    const h = 36 * proj.scale;
    const { color } = this.getObstacleVisuals(obs);

    ctx.save();
    if (obs.kind === 'NITRO_GATE') {
      // Carbon-and-cyan overhead gantry arch
      const archHalf = proj.halfWidth * 0.92;
      const archCenter = this.projectPoint(obs.distanceAheadMeters, 0, curvature).x;
      const archTopY = proj.y - 76 * proj.scale;

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(3, 8 * proj.scale);
      ctx.beginPath();
      ctx.moveTo(archCenter - archHalf, proj.y);
      ctx.lineTo(archCenter - archHalf, archTopY);
      ctx.lineTo(archCenter + archHalf, archTopY);
      ctx.lineTo(archCenter + archHalf, proj.y);
      ctx.stroke();

      ctx.strokeStyle = ARCADE_COLORS.cyan;
      ctx.lineWidth = Math.max(1.5, 3 * proj.scale);
      ctx.beginPath();
      ctx.moveTo(archCenter - archHalf + 3 * proj.scale, archTopY + 4 * proj.scale);
      ctx.lineTo(archCenter + archHalf - 3 * proj.scale, archTopY + 4 * proj.scale);
      ctx.stroke();

      // Chevron light panels on gantry
      ctx.fillStyle = ARCADE_COLORS.cyan;
      const panelW = Math.max(6, 16 * proj.scale);
      const panelH = Math.max(3, 7 * proj.scale);
      ctx.fillRect(archCenter - panelW * 1.8, archTopY - panelH / 2, panelW, panelH);
      ctx.fillRect(archCenter + panelW * 0.8, archTopY - panelH / 2, panelW, panelH);
      ctx.restore();
      return;
    }

    if (obs.kind === 'HAZARD' && obs.hazardType === 'OIL_SLICK') {
      // Iridescent oval oil slick on asphalt
      ctx.save();
      ctx.translate(proj.x, proj.y - 3 * proj.scale);
      if (typeof ctx.scale === 'function') {
        ctx.scale(1, 0.36);
      }
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = Math.max(1.5, 2 * proj.scale);
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.arc(-w * 0.12, -w * 0.08, w * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      return;
    }

    if (obs.kind === 'HAZARD' && obs.hazardType === 'DRONE') {
      // Hovering twin-rotor hazard drone + ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fillRect(proj.x - w * 0.35, proj.y - 4 * proj.scale, w * 0.7, 5 * proj.scale);

      const droneY = proj.y - h * 0.95;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = ARCADE_COLORS.rose;
      ctx.lineWidth = Math.max(1.5, 2 * proj.scale);
      ctx.beginPath();
      ctx.moveTo(proj.x - w * 0.42, droneY);
      ctx.lineTo(proj.x - w * 0.2, droneY - h * 0.32);
      ctx.lineTo(proj.x + w * 0.2, droneY - h * 0.32);
      ctx.lineTo(proj.x + w * 0.42, droneY);
      ctx.lineTo(proj.x, droneY + h * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rotors & beacon
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(proj.x - w * 0.48, droneY - h * 0.4, w * 0.24, Math.max(2, 3 * proj.scale));
      ctx.fillRect(proj.x + w * 0.24, droneY - h * 0.4, w * 0.24, Math.max(2, 3 * proj.scale));
      ctx.fillStyle = ARCADE_COLORS.rose;
      ctx.beginPath();
      ctx.arc(proj.x, droneY, Math.max(2.5, 4.5 * proj.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (obs.kind === 'HAZARD') {
      // Concrete/steel Jersey BARRIER with diagonal hazard stripes
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = ARCADE_COLORS.rose;
      ctx.lineWidth = Math.max(1.5, 2.2 * proj.scale);
      ctx.beginPath();
      ctx.moveTo(proj.x - w * 0.52, proj.y);
      ctx.lineTo(proj.x - w * 0.42, proj.y - h);
      ctx.lineTo(proj.x + w * 0.42, proj.y - h);
      ctx.lineTo(proj.x + w * 0.52, proj.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hazard chevron bars
      ctx.fillStyle = ARCADE_COLORS.rose;
      ctx.fillRect(proj.x - w * 0.34, proj.y - h * 0.72, w * 0.22, h * 0.28);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(proj.x - w * 0.08, proj.y - h * 0.72, w * 0.16, h * 0.28);
      ctx.fillStyle = ARCADE_COLORS.rose;
      ctx.fillRect(proj.x + w * 0.12, proj.y - h * 0.72, w * 0.22, h * 0.28);
      ctx.restore();
      return;
    }

    // Trackside / lane tactical markers (POWER_UP, STEER_LEFT/RIGHT, BRAKE_ZONE, DRIFT_ZONE)
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, 2.2 * proj.scale);
    ctx.fillRect(proj.x - w * 0.45, proj.y - h * 0.85, w * 0.9, h * 0.85);
    ctx.beginPath();
    ctx.moveTo(proj.x - w * 0.45, proj.y - h * 0.85);
    ctx.lineTo(proj.x + w * 0.45, proj.y - h * 0.85);
    ctx.lineTo(proj.x + w * 0.45, proj.y);
    ctx.lineTo(proj.x - w * 0.45, proj.y);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.fillRect(proj.x - w * 0.34, proj.y - h * 0.72, w * 0.68, Math.max(2, 4 * proj.scale));
    ctx.restore();
  }

  private renderUpcomingObstacleBadges(
    ctx: CanvasRenderingContext2D,
    obstacles: readonly RacerObstacleEntity[],
    curvature: number,
    lockedTargetId: number | null,
    viewportScale: number
  ): void {
    // Cap road badges to the nearest 2 upcoming threats (<= 165m)
    const candidates = obstacles
      .filter((o) => o.distanceAheadMeters >= 0 && o.distanceAheadMeters <= 165)
      .sort((a, b) => a.distanceAheadMeters - b.distanceAheadMeters)
      .slice(0, 2);

    if (candidates.length === 0) {
      return;
    }

    const laidOut = candidates.map((obs) => {
      const laneOffset = obs.kind === 'NITRO_GATE' ? 0 : obs.lane === 0 ? -0.62 : obs.lane === 2 ? 0.62 : 0;
      const proj = this.projectPoint(obs.distanceAheadMeters, laneOffset, curvature);
      const baseY =
        obs.kind === 'NITRO_GATE'
          ? proj.y - 88 * proj.scale
          : proj.y - 44 * proj.scale - 14;
      const { color, actionChip } = this.getObstacleVisuals(obs);
      return {
        obs,
        x: Math.max(90, Math.min(910, proj.x)),
        y: Math.max(76, Math.min(520, baseY)),
        scale: proj.scale,
        color,
        actionChip,
      };
    });

    // Enforce >= 32px vertical separation between the 2 nearest badges
    if (laidOut.length === 2) {
      const near = laidOut[0]!;
      const far = laidOut[1]!;
      if (Math.abs(near.y - far.y) < 32) {
        far.y = near.y >= 108 ? near.y - 36 : near.y + 36;
      }
    }

    // Draw far -> near so nearest badge renders on top
    for (let i = laidOut.length - 1; i >= 0; i--) {
      const item = laidOut[i]!;
      const isLocked = item.obs.id === lockedTargetId;
      const fontSize = Math.max(12, Math.round(14 * Math.min(1.1, Math.max(0.76, item.scale))));
      this.plateRenderer.renderPlate(ctx, {
        x: item.x,
        y: item.y,
        word: item.obs.prompt,
        typedIndex: item.obs.typedIndex,
        accentColor: item.color,
        isLocked,
        isMistake: false,
        badgeText: item.actionChip,
        badgeColor: item.color,
        baseFontSize: isLocked ? Math.max(15, fontSize) : fontSize,
        viewportScale,
      });
    }
  }

  private renderRivalCar(
    ctx: CanvasRenderingContext2D,
    rival: RacerRivalEntity,
    curvature: number
  ): void {
    const proj = this.projectPoint(rival.distanceMeters, rival.lateralOffset, curvature);
    const w = 66 * proj.scale;
    const h = 34 * proj.scale;

    ctx.save();
    // Dynamic cast shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fillRect(proj.x - w * 0.54, proj.y - 2 * proj.scale, w * 1.08, 6 * proj.scale);

    // Rear tires
    ctx.fillStyle = '#090d16';
    ctx.fillRect(proj.x - w * 0.5, proj.y - h * 0.42, w * 0.14, h * 0.42);
    ctx.fillRect(proj.x + w * 0.36, proj.y - h * 0.42, w * 0.14, h * 0.42);

    // Sculpted GT chassis
    ctx.fillStyle = rival.accentColor;
    ctx.beginPath();
    ctx.moveTo(proj.x - w * 0.48, proj.y - h * 0.1);
    ctx.lineTo(proj.x - w * 0.36, proj.y - h * 0.72);
    ctx.lineTo(proj.x - w * 0.22, proj.y - h);
    ctx.lineTo(proj.x + w * 0.22, proj.y - h);
    ctx.lineTo(proj.x + w * 0.36, proj.y - h * 0.72);
    ctx.lineTo(proj.x + w * 0.48, proj.y - h * 0.1);
    ctx.closePath();
    ctx.fill();

    // Rear GT wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(proj.x - w * 0.46, proj.y - h * 0.78, w * 0.92, h * 0.12);

    // Canopy glass
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(proj.x - w * 0.22, proj.y - h * 0.9, w * 0.44, h * 0.32);

    // Full-width brake-light bar
    ctx.fillStyle = ARCADE_COLORS.rose;
    ctx.fillRect(proj.x - w * 0.38, proj.y - h * 0.28, w * 0.76, Math.max(2, h * 0.12));

    if (rival.nitroActive) {
      ctx.fillStyle = ARCADE_COLORS.cyan;
      ctx.beginPath();
      ctx.arc(proj.x - w * 0.16, proj.y + 2 * proj.scale, 5 * proj.scale, 0, Math.PI * 2);
      ctx.arc(proj.x + w * 0.16, proj.y + 2 * proj.scale, 5 * proj.scale, 0, Math.PI * 2);
      ctx.fill();
    }

    if (proj.scale > 0.38) {
      ctx.font = `700 ${Math.round(11 * Math.min(1.1, proj.scale))}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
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

    // Dynamic car cast shadow beneath chassis
    ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
    ctx.fillRect(-48, 12, 96, 28);

    ctx.rotate(steerAngle);

    // Subtle dual exhaust cones
    if (renderState.nitroActive) {
      const flicker = reducedMotion ? 1 : 0.85 + Math.sin(this.animTime * 42) * 0.22;
      ctx.fillStyle = ARCADE_COLORS.cyan;
      for (const ex of [-16, 16]) {
        ctx.beginPath();
        ctx.moveTo(ex - 7, 30);
        ctx.lineTo(ex, 30 + 32 * flicker);
        ctx.lineTo(ex + 7, 30);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Steering front wheels
    const wheelTurn = steerAngle * 1.35;
    for (const wx of [-40, 40]) {
      ctx.save();
      ctx.translate(wx, -16);
      ctx.rotate(wheelTurn);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(-6, -11, 12, 22);
      ctx.restore();
    }

    // Rear wide tires
    ctx.fillStyle = '#090d16';
    ctx.fillRect(-48, 10, 14, 24);
    ctx.fillRect(34, 10, 14, 24);

    // Sculpted GT Car body
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = theme.accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-36, 30);
    ctx.lineTo(-34, -8);
    ctx.lineTo(-26, -34);
    ctx.lineTo(0, -46);
    ctx.lineTo(26, -34);
    ctx.lineTo(34, -8);
    ctx.lineTo(36, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Windshield & roof aero spine
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-17, -20);
    ctx.lineTo(0, -33);
    ctx.lineTo(17, -20);
    ctx.lineTo(13, 6);
    ctx.lineTo(-13, 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.accentColor;
    ctx.fillRect(-2, -30, 4, 34);

    // Rear GT wing
    ctx.fillStyle = '#0b1220';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-38, 22, 76, 7);

    // Full-width LED brake-light bar
    ctx.fillStyle = player?.braking ? '#fb7185' : '#e11d48';
    ctx.fillRect(-28, 24, 56, player?.braking ? 5 : 3.5);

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

    // Holo Shield rim
    if (player?.shieldActive) {
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -6, 52, 0, Math.PI * 2);
      ctx.stroke();
    }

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
}
