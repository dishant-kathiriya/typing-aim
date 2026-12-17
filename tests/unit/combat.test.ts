import { describe, expect, it } from 'vitest';
import { MAX_PROJECTILES, ProjectileManager } from '../../src/engine/combat/ProjectileManager';
import { POWER_UP_CATALOG, PowerUpManager } from '../../src/engine/combat/PowerUpManager';
import type { PowerUpId } from '../../src/engine/combat/types';

describe('ProjectileManager', () => {
  it('spawns projectiles, tracks kinematics, and detects target impact', () => {
    const manager = new ProjectileManager();
    expect(manager.getCapacity()).toBe(MAX_PROJECTILES);
    expect(manager.getActiveCount()).toBe(0);

    const p = manager.spawn({
      kind: 'BOLT',
      startX: 500,
      startY: 615,
      targetX: 500,
      targetY: 315,
      targetId: 7,
      speed: 600,
      damage: 2,
      splashRadius: 24,
    });

    expect(p).not.toBeNull();
    expect(manager.getActiveCount()).toBe(1);

    // Step 0.25s -> moves 150px up (halfway)
    const midHits = manager.update(0.25);
    expect(midHits).toHaveLength(0);
    expect(p!.y).toBeCloseTo(465, 1);

    // Step another 0.3s -> reaches target
    const finalHits = manager.update(0.3);
    expect(finalHits).toHaveLength(1);
    expect(finalHits[0]).toMatchObject({
      targetId: 7,
      kind: 'BOLT',
      x: 500,
      y: 315,
      damage: 2,
      splashRadius: 24,
    });
    expect(manager.getActiveCount()).toBe(0);
  });

  it('tracks moving targets when a position resolver is provided', () => {
    const manager = new ProjectileManager();
    let targetY = 200;

    manager.spawn({
      kind: 'PLASMA',
      startX: 500,
      startY: 600,
      targetX: 500,
      targetY,
      targetId: 42,
      speed: 500,
    });

    targetY = 240;
    const hits1 = manager.update(0.2, (id) => (id === 42 ? { x: 520, y: targetY } : null));
    expect(hits1).toHaveLength(0);

    const active = manager.getActiveProjectiles()[0]!;
    expect(active.targetX).toBe(520);
    expect(active.targetY).toBe(240);
  });

  it('supports piercing projectiles, maxLifeSec expiry, pool recycling, and clear', () => {
    const manager = new ProjectileManager(3);

    const piercing = manager.spawn({
      kind: 'HEAVY',
      startX: 100,
      startY: 200,
      targetX: 100,
      targetY: 190,
      targetId: 1,
      speed: 500,
      pierceCount: 1,
    });
    expect(piercing).not.toBeNull();

    const hits = manager.update(0.05);
    expect(hits).toHaveLength(1);
    // Still active because pierceRemaining was 1 -> decremented to 0
    expect(manager.getActiveCount()).toBe(1);

    // Subsequent update must continue flying along trajectory without phantom-hitting the same spot
    const followUpHits = manager.update(0.05);
    expect(followUpHits).toHaveLength(0);
    expect(manager.getActiveCount()).toBe(1);
    expect(piercing!.y).toBeLessThan(190);

    // Non-finite spawn parameters are sanitized safely
    const sanitized = manager.spawn({
      kind: 'BOLT',
      startX: 100,
      startY: 200,
      targetX: 100,
      targetY: 100,
      speed: Number.NaN,
      damage: Number.NaN,
      radius: Number.NaN,
      maxLifeSec: Number.NaN,
    });
    expect(sanitized).not.toBeNull();
    expect(Number.isFinite(sanitized!.speed)).toBe(true);
    expect(Number.isFinite(sanitized!.vx)).toBe(true);
    expect(Number.isFinite(sanitized!.vy)).toBe(true);

    // Saturate pool of capacity 3
    manager.clear();
    expect(manager.getActiveCount()).toBe(0);

    const p1 = manager.spawn({ kind: 'BOLT', startX: 100, startY: 600, targetX: 100, targetY: 100, speed: 100 });
    manager.update(0.1);
    const p2 = manager.spawn({ kind: 'BOLT', startX: 200, startY: 600, targetX: 200, targetY: 100, speed: 100 });
    const p3 = manager.spawn({ kind: 'BOLT', startX: 300, startY: 600, targetX: 300, targetY: 100, speed: 100 });
    expect(p1 && p2 && p3).toBeTruthy();
    expect(manager.getActiveCount()).toBe(3);

    // Spawning a 4th recycles the oldest (p1) without exceeding capacity
    const p4 = manager.spawn({ kind: 'EMP', startX: 400, startY: 600, targetX: 400, targetY: 100, speed: 100 });
    expect(p4).not.toBeNull();
    expect(manager.getActiveCount()).toBe(3);

    // Non-positive or NaN dt is ignored safely
    expect(manager.update(0)).toEqual([]);
    expect(manager.update(-1)).toEqual([]);
    expect(manager.update(Number.NaN)).toEqual([]);
  });

  it('prevents tunneling at high projectile speeds and continues to last known position if target disappears', () => {
    const manager = new ProjectileManager();
    manager.spawn({
      kind: 'BOLT',
      startX: 500,
      startY: 600,
      targetX: 500,
      targetY: 200,
      targetId: 99,
      speed: 10000,
      splashRadius: 55,
    });

    // Single step moves 500px (>= 400px distance) -> must hit instead of tunneling past target
    const hits = manager.update(0.05, () => null);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      targetId: 99,
      x: 500,
      y: 200,
      splashRadius: 55,
    });
    expect(manager.getActiveCount()).toBe(0);
  });

  it('pierces through primary target and collides with secondary targets along trajectory without tunneling', () => {
    const manager = new ProjectileManager();
    manager.spawn({
      kind: 'EMP',
      startX: 500,
      startY: 500,
      targetX: 500,
      targetY: 450,
      targetId: 1,
      speed: 2000,
      damage: 2,
      splashRadius: 60,
      pierceCount: 1,
    });

    const secondaryTargets = [
      { id: 2, x: 500, y: 350, radius: 18 },
      { id: 3, x: 500, y: 200, radius: 18 },
    ];

    // Step 1: hits primary target 1 at (500, 450), pierceRemaining 1 -> 0
    const firstHits = manager.update(0.03, undefined, secondaryTargets);
    expect(firstHits).toHaveLength(1);
    expect(firstHits[0]!.targetId).toBe(1);
    expect(manager.getActiveCount()).toBe(1);

    // Step 2: travels 400px up in a single step, passing through target 2 and target 3.
    // Must hit target 2 first and deactivate (pierceRemaining was 0), without hitting target 3.
    const secondHits = manager.update(0.2, undefined, secondaryTargets);
    expect(secondHits).toHaveLength(1);
    expect(secondHits[0]).toMatchObject({
      targetId: 2,
      x: 500,
      y: 350,
      damage: 2,
      splashRadius: 60,
    });
    expect(manager.getActiveCount()).toBe(0);
  });
});

describe('PowerUpManager', () => {
  it('exposes catalog definitions for all eight power-up types', () => {
    const ids: PowerUpId[] = [
      'OVERDRIVE_2X',
      'RAPID_CANNON',
      'SHIELD_REPAIR',
      'TIME_FREEZE',
      'NITRO_SURGE',
      'OXYGEN_TANK',
      'EMP_BLAST',
      'MAGNET_PULSE',
    ];
    for (const id of ids) {
      const def = PowerUpManager.getDefinition(id);
      expect(def.id).toBe(id);
      expect(def.label.length).toBeGreaterThan(0);
      expect(POWER_UP_CATALOG[id]).toEqual(def);
    }
  });

  it('activates timed power-ups, applies multipliers/timeScale, and expires them cleanly', () => {
    const manager = new PowerUpManager();
    expect(manager.getScoreMultiplier()).toBe(1);
    expect(manager.getTimeScale()).toBe(1);

    const overdrive = manager.activate('OVERDRIVE_2X', 5);
    expect(overdrive.activated).toBe(true);
    expect(overdrive.isInstant).toBe(false);
    expect(manager.isActive('OVERDRIVE_2X')).toBe(true);
    expect(manager.getScoreMultiplier()).toBe(2);

    const freeze = manager.activate('TIME_FREEZE', 3);
    expect(freeze.isInstant).toBe(false);
    expect(manager.getTimeScale()).toBe(0.4);
    expect(manager.getHudPowerUps()).toHaveLength(2);

    // Refreshing stacks and extends duration
    const refreshed = manager.activate('OVERDRIVE_2X', 8);
    expect(refreshed.activePowerUp?.stacks).toBe(2);
    expect(manager.getRemainingSec('OVERDRIVE_2X')).toBe(8);

    // Advance 3.5s -> TIME_FREEZE expires, OVERDRIVE_2X remains
    const expired1 = manager.update(3.5);
    expect(expired1).toEqual(['TIME_FREEZE']);
    expect(manager.isActive('TIME_FREEZE')).toBe(false);
    expect(manager.getTimeScale()).toBe(1);
    expect(manager.isActive('OVERDRIVE_2X')).toBe(true);

    // Advance another 5s -> OVERDRIVE_2X expires
    const expired2 = manager.update(5);
    expect(expired2).toEqual(['OVERDRIVE_2X']);
    expect(manager.getScoreMultiplier()).toBe(1);
    expect(manager.getActivePowerUps()).toHaveLength(0);
  });

  it('handles instant power-ups and invalid dt safely', () => {
    const manager = new PowerUpManager();

    for (const instantId of ['SHIELD_REPAIR', 'OXYGEN_TANK', 'EMP_BLAST'] as const) {
      const result = manager.activate(instantId);
      expect(result.activated).toBe(true);
      expect(result.isInstant).toBe(true);
      expect(result.activePowerUp).toBeNull();
      expect(manager.isActive(instantId)).toBe(false);
    }

    manager.activate('NITRO_SURGE', 4);
    expect(manager.update(0)).toEqual([]);
    expect(manager.update(Number.NaN)).toEqual([]);
    expect(manager.deactivate('NITRO_SURGE')).toBe(true);
    expect(manager.deactivate('NITRO_SURGE')).toBe(false);
    manager.activate('RAPID_CANNON', 4);
    manager.clear();
    expect(manager.getActivePowerUps()).toHaveLength(0);
  });

  it('preserves remaining duration when paused (no update ticks) and does not shorten on weaker refresh', () => {
    const manager = new PowerUpManager();
    manager.activate('OVERDRIVE_2X', 10);
    manager.update(2);
    expect(manager.getRemainingSec('OVERDRIVE_2X')).toBe(8);

    // Refreshing with a shorter override does not reduce remaining time
    const refreshed = manager.activate('OVERDRIVE_2X', 4);
    expect(refreshed.activePowerUp?.remainingSec).toBe(8);
    expect(refreshed.activePowerUp?.stacks).toBe(2);

    // Pause simulation (0 dt) preserves exact remaining duration
    manager.update(0);
    expect(manager.getRemainingSec('OVERDRIVE_2X')).toBe(8);
  });
});
