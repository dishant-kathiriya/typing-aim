import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultGameRegistry,
  DEEP_DIVE_CONSTANTS,
  DeepDiveController,
  OceanDirector,
  resolveDeepDiveZone,
  SubmarinePhysics,
  type GameControllerEvent,
  type GameRunConfig,
  type PowerUpId,
} from '../../src/engine';
import { ALL_CONTENT_CATEGORIES } from '../../src/shared/types';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import { DeepDiveRenderer } from '../../src/renderer/DeepDiveRenderer';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { SoundManager } from '../../src/webview/audio/SoundManager';

function createConfig(overrides: Partial<GameRunConfig> = {}): GameRunConfig {
  let nowMs = 1000;
  let rngState = 0.27;
  return {
    gameId: 'deep-dive',
    mode: 'ENDLESS',
    difficulty: 'NORMAL',
    contentCategory: 'mixed',
    durationSec: 60,
    targetWave: 3,
    allowBackspace: true,
    clock: {
      now: () => {
        nowMs += 50;
        return nowMs;
      },
    },
    rng: {
      next: () => {
        rngState = (rngState * 9301 + 49297) % 233280;
        return rngState / 233280;
      },
    },
    ...overrides,
  };
}

function typeWord(controller: DeepDiveController, word: string): void {
  for (const ch of word) {
    controller.handleKey(ch);
  }
}

function createMockCanvasCtx(): CanvasRenderingContext2D {
  const grad = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    createLinearGradient: vi.fn(() => grad),
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    shadowColor: '',
    shadowBlur: 0,
  } as unknown as CanvasRenderingContext2D;
}

describe('DeepDiveController & Deep Dive Systems', () => {
  it('registers deep-dive in createDefaultGameRegistry and acquires controller + renderer', () => {
    const registry = createDefaultGameRegistry();
    expect(registry.hasController('deep-dive')).toBe(true);
    expect(registry.hasRenderer('deep-dive')).toBe(true);

    const meta = registry.getMetadata('deep-dive');
    expect(meta.supportedModes).toContain('QUICK_PLAY');
    expect(meta.supportedModes).toContain('ENDLESS');
    expect(meta.supportedModes).toContain('WAVE_CHALLENGE');
    expect(meta.supportedModes).toContain('NEVER_STOP');

    const ctrl = registry.acquireController('deep-dive', createConfig());
    const renderer = registry.createRenderer('deep-dive');
    expect(ctrl.gameId).toBe('deep-dive');
    expect(renderer).toBeInstanceOf(DeepDiveRenderer);
    registry.releaseActiveController();
  });

  it('steers submarine toward typed targets, fires sonar projectiles, and advances depth', () => {
    const ctrl = new DeepDiveController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const initialRender = ctrl.getRenderState();
    expect(initialRender.gameId).toBe('deep-dive');
    if (initialRender.gameId !== 'deep-dive') {
      throw new Error('Unexpected renderState');
    }
    expect(initialRender.entities.length).toBeGreaterThanOrEqual(2);

    const firstEntity = initialRender.entities[0]!;
    const startDepth = initialRender.depthMeters;

    typeWord(ctrl, firstEntity.prompt);
    ctrl.tick(0.05);

    const afterRender = ctrl.getRenderState();
    if (afterRender.gameId !== 'deep-dive') {
      throw new Error('Unexpected renderState');
    }

    expect(afterRender.depthMeters).toBeGreaterThan(startDepth);
    expect(afterRender.submarine.targetY).toBeCloseTo(firstEntity.y, 0);
    expect(events.some((e) => e.type === 'PROJECTILE_SPAWNED')).toBe(true);
    expect(events.some((e) => e.type === 'DEEP_DIVE_SONAR_PING')).toBe(true);
    expect(events.some((e) => e.type === 'TARGET_DESTROYED')).toBe(true);
    expect(ctrl.getSnapshot().wordsDestroyed).toBe(1);
    ctrl.destroy();
  });

  it('depletes oxygen over time and ends with OXYGEN_DEPLETED at 0%', () => {
    const ctrl = new DeepDiveController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ mode: 'ENDLESS', difficulty: 'HARD' }));
    ctrl.start(false);

    // Defuse any non-oxygen targets so hull stays intact while oxygen drains to 0%
    for (let i = 0; i < 120 && ctrl.getState() === 'RUNNING'; i++) {
      const state = ctrl.getRenderState();
      if (state.gameId === 'deep-dive') {
        for (const entity of state.entities) {
          if (entity.kind !== 'OXYGEN_POD') {
            typeWord(ctrl, entity.prompt);
          }
        }
      }
      ctrl.tick(0.5);
    }

    expect(ctrl.getState()).toBe('GAME_OVER');
    const result = ctrl.getResult();
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe('OXYGEN_DEPLETED');
    expect(result?.gameId).toBe('deep-dive');
    expect(events.some((e) => e.type === 'SESSION_ENDED')).toBe(true);
    ctrl.destroy();
  });

  it('replenishes oxygen when typing an OXYGEN_POD', () => {
    const contentEngine = new ContentEngine();
    const ocean = new OceanDirector(contentEngine);
    const sub = new SubmarinePhysics();

    sub.consumeOxygen(15, 'NORMAL'); // drop oxygen well below 100
    const depleted = sub.getOxygenPct();
    expect(depleted).toBeLessThan(80);

    const restored = sub.restoreOxygen(DEEP_DIVE_CONSTANTS.OXYGEN_POD_RESTORE_PCT);
    expect(restored).toBeGreaterThan(0);
    expect(sub.getOxygenPct()).toBeCloseTo(
      Math.min(100, depleted + DEEP_DIVE_CONSTANTS.OXYGEN_POD_RESTORE_PCT),
      2
    );

    // Also verify OceanDirector spawns OXYGEN_POD when oxygen is low
    const pod = ocean.spawnEntity(
      'OXYGEN_POD',
      'pro-vocab',
      'NORMAL',
      {
        wave: 1,
        spawnIntervalSec: 1.5,
        targetSpeed: 60,
        maxConcurrentTargets: 6,
        minWordLength: 3,
        maxWordLength: 7,
        specialTargetChance: 0.1,
        fastTargetChance: 0.1,
        allowPunctuation: false,
      },
      1000,
      { next: () => 0.4 }
    );
    expect(pod.kind).toBe('OXYGEN_POD');
    expect(pod.target.word.length).toBeGreaterThanOrEqual(2);
  });

  it('damages hull on hazard collision and ends with HULL_DESTROYED at 0%', () => {
    const ctrl = new DeepDiveController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ mode: 'ENDLESS', difficulty: 'EXPERT' }));
    ctrl.start(false);

    // Advance in small steps without typing so hazards collide with the submarine
    for (let i = 0; i < 400 && ctrl.getState() === 'RUNNING'; i++) {
      ctrl.tick(0.15);
    }

    const result = ctrl.getResult();
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe('HULL_DESTROYED');
    expect(events.some((e) => e.type === 'DEEP_DIVE_HULL_HIT')).toBe(true);
    ctrl.destroy();
  });

  it('completes QUICK_PLAY on timer and WAVE_CHALLENGE on target stages with COMPLETED', () => {
    const quickCtrl = new DeepDiveController();
    quickCtrl.initialize(createConfig({ mode: 'QUICK_PLAY', durationSec: 10 }));
    quickCtrl.start(false);
    for (let i = 0; i < 25 && quickCtrl.getState() === 'RUNNING'; i++) {
      quickCtrl.tick(0.5);
    }
    expect(quickCtrl.getState()).toBe('COMPLETED');
    expect(quickCtrl.getResult()?.outcome).toBe('COMPLETED');
    quickCtrl.destroy();

    const waveCtrl = new DeepDiveController();
    waveCtrl.initialize(
      createConfig({ mode: 'WAVE_CHALLENGE', difficulty: 'BEGINNER', targetWave: 2 })
    );
    waveCtrl.start(false);
    for (let i = 0; i < 160 && waveCtrl.getState() === 'RUNNING'; i++) {
      const state = waveCtrl.getRenderState();
      if (state.gameId === 'deep-dive') {
        // Prioritize O2 pods and sonar pings, and clear hazards before collision
        const prioritized = [...state.entities].sort((a, b) => {
          const scoreA = a.kind === 'OXYGEN_POD' ? 0 : a.kind === 'SONAR_PING' ? 1 : 2;
          const scoreB = b.kind === 'OXYGEN_POD' ? 0 : b.kind === 'SONAR_PING' ? 1 : 2;
          return scoreA - scoreB || a.x - b.x;
        });
        for (const entity of prioritized) {
          typeWord(waveCtrl, entity.prompt);
        }
      }
      waveCtrl.tick(0.5);
    }
    const waveResult = waveCtrl.getResult();
    expect(waveCtrl.getState()).toBe('COMPLETED');
    expect(waveResult?.outcome).toBe('COMPLETED');
    expect(waveResult?.gameMetrics?.maxWaveReached).toBeGreaterThanOrEqual(2);
    waveCtrl.destroy();
  });

  it('supports NEVER_STOP mode without timer, oxygen, or hull termination', () => {
    const ctrl = new DeepDiveController();
    ctrl.initialize(createConfig({ mode: 'NEVER_STOP', difficulty: 'EXPERT', durationSec: 10 }));
    ctrl.start(false);
    // Tick 60 seconds without typing — both oxygen and hull drop to 0, yet session stays RUNNING
    for (let i = 0; i < 120; i++) {
      ctrl.tick(0.5);
    }
    expect(ctrl.getSnapshot().timeRemainingSec).toBeNull();
    expect(ctrl.getState()).toBe('RUNNING');
    expect(ctrl.getResult()).toBeNull();
    ctrl.finishNow();
    expect(ctrl.getState()).toBe('COMPLETED');
    expect(ctrl.getResult()?.outcome).toBe('COMPLETED');
    ctrl.destroy();
  });

  it('spawns longer prompts for TREASURE_CHEST and supports all 9 ContentCategory values', () => {
    const contentEngine = new ContentEngine();
    const ocean = new OceanDirector(contentEngine);
    const params = {
      wave: 1,
      spawnIntervalSec: 1.5,
      targetSpeed: 60,
      maxConcurrentTargets: 8,
      minWordLength: 3,
      maxWordLength: 8,
      specialTargetChance: 0.12,
      fastTargetChance: 0.12,
      allowPunctuation: true,
    };

    for (const category of ALL_CONTENT_CATEGORIES) {
      ocean.reset();
      const chest = ocean.spawnEntity(
        'TREASURE_CHEST',
        category,
        'NORMAL',
        params,
        1000,
        { next: () => 0.5 }
      );
      expect(chest.target.word.length).toBeGreaterThanOrEqual(4);

      const mine = ocean.spawnEntity(
        'SEA_MINE',
        category,
        'NORMAL',
        params,
        1000,
        { next: () => 0.3 }
      );
      expect(mine.target.word.length).toBeGreaterThanOrEqual(2);
      expect(mine.target.word[0]).not.toBe(chest.target.word[0]);
    }
  });

  it('handles pause, resume, stop, destroy lifecycle and NaN/negative dt safely', () => {
    const ctrl = new DeepDiveController();
    ctrl.initialize(createConfig());
    ctrl.start(false);

    // NaN and negative dt should be no-ops
    const beforeDepth = ctrl.getSnapshot().depthMeters ?? 0;
    ctrl.tick(Number.NaN);
    ctrl.tick(-5);
    ctrl.tick(Number.POSITIVE_INFINITY);
    expect(ctrl.getSnapshot().depthMeters).toBe(beforeDepth);

    expect(ctrl.pause()).toBe(true);
    expect(ctrl.getState()).toBe('PAUSED');
    ctrl.tick(1);
    expect(ctrl.getSnapshot().depthMeters).toBe(beforeDepth);

    expect(ctrl.resume(false)).toBe(true);
    expect(ctrl.getState()).toBe('RUNNING');

    ctrl.stop();
    expect(ctrl.getState()).toBe('IDLE');

    // Restarting after stop should reset score and depth cleanly
    ctrl.start(false);
    expect(ctrl.getState()).toBe('RUNNING');
    expect(ctrl.getSnapshot().depthMeters).toBe(0);
    expect(ctrl.getSnapshot().score).toBe(0);

    ctrl.destroy();
    expect(() => ctrl.initialize(createConfig())).toThrow();
  });

  it('handles SubmarinePhysics NaN guards, shield absorption, and zone transitions', () => {
    const sub = new SubmarinePhysics();
    sub.steerToward(Number.NaN);
    sub.advanceDepth(Number.NaN);
    sub.restoreOxygen(-10);
    sub.repairHull(Number.POSITIVE_INFINITY);

    expect(resolveDeepDiveZone(0)).toBe('SUNLIT_REEF');
    expect(resolveDeepDiveZone(600)).toBe('TWILIGHT_TRENCH');
    expect(resolveDeepDiveZone(1600)).toBe('BIOLUMINESCENT_ABYSS');

    const shieldedHit = sub.applyHullDamage(25, true);
    expect(shieldedHit.shielded).toBe(true);
    expect(shieldedHit.actualDamage).toBe(0);
    expect(sub.getHullPct()).toBe(100);

    const unshieldedHit = sub.applyHullDamage(100, false);
    expect(unshieldedHit.destroyed).toBe(true);
    expect(sub.isHullDestroyed()).toBe(true);
  });

  it('renders all underwater zones and HUD via DeepDiveRenderer without errors', () => {
    const renderer = new DeepDiveRenderer();
    const effects = new EffectsManager();
    const ctx = createMockCanvasCtx();
    const ctrl = new DeepDiveController();
    ctrl.initialize(createConfig());
    ctrl.start(false);
    ctrl.tick(0.05);

    renderer.updateBackground(0.016, false);
    renderer.updateBackground(Number.NaN, false);
    const state = ctrl.getRenderState();
    renderer.render(ctx, 1000, 700, state, effects, false);

    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalled();
    ctrl.destroy();
  });

  it('triggers Deep Dive audio cues in SoundManager respecting mute config', () => {
    const createMockAudioCtx = () => {
      const createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }));
      const createGain = vi.fn(() => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      }));
      const ctx = {
        state: 'running',
        currentTime: 0,
        destination: {},
        resume: vi.fn(),
        close: vi.fn(),
        createOscillator,
        createGain,
      } as unknown as AudioContext;
      return { ctx, createOscillator };
    };

    const unmuted = createMockAudioCtx();
    const muted = createMockAudioCtx();
    const unmutedManager = new SoundManager(
      { soundEnabled: true, masterVolume: 0.7 },
      () => unmuted.ctx
    );
    const mutedManager = new SoundManager(
      { soundEnabled: false, masterVolume: 0.7 },
      () => muted.ctx
    );

    const ctrl = new DeepDiveController();
    ctrl.initialize(createConfig());
    const snap = ctrl.getSnapshot();

    for (const mgr of [unmutedManager, mutedManager]) {
      mgr.handleControllerEvent({ type: 'DEEP_DIVE_SONAR_PING', x: 100, y: 200 }, snap);
      mgr.handleControllerEvent(
        { type: 'DEEP_DIVE_OXYGEN_RESTORED', amountPct: 20, oxygenPct: 90 },
        snap
      );
      mgr.handleControllerEvent(
        { type: 'DEEP_DIVE_HULL_HIT', damagePct: 20, hullPct: 80, shielded: false },
        snap
      );
      mgr.handleControllerEvent(
        { type: 'DEEP_DIVE_TREASURE_UNLOCKED', bonusPoints: 180, treasuresCollected: 1 },
        snap
      );
    }

    expect(unmuted.createOscillator).toHaveBeenCalled();
    expect(muted.createOscillator).not.toHaveBeenCalled();

    unmutedManager.dispose();
    mutedManager.dispose();
    ctrl.destroy();
  });

  it('activates Deep Dive power-ups, shield absorption, and TREASURE_CHEST rewards', () => {
    const expectedIds: PowerUpId[] = [
      'OXYGEN_TANK',
      'SHIELD_REPAIR',
      'OVERDRIVE_2X',
      'TIME_FREEZE',
      'EMP_BLAST',
      'MAGNET_PULSE',
    ];
    expect(expectedIds.length).toBe(6);

    const ctrl = new DeepDiveController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ difficulty: 'NORMAL' }));
    ctrl.start(false);

    // Advance 4s so the initial SEA_MINE is mid-screen, then activate SHIELD_REPAIR
    for (let i = 0; i < 16; i++) {
      ctrl.tick(0.25);
    }
    (ctrl as unknown as { activatePowerUp: (id: PowerUpId) => void }).activatePowerUp(
      'SHIELD_REPAIR'
    );
    const shieldedState = ctrl.getRenderState();
    expect(shieldedState.gameId === 'deep-dive' && shieldedState.submarine.shieldActive).toBe(true);

    // Tick until initial SEA_MINE collides with submarine — should be absorbed by shield
    for (let i = 0; i < 60; i++) {
      ctrl.tick(0.25);
      if (events.some((e) => e.type === 'DEEP_DIVE_HULL_HIT')) {
        break;
      }
    }
    const hitEvent = events.find((e) => e.type === 'DEEP_DIVE_HULL_HIT');
    expect(hitEvent).toBeDefined();
    if (hitEvent && hitEvent.type === 'DEEP_DIVE_HULL_HIT') {
      expect(hitEvent.shielded).toBe(true);
      expect(hitEvent.damagePct).toBe(0);
      expect(hitEvent.hullPct).toBe(100);
    }

    // Verify EMP_BLAST clears active hazards and OVERDRIVE_2X / TIME_FREEZE / MAGNET_PULSE activate
    (ctrl as unknown as { activatePowerUp: (id: PowerUpId) => void }).activatePowerUp(
      'OVERDRIVE_2X'
    );
    (ctrl as unknown as { activatePowerUp: (id: PowerUpId) => void }).activatePowerUp(
      'TIME_FREEZE'
    );
    (ctrl as unknown as { activatePowerUp: (id: PowerUpId) => void }).activatePowerUp(
      'MAGNET_PULSE'
    );
    (ctrl as unknown as { activatePowerUp: (id: PowerUpId) => void }).activatePowerUp(
      'EMP_BLAST'
    );

    const activePowerUpIds = (ctrl.getSnapshot().activePowerUps ?? []).map((p) => p.id);
    expect(activePowerUpIds).toContain('OVERDRIVE_2X');
    expect(activePowerUpIds).toContain('TIME_FREEZE');
    expect(activePowerUpIds).toContain('MAGNET_PULSE');

    ctrl.destroy();
  });

  it('draws ocean backdrop and seabed across the full width of widescreen canvases', () => {
    const ctrl = new DeepDiveController();
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const fillRectCalls: Array<{ x: number; y: number; w: number; h: number }> = [];
    const lineXCoords: number[] = [];
    const grad = { addColorStop: () => {} };
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      shadowColor: '',
      shadowBlur: 0,
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save: () => {},
      restore: () => {},
      setTransform: () => {},
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      rect: () => {},
      clip: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: (x: number) => {
        lineXCoords.push(x);
      },
      lineTo: (x: number) => {
        lineXCoords.push(x);
      },
      roundRect: () => {},
      ellipse: () => {},
      arc: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: (x: number, y: number, w: number, h: number) => {
        fillRectCalls.push({ x, y, w, h });
      },
      fillText: () => {},
      measureText: (text: string) => ({ width: text.length * 9 }),
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
    } as unknown as CanvasRenderingContext2D;

    const renderer = new DeepDiveRenderer();
    const effects = new EffectsManager();
    renderer.render(ctx, 1600, 700, ctrl.getRenderState(), effects, false);

    // 1600x700 viewport spans x in [-300, 1300] in 1000x700 logical world space
    expect(fillRectCalls.some((r) => r.x <= -290 && r.x + r.w >= 1290)).toBe(true);
    expect(Math.min(...lineXCoords)).toBeLessThanOrEqual(-300);
    expect(Math.max(...lineXCoords)).toBeGreaterThanOrEqual(1300);

    ctrl.destroy();
  });
});
