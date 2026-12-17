import { ENGINE_CONSTANTS } from '../constants';
import type {
  ProjectileEntity,
  ProjectileHitEvent,
  ProjectileKind,
  SpawnProjectileParams,
} from './types';

export const MAX_PROJECTILES = 64;

const DEFAULT_SPEED_BY_KIND: Record<ProjectileKind, number> = {
  BOLT: 1100,
  PLASMA: 950,
  HEAVY: 780,
  SONAR: 860,
  EMP: 920,
};

const DEFAULT_RADIUS_BY_KIND: Record<ProjectileKind, number> = {
  BOLT: 4,
  PLASMA: 6,
  HEAVY: 8,
  SONAR: 6,
  EMP: 9,
};

const DEFAULT_COLOR_BY_KIND: Record<ProjectileKind, string> = {
  BOLT: '#22d3ee',
  PLASMA: '#a855f7',
  HEAVY: '#fb923c',
  SONAR: '#38bdf8',
  EMP: '#fbbf24',
};

export type TargetPositionResolver = (targetId: number) => { x: number; y: number } | null;

export interface SecondaryTarget {
  id: number;
  x: number;
  y: number;
  radius?: number;
}

function segmentToPointDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.000001) {
    return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  const projX = ax + t * abx;
  const projY = ay + t * aby;
  return { dist: Math.hypot(px - projX, py - projY), t };
}

export class ProjectileManager {
  private readonly pool: ProjectileEntity[] = [];
  private readonly hitTargetsBySlot: Set<number>[] = [];
  private nextId = 1;

  constructor(maxProjectiles: number = MAX_PROJECTILES) {
    const capacity = Math.max(1, Math.floor(maxProjectiles));
    for (let i = 0; i < capacity; i++) {
      this.pool.push({
        id: 0,
        active: false,
        kind: 'BOLT',
        x: 0,
        y: 0,
        startX: 0,
        startY: 0,
        targetX: 0,
        targetY: 0,
        targetId: null,
        vx: 0,
        vy: 0,
        speed: 0,
        radius: 4,
        damage: 1,
        splashRadius: 0,
        pierceRemaining: 0,
        color: DEFAULT_COLOR_BY_KIND.BOLT,
        ageSec: 0,
        maxLifeSec: 2,
      });
      this.hitTargetsBySlot.push(new Set<number>());
    }
  }

  public spawn(params: SpawnProjectileParams): ProjectileEntity | null {
    const slotIndex = this.acquireSlotIndex();
    if (slotIndex < 0) {
      return null;
    }
    const slot = this.pool[slotIndex]!;
    this.hitTargetsBySlot[slotIndex]!.clear();

    const rawSpeed = Number.isFinite(params.speed) ? (params.speed as number) : DEFAULT_SPEED_BY_KIND[params.kind];
    const speed = Math.max(1, rawSpeed);
    const dx = params.targetX - params.startX;
    const dy = params.targetY - params.startY;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 0.0001 ? dx / dist : 0;
    const ny = dist > 0.0001 ? dy / dist : -1;

    slot.id = this.nextId++;
    slot.active = true;
    slot.kind = params.kind;
    slot.x = params.startX;
    slot.y = params.startY;
    slot.startX = params.startX;
    slot.startY = params.startY;
    slot.targetX = params.targetX;
    slot.targetY = params.targetY;
    slot.targetId = params.targetId ?? null;
    slot.speed = speed;
    slot.vx = nx * speed;
    slot.vy = ny * speed;
    slot.radius = Math.max(
      1,
      Number.isFinite(params.radius) ? (params.radius as number) : DEFAULT_RADIUS_BY_KIND[params.kind]
    );
    slot.damage = Math.max(1, Number.isFinite(params.damage) ? (params.damage as number) : 1);
    slot.splashRadius = Math.max(
      0,
      Number.isFinite(params.splashRadius) ? (params.splashRadius as number) : 0
    );
    slot.pierceRemaining = Math.max(
      0,
      Math.floor(Number.isFinite(params.pierceCount) ? (params.pierceCount as number) : 0)
    );
    slot.color = params.color ?? DEFAULT_COLOR_BY_KIND[params.kind];
    slot.ageSec = 0;
    slot.maxLifeSec = Math.max(
      0.1,
      Number.isFinite(params.maxLifeSec) ? (params.maxLifeSec as number) : 2.5
    );

    return slot;
  }

  public update(
    dt: number,
    resolveTargetPosition?: TargetPositionResolver,
    targets?: readonly SecondaryTarget[]
  ): ProjectileHitEvent[] {
    if (!Number.isFinite(dt) || dt <= 0) {
      return [];
    }

    const hits: ProjectileHitEvent[] = [];

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]!;
      if (!p.active) {
        continue;
      }
      const hitSet = this.hitTargetsBySlot[i]!;

      p.ageSec += dt;
      if (p.ageSec >= p.maxLifeSec) {
        p.active = false;
        continue;
      }

      if (p.targetId !== null && resolveTargetPosition) {
        const updatedTarget = resolveTargetPosition(p.targetId);
        if (updatedTarget) {
          p.targetX = updatedTarget.x;
          p.targetY = updatedTarget.y;
          const dx = p.targetX - p.x;
          const dy = p.targetY - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.0001) {
            p.vx = (dx / dist) * p.speed;
            p.vy = (dy / dist) * p.speed;
          }
        }
      }

      const prevX = p.x;
      const prevY = p.y;
      const prevDx = p.targetX - p.x;
      const prevDy = p.targetY - p.y;
      const distBefore = Math.hypot(prevDx, prevDy);
      const stepDist = p.speed * dt;

      if (distBefore <= stepDist + p.radius + 6) {
        p.x = p.targetX;
        p.y = p.targetY;
        if (p.targetId !== null) {
          hitSet.add(p.targetId);
        }
        hits.push({
          projectileId: p.id,
          kind: p.kind,
          targetId: p.targetId,
          x: p.x,
          y: p.y,
          damage: p.damage,
          splashRadius: p.splashRadius,
        });

        if (p.pierceRemaining > 0) {
          p.pierceRemaining -= 1;
          p.targetId = null;
          const vMag = Math.hypot(p.vx, p.vy);
          const dirX = vMag > 0.0001 ? p.vx / vMag : 0;
          const dirY = vMag > 0.0001 ? p.vy / vMag : -1;
          const farDist = ENGINE_CONSTANTS.ARENA_WIDTH + ENGINE_CONSTANTS.ARENA_HEIGHT + 500;
          p.targetX = p.x + dirX * farDist;
          p.targetY = p.y + dirY * farDist;
        } else {
          p.active = false;
        }
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Secondary collision check along movement segment for piercing / free-flight projectiles
      if (p.targetId === null && targets && targets.length > 0) {
        const intersected: { target: SecondaryTarget; t: number }[] = [];
        for (let tIdx = 0; tIdx < targets.length; tIdx++) {
          const target = targets[tIdx]!;
          if (hitSet.has(target.id)) {
            continue;
          }
          const hitRadius = p.radius + (target.radius ?? 18);
          const { dist, t } = segmentToPointDistance(target.x, target.y, prevX, prevY, p.x, p.y);
          if (dist <= hitRadius) {
            intersected.push({ target, t });
          }
        }
        if (intersected.length > 1) {
          intersected.sort((a, b) => a.t - b.t);
        }
        for (let k = 0; k < intersected.length; k++) {
          const target = intersected[k]!.target;
          hitSet.add(target.id);
          hits.push({
            projectileId: p.id,
            kind: p.kind,
            targetId: target.id,
            x: target.x,
            y: target.y,
            damage: p.damage,
            splashRadius: p.splashRadius,
          });
          if (p.pierceRemaining > 0) {
            p.pierceRemaining -= 1;
          } else {
            p.active = false;
            break;
          }
        }
        if (!p.active) {
          continue;
        }
      }

      if (
        p.x < -120 ||
        p.x > ENGINE_CONSTANTS.ARENA_WIDTH + 120 ||
        p.y < -120 ||
        p.y > ENGINE_CONSTANTS.ARENA_HEIGHT + 120
      ) {
        p.active = false;
      }
    }

    return hits;
  }

  public getActiveProjectiles(): readonly ProjectileEntity[] {
    return this.pool.filter((p) => p.active);
  }

  public getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i]?.active) {
        count++;
      }
    }
    return count;
  }

  public getCapacity(): number {
    return this.pool.length;
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p) {
        p.active = false;
      }
      this.hitTargetsBySlot[i]?.clear();
    }
  }

  private acquireSlotIndex(): number {
    for (let i = 0; i < this.pool.length; i++) {
      const candidate = this.pool[i];
      if (candidate && !candidate.active) {
        return i;
      }
    }

    // Recycle oldest active projectile if pool is saturated
    let oldestIdx = -1;
    let oldestAge = -1;
    for (let i = 0; i < this.pool.length; i++) {
      const candidate = this.pool[i];
      if (candidate && (oldestIdx === -1 || candidate.ageSec > oldestAge)) {
        oldestIdx = i;
        oldestAge = candidate.ageSec;
      }
    }
    return oldestIdx;
  }
}
