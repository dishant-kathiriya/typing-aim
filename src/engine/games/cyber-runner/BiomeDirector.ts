import type { ContentCategory } from '../../../shared/types';
import type { PowerUpId } from '../../combat/types';
import { ContentEngine } from '../../content/ContentEngine';
import type { RunnerActionState, RunnerObstacleKind } from '../../core/IGameController';
import type { DifficultyLevel, DifficultyParameters, RandomGenerator } from '../../types';
import {
  CYBER_RUNNER_CONSTANTS,
  CYBER_RUNNER_POWERUPS,
  RUNNER_BIOMES,
  resolveRunnerBiome,
  type RunnerBiomeDefinition,
  type RunnerObstacleInternal,
} from './types';

export interface BiomeDirectorUpdateResult {
  collidedObstacles: RunnerObstacleInternal[];
  autoClearedObstacles: RunnerObstacleInternal[];
  expiredOptionalIds: number[];
  biomeChanged: RunnerBiomeDefinition | null;
}

export class BiomeDirector {
  private readonly contentEngine: ContentEngine;
  private obstacles: RunnerObstacleInternal[] = [];
  private nextId = 1;
  private spawnCooldownSec = 0.2;
  private currentBiome: RunnerBiomeDefinition = RUNNER_BIOMES[0]!;
  private spawnedCount = 0;

  constructor(contentEngine: ContentEngine = new ContentEngine()) {
    this.contentEngine = contentEngine;
  }

  public reset(): void {
    this.obstacles = [];
    this.nextId = 1;
    this.spawnCooldownSec = 0.15;
    this.currentBiome = RUNNER_BIOMES[0]!;
    this.spawnedCount = 0;
  }

  public getCurrentBiome(): RunnerBiomeDefinition {
    return this.currentBiome;
  }

  public getObstacles(): readonly RunnerObstacleInternal[] {
    return this.obstacles;
  }

  public findObstacleById(id: number): RunnerObstacleInternal | undefined {
    return this.obstacles.find((o) => o.id === id);
  }

  public removeObstacleById(id: number): boolean {
    const idx = this.obstacles.findIndex((o) => o.id === id);
    if (idx === -1) {
      return false;
    }
    this.obstacles.splice(idx, 1);
    return true;
  }

  public spawnInitialWave(
    category: ContentCategory,
    difficulty: DifficultyLevel,
    diffParams: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator
  ): void {
    this.spawnObstacle(category, difficulty, diffParams, nowMs, rng, 760);
    this.spawnObstacle(category, difficulty, diffParams, nowMs, rng, 1080);
    this.spawnCooldownSec = Math.max(0.75, diffParams.spawnIntervalSec * 0.72);
  }

  public update(
    dt: number,
    distanceMeters: number,
    speedMps: number,
    category: ContentCategory,
    difficulty: DifficultyLevel,
    diffParams: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator,
    timeFreezeActive: boolean,
    magBootsActive: boolean
  ): BiomeDirectorUpdateResult {
    if (!Number.isFinite(dt) || dt <= 0) {
      return {
        collidedObstacles: [],
        autoClearedObstacles: [],
        expiredOptionalIds: [],
        biomeChanged: null,
      };
    }

    const safeSpeed = Number.isFinite(speedMps) ? Math.max(10, speedMps) : CYBER_RUNNER_CONSTANTS.BASE_SPEED_MPS;
    const speedScale = timeFreezeActive ? 0.45 : 1;
    const movePx = safeSpeed * CYBER_RUNNER_CONSTANTS.PX_PER_METER * speedScale * dt;

    const collidedObstacles: RunnerObstacleInternal[] = [];
    const autoClearedObstacles: RunnerObstacleInternal[] = [];
    const expiredOptionalIds: number[] = [];
    let magBootAvailable = magBootsActive;

    const remaining: RunnerObstacleInternal[] = [];
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i]!;
      obs.x -= movePx;

      if (obs.x <= CYBER_RUNNER_CONSTANTS.TRIGGER_ZONE_X) {
        const isHazard =
          obs.kind === 'LASER_GATE' ||
          obs.kind === 'BARRIER_WALL' ||
          obs.kind === 'FIREWALL_MECH';

        if (isHazard && magBootAvailable) {
          magBootAvailable = false;
          autoClearedObstacles.push(obs);
          continue;
        }

        if (isHazard) {
          collidedObstacles.push(obs);
          continue;
        }

        // Optional SKY_RAIL or POWER_UP passes harmlessly once behind the runner
        if (obs.x + obs.width < CYBER_RUNNER_CONSTANTS.RUNNER_X - 40) {
          expiredOptionalIds.push(obs.id);
          continue;
        }
      }

      remaining.push(obs);
    }
    this.obstacles = remaining;

    // Biome progression
    let biomeChanged: RunnerBiomeDefinition | null = null;
    const nextBiome = resolveRunnerBiome(distanceMeters);
    if (nextBiome.index !== this.currentBiome.index) {
      this.currentBiome = nextBiome;
      biomeChanged = nextBiome;
    }

    // Spawning (factor pill width into MIN_OBSTACLE_GAP_PX)
    this.spawnCooldownSec -= dt;
    if (
      this.spawnCooldownSec <= 0 &&
      this.obstacles.length < CYBER_RUNNER_CONSTANTS.MAX_CONCURRENT_OBSTACLES
    ) {
      const rightmostEdge = this.obstacles.reduce((maxEdge, o) => {
        const pillHalfW = Math.max(34, (o.prompt.length * 10 + 32) / 2);
        const obsRight = Math.max(o.x + o.width, o.x + o.width / 2 + pillHalfW);
        return Math.max(maxEdge, obsRight);
      }, 0);
      if (rightmostEdge <= CYBER_RUNNER_CONSTANTS.SPAWN_X - CYBER_RUNNER_CONSTANTS.MIN_OBSTACLE_GAP_PX) {
        this.spawnObstacle(category, difficulty, diffParams, nowMs, rng);
        const cadence = Math.max(0.75, diffParams.spawnIntervalSec * 0.78);
        this.spawnCooldownSec = cadence;
      }
    }

    return {
      collidedObstacles,
      autoClearedObstacles,
      expiredOptionalIds,
      biomeChanged,
    };
  }

  public spawnObstacle(
    category: ContentCategory,
    difficulty: DifficultyLevel,
    diffParams: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator,
    overrideX?: number,
    overrideKind?: RunnerObstacleKind
  ): RunnerObstacleInternal {
    const kind = overrideKind ?? this.pickObstacleKind(rng);
    const requiredAction = this.actionForKind(kind);

    const excludeStartingChars = new Set<string>();
    for (const existing of this.obstacles) {
      const first = existing.prompt.charAt(0).toLowerCase();
      if (first) {
        excludeStartingChars.add(first);
      }
    }

    const isRail = kind === 'SKY_RAIL';
    const minLength = isRail
      ? Math.max(10, Math.min(14, diffParams.minWordLength + 4))
      : Math.max(2, Math.min(4, diffParams.minWordLength));
    const maxLength = isRail
      ? 20
      : Math.max(minLength + 2, Math.min(10, diffParams.maxWordLength));

    const item = this.contentEngine.pickPromptSegment(
      {
        category,
        difficulty,
        minLength,
        maxLength,
        allowPunctuation: isRail ? diffParams.allowPunctuation : false,
        preferredKind: isRail ? 'PHRASE' : 'WORD',
        excludeStartingChars,
      },
      rng
    );

    const promptText = isRail && item.text.length > 20
      ? item.text.slice(0, 20).trimEnd()
      : item.text;

    const powerUpId: PowerUpId | undefined =
      kind === 'POWER_UP'
        ? CYBER_RUNNER_POWERUPS[
            Math.floor(rng.next() * CYBER_RUNNER_POWERUPS.length) %
              CYBER_RUNNER_POWERUPS.length
          ]
        : undefined;

    const geometry = this.geometryForKind(kind);
    const obstacle: RunnerObstacleInternal = {
      id: this.nextId++,
      kind,
      prompt: promptText,
      typedIndex: 0,
      requiredAction,
      x: overrideX ?? CYBER_RUNNER_CONSTANTS.SPAWN_X,
      y: geometry.y,
      width: geometry.width,
      height: geometry.height,
      locked: false,
      powerUpId,
      spawnedAtMs: nowMs,
      hadMistake: false,
    };

    this.obstacles.push(obstacle);
    this.spawnedCount++;
    return obstacle;
  }

  private pickObstacleKind(rng: RandomGenerator): RunnerObstacleKind {
    if (this.spawnedCount > 0 && this.spawnedCount % 6 === 0) {
      return 'POWER_UP';
    }
    const roll = rng.next();
    if (roll < 0.27) {
      return 'LASER_GATE';
    }
    if (roll < 0.54) {
      return 'BARRIER_WALL';
    }
    if (roll < 0.78) {
      return 'FIREWALL_MECH';
    }
    if (roll < 0.92) {
      return 'SKY_RAIL';
    }
    return 'POWER_UP';
  }

  private actionForKind(kind: RunnerObstacleKind): Exclude<RunnerActionState, 'RUN'> {
    switch (kind) {
      case 'LASER_GATE':
        return 'SLIDE';
      case 'BARRIER_WALL':
        return 'JUMP';
      case 'FIREWALL_MECH':
        return 'DASH';
      case 'SKY_RAIL':
        return 'RAIL';
      case 'POWER_UP':
        return 'DASH';
    }
  }

  private geometryForKind(kind: RunnerObstacleKind): {
    y: number;
    width: number;
    height: number;
  } {
    const g = CYBER_RUNNER_CONSTANTS.GROUND_Y;
    switch (kind) {
      case 'LASER_GATE':
        return { y: g - 118, width: 64, height: 74 };
      case 'BARRIER_WALL':
        return { y: g - 56, width: 44, height: 56 };
      case 'FIREWALL_MECH':
        return { y: g - 76, width: 58, height: 76 };
      case 'SKY_RAIL':
        return { y: g - 122, width: 140, height: 22 };
      case 'POWER_UP':
        return { y: g - 92, width: 42, height: 42 };
    }
  }
}
