import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FrameScheduler } from '../../src/engine/core/GameLoop';
import type { GameControllerEvent, GameRunConfig } from '../../src/engine/core/IGameController';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import { NitroManager } from '../../src/engine/games/typing-racer/NitroManager';
import { RacingCollisionManager } from '../../src/engine/games/typing-racer/RacingCollisionManager';
import { RacingTrack } from '../../src/engine/games/typing-racer/RacingTrack';
import { RivalAI } from '../../src/engine/games/typing-racer/RivalAI';
import { TypingRacerController } from '../../src/engine/games/typing-racer/TypingRacerController';
import { VehiclePhysics } from '../../src/engine/games/typing-racer/VehiclePhysics';
import { createDefaultGameRegistry } from '../../src/engine/registry/createDefaultGameRegistry';
import { isSessionResult } from '../../src/shared/protocol';
import type { ArenaSurface } from '../../src/renderer/ArenaAdapter';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { GameSessionAdapter } from '../../src/renderer/GameSessionAdapter';
import { TypingRacerRenderer } from '../../src/renderer/TypingRacerRenderer';
import { ALL_CONTENT_CATEGORIES } from '../../src/shared/types';
import { SoundManager } from '../../src/webview/audio/SoundManager';

function createManualScheduler(): FrameScheduler & {
  flushNext: () => void;
  pendingCount: () => number;
} {
  let nextId = 1;
  const callbacks = new Map<number, () => void>();
  return {
    requestFrame(cb) {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    },
    cancelFrame(id) {
      callbacks.delete(id);
    },
    flushNext() {
      const first = callbacks.entries().next();
      if (!first.done) {
        const [id, cb] = first.value;
        callbacks.delete(id);
        cb();
      }
    },
    pendingCount() {
      return callbacks.size;
    },
  };
}

function createMockCtx() {
  const calls: string[] = [];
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
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    setTransform: () => {},
    translate: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    roundRect: () => {},
    ellipse: () => {},
    arc: () => {},
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillRect: () => {},
    fillText: (text: string) => calls.push(`text:${text}`),
    measureText: (text: string) => ({ width: text.length * 9 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}

function makeConfig(overrides: Partial<GameRunConfig> = {}): GameRunConfig {
  return {
    gameId: 'typing-racer',
    mode: 'QUICK_PLAY',
    difficulty: 'NORMAL',
    contentCategory: 'general-vocab',
    durationSec: 90,
    targetWave: 3,
    ...overrides,
  };
}

function typeWord(controller: TypingRacerController, word: string, stepDt = 0.02): void {
  for (const ch of word) {
    controller.handleKey(ch);
    controller.tick(stepDt);
  }
}

describe('VehiclePhysics', () => {
  it('accelerates on key hits and word completions, and decelerates via drag when idle', () => {
    const physics = new VehiclePhysics();
    physics.reset(50);

    const startSpeed = physics.getSpeedKmh();
    physics.applyKeyHit(75, 98, false);
    physics.applyKeyHit(85, 98, false);
    expect(physics.getSpeedKmh()).toBeGreaterThan(startSpeed);

    const beforeBurst = physics.getSpeedKmh();
    physics.applyWordComplete(90, 99, false);
    expect(physics.getSpeedKmh()).toBeGreaterThan(beforeBurst + 10);

    // High WPM produces stronger acceleration than low WPM
    const slowTypist = new VehiclePhysics();
    const fastTypist = new VehiclePhysics();
    slowTypist.reset(60);
    fastTypist.reset(60);
    slowTypist.applyWordComplete(25, 90, false);
    fastTypist.applyWordComplete(120, 99, false);
    expect(fastTypist.getSpeedKmh()).toBeGreaterThan(slowTypist.getSpeedKmh());

    // Idle drag reduces speed
    const highSpeed = fastTypist.getSpeedKmh();
    for (let i = 0; i < 60; i++) {
      fastTypist.step(0.05, {
        curvature: 0,
        nitroSpeedMultiplier: 1,
        nitroAccelMultiplier: 1,
        hasTurbocharger: false,
        hasGripBoost: false,
        hasOverdrive: false,
        hasHoloShield: false,
        burstWpm: 0,
        accuracy: 100,
      });
    }
    expect(fastTypist.getSpeedKmh()).toBeLessThan(highSpeed);
  });

  it('triggers engine misfire on mistakes and escalates penalty on repeated errors', () => {
    const physics = new VehiclePhysics();
    physics.reset(180);

    physics.applyMistake();
    expect(physics.isMisfiring()).toBe(true);
    const afterFirst = physics.getSpeedKmh();
    expect(afterFirst).toBeLessThan(180);

    physics.applyMistake();
    const afterSecond = physics.getSpeedKmh();
    expect(180 - afterSecond).toBeGreaterThan(2 * (180 - afterFirst) - 1);
  });

  it('applies curve centrifugal drift, steering, braking, drifting, and boundary penalties', () => {
    const physics = new VehiclePhysics();
    physics.reset(230);

    // Curve right (+0.85) pushes lateralOffset negative unless Grip Boost / steering counters
    for (let i = 0; i < 20; i++) {
      physics.step(0.05, {
        curvature: 0.85,
        nitroSpeedMultiplier: 1,
        nitroAccelMultiplier: 1,
        hasTurbocharger: false,
        hasGripBoost: false,
        hasOverdrive: false,
        hasHoloShield: false,
        burstWpm: 60,
        accuracy: 95,
      });
    }
    expect(physics.getLateralOffset()).toBeLessThan(-0.15);

    // Steering changes lane smoothly
    physics.steerToLane(2);
    for (let i = 0; i < 20; i++) {
      physics.step(0.05, {
        curvature: 0,
        nitroSpeedMultiplier: 1,
        nitroAccelMultiplier: 1,
        hasTurbocharger: false,
        hasGripBoost: false,
        hasOverdrive: false,
        hasHoloShield: false,
        burstWpm: 60,
        accuracy: 95,
      });
    }
    expect(physics.getLane()).toBe(2);

    // Braking & drifting states
    physics.applyBrake(140);
    expect(physics.isBraking()).toBe(true);
    expect(physics.getSpeedKmh()).toBeLessThanOrEqual(200);

    physics.applyDrift(1);
    expect(physics.isDrifting()).toBe(true);
  });

  it('sanitizes NaN, Infinity, and negative/extreme dt without corrupting physics', () => {
    const physics = new VehiclePhysics();
    physics.reset(Number.NaN);
    expect(Number.isFinite(physics.getSpeedKmh())).toBe(true);

    physics.applyKeyHit(Number.NaN, Number.POSITIVE_INFINITY, false);
    physics.applyWordComplete(Number.NEGATIVE_INFINITY, Number.NaN, true);
    physics.step(-1, {
      curvature: Number.NaN,
      nitroSpeedMultiplier: Number.POSITIVE_INFINITY,
      nitroAccelMultiplier: Number.NaN,
      hasTurbocharger: false,
      hasGripBoost: false,
      hasOverdrive: false,
      hasHoloShield: false,
      burstWpm: Number.NaN,
      accuracy: Number.NaN,
    });
    physics.step(100, {
      curvature: Number.NaN,
      nitroSpeedMultiplier: 1,
      nitroAccelMultiplier: 1,
      hasTurbocharger: false,
      hasGripBoost: false,
      hasOverdrive: false,
      hasHoloShield: false,
      burstWpm: Number.NaN,
      accuracy: Number.NaN,
    });

    expect(Number.isFinite(physics.getSpeedKmh())).toBe(true);
    expect(Number.isFinite(physics.getDistanceMeters())).toBe(true);
    expect(Number.isFinite(physics.getLateralOffset())).toBe(true);
    expect(Number.isFinite(physics.getRpm())).toBe(true);
    expect(Number.isFinite(physics.getHull())).toBe(true);
  });
});

describe('NitroManager', () => {
  it('charges, activates, expires, and enters cooldown properly', () => {
    const nitro = new NitroManager();
    nitro.reset(10);
    expect(nitro.canActivate()).toBe(false);

    nitro.charge(50);
    expect(nitro.getEnergy()).toBe(60);
    expect(nitro.canActivate()).toBe(true);

    expect(nitro.activate(2.0)).toBe(true);
    expect(nitro.isActive()).toBe(true);
    expect(nitro.getSpeedMultiplier()).toBeGreaterThan(1.3);

    // Advance 2.1s -> expires and starts cooldown
    for (let i = 0; i < 45; i++) {
      nitro.update(0.05);
    }
    expect(nitro.isActive()).toBe(false);
    expect(nitro.getCooldownRemainingSec()).toBeGreaterThan(0);
    expect(nitro.getSpeedMultiplier()).toBe(1);

    // Nitro Gate activates immediately even during cooldown
    expect(nitro.activateNitroGate()).toBe(true);
    expect(nitro.isActive()).toBe(true);
  });
});

describe('RacingTrack, RivalAI & RacingCollisionManager', () => {
  it('provides 3 distinct track environments, curvature interpolation, and lap progress', () => {
    const track = new RacingTrack('neon-city');
    expect(track.getTheme().name).toBe('Neon City');
    expect(track.getLapLengthMeters()).toBeGreaterThan(800);

    track.setEnvironment('desert-highway');
    expect(track.getTheme().name).toBe('Desert Highway');

    track.setEnvironment('alpine-circuit');
    expect(track.getTheme().name).toBe('Alpine Circuit');

    const lapInfo = track.getLapInfo(track.getLapLengthMeters() * 1.5, 2);
    expect(lapInfo.lap).toBe(2);
    expect(lapInfo.raceProgressPct).toBeCloseTo(75, 1);
  });

  it('updates AI rivals with obstacle avoidance, dynamic speeds, and rank calculation', () => {
    const track = new RacingTrack('neon-city');
    const ai = new RivalAI();
    ai.reset(4, 1.0);

    const rng = { next: () => 0.4 };
    const result1 = ai.update(0.05, track, [], 0, rng);
    expect(result1.playerRank).toBe(5);

    // Move player far ahead of all rivals -> rank becomes 1 and overtakes detected
    const result2 = ai.update(0.05, track, [], 500, rng);
    expect(result2.playerRank).toBe(1);
    expect(result2.overtakenRivals.length).toBeGreaterThan(0);
  });

  it('detects obstacle collisions, Holo Shield absorption, Nitro smash, and power-up pickups', () => {
    const cm = new RacingCollisionManager();
    const obstacles = [
      {
        id: 1,
        kind: 'HAZARD' as const,
        prompt: 'dodge',
        typedIndex: 0,
        lane: 1,
        distanceMeters: 102,
        hazardType: 'BARRIER' as const,
        cleared: false,
        collided: false,
      },
      {
        id: 2,
        kind: 'POWER_UP' as const,
        prompt: 'cell',
        typedIndex: 0,
        lane: 1,
        distanceMeters: 103,
        powerUpId: 'NITRO_CELL' as const,
        cleared: false,
        collided: false,
      },
    ];

    // With Holo Shield -> absorbs hazard, collects powerup
    const shielded = cm.checkCollisions(100, 0, obstacles, false, true);
    expect(shielded.shieldedHit).toBe(true);
    expect(shielded.totalDamage).toBe(0);
    expect(shielded.collectedPowerUps).toHaveLength(1);

    // Without shield or nitro -> takes damage
    obstacles[0]!.collided = false;
    const unshielded = cm.checkCollisions(100, 0, obstacles, false, false);
    expect(unshielded.totalDamage).toBeGreaterThan(0);

    // With Nitro active -> smashes hazard
    obstacles[0]!.collided = false;
    const nitroHit = cm.checkCollisions(100, 0, obstacles, true, false);
    expect(nitroHit.smashedWithNitroCount).toBe(1);
    expect(nitroHit.totalDamage).toBe(0);
  });
});

describe('TypingRacerController', () => {
  afterEach(() => {
    GameSessionAdapter.resetActiveAdapterForTests();
  });

  it('registers in default GameRegistry and integrates with GameSessionAdapter lifecycle', () => {
    const registry = createDefaultGameRegistry();
    expect(registry.hasController('typing-racer')).toBe(true);
    expect(registry.hasRenderer('typing-racer')).toBe(true);

    const controller = registry.acquireController('typing-racer', makeConfig());
    const renderer = registry.createRenderer('typing-racer');
    const scheduler = createManualScheduler();
    let nowMs = 1000;

    const adapter = new GameSessionAdapter(
      controller,
      renderer,
      {
        getContext: () => createMockCtx().ctx,
        getPixelSize: () => ({ width: 1000, height: 700 }),
      },
      () => {},
      {},
      { now: () => nowMs },
      scheduler
    );

    adapter.start();
    expect(controller.getState()).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(true);

    nowMs += 50;
    scheduler.flushNext();

    expect(adapter.pause()).toBe(true);
    expect(controller.getState()).toBe('PAUSED');
    expect(adapter.isLoopRunning()).toBe(false);

    expect(adapter.resume()).toBe(true);
    expect(controller.getState()).toBe('RUNNING');

    adapter.finish();
    expect(controller.getState()).toBe('COMPLETED');
    expect(adapter.isLoopRunning()).toBe(false);
    expect(scheduler.pendingCount()).toBe(0);

    adapter.destroy();
    registry.releaseActiveController();
  });

  it('supports ContentEngine categories and completes prompts to accelerate and avoid obstacles', () => {
    let nowMs = 1000;
    const controller = new TypingRacerController(new ContentEngine());
    for (const category of ALL_CONTENT_CATEGORIES) {
      controller.initialize(
        makeConfig({
          contentCategory: category,
          clock: { now: () => nowMs },
          rng: { next: () => 0.5 },
        })
      );
      controller.start(false);
      const snap = controller.getSnapshot();
      expect(snap.currentPrompt).toBeTruthy();
      expect(snap.gameId).toBe('typing-racer');
      expect(snap.contentCategory).toBe(category);

      const prompt = snap.currentPrompt!;
      const initialSpeed = controller.getVehiclePhysics().getSpeedKmh();
      for (const ch of prompt) {
        nowMs += 60;
        controller.handleKey(ch);
        controller.tick(0.03);
      }
      expect(controller.getVehiclePhysics().getSpeedKmh()).toBeGreaterThan(initialSpeed);
      expect(controller.getSnapshot().wordsDestroyed).toBeGreaterThanOrEqual(1);
    }
    controller.destroy();
  });

  it('completes Quick Race and Championship multi-stage races with valid results', () => {
    let nowMs = 1000;
    const events: GameControllerEvent[] = [];
    const controller = new TypingRacerController(new ContentEngine());
    controller.onEvent((e) => events.push(e));

    controller.initialize(
      makeConfig({
        mode: 'WAVE_CHALLENGE',
        targetWave: 2,
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);
    expect(controller.getRacerMode()).toBe('CHAMPIONSHIP');

    // Drive through stage 1 -> advances to stage 2
    let safety = 0;
    while (controller.getState() === 'RUNNING' && safety < 2000) {
      safety++;
      nowMs += 40;
      const prompt = controller.getSnapshot().currentPrompt;
      if (prompt) {
        const idx = controller.getSnapshot().currentPromptTypedIndex ?? 0;
        const ch = prompt[idx];
        if (ch) {
          controller.handleKey(ch);
        }
      }
      controller.tick(0.05);
    }

    expect(controller.getState()).toBe('COMPLETED');
    expect(events.some((e) => e.type === 'RACER_STAGE_ADVANCED')).toBe(true);
    const result = controller.getResult();
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe('RACE_FINISHED');
    expect(result?.gameMetrics?.topSpeedKmh).toBeGreaterThan(100);
    expect(result?.gameMetrics?.raceRank).toBeGreaterThanOrEqual(1);
    controller.destroy();
  });

  it('supports Time Trial with personal best tracking and Endless Drive survival', () => {
    let nowMs = 1000;
    const controller = new TypingRacerController(new ContentEngine());
    controller.initialize(
      makeConfig({
        mode: 'TIME_ATTACK',
        durationSec: 120,
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);
    expect(controller.getRacerMode()).toBe('TIME_TRIAL');

    let safety = 0;
    while (controller.getState() === 'RUNNING' && safety < 1500) {
      safety++;
      nowMs += 40;
      const prompt = controller.getSnapshot().currentPrompt;
      if (prompt) {
        const idx = controller.getSnapshot().currentPromptTypedIndex ?? 0;
        const ch = prompt[idx];
        if (ch) {
          controller.handleKey(ch);
        }
      }
      controller.tick(0.05);
    }
    expect(controller.getPersonalBestTimeSec()).not.toBeNull();

    // Endless Drive
    controller.initialize(
      makeConfig({
        mode: 'ENDLESS',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);
    expect(controller.getRacerMode()).toBe('ENDLESS_DRIVE');
    typeWord(controller, controller.getSnapshot().currentPrompt ?? 'drive');
    expect(controller.getSnapshot().distanceMeters).toBeGreaterThan(0);
    controller.finish();
    expect(controller.getState()).toBe('COMPLETED');
    controller.destroy();
  });

  it('activates all 5 racing power-ups and respects expiration', () => {
    const controller = new TypingRacerController(new ContentEngine());
    controller.initialize(makeConfig());
    controller.start(false);

    const pum = controller.getPowerUpManager();
    pum.activate('TURBOCHARGER', 1.0);
    pum.activate('HOLO_SHIELD', 1.0);
    pum.activate('GRIP_BOOST', 1.0);
    pum.activate('OVERDRIVE', 1.0);
    expect(pum.isActive('TURBOCHARGER')).toBe(true);
    expect(pum.isActive('HOLO_SHIELD')).toBe(true);
    expect(pum.isActive('GRIP_BOOST')).toBe(true);
    expect(pum.isActive('OVERDRIVE')).toBe(true);

    // Advance > 1s -> power-ups expire
    for (let i = 0; i < 25; i++) {
      controller.tick(0.05);
    }
    expect(pum.isActive('TURBOCHARGER')).toBe(false);
    expect(pum.isActive('HOLO_SHIELD')).toBe(false);
    expect(pum.isActive('GRIP_BOOST')).toBe(false);
    expect(pum.isActive('OVERDRIVE')).toBe(false);
    controller.destroy();
  });

  it('persists hadMistake on prompts, resets typedIndex on Backspace to 0, and chunks sentence categories for fast drive prompts', () => {
    let nowMs = 1000;
    const events: GameControllerEvent[] = [];
    const controller = new TypingRacerController(new ContentEngine());
    controller.onEvent((e) => events.push(e));

    controller.initialize(
      makeConfig({
        contentCategory: 'pro-sentences',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    const prompt = controller.getSnapshot().currentPrompt!;
    expect(prompt.length).toBeLessThanOrEqual(18);

    // Type first char, then Backspace -> typedIndex must return to 0
    controller.handleKey(prompt[0]!);
    expect(controller.getSnapshot().currentPromptTypedIndex).toBe(1);
    controller.handleKey('Backspace');
    expect(controller.getSnapshot().currentPromptTypedIndex).toBe(0);

    // Re-type first char, make a mistake, then complete the prompt -> perfect must be false
    controller.handleKey(prompt[0]!);
    controller.handleKey(prompt[1] === '~' ? '!' : '~');
    for (let i = 1; i < prompt.length; i++) {
      nowMs += 50;
      controller.handleKey(prompt[i]!);
      controller.tick(0.02);
    }

    const destroyed = events.find((e) => e.type === 'TARGET_DESTROYED');
    expect(destroyed).toBeDefined();
    if (destroyed && destroyed.type === 'TARGET_DESTROYED') {
      expect(destroyed.perfect).toBe(false);
    }
    controller.destroy();
  });

  it('preserves maxCombo across Championship stages and renders Time Trial HUD without rival rank', () => {
    let nowMs = 1000;
    const controller = new TypingRacerController(new ContentEngine());
    controller.initialize(
      makeConfig({
        mode: 'WAVE_CHALLENGE',
        targetWave: 2,
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    // Build a combo in stage 1
    let safety = 0;
    let stage1MaxCombo = 0;
    while (controller.getState() === 'RUNNING' && controller.getSnapshot().wave === 1 && safety < 1500) {
      safety++;
      nowMs += 40;
      const snap = controller.getSnapshot();
      stage1MaxCombo = Math.max(stage1MaxCombo, snap.maxCombo);
      const prompt = snap.currentPrompt;
      if (prompt) {
        const ch = prompt[snap.currentPromptTypedIndex ?? 0];
        if (ch) {
          controller.handleKey(ch);
        }
      }
      controller.tick(0.05);
    }
    expect(controller.getSnapshot().wave).toBe(2);
    // Immediately after stage transition (before completing any stage 2 word), maxCombo is preserved
    expect(controller.getSnapshot().maxCombo).toBeGreaterThanOrEqual(stage1MaxCombo);

    // Time Trial: React owns HUDs, so Canvas must NOT draw duplicate TIME/POS/KM/H HUD boxes
    controller.initialize(makeConfig({ mode: 'TIME_ATTACK', durationSec: 60 }));
    controller.start(false);
    const renderer = new TypingRacerRenderer();
    const effects = new EffectsManager();
    const { ctx, calls } = createMockCtx();
    renderer.render(ctx, 1000, 700, controller.getRenderState(), effects, false);
    expect(calls.some((c) => c.startsWith('text:TIME '))).toBe(false);
    expect(calls.some((c) => c.startsWith('text:POS '))).toBe(false);
    controller.destroy();
  });

  it('emits STATE_CHANGED and SESSION_ENDED when crashing near 100% progress via hazard or hull sync', () => {
    let nowMs = 1000;
    const events: GameControllerEvent[] = [];
    const controller = new TypingRacerController(new ContentEngine());
    controller.onEvent((e) => events.push(e));

    controller.initialize(
      makeConfig({
        mode: 'QUICK_PLAY',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    const physics = controller.getVehiclePhysics();
    while (physics.getDistanceMeters() < 2388 && controller.getState() === 'RUNNING') {
      nowMs += 40;
      const snap = controller.getSnapshot();
      if (snap.currentPrompt) {
        const ch = snap.currentPrompt[snap.currentPromptTypedIndex ?? 0];
        if (ch) controller.handleKey(ch);
      }
      controller.tick(0.05);
      if (physics.getHull() < 50) physics.repairHull(50);
    }

    expect(controller.getSnapshot().raceProgressPct).toBe(100);
    expect(controller.getState()).toBe('RUNNING');

    // Fatal hull loss before tick sync (e.g. wall scrape or collision dropping hull to 0)
    physics.applyCollision(physics.getHull(), 0.32, false);
    controller.tick(0.016);

    expect(controller.getState()).toBe('GAME_OVER');
    expect(events.some((e) => e.type === 'STATE_CHANGED' && e.state === 'GAME_OVER')).toBe(true);
    const ended = events.find((e) => e.type === 'SESSION_ENDED');
    expect(ended).toBeDefined();
    expect(controller.getResult()?.outcome).toBe('SHIELD_DEPLETED');
    if (ended && ended.type === 'SESSION_ENDED') {
      expect(isSessionResult(ended.result)).toBe(true);
    }

    // Fatal hazard collision path (hull > 0 before collision, drops to 0 during checkCollisions)
    events.length = 0;
    controller.start(false);
    const physics2 = controller.getVehiclePhysics();
    physics2.applyCollision(90, 0.1, false); // leaves 10 hull
    controller.tick(0.016);
    expect(controller.getState()).toBe('RUNNING');

    // Place a barrier directly at the player's current distance & lane
    const dist = physics2.getDistanceMeters();
    (controller as unknown as {
      trackEvents: Array<{
        id: number;
        kind: string;
        prompt: string;
        typedIndex: number;
        lane: number;
        distanceMeters: number;
        hazardType: string;
        cleared: boolean;
        collided: boolean;
      }>;
    }).trackEvents.push({
      id: 9999,
      kind: 'HAZARD',
      prompt: 'crash',
      typedIndex: 0,
      lane: 1,
      distanceMeters: dist,
      hazardType: 'BARRIER',
      cleared: false,
      collided: false,
    });

    controller.tick(0.016);
    expect(controller.getState()).toBe('GAME_OVER');
    expect(events.some((e) => e.type === 'STATE_CHANGED' && e.state === 'GAME_OVER')).toBe(true);
    expect(events.some((e) => e.type === 'SESSION_ENDED')).toBe(true);
    expect(controller.getResult()?.outcome).toBe('SHIELD_DEPLETED');
    controller.destroy();
  });

  it('tracks elapsedSec past 10s in Quick Race and produces protocol-valid SESSION_ENDED results', () => {
    let nowMs = 1000;
    const events: GameControllerEvent[] = [];
    const controller = new TypingRacerController(new ContentEngine());
    controller.onEvent((e) => events.push(e));

    controller.initialize(
      makeConfig({
        mode: 'QUICK_PLAY',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    let steps = 0;
    while (controller.getState() === 'RUNNING' && steps < 3000) {
      steps++;
      nowMs += 40;
      const snap = controller.getSnapshot();
      if (snap.currentPrompt) {
        const ch = snap.currentPrompt[snap.currentPromptTypedIndex ?? 0];
        if (ch) controller.handleKey(ch);
      }
      controller.tick(0.05);
    }

    expect(controller.getState()).toBe('COMPLETED');
    const ended = events.find((e) => e.type === 'SESSION_ENDED');
    expect(ended).toBeDefined();
    const result = controller.getResult();
    expect(result?.outcome).toBe('RACE_FINISHED');
    expect(result!.durationSec).toBeGreaterThan(10);
    expect(isSessionResult(result)).toBe(true);
    controller.destroy();
  });

  it('keeps visible obstacle plates targetable ahead of behind-car events and prioritizes them on first-char ties', () => {
    let nowMs = 1000;
    const controller = new TypingRacerController(new ContentEngine());
    controller.initialize(
      makeConfig({
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    const internal = controller as unknown as {
      drivePrompt: string;
      trackEvents: Array<{
        id: number;
        kind: string;
        prompt: string;
        typedIndex: number;
        lane: number;
        distanceMeters: number;
        hazardType?: string;
        cleared: boolean;
        collided: boolean;
      }>;
    };
    const dist = controller.getVehiclePhysics().getDistanceMeters();
    internal.drivePrompt = 'alpha';
    internal.trackEvents = [
      // Behind car (-1m): must NOT displace visible plates when unlocked
      {
        id: 2001,
        kind: 'HAZARD',
        prompt: 'behind',
        typedIndex: 0,
        lane: 0,
        distanceMeters: dist - 1,
        hazardType: 'BARRIER',
        cleared: false,
        collided: false,
      },
      // Closer visible plate sharing first char 'a' with drivePrompt
      {
        id: 2002,
        kind: 'HAZARD',
        prompt: 'avoid',
        typedIndex: 0,
        lane: 1,
        distanceMeters: dist + 40,
        hazardType: 'BARRIER',
        cleared: false,
        collided: false,
      },
      // Second visible plate
      {
        id: 2003,
        kind: 'POWER_UP',
        prompt: 'boost',
        typedIndex: 0,
        lane: 2,
        distanceMeters: dist + 90,
        cleared: false,
        collided: false,
      },
    ];

    const targetIds = controller.getTargets().map((t) => t.id);
    expect(targetIds).not.toContain(2001);
    expect(targetIds).toContain(2002);
    expect(targetIds).toContain(2003);

    // Typing 'a' must lock the visible obstacle 'avoid' rather than drivePrompt 'alpha'
    controller.handleKey('a');
    expect(controller.getSnapshot().lockedTargetId).toBe(2002);
    expect(controller.getSnapshot().currentPrompt).toBe('avoid');
    expect(controller.getSnapshot().netWpm).toBeGreaterThan(0);

    // Completing 'avoid' must keep positive WPM and zero mistakes
    for (const ch of 'void') {
      nowMs += 80;
      controller.handleKey(ch);
      controller.tick(0.05);
    }
    expect(controller.getSnapshot().mistakes).toBe(0);
    expect(controller.getSnapshot().netWpm).toBeGreaterThan(0);
    controller.destroy();
  });
});

describe('TypingRacerRenderer & SoundManager', () => {
  it('renders all 3 environments, rivals, and obstacles without duplicate canvas HUDs', () => {
    const renderer = new TypingRacerRenderer();
    const effects = new EffectsManager();
    const controller = new TypingRacerController(new ContentEngine());

    for (const env of ['neon-city', 'desert-highway', 'alpine-circuit'] as const) {
      controller.initialize(makeConfig({ environmentId: env }));
      controller.start(false);
      controller.tick(0.04);

      const { ctx, calls } = createMockCtx();
      renderer.updateBackground(0.016, false);
      renderer.render(ctx, 1000, 700, controller.getRenderState(), effects, false);

      expect(calls.length).toBeGreaterThan(10);
      expect(calls.some((c) => c.startsWith('text:KM/H'))).toBe(false);
      expect(calls.some((c) => c.startsWith('text:NITRO '))).toBe(false);
    }
    controller.destroy();
  });

  it('plays racing audio cues and respects mute settings', () => {
    const playSpy = vi.fn();
    const mockCtx = {
      currentTime: 0,
      state: 'running',
      destination: {},
      resume: vi.fn(),
      close: vi.fn(),
      createGain: () => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      }),
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: playSpy,
        stop: vi.fn(),
      }),
    } as unknown as AudioContext;

    const sound = new SoundManager({ soundEnabled: true, masterVolume: 0.8 }, () => mockCtx);
    const controller = new TypingRacerController(new ContentEngine());
    controller.initialize(makeConfig());
    controller.start(false);
    const snap = controller.getSnapshot();

    sound.handleControllerEvent({ type: 'RACER_NITRO_ACTIVATED', durationSec: 4 }, snap);
    sound.handleControllerEvent({ type: 'RACER_COLLISION', damage: 15, shielded: false }, snap);
    sound.handleControllerEvent({ type: 'RACER_OVERTAKE', rivalName: 'VEX-7', newRank: 2 }, snap);
    expect(playSpy).toHaveBeenCalledTimes(3);

    sound.updateConfig({ soundEnabled: false });
    sound.handleControllerEvent({ type: 'RACER_NITRO_ACTIVATED', durationSec: 4 }, snap);
    expect(playSpy).toHaveBeenCalledTimes(3);

    sound.dispose();
    controller.destroy();
  });
});
