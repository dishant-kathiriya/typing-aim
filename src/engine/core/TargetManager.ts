import type { DifficultyParameters, RandomGenerator, TargetEntity } from '../types';
import { CollisionManager } from './CollisionManager';
import { TargetGenerator } from './TargetGenerator';
import { TargetMovement } from './TargetMovement';

export class TargetManager {
  private readonly targets: TargetEntity[] = [];
  private readonly generator: TargetGenerator;
  private readonly movement = new TargetMovement();
  private readonly collision: CollisionManager;

  constructor(generator: TargetGenerator, collision: CollisionManager = new CollisionManager()) {
    this.generator = generator;
    this.collision = collision;
  }

  public getTargets(): readonly TargetEntity[] {
    return this.targets;
  }

  public spawnIfReady(
    params: DifficultyParameters,
    nowMs: number,
    rng: RandomGenerator
  ): TargetEntity | null {
    if (this.targets.length >= params.maxConcurrentTargets) {
      return null;
    }
    const target = this.generator.generate(params, this.targets, nowMs, rng);
    this.targets.push(target);
    return target;
  }

  public updateMovement(dt: number): TargetEntity[] {
    this.movement.advanceAll(this.targets, dt);
    return this.collision.extractBreached(this.targets);
  }

  public getShieldDamage(target: TargetEntity): number {
    return this.collision.getShieldDamage(target);
  }

  public removeById(targetId: number): TargetEntity | null {
    const index = this.targets.findIndex((t) => t.id === targetId);
    if (index === -1) {
      return null;
    }
    const [removed] = this.targets.splice(index, 1);
    return removed ?? null;
  }

  public reset(): void {
    this.targets.length = 0;
    this.generator.reset();
  }
}
