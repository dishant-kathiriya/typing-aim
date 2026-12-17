import type { ContentCategory } from '../../../shared/types';
import type { PowerUpId } from '../../combat/types';
import type { ContentEngine } from '../../content/ContentEngine';
import type {
  SpaceAsteroidVertex,
  SpaceThreatKind,
  SpaceThreatRenderEntity,
} from '../../core/IGameController';
import type { DifficultyLevel, DifficultyParameters, RandomGenerator } from '../../types';
import {
  SPACE_SURVIVAL_CONSTANTS,
  SPACE_SURVIVAL_POWERUPS,
  type SpaceThreatInternalEntity,
} from './types';

function createAsteroidVertices(rng: RandomGenerator, count = 9): SpaceAsteroidVertex[] {
  const verts: SpaceAsteroidVertex[] = [];
  for (let i = 0; i < count; i++) {
    verts.push({
      angle: (i / count) * Math.PI * 2,
      scale: 0.74 + rng.next() * 0.36,
    });
  }
  return verts;
}

export class SpaceWaveDirector {
  private readonly contentEngine: ContentEngine;
  private readonly threats: SpaceThreatInternalEntity[] = [];
  private nextId = 1;
  private wave = 1;
  private threatsRemainingToSpawn = 0;
  private spawnTimerSec = 0;
  private waveClearPauseSec = 0;
  private spawnedBeaconThisWave = false;
  private spawnedPowerUpThisWave = false;

  constructor(contentEngine: ContentEngine) {
    this.contentEngine = contentEngine;
  }

  public reset(): void {
    this.threats.length = 0;
    this.nextId = 1;
    this.wave = 1;
    this.threatsRemainingToSpawn = 0;
    this.spawnTimerSec = 0;
    this.waveClearPauseSec = 0;
    this.spawnedBeaconThisWave = false;
    this.spawnedPowerUpThisWave = false;
  }

  public getWave(): number {
    return this.wave;
  }

  public getThreats(): readonly SpaceThreatInternalEntity[] {
    return this.threats;
  }

  public getMutableThreats(): SpaceThreatInternalEntity[] {
    return this.threats;
  }

  public findThreatById(id: number): SpaceThreatInternalEntity | null {
    for (let i = 0; i < this.threats.length; i++) {
      if (this.threats[i]!.id === id) {
        return this.threats[i]!;
      }
    }
    return null;
  }

  public removeThreatById(id: number): SpaceThreatInternalEntity | null {
    const idx = this.threats.findIndex((t) => t.id === id);
    if (idx < 0) {
      return null;
    }
    const [removed] = this.threats.splice(idx, 1);
    return removed ?? null;
  }

  public startWave(
    waveNumber: number,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    diffParams: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator,
    shipX: number,
    shipY: number,
    abilityFirstChar: string | null
  ): void {
    this.wave = Math.max(1, Math.floor(waveNumber));
    const totalForWave = Math.min(20, 5 + this.wave * 2);
    this.threatsRemainingToSpawn = totalForWave;
    this.spawnTimerSec = 0.6;
    this.waveClearPauseSec = 0;
    this.spawnedBeaconThisWave = false;
    this.spawnedPowerUpThisWave = false;

    const initialCount = Math.min(3, this.threatsRemainingToSpawn);
    for (let i = 0; i < initialCount; i++) {
      this.spawnNextThreat(
        category,
        difficulty,
        diffParams,
        nowMs,
        rng,
        shipX,
        shipY,
        abilityFirstChar
      );
      this.threatsRemainingToSpawn--;
    }
  }

  public update(
    dt: number,
    shipX: number,
    shipY: number,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    diffParams: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator,
    timeFreezeActive: boolean,
    magnetActive: boolean,
    abilityFirstChar: string | null
  ): {
    waveCleared: boolean;
    collidedThreats: SpaceThreatInternalEntity[];
    magnetCollected: SpaceThreatInternalEntity[];
  } {
    const collidedThreats: SpaceThreatInternalEntity[] = [];
    const magnetCollected: SpaceThreatInternalEntity[] = [];

    if (!Number.isFinite(dt) || dt <= 0) {
      return { waveCleared: false, collidedThreats, magnetCollected };
    }

    const speedScale = timeFreezeActive ? 0.5 : 1;

    // Update existing threats
    for (let i = this.threats.length - 1; i >= 0; i--) {
      const t = this.threats[i]!;

      // Aim toward ship
      const dx = shipX - t.x;
      const dy = shipY - t.y;
      const dist = Math.hypot(dx, dy);
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 1;

      if (t.kind === 'ENEMY_FIGHTER') {
        t.weavePhase = (t.weavePhase + dt * 2.8) % (Math.PI * 2);
        const perpX = -ny;
        const perpY = nx;
        const weave = Math.sin(t.weavePhase) * 34;
        t.vx = nx * t.speed * speedScale + perpX * weave * speedScale;
        t.vy = ny * t.speed * speedScale + perpY * weave * speedScale;
        t.angleRad = Math.atan2(t.vy, t.vx);

        // Enemy fighter periodically fires a plasma bolt toward the ship
        t.fireCooldownSec -= dt * speedScale;
        if (
          t.fireCooldownSec <= 0 &&
          dist > 140 &&
          dist < 460 &&
          this.threats.length < SPACE_SURVIVAL_CONSTANTS.MAX_ACTIVE_THREATS + 2
        ) {
          t.fireCooldownSec = Math.max(2.4, 4.4 - this.wave * 0.18);
          this.spawnPlasmaBolt(t.x, t.y, shipX, shipY, category, difficulty, nowMs, rng, abilityFirstChar);
        }
      } else if (t.kind === 'PLASMA_BOLT') {
        t.x += t.vx * dt * speedScale;
        t.y += t.vy * dt * speedScale;
      } else {
        const pullMult =
          magnetActive && (t.kind === 'UPGRADE_BEACON' || t.kind === 'POWER_UP') ? 1.8 : 1;
        t.vx = nx * t.speed * speedScale * pullMult;
        t.vy = ny * t.speed * speedScale * pullMult;
        t.angleRad += t.spinRateRad * dt;
      }

      if (t.kind !== 'PLASMA_BOLT') {
        t.x += t.vx * dt;
        t.y += t.vy * dt;
      }

      // Magnet Pulse auto-collects nearby pickups
      if (
        magnetActive &&
        (t.kind === 'POWER_UP' || t.kind === 'UPGRADE_BEACON') &&
        dist <= 135
      ) {
        this.threats.splice(i, 1);
        magnetCollected.push(t);
        continue;
      }

      // Check collision with ship
      const hitDist = SPACE_SURVIVAL_CONSTANTS.SHIP_RADIUS + t.radius * 0.72;
      if (dist <= hitDist) {
        this.threats.splice(i, 1);
        collidedThreats.push(t);
      }
    }

    // Spawning
    if (this.threatsRemainingToSpawn > 0) {
      this.spawnTimerSec -= dt;
      if (
        this.spawnTimerSec <= 0 &&
        this.threats.length < SPACE_SURVIVAL_CONSTANTS.MAX_ACTIVE_THREATS
      ) {
        this.spawnNextThreat(
          category,
          difficulty,
          diffParams,
          nowMs,
          rng,
          shipX,
          shipY,
          abilityFirstChar
        );
        this.threatsRemainingToSpawn--;
        const baseInterval = Math.max(0.75, diffParams.spawnIntervalSec * 0.92 - this.wave * 0.05);
        this.spawnTimerSec = baseInterval;
      }
    }

    // Check wave completion
    let waveCleared = false;
    if (this.threatsRemainingToSpawn === 0 && this.threats.length === 0) {
      this.waveClearPauseSec += dt;
      if (this.waveClearPauseSec >= SPACE_SURVIVAL_CONSTANTS.WAVE_CLEAR_PAUSE_SEC) {
        waveCleared = true;
      }
    }

    return { waveCleared, collidedThreats, magnetCollected };
  }

  public splitLargeAsteroid(
    parent: SpaceThreatInternalEntity,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    nowMs: number,
    rng: RandomGenerator,
    shipX: number,
    shipY: number,
    abilityFirstChar: string | null
  ): SpaceThreatInternalEntity[] {
    if (parent.kind !== 'ASTEROID_LARGE') {
      return [];
    }
    const shouldSplit =
      difficulty === 'HARD' ||
      difficulty === 'EXPERT' ||
      (difficulty === 'ADAPTIVE' && this.wave >= 3);
    if (!shouldSplit) {
      return [];
    }

    const children: SpaceThreatInternalEntity[] = [];
    const baseAngle = Math.atan2(shipY - parent.y, shipX - parent.x);
    const offsets = [-28, 28];

    for (let i = 0; i < 2; i++) {
      const perpAngle = baseAngle + (i === 0 ? -Math.PI / 2 : Math.PI / 2);
      const cx = Math.max(
        40,
        Math.min(
          SPACE_SURVIVAL_CONSTANTS.ARENA_WIDTH - 40,
          parent.x + Math.cos(perpAngle) * Math.abs(offsets[i]!)
        )
      );
      const cy = Math.max(
        40,
        Math.min(
          SPACE_SURVIVAL_CONSTANTS.ARENA_HEIGHT - 40,
          parent.y + Math.sin(perpAngle) * Math.abs(offsets[i]!)
        )
      );

      const prompt = this.pickUniquePrompt(
        category,
        difficulty,
        3,
        6,
        false,
        rng,
        abilityFirstChar
      );
      const speed = Math.min(115, parent.speed * 1.45 + 12);
      const dx = shipX - cx;
      const dy = shipY - cy;
      const dist = Math.max(1, Math.hypot(dx, dy));

      const child: SpaceThreatInternalEntity = {
        id: this.nextId++,
        kind: 'ASTEROID_MINI',
        prompt,
        typedIndex: 0,
        x: cx,
        y: cy,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        speed,
        radius: 17,
        angleRad: rng.next() * Math.PI * 2,
        spinRateRad: (rng.next() - 0.5) * 3.4,
        hp: 1,
        maxHp: 1,
        locked: false,
        hadMistake: false,
        spawnedAtMs: nowMs,
        lockableAtMs: nowMs,
        fireCooldownSec: 99,
        weavePhase: 0,
        vertices: createAsteroidVertices(rng, 7),
      };
      this.threats.push(child);
      children.push(child);
    }

    return children;
  }

  public applyEmpNova(shipX: number, shipY: number): SpaceThreatInternalEntity[] {
    const cleared: SpaceThreatInternalEntity[] = [];
    const radius = SPACE_SURVIVAL_CONSTANTS.EMP_NOVA_RADIUS;
    for (let i = this.threats.length - 1; i >= 0; i--) {
      const t = this.threats[i]!;
      if (t.kind === 'UPGRADE_BEACON' || t.kind === 'POWER_UP') {
        continue;
      }
      const dist = Math.hypot(t.x - shipX, t.y - shipY);
      if (t.kind === 'PLASMA_BOLT' || dist <= radius) {
        this.threats.splice(i, 1);
        cleared.push(t);
      }
    }
    return cleared;
  }

  public spawnNextThreat(
    category: ContentCategory,
    difficulty: DifficultyLevel,
    diffParams: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator,
    shipX: number,
    shipY: number,
    abilityFirstChar: string | null,
    forcedKind?: SpaceThreatKind
  ): SpaceThreatInternalEntity {
    const kind = forcedKind ?? this.chooseThreatKind(rng);
    const { x, y } = this.pickPerimeterPoint(rng);
    const dx = shipX - x;
    const dy = shipY - y;
    const dist = Math.max(1, Math.hypot(dx, dy));

    const isBeacon = kind === 'UPGRADE_BEACON';
    const isPowerUp = kind === 'POWER_UP';

    let prompt: string;
    if (isBeacon) {
      prompt = this.pickFullPrompt(category, difficulty, rng, abilityFirstChar);
    } else if (kind === 'ASTEROID_LARGE') {
      prompt = this.pickUniquePrompt(
        category,
        difficulty,
        Math.max(5, diffParams.minWordLength),
        Math.min(12, diffParams.maxWordLength + 2),
        false,
        rng,
        abilityFirstChar
      );
    } else {
      prompt = this.pickUniquePrompt(
        category,
        difficulty,
        Math.max(3, diffParams.minWordLength),
        Math.min(8, diffParams.maxWordLength),
        false,
        rng,
        abilityFirstChar
      );
    }

    const baseSpeed = Math.max(34, diffParams.targetSpeed * 0.62 + this.wave * 3.5);
    const speed =
      kind === 'ASTEROID_LARGE'
        ? baseSpeed * 0.72
        : kind === 'ENEMY_FIGHTER'
          ? baseSpeed * 1.25
          : kind === 'UPGRADE_BEACON' || kind === 'POWER_UP'
            ? baseSpeed * 0.8
            : baseSpeed;

    const radius =
      kind === 'ASTEROID_LARGE'
        ? 30
        : kind === 'ASTEROID_MEDIUM'
          ? 22
          : kind === 'ASTEROID_MINI'
            ? 17
            : kind === 'ENEMY_FIGHTER'
              ? 20
              : 18;

    const powerUpId: PowerUpId | undefined = isPowerUp
      ? SPACE_SURVIVAL_POWERUPS[Math.floor(rng.next() * SPACE_SURVIVAL_POWERUPS.length)] ??
        'SHIELD_REPAIR'
      : undefined;

    const entity: SpaceThreatInternalEntity = {
      id: this.nextId++,
      kind,
      prompt,
      typedIndex: 0,
      x,
      y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      speed,
      radius,
      angleRad: kind === 'ENEMY_FIGHTER' ? Math.atan2(dy, dx) : rng.next() * Math.PI * 2,
      spinRateRad:
        kind === 'ASTEROID_LARGE' || kind === 'ASTEROID_MEDIUM' || kind === 'ASTEROID_MINI'
          ? (rng.next() - 0.5) * 2.1
          : 0,
      hp: kind === 'ASTEROID_LARGE' ? 2 : 1,
      maxHp: kind === 'ASTEROID_LARGE' ? 2 : 1,
      locked: false,
      hadMistake: false,
      spawnedAtMs: nowMs,
      lockableAtMs: nowMs,
      fireCooldownSec: 1.6 + rng.next() * 1.8,
      weavePhase: rng.next() * Math.PI * 2,
      powerUpId,
      vertices:
        kind === 'ASTEROID_LARGE' || kind === 'ASTEROID_MEDIUM' || kind === 'ASTEROID_MINI'
          ? createAsteroidVertices(rng, kind === 'ASTEROID_LARGE' ? 10 : 8)
          : undefined,
    };

    this.threats.push(entity);
    return entity;
  }

  private spawnPlasmaBolt(
    x: number,
    y: number,
    shipX: number,
    shipY: number,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    nowMs: number,
    rng: RandomGenerator,
    abilityFirstChar: string | null
  ): void {
    const dx = shipX - x;
    const dy = shipY - y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = 132 + this.wave * 5;
    const prompt = this.pickUniquePrompt(category, difficulty, 2, 4, true, rng, abilityFirstChar);

    this.threats.push({
      id: this.nextId++,
      kind: 'PLASMA_BOLT',
      prompt,
      typedIndex: 0,
      x,
      y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      speed,
      radius: 9,
      angleRad: Math.atan2(dy, dx),
      spinRateRad: 0,
      hp: 1,
      maxHp: 1,
      locked: false,
      hadMistake: false,
      spawnedAtMs: nowMs,
      lockableAtMs: nowMs,
      fireCooldownSec: 99,
      weavePhase: 0,
    });
  }

  private chooseThreatKind(rng: RandomGenerator): SpaceThreatKind {
    const roll = rng.next();
    if (!this.spawnedBeaconThisWave && this.threatsRemainingToSpawn <= 3 && roll < 0.35) {
      this.spawnedBeaconThisWave = true;
      return 'UPGRADE_BEACON';
    }
    if (!this.spawnedPowerUpThisWave && roll > 0.84) {
      this.spawnedPowerUpThisWave = true;
      return 'POWER_UP';
    }
    if (roll < 0.28) {
      return 'ASTEROID_LARGE';
    }
    if (roll < 0.56) {
      return 'ASTEROID_MEDIUM';
    }
    if (roll < 0.88) {
      return 'ENEMY_FIGHTER';
    }
    return 'ASTEROID_MINI';
  }

  private pickPerimeterPoint(rng: RandomGenerator): { x: number; y: number } {
    const edge = Math.floor(rng.next() * 4);
    const w = SPACE_SURVIVAL_CONSTANTS.ARENA_WIDTH;
    const h = SPACE_SURVIVAL_CONSTANTS.ARENA_HEIGHT;
    switch (edge) {
      case 0: // Top
        return { x: 60 + rng.next() * (w - 120), y: 24 };
      case 1: // Right
        return { x: w - 24, y: 70 + rng.next() * (h - 140) };
      case 2: // Bottom
        return { x: 60 + rng.next() * (w - 120), y: h - 24 };
      default: // Left
        return { x: 24, y: 70 + rng.next() * (h - 140) };
    }
  }

  private getExcludedStartingChars(abilityFirstChar: string | null): Set<string> {
    const excluded = new Set<string>();
    for (let i = 0; i < this.threats.length; i++) {
      const ch = this.threats[i]!.prompt[0]?.toLowerCase();
      if (ch) excluded.add(ch);
    }
    if (abilityFirstChar) {
      excluded.add(abilityFirstChar.toLowerCase());
    }
    return excluded;
  }

  private pickUniquePrompt(
    category: ContentCategory,
    difficulty: DifficultyLevel,
    minLength: number,
    maxLength: number,
    singleWordOnly: boolean,
    rng: RandomGenerator,
    abilityFirstChar: string | null
  ): string {
    const excluded = this.getExcludedStartingChars(abilityFirstChar);
    const item = this.contentEngine.pickPromptSegment(
      {
        category,
        difficulty,
        minLength,
        maxLength,
        allowPunctuation: category === 'prog-syntax',
        excludeStartingChars: excluded,
      },
      rng
    );

    let text = item.text.trim();
    if (singleWordOnly && text.includes(' ')) {
      text = text.split(/\s+/)[0] ?? text;
    }
    return text.length > 0 ? text : 'nova';
  }

  private pickFullPrompt(
    category: ContentCategory,
    difficulty: DifficultyLevel,
    rng: RandomGenerator,
    abilityFirstChar: string | null
  ): string {
    const excluded = this.getExcludedStartingChars(abilityFirstChar);
    const item = this.contentEngine.pickPrompt(
      {
        category,
        difficulty,
        minLength: 6,
        maxLength: 26,
        allowPunctuation: category === 'prog-syntax' || category === 'pro-sentences',
        excludeStartingChars: excluded,
      },
      rng
    );
    const trimmed = item.text.trim();
    return trimmed.length > 0 ? trimmed : 'sector boost';
  }

  public toRenderEntities(): SpaceThreatRenderEntity[] {
    return this.threats.map((t) => ({
      id: t.id,
      kind: t.kind,
      prompt: t.prompt,
      typedIndex: t.typedIndex,
      x: t.x,
      y: t.y,
      vx: t.vx,
      vy: t.vy,
      radius: t.radius,
      angleRad: t.angleRad,
      hp: t.hp,
      maxHp: t.maxHp,
      locked: t.locked,
      powerUpId: t.powerUpId,
      vertices: t.vertices,
    }));
  }
}
