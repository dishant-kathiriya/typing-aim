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

interface StarPoint {
  x: number;
  y: number;
  size: number;
  speed: number;
  alpha: number;
  tint: string;
}

const STAR_COUNT = 80;

export class SpaceSurvivalRenderer implements IGameRenderer {
  private readonly particles = new ParticleRenderer();
  private readonly stars: StarPoint[] = [];
  private animTime = 0;

  constructor() {
    const tints = ['#eef2f6', '#b8dcf0', '#d8ccf0', '#ebd9a0'];
    for (let i = 0; i < STAR_COUNT; i++) {
      this.stars.push({
        x: (i * 157) % ENGINE_CONSTANTS.ARENA_WIDTH,
        y: (i * 113) % ENGINE_CONSTANTS.ARENA_HEIGHT,
        size: 0.8 + (i % 3) * 0.85,
        speed: 8 + (i % 5) * 9,
        alpha: 0.35 + (i % 4) * 0.16,
        tint: tints[i % tints.length]!,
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

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i]!;
      s.y += s.speed * dt;
      if (s.y > ENGINE_CONSTANTS.ARENA_HEIGHT + 4) {
        s.y = -4;
        s.x = (s.x + 193) % ENGINE_CONSTANTS.ARENA_WIDTH;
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
    if (canvasWidthPx <= 0 || canvasHeightPx <= 0 || renderState.gameId !== 'space-survival') {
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

    // 1. Deep-space backdrop & starfield
    this.renderSpaceBackdrop(ctx);

    // 2. Active projectiles
    this.renderProjectiles(ctx, renderState.projectiles);

    // 3. Threats (asteroids, enemy fighters, plasma bolts, upgrade beacons, power-ups)
    for (let i = 0; i < renderState.threats.length; i++) {
      this.renderThreat(ctx, renderState.threats[i]!);
    }

    // 4. Player Starship, shield ring & auto-turret drone
    this.renderStarship(ctx, renderState.ship, reducedMotion);

    // 5. EffectsManager particles, shockwaves, floating texts, celebration banner
    this.particles.renderParticles(ctx, effects.getParticles());
    this.renderShockwaves(ctx, effects);
    this.particles.renderFloatingTexts(ctx, effects.getFloatingTexts());

    // 6. Space HUD
    this.renderSpaceHud(ctx, renderState);

    const celebration = effects.getCelebration();
    this.particles.renderCelebrationBanner(ctx, celebration.banner, celebration.timer);

    ctx.restore();
  }

  private renderSpaceBackdrop(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createLinearGradient(0, 0, 0, ENGINE_CONSTANTS.ARENA_HEIGHT);
    grad.addColorStop(0, '#05070f');
    grad.addColorStop(0.55, '#0a1020');
    grad.addColorStop(1, '#070a14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ENGINE_CONSTANTS.ARENA_WIDTH, ENGINE_CONSTANTS.ARENA_HEIGHT);

    // Subtle sector nebula wash
    if (typeof ctx.createRadialGradient === 'function') {
      const nebula = ctx.createRadialGradient(
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_X,
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y,
        24,
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_X,
        SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y,
        420
      );
      nebula.addColorStop(0, 'rgba(157, 111, 232, 0.08)');
      nebula.addColorStop(0.6, 'rgba(56, 198, 217, 0.03)');
      nebula.addColorStop(1, 'rgba(5, 7, 15, 0)');
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, ENGINE_CONSTANTS.ARENA_WIDTH, ENGINE_CONSTANTS.ARENA_HEIGHT);
    }

    // Subtle sector grid & nebula glow
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.strokeStyle = ARCADE_COLORS.purple;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(
      SPACE_SURVIVAL_CONSTANTS.SHIP_START_X,
      SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y,
      180,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      SPACE_SURVIVAL_CONSTANTS.SHIP_START_X,
      SPACE_SURVIVAL_CONSTANTS.SHIP_START_Y,
      310,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();

    // Parallax stars
    ctx.save();
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i]!;
      ctx.globalAlpha = s.alpha;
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
    reducedMotion: boolean
  ): void {
    // EMP ring flash
    if (ship.empFlashTimerSec > 0) {
      const progress = 1 - ship.empFlashTimerSec / 0.65;
      ctx.save();
      ctx.strokeStyle = ARCADE_COLORS.purple;
      ctx.lineWidth = 3;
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

    // Deflector Shield Ring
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
      ctx.lineWidth = ship.invulnerable ? 3 : 2;
      ctx.globalAlpha = ship.invulnerable ? 0.85 : 0.45 + (ship.shieldPct / 100) * 0.35;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, SPACE_SURVIVAL_CONSTANTS.SHIELD_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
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

    // Starship Hull
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angleRad);

    // Thruster flame
    const flameLen = reducedMotion
      ? 12
      : 10 + ship.thrusterGlow * 14 + Math.sin(this.animTime * 22) * 3;
    ctx.fillStyle = ship.dodging ? ARCADE_COLORS.cyan : ARCADE_COLORS.orange;
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(-14 - flameLen, 0);
    ctx.lineTo(-14, 6);
    ctx.closePath();
    ctx.fill();

    // Main Delta Wing Body
    ctx.fillStyle = ship.damageFlashTimerSec > 0 ? ARCADE_COLORS.rose : '#111827';
    ctx.strokeStyle = ship.invulnerable ? '#56b8d9' : ARCADE_COLORS.purple;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-14, -15);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-14, 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit canopy
    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.beginPath();
    ctx.ellipse(4, 0, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderThreat(ctx: CanvasRenderingContext2D, threat: SpaceThreatRenderEntity): void {
    ctx.save();
    ctx.translate(threat.x, threat.y);

    if (
      threat.kind === 'ASTEROID_LARGE' ||
      threat.kind === 'ASTEROID_MEDIUM' ||
      threat.kind === 'ASTEROID_MINI'
    ) {
      ctx.save();
      ctx.rotate(threat.angleRad);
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
      ctx.restore();
    } else if (threat.kind === 'ENEMY_FIGHTER') {
      ctx.save();
      ctx.rotate(threat.angleRad);
      ctx.fillStyle = '#3b0d1e';
      ctx.strokeStyle = threat.locked ? ARCADE_COLORS.cyan : ARCADE_COLORS.rose;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-14, -14);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-14, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (threat.kind === 'PLASMA_BOLT') {
      ctx.fillStyle = ARCADE_COLORS.orange;
      ctx.strokeStyle = '#ebd9a0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, threat.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (threat.kind === 'UPGRADE_BEACON') {
      ctx.fillStyle = '#27245e';
      ctx.strokeStyle = ARCADE_COLORS.amber;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, threat.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // POWER_UP
      ctx.fillStyle = '#0b3b2c';
      ctx.strokeStyle = ARCADE_COLORS.emerald;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, threat.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Prompt pill above/below threat (flip above when near bottom Ability HUD)
    const promptOffsetY =
      threat.y > ENGINE_CONSTANTS.ARENA_HEIGHT - 80
        ? -(threat.radius + 16)
        : threat.radius + 16;
    this.renderPromptTag(
      ctx,
      threat.prompt,
      threat.typedIndex,
      0,
      promptOffsetY,
      threat.locked,
      threat.kind === 'UPGRADE_BEACON'
        ? ARCADE_COLORS.amber
        : threat.kind === 'POWER_UP'
          ? ARCADE_COLORS.emerald
          : threat.kind === 'ENEMY_FIGHTER' || threat.kind === 'PLASMA_BOLT'
            ? ARCADE_COLORS.rose
            : '#cbd5e1'
    );

    ctx.restore();
  }

  private renderPromptTag(
    ctx: CanvasRenderingContext2D,
    prompt: string,
    typedIndex: number,
    cx: number,
    cy: number,
    locked: boolean,
    accentColor: string
  ): void {
    ctx.save();
    ctx.font = 'bold 13px monospace';
    const textWidth = ctx.measureText(prompt).width;
    const padX = 8;
    const boxW = textWidth + padX * 2;
    const boxH = 22;

    ctx.fillStyle = locked ? 'rgba(11, 16, 30, 0.95)' : 'rgba(7, 10, 18, 0.88)';
    ctx.strokeStyle = locked ? ARCADE_COLORS.cyan : accentColor;
    ctx.lineWidth = locked ? 1.8 : 1;
    ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
    ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const startX = cx - textWidth / 2;
    const typed = prompt.slice(0, typedIndex);
    const rest = prompt.slice(typedIndex);

    if (typed.length > 0) {
      ctx.fillStyle = ARCADE_COLORS.emerald;
      ctx.fillText(typed, startX, cy);
    }
    const typedWidth = ctx.measureText(typed).width;
    ctx.fillStyle = locked ? ARCADE_COLORS.white : accentColor;
    ctx.fillText(rest, startX + typedWidth, cy);
    ctx.restore();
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

  private renderSpaceHud(
    ctx: CanvasRenderingContext2D,
    state: Extract<GameSpecificRenderState, { gameId: 'space-survival' }>
  ): void {
    const { snapshot, ability, ship } = state;

    ctx.save();
    // Top HUD bar
    ctx.fillStyle = 'rgba(7, 10, 18, 0.86)';
    ctx.fillRect(14, 12, ENGINE_CONSTANTS.ARENA_WIDTH - 28, 46);
    ctx.strokeStyle = 'rgba(157, 111, 232, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(14, 12, ENGINE_CONSTANTS.ARENA_WIDTH - 28, 46);

    ctx.font = 'bold 13px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    ctx.fillStyle = '#b388eb';
    ctx.fillText(`SECTOR WAVE ${state.wave}`, 28, 35);

    ctx.fillStyle = ARCADE_COLORS.white;
    ctx.fillText(`SCORE ${snapshot.score}`, 195, 35);

    ctx.fillStyle = ARCADE_COLORS.cyan;
    ctx.fillText(`WPM ${snapshot.netWpm}`, 340, 35);

    ctx.fillStyle = ARCADE_COLORS.emerald;
    ctx.fillText(`ACC ${snapshot.accuracy}%`, 455, 35);

    ctx.fillStyle = state.shieldPct > 30 ? '#56b8d9' : ARCADE_COLORS.rose;
    ctx.fillText(`SHIELD ${state.shieldPct}%`, 575, 35);

    // Hull Pips
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('HULL', 705, 35);
    for (let i = 0; i < ship.maxHullPips; i++) {
      ctx.fillStyle = i < ship.hullPips ? ARCADE_COLORS.emerald : '#243045';
      ctx.fillRect(752 + i * 16, 28, 12, 14);
    }

    // Active Weapon Upgrade
    ctx.textAlign = 'right';
    ctx.fillStyle = ARCADE_COLORS.amber;
    ctx.fillText(`WEP: ${ship.weaponUpgrade.replace(/_/g, ' ')}`, ENGINE_CONSTANTS.ARENA_WIDTH - 26, 35);

    // Active Power-Ups
    const activePowerUps = snapshot.activePowerUps ?? [];
    if (activePowerUps.length > 0) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 11px monospace';
      const labels = activePowerUps
        .map((p) => `${p.label.toUpperCase()} (${p.remainingSec.toFixed(0)}s)`)
        .join(' | ');
      ctx.fillStyle = ARCADE_COLORS.amber;
      ctx.fillText(`ACTIVE UPGRADES: ${labels}`, 24, 72);
    }

    // Bottom Ability Slot HUD
    this.renderAbilitySlot(ctx, ability);
    ctx.restore();
  }

  private renderAbilitySlot(ctx: CanvasRenderingContext2D, ability: SpaceAbilityRenderState): void {
    const cx = ENGINE_CONSTANTS.ARENA_WIDTH / 2;
    const y = ENGINE_CONSTANTS.ARENA_HEIGHT - 44;

    ctx.save();
    ctx.fillStyle = 'rgba(11, 16, 30, 0.90)';
    ctx.strokeStyle = ability.ready ? ARCADE_COLORS.purple : '#3b485e';
    ctx.lineWidth = 1.6;
    ctx.fillRect(cx - 165, y - 22, 330, 44);
    ctx.strokeRect(cx - 165, y - 22, 330, 44);

    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ability.ready ? '#b388eb' : '#94a3b8';
    const header = ability.ready
      ? `ABILITY: ${ability.label.toUpperCase()}`
      : `ABILITY CHARGING (${ability.cooldownSec.toFixed(1)}s)`;
    ctx.fillText(header, cx, y - 9);

    if (ability.ready) {
      this.renderPromptTag(
        ctx,
        ability.prompt,
        ability.typedIndex,
        cx,
        y + 10,
        ability.typedIndex > 0,
        '#b388eb'
      );
    }
    ctx.restore();
  }
}
