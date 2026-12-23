import type { ContentCategory } from '../../../shared/types';
import type { PowerUpId } from '../../combat/types';
import { ContentEngine } from '../../content/ContentEngine';
import type { PromptKind } from '../../content/types';
import type {
  DeepDiveEntity,
  DeepDiveEntityKind,
} from '../../core/IGameController';
import type {
  DifficultyLevel,
  DifficultyParameters,
  RandomGenerator,
  TargetEntity,
  TargetKind,
} from '../../types';
import {
  DEEP_DIVE_CONSTANTS,
  DEEP_DIVE_POWERUPS,
  type DeepDiveCollisionOutcome,
  type DeepDiveInternalEntity,
} from './types';

function mapEntityKindToTargetKind(kind: DeepDiveEntityKind): TargetKind {
  switch (kind) {
    case 'TREASURE_CHEST':
    case 'OXYGEN_POD':
    case 'POWER_UP':
      return 'BONUS';
    case 'CREATURE':
      return 'FAST';
    case 'SONAR_PING':
    case 'SEA_MINE':
    case 'THERMAL_VENT':
    default:
      return 'STANDARD';
  }
}

function getHazardDamage(kind: DeepDiveEntityKind): number {
  switch (kind) {
    case 'SEA_MINE':
      return DEEP_DIVE_CONSTANTS.MINE_HULL_DAMAGE_PCT;
    case 'THERMAL_VENT':
      return DEEP_DIVE_CONSTANTS.VENT_HULL_DAMAGE_PCT;
    case 'CREATURE':
      return DEEP_DIVE_CONSTANTS.CREATURE_HULL_DAMAGE_PCT;
    default:
      return 0;
  }
}

function isHazardKind(kind: DeepDiveEntityKind): boolean {
  return kind === 'SEA_MINE' || kind === 'THERMAL_VENT' || kind === 'CREATURE';
}

export class OceanDirector {
  private readonly contentEngine: ContentEngine;
  private readonly entities: DeepDiveInternalEntity[] = [];
  private nextId = 1;
  private spawnTimerSec = 0.6;

  constructor(contentEngine: ContentEngine = new ContentEngine()) {
    this.contentEngine = contentEngine;
  }

  public reset(): void {
    this.entities.length = 0;
    this.nextId = 1;
    this.spawnTimerSec = 0.45;
  }

  public getEntities(): readonly DeepDiveInternalEntity[] {
    return this.entities;
  }

  public getTargets(): readonly TargetEntity[] {
    return this.entities.map((e) => e.target);
  }

  public getRenderEntities(lockedTargetId: number | null): readonly DeepDiveEntity[] {
    return this.entities.map((e) => ({
      id: e.id,
      kind: e.kind,
      prompt: e.target.word,
      typedIndex: e.target.typedIndex,
      x: e.target.x,
      y: e.target.y,
      vx: e.vx,
      vy: e.vy,
      radius: e.radius,
      locked: lockedTargetId === e.id,
      powerUpId: e.powerUpId,
      creatureVariant: e.creatureVariant,
      bobPhase: e.bobPhase,
    }));
  }

  public findById(id: number): DeepDiveInternalEntity | undefined {
    return this.entities.find((e) => e.id === id);
  }

  public removeById(id: number): DeepDiveInternalEntity | null {
    const idx = this.entities.findIndex((e) => e.id === id);
    if (idx < 0) {
      return null;
    }
    const [removed] = this.entities.splice(idx, 1);
    return removed ?? null;
  }

  public clearHazards(lockedTargetId: number | null): DeepDiveInternalEntity[] {
    const cleared: DeepDiveInternalEntity[] = [];
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const entity = this.entities[i]!;
      if (isHazardKind(entity.kind) && entity.id !== lockedTargetId) {
        cleared.push(entity);
        this.entities.splice(i, 1);
      }
    }
    return cleared;
  }

  public spawnInitialWave(
    category: ContentCategory,
    difficulty: DifficultyLevel,
    params: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator
  ): void {
    this.spawnEntity('SONAR_PING', category, difficulty, params, nowMs, rng, 780);
    this.spawnEntity('SEA_MINE', category, difficulty, params, nowMs, rng, 930);
  }

  public tickSpawning(
    dt: number,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    params: DifficultyParameters,
    oxygenPct: number,
    depthMeters: number,
    nowMs: number,
    rng: RandomGenerator
  ): DeepDiveInternalEntity | null {
    if (!Number.isFinite(dt) || dt <= 0) {
      return null;
    }

    this.spawnTimerSec -= dt;
    if (this.spawnTimerSec > 0 || this.entities.length >= params.maxConcurrentTargets) {
      return null;
    }

    this.spawnTimerSec = Math.max(0.55, params.spawnIntervalSec);
    const kind = this.pickNextEntityKind(oxygenPct, depthMeters, rng);
    return this.spawnEntity(kind, category, difficulty, params, nowMs, rng);
  }

  public spawnEntity(
    kind: DeepDiveEntityKind,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    params: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator,
    spawnXOverride?: number
  ): DeepDiveInternalEntity {
    const excludeStartingChars = new Set<string>();
    for (const existing of this.entities) {
      const first = existing.target.word[0];
      if (first) {
        excludeStartingChars.add(first);
      }
    }

    const prompt = this.pickPromptForKind(
      kind,
      category,
      difficulty,
      params,
      excludeStartingChars,
      rng
    );

    const id = this.nextId++;
    const x = Number.isFinite(spawnXOverride)
      ? (spawnXOverride as number)
      : DEEP_DIVE_CONSTANTS.SPAWN_X;

    let baseY: number;
    if (kind === 'THERMAL_VENT') {
      baseY = 560 + rng.next() * 65; // y in [560, 625] anchored to seabed
    } else {
      const corridors = [120, 240, 360, 460, 560] as const;
      const freeCorridors: number[] = [];
      let fallbackLane: number = corridors[0];
      let fallbackMinHoriz = -1;

      for (const laneY of corridors) {
        let minHoriz = Infinity;
        for (const existing of this.entities) {
          if (existing.kind === 'THERMAL_VENT') continue;
          if (Math.abs(existing.target.y - laneY) < 60) {
            const dx = Math.abs(existing.target.x - x);
            if (dx < minHoriz) {
              minHoriz = dx;
            }
          }
        }
        if (minHoriz >= 180) {
          freeCorridors.push(laneY);
        }
        if (minHoriz > fallbackMinHoriz) {
          fallbackMinHoriz = minHoriz;
          fallbackLane = laneY;
        }
      }

      const chosenLane =
        freeCorridors.length > 0
          ? freeCorridors[Math.floor(rng.next() * freeCorridors.length) % freeCorridors.length]!
          : fallbackLane;
      baseY = Math.max(120, Math.min(560, chosenLane + (rng.next() - 0.5) * 14));
    }

    const baseSpeed = Math.max(38, params.targetSpeed);
    const speedFactor =
      kind === 'CREATURE'
        ? 1.38
        : kind === 'TREASURE_CHEST'
          ? 0.72
          : kind === 'OXYGEN_POD'
            ? 0.88
            : kind === 'POWER_UP'
              ? 0.85
              : 1.0;

    const vx = -(baseSpeed * speedFactor);
    const vy = 0;
    const radius =
      kind === 'TREASURE_CHEST'
        ? 24
        : kind === 'CREATURE'
          ? 26
          : kind === 'SEA_MINE'
            ? 22
            : 20;

    const powerUpId: PowerUpId | undefined =
      kind === 'POWER_UP'
        ? DEEP_DIVE_POWERUPS[
            Math.floor(rng.next() * DEEP_DIVE_POWERUPS.length) % DEEP_DIVE_POWERUPS.length
          ]
        : undefined;

    const creatureVariant =
      kind === 'CREATURE' ? (rng.next() < 0.6 ? 'ANGLER' : 'LEVIATHAN') : undefined;

    const target: TargetEntity = {
      id,
      word: prompt,
      typedIndex: 0,
      hadMistake: false,
      kind: mapEntityKindToTargetKind(kind),
      x,
      y: baseY,
      speed: Math.abs(vx),
      spawnedAtMs: nowMs,
      lockableAtMs: nowMs,
    };

    const entity: DeepDiveInternalEntity = {
      id,
      kind,
      target,
      vx,
      vy,
      radius,
      powerUpId,
      creatureVariant,
      bobPhase: rng.next() * Math.PI * 2,
      baseY,
      bobAmplitude:
        kind === 'THERMAL_VENT'
          ? 0
          : kind === 'TREASURE_CHEST'
            ? 5
            : kind === 'CREATURE'
              ? 22
              : 11,
      bobSpeed: kind === 'CREATURE' ? 3.1 : 1.7,
    };

    this.entities.push(entity);
    return entity;
  }

  public updateEntities(
    dt: number,
    timeScale: number,
    magnetActive: boolean,
    subX: number,
    subY: number,
    shielded: boolean
  ): {
    collisions: DeepDiveCollisionOutcome[];
    magnetizedPickups: DeepDiveInternalEntity[];
    despawned: DeepDiveInternalEntity[];
  } {
    const collisions: DeepDiveCollisionOutcome[] = [];
    const magnetizedPickups: DeepDiveInternalEntity[] = [];
    const despawned: DeepDiveInternalEntity[] = [];

    if (!Number.isFinite(dt) || dt <= 0) {
      return { collisions, magnetizedPickups, despawned };
    }

    const safeScale = Number.isFinite(timeScale) && timeScale > 0 ? timeScale : 1;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const entity = this.entities[i]!;
      const hazard = isHazardKind(entity.kind);
      const effectiveScale = hazard ? safeScale : 1;

      entity.bobPhase = (entity.bobPhase + dt * entity.bobSpeed * effectiveScale) % (Math.PI * 2);
      entity.target.x += entity.vx * dt * effectiveScale;
      entity.baseY = Math.max(
        95,
        Math.min(625, entity.baseY + entity.vy * dt * effectiveScale)
      );
      entity.target.y = Math.max(
        85,
        Math.min(
          625,
          entity.baseY + Math.sin(entity.bobPhase) * entity.bobAmplitude
        )
      );

      // Magnet pulse gently pulls oxygen pods and power-ups toward submarine
      if (
        magnetActive &&
        (entity.kind === 'OXYGEN_POD' || entity.kind === 'POWER_UP')
      ) {
        const dx = subX - entity.target.x;
        const dy = subY - entity.target.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < 280) {
          entity.target.x += (dx / dist) * 190 * dt;
          entity.baseY += (dy / dist) * 190 * dt;
          entity.target.y = entity.baseY;
        }
        if (dist <= DEEP_DIVE_CONSTANTS.SUBMARINE_RADIUS + entity.radius + 14) {
          magnetizedPickups.push(entity);
          this.entities.splice(i, 1);
          continue;
        }
      }

      // Check submarine collision for hazards
      if (hazard) {
        const dist = Math.hypot(entity.target.x - subX, entity.target.y - subY);
        const hitDist = DEEP_DIVE_CONSTANTS.SUBMARINE_RADIUS + entity.radius;
        if (dist <= hitDist || entity.target.x <= subX - 10) {
          const damage = getHazardDamage(entity.kind);
          collisions.push({
            entity,
            isHazard: true,
            hullDamage: shielded ? 0 : damage,
            shielded,
            hullDestroyed: false,
          });
          this.entities.splice(i, 1);
          continue;
        }
      }

      if (entity.target.x < DEEP_DIVE_CONSTANTS.DESPAWN_X) {
        despawned.push(entity);
        this.entities.splice(i, 1);
      }
    }

    return { collisions, magnetizedPickups, despawned };
  }

  private pickNextEntityKind(
    oxygenPct: number,
    depthMeters: number,
    rng: RandomGenerator
  ): DeepDiveEntityKind {
    const hasOxygenPod = this.entities.some((e) => e.kind === 'OXYGEN_POD');
    if (oxygenPct < 42 && !hasOxygenPod) {
      return 'OXYGEN_POD';
    }

    const roll = rng.next();
    const oxygenThreshold = oxygenPct < 60 ? 0.24 : 0.14;
    if (roll < oxygenThreshold) {
      return 'OXYGEN_POD';
    }
    if (roll < oxygenThreshold + 0.11) {
      return 'TREASURE_CHEST';
    }
    if (roll < oxygenThreshold + 0.19) {
      return 'POWER_UP';
    }
    if (roll < oxygenThreshold + 0.38) {
      return 'SONAR_PING';
    }
    if (roll < oxygenThreshold + 0.65) {
      return 'SEA_MINE';
    }
    if (roll < oxygenThreshold + 0.82) {
      return 'THERMAL_VENT';
    }
    return depthMeters >= 200 ? 'CREATURE' : 'SEA_MINE';
  }

  private pickPromptForKind(
    kind: DeepDiveEntityKind,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    params: DifficultyParameters,
    excludeStartingChars: ReadonlySet<string>,
    rng: RandomGenerator
  ): string {
    if (kind === 'TREASURE_CHEST') {
      const preferredKind: PromptKind | 'ANY' =
        category === 'prog-syntax'
          ? 'CODE'
          : category === 'pro-sentences' ||
              category === 'interview-sentences' ||
              category === 'office-comm' ||
              category === 'business-comm'
            ? 'SENTENCE'
            : 'ANY';

      const item = this.contentEngine.pickPrompt(
        {
          category,
          preferredKind,
          difficulty,
          minLength: 10,
          maxLength: difficulty === 'BEGINNER' || difficulty === 'EASY' ? 28 : 48,
          allowPunctuation: params.allowPunctuation || category === 'prog-syntax',
          excludeStartingChars,
        },
        rng
      );
      return item.text;
    }

    const minLength =
      kind === 'OXYGEN_POD'
        ? Math.max(2, params.minWordLength)
        : kind === 'CREATURE'
          ? Math.max(4, params.minWordLength)
          : params.minWordLength;
    const maxLength =
      kind === 'OXYGEN_POD'
        ? Math.min(7, params.maxWordLength + 1)
        : kind === 'CREATURE'
          ? Math.max(minLength + 3, params.maxWordLength + 4)
          : Math.max(minLength + 2, params.maxWordLength);

    const item = this.contentEngine.pickPromptSegment(
      {
        category,
        preferredKind: 'ANY',
        difficulty,
        minLength,
        maxLength,
        allowPunctuation: params.allowPunctuation,
        excludeStartingChars,
      },
      rng
    );
    return item.text;
  }
}
