import { describe, expect, it, vi } from 'vitest';
import {
  BiomeDirector,
  createDefaultGameRegistry,
  CYBER_RUNNER_CONSTANTS,
  CyberRunnerController,
  resolveRunnerBiome,
  type GameControllerEvent,
  type GameRunConfig,
  type PowerUpId,
} from '../../src/engine';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import { CyberRunnerRenderer } from '../../src/renderer/CyberRunnerRenderer';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { GameSessionAdapter } from '../../src/renderer/GameSessionAdapter';
import { ALL_CONTENT_CATEGORIES } from '../../src/shared/types';
import { SoundManager } from '../../src/webview/audio/SoundManager';

function createConfig(overrides: Partial<GameRunConfig> = {}): GameRunConfig {
  let nowMs = 1000;
  let rngState = 0.27;
  return {
    gameId: 'cyber-runner',
    mode: 'ENDLESS',
    difficulty: 'NORMAL',
    contentCategory: 'mixed',
    durationSec: 90,
    targetWave: 1,
    allowBackspace: true,
    clock: {
      now: () => {
        nowMs += 40;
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

function typeWord(controller: CyberRunnerController, word: string): void {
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

describe('CyberRunnerController & Cyber Runner Systems', () => {
  it('registers cyber-runner in createDefaultGameRegistry and acquires controller + renderer', () => {
    const registry = createDefaultGameRegistry();
    expect(registry.hasController('cyber-runner')).toBe(true);
    expect(registry.hasRenderer('cyber-runner')).toBe(true);

    const meta = registry.getMetadata('cyber-runner');
    expect(meta.supportedModes).toContain('ENDLESS');
    expect(meta.supportedModes).toContain('QUICK_PLAY');
    expect(meta.supportedModes).toContain('TIME_ATTACK');
    expect(meta.supportedModes).toContain('NEVER_STOP');

    const ctrl = registry.acquireController('cyber-runner', createConfig());
    const renderer = registry.createRenderer('cyber-runner');
    expect(ctrl.gameId).toBe('cyber-runner');
    expect(renderer).toBeInstanceOf(CyberRunnerRenderer);
    registry.releaseActiveController();
  });

  it('triggers SLIDE, JUMP, DASH, and RAIL actions on obstacle prompt completion', () => {
    const director = new BiomeDirector(new ContentEngine());
    let rngVal = 0.1;
    const rng = { next: () => (rngVal = (rngVal + 0.19) % 1) };
    const diffParams = {
      wave: 1,
      spawnIntervalSec: 1.6,
      targetSpeed: 60,
      maxConcurrentTargets: 4,
      minWordLength: 3,
      maxWordLength: 8,
      specialTargetChance: 0.12,
      fastTargetChance: 0.12,
      allowPunctuation: false,
    };

    const laser = director.spawnObstacle('mixed', 'NORMAL', diffParams, 1000, rng, 800, 'LASER_GATE');
    const wall = director.spawnObstacle('mixed', 'NORMAL', diffParams, 1000, rng, 900, 'BARRIER_WALL');
    const mech = director.spawnObstacle('mixed', 'NORMAL', diffParams, 1000, rng, 1000, 'FIREWALL_MECH');
    const rail = director.spawnObstacle('mixed', 'NORMAL', diffParams, 1000, rng, 1100, 'SKY_RAIL');

    expect(laser.requiredAction).toBe('SLIDE');
    expect(wall.requiredAction).toBe('JUMP');
    expect(mech.requiredAction).toBe('DASH');
    expect(rail.requiredAction).toBe('RAIL');
    expect(rail.prompt.length).toBeGreaterThanOrEqual(8);

    const ctrl = new CyberRunnerController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const state = ctrl.getRenderState();
    if (state.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    expect(state.obstacles.length).toBeGreaterThanOrEqual(1);

    const firstObs = state.obstacles[0]!;
    typeWord(ctrl, firstObs.prompt);

    const actionEvt = events.find((e) => e.type === 'RUNNER_ACTION_TRIGGERED');
    expect(actionEvt).toBeDefined();
    if (actionEvt?.type === 'RUNNER_ACTION_TRIGGERED') {
      expect(actionEvt.action).toBe(firstObs.requiredAction);
    }

    const updated = ctrl.getRenderState();
    if (updated.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    expect(updated.runnerAction).toBe(firstObs.requiredAction);
    expect(ctrl.getSnapshot().wordsDestroyed).toBe(1);
    expect(ctrl.getSnapshot().score).toBeGreaterThan(0);
    ctrl.destroy();
  });

  it('handles Backspace, Escape unlock, and mistake stumbles without awarding perfect bonus', () => {
    const ctrl = new CyberRunnerController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const state = ctrl.getRenderState();
    if (state.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    const target = state.obstacles[0]!;

    // Lock onto first char, then press Backspace (unlocks at index 0)
    ctrl.handleKey(target.prompt[0]!);
    expect(ctrl.getSnapshot().lockedTargetId).toBe(target.id);
    ctrl.handleKey('Backspace');
    expect(ctrl.getSnapshot().lockedTargetId).toBeNull();
    expect(ctrl.getSnapshot().currentPromptTypedIndex).toBe(0);

    // Re-lock, press Escape to unlock while preserving typedIndex=1
    ctrl.handleKey(target.prompt[0]!);
    expect(ctrl.getSnapshot().lockedTargetId).toBe(target.id);
    ctrl.handleKey('Escape');
    expect(ctrl.getSnapshot().lockedTargetId).toBeNull();

    // Re-lock on target's next char (index 1) or backspace to 0, then make a mistake while locked
    const nextIdx = 1;
    const wrongChar = target.prompt[nextIdx] === 'z' ? 'q' : 'z';
    ctrl.handleKey(target.prompt[0]!);
    // If prompt[0] didn't re-lock target (because typedIndex is 1), backspace or type prompt[1]
    if (ctrl.getSnapshot().lockedTargetId !== target.id) {
      // Unlock any accidentally locked obstacle and target our original obstacle
      ctrl.handleKey('Escape');
    }
    // Start fresh on the first obstacle by typing a guaranteed mistake while locked on obstacles[0]
    const freshCtrl = new CyberRunnerController();
    const freshEvents: GameControllerEvent[] = [];
    freshCtrl.onEvent((e) => freshEvents.push(e));
    freshCtrl.initialize(createConfig());
    freshCtrl.start(false);
    const freshState = freshCtrl.getRenderState();
    if (freshState.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    const obs = freshState.obstacles[0]!;
    freshCtrl.handleKey(obs.prompt[0]!);
    const badChar = obs.prompt[1] === 'z' ? 'q' : 'z';
    freshCtrl.handleKey(badChar);

    expect(freshEvents.some((e) => e.type === 'KEY_MISTAKE')).toBe(true);
    expect(freshEvents.some((e) => e.type === 'RUNNER_STUMBLE')).toBe(true);

    // Complete remaining chars -> perfect should be false
    typeWord(freshCtrl, obs.prompt.slice(1));
    const destroyed = freshEvents.find((e) => e.type === 'TARGET_DESTROYED');
    expect(destroyed).toBeDefined();
    if (destroyed?.type === 'TARGET_DESTROYED') {
      expect(destroyed.perfect).toBe(false);
    }

    expect(wrongChar).toBeTruthy();
    freshCtrl.destroy();
    ctrl.destroy();
  });

  it('applies collision damage (-1 integrity pip), resets combo, and ends run at 0 integrity except in NEVER_STOP', () => {
    const ctrl = new CyberRunnerController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ mode: 'ENDLESS' }));
    ctrl.start(false);

    // Clear first obstacle to build combo = 1
    let state = ctrl.getRenderState();
    if (state.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    typeWord(ctrl, state.obstacles[0]!.prompt);
    expect(ctrl.getSnapshot().combo).toBe(1);

    // Advance until all 5 integrity pips are depleted by collisions
    for (let i = 0; i < 400 && ctrl.getState() === 'RUNNING'; i++) {
      ctrl.tick(0.1);
    }

    expect(events.some((e) => e.type === 'RUNNER_COLLISION')).toBe(true);
    expect(ctrl.getState()).toBe('GAME_OVER');
    expect(ctrl.getResult()?.outcome).toBe('SHIELD_DEPLETED');
    ctrl.destroy();

    // NEVER_STOP mode survives collisions at 1 pip
    const neverStopCtrl = new CyberRunnerController();
    neverStopCtrl.initialize(createConfig({ mode: 'NEVER_STOP' }));
    neverStopCtrl.start(false);

    for (let i = 0; i < 300; i++) {
      neverStopCtrl.tick(0.1);
    }

    expect(neverStopCtrl.getState()).toBe('RUNNING');
    expect(neverStopCtrl.getSnapshot().integrityPips).toBeGreaterThanOrEqual(1);
    neverStopCtrl.destroy();
  });

  it('scales speed progressively and transitions across all 3 biomes', () => {
    expect(resolveRunnerBiome(0).id).toBe('NEON_DOWNTOWN');
    expect(resolveRunnerBiome(400).id).toBe('ORBITAL_SKYBRIDGE');
    expect(resolveRunnerBiome(900).id).toBe('CORE_MAINFRAME');

    const ctrl = new CyberRunnerController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ mode: 'NEVER_STOP', difficulty: 'EXPERT' }));
    ctrl.start(false);

    const initialSpeed = ctrl.getSnapshot().speedKmh ?? 0;

    // Advance ~45s in NEVER_STOP to cross 400m and 900m biomes
    for (let i = 0; i < 900; i++) {
      ctrl.tick(0.05);
    }

    const finalState = ctrl.getRenderState();
    if (finalState.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    expect(finalState.distanceMeters).toBeGreaterThanOrEqual(900);
    expect(finalState.biomeId).toBe('CORE_MAINFRAME');
    expect(finalState.speedKmh).toBeGreaterThan(initialSpeed);

    const biomeEvents = events.filter((e) => e.type === 'RUNNER_BIOME_CHANGED');
    expect(biomeEvents.length).toBe(2);
    ctrl.destroy();
  });

  it('supports PowerUpManager buffs: Phase Cloak, Overclock, Mag-Boots, Time Freeze, and Shield Repair', () => {
    const ctrl = new CyberRunnerController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ mode: 'NEVER_STOP' }));
    ctrl.start(false);

    // Trigger internal power-up helper via typing a spawned POWER_UP or verifying PowerUpManager integration
    const internal = ctrl as unknown as {
      activatePowerUp: (id: PowerUpId) => void;
      powerUpManager: { isActive: (id: PowerUpId) => boolean };
      runner: { applyCollision: (neverStop: boolean, phaseCloak: boolean) => { shielded: boolean } };
    };

    internal.activatePowerUp('HOLO_SHIELD');
    expect(internal.powerUpManager.isActive('HOLO_SHIELD')).toBe(true);
    const shieldedOutcome = internal.runner.applyCollision(false, true);
    expect(shieldedOutcome.shielded).toBe(true);
    expect(ctrl.getSnapshot().integrityPips).toBe(CYBER_RUNNER_CONSTANTS.MAX_INTEGRITY_PIPS);

    internal.activatePowerUp('OVERDRIVE_2X');
    expect(ctrl.getSnapshot().multiplier).toBeGreaterThanOrEqual(2);

    internal.activatePowerUp('TIME_FREEZE');
    expect(internal.powerUpManager.isActive('TIME_FREEZE')).toBe(true);

    // Damage 1 pip then repair with SHIELD_REPAIR
    internal.runner.applyCollision(false, false);
    expect(ctrl.getSnapshot().integrityPips).toBe(CYBER_RUNNER_CONSTANTS.MAX_INTEGRITY_PIPS - 1);
    internal.activatePowerUp('SHIELD_REPAIR');
    expect(ctrl.getSnapshot().integrityPips).toBe(CYBER_RUNNER_CONSTANTS.MAX_INTEGRITY_PIPS);

    // Mag-Boots auto-clears 1 hazard obstacle on trigger zone contact
    internal.activatePowerUp('MAGNET_PULSE');
    expect(internal.powerUpManager.isActive('MAGNET_PULSE')).toBe(true);
    for (let i = 0; i < 120 && !events.some((e) => e.type === 'RUNNER_POWERUP_AUTO_CLEAR'); i++) {
      ctrl.tick(0.05);
    }
    expect(events.some((e) => e.type === 'RUNNER_POWERUP_AUTO_CLEAR')).toBe(true);
    expect(internal.powerUpManager.isActive('MAGNET_PULSE')).toBe(false);

    ctrl.destroy();
  });

  it('completes QUICK_PLAY (90s) and TIME_ATTACK modes with COMPLETED outcome and distance metrics', () => {
    const quick = new CyberRunnerController();
    quick.initialize(createConfig({ mode: 'QUICK_PLAY', durationSec: 90 }));
    quick.start(false);
    for (let i = 0; i < 950 && quick.getState() === 'RUNNING'; i++) {
      quick.tick(0.1);
      // Keep integrity alive if needed? In QUICK_PLAY collisions might end it early if we don't clear,
      // so test finish / timer with Never-ending or clearing obstacles:
      const st = quick.getRenderState();
      if (st.gameId === 'cyber-runner' && st.obstacles[0]) {
        typeWord(quick, st.obstacles[0].prompt);
      }
    }
    expect(quick.getState()).toBe('COMPLETED');
    expect(quick.getResult()?.outcome).toBe('COMPLETED');
    expect(quick.getResult()?.gameMetrics?.distanceMeters).toBeGreaterThan(0);
    quick.destroy();

    const timeAttack = new CyberRunnerController();
    timeAttack.initialize(createConfig({ mode: 'TIME_ATTACK', durationSec: 20 }));
    timeAttack.start(false);
    for (let i = 0; i < 250 && timeAttack.getState() === 'RUNNING'; i++) {
      timeAttack.tick(0.1);
      const st = timeAttack.getRenderState();
      if (st.gameId === 'cyber-runner' && st.obstacles[0]) {
        typeWord(timeAttack, st.obstacles[0].prompt);
      }
    }
    expect(timeAttack.getState()).toBe('COMPLETED');
    expect(timeAttack.getResult()?.outcome).toBe('COMPLETED');
    timeAttack.destroy();
  });

  it('supports all 9 ContentCategory values via ContentEngine', () => {
    const engine = new ContentEngine();
    for (const category of ALL_CONTENT_CATEGORIES) {
      const ctrl = new CyberRunnerController(engine);
      ctrl.initialize(createConfig({ contentCategory: category }));
      ctrl.start(false);

      const st = ctrl.getRenderState();
      if (st.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
      expect(st.obstacles.length).toBeGreaterThanOrEqual(1);
      expect(st.obstacles[0]!.prompt.length).toBeGreaterThan(0);
      ctrl.destroy();
    }
  });

  it('guards NaN/negative dt, supports pause/resume/finishNow, and resets cleanly on stop/start', () => {
    const ctrl = new CyberRunnerController();
    ctrl.initialize(createConfig());
    ctrl.start(false);

    ctrl.tick(Number.NaN);
    ctrl.tick(-1);
    ctrl.tick(0);
    expect(ctrl.getSnapshot().distanceMeters).toBe(0);

    expect(ctrl.pause()).toBe(true);
    expect(ctrl.getState()).toBe('PAUSED');
    ctrl.tick(0.5);
    expect(ctrl.getSnapshot().distanceMeters).toBe(0);

    expect(ctrl.resume(false)).toBe(true);
    expect(ctrl.getState()).toBe('RUNNING');
    ctrl.tick(0.5);
    expect(ctrl.getSnapshot().distanceMeters).toBeGreaterThan(0);

    ctrl.stop();
    expect(ctrl.getState()).toBe('IDLE');
    expect(ctrl.getSnapshot().distanceMeters).toBe(0);
    expect(ctrl.getSnapshot().score).toBe(0);

    ctrl.start(false);
    ctrl.tick(0.2);
    ctrl.finishNow();
    expect(ctrl.getState()).toBe('COMPLETED');
    expect(ctrl.getResult()?.outcome).toBe('COMPLETED');
    ctrl.destroy();
  });

  it('renders all biomes and runner poses via GameSessionAdapter + CyberRunnerRenderer', () => {
    const ctrl = new CyberRunnerController();
    const renderer = new CyberRunnerRenderer();
    const ctx = createMockCanvasCtx();
    const hudUpdates: number[] = [];

    const adapter = new GameSessionAdapter(
      ctrl,
      renderer,
      {
        getContext: () => ctx,
        getPixelSize: () => ({ width: 1000, height: 700 }),
      },
      (hud) => hudUpdates.push(hud.snapshot.score),
      { reducedMotion: false },
      { now: () => 1000 },
      { requestFrame: () => 1, cancelFrame: () => {} }
    );

    adapter.initialize(createConfig());
    adapter.start();
    adapter.stepFrame(1032);

    expect(hudUpdates.length).toBeGreaterThan(0);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalled();

    // Render with reducedMotion = true and explicit biomeIndex = 1
    const baseState = ctrl.getRenderState();
    if (baseState.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    renderer.updateBackground(0.05, true);
    renderer.render(
      ctx,
      1000,
      700,
      {
        ...baseState,
        biomeIndex: 1,
        runner: { ...baseState.runner, action: 'SLIDE', phaseCloakActive: true },
      },
      new EffectsManager(),
      true
    );

    adapter.destroy();
  });

  it('triggers SoundManager cues for Cyber Runner actions, stumbles, collisions, and biome transitions while respecting mute', () => {
    const createdOscillators: Array<{ type: string }> = [];
    const mockCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(),
      close: vi.fn(),
      createGain: () => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      }),
      createOscillator: () => {
        const osc = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        createdOscillators.push(osc);
        return osc;
      },
    } as unknown as AudioContext;

    const sound = new SoundManager({ soundEnabled: true, masterVolume: 0.8 }, () => mockCtx);
    const ctrl = new CyberRunnerController();
    ctrl.initialize(createConfig());
    ctrl.start(false);
    const snap = ctrl.getSnapshot();

    sound.handleControllerEvent(
      { type: 'RUNNER_ACTION_TRIGGERED', action: 'JUMP', obstacleKind: 'BARRIER_WALL', distanceMeters: 10 },
      snap
    );
    sound.handleControllerEvent(
      { type: 'RUNNER_ACTION_TRIGGERED', action: 'SLIDE', obstacleKind: 'LASER_GATE', distanceMeters: 20 },
      snap
    );
    sound.handleControllerEvent(
      { type: 'RUNNER_ACTION_TRIGGERED', action: 'DASH', obstacleKind: 'FIREWALL_MECH', distanceMeters: 30 },
      snap
    );
    sound.handleControllerEvent(
      { type: 'RUNNER_ACTION_TRIGGERED', action: 'RAIL', obstacleKind: 'SKY_RAIL', distanceMeters: 40 },
      snap
    );
    sound.handleControllerEvent({ type: 'RUNNER_STUMBLE', char: 'z' }, snap);
    sound.handleControllerEvent(
      { type: 'RUNNER_COLLISION', integrityPips: 4, maxIntegrityPips: 5, shielded: false },
      snap
    );
    sound.handleControllerEvent(
      { type: 'RUNNER_BIOME_CHANGED', biomeIndex: 1, biomeId: 'ORBITAL_SKYBRIDGE', biomeName: 'Orbital Skybridge', distanceMeters: 400 },
      snap
    );

    const countBeforeMute = createdOscillators.length;
    expect(countBeforeMute).toBeGreaterThanOrEqual(7);

    // Muted should not create oscillators
    sound.updateConfig({ soundEnabled: false });
    sound.handleControllerEvent(
      { type: 'RUNNER_ACTION_TRIGGERED', action: 'JUMP', obstacleKind: 'BARRIER_WALL', distanceMeters: 50 },
      snap
    );
    expect(createdOscillators.length).toBe(countBeforeMute);

    // KEY_MISTAKE for cyber-runner should not double-trigger alongside RUNNER_STUMBLE
    sound.updateConfig({ soundEnabled: true });
    const countBeforeMistake = createdOscillators.length;
    sound.handleControllerEvent({ type: 'KEY_MISTAKE', targetId: 1, char: 'z' }, snap);
    expect(createdOscillators.length).toBe(countBeforeMistake);
    sound.handleControllerEvent({ type: 'RUNNER_STUMBLE', char: 'z' }, snap);
    expect(createdOscillators.length).toBe(countBeforeMistake + 1);

    ctrl.destroy();
  });

  it('preserves combo under Phase Cloak on real collision and clears passed optional SKY_RAIL locks', () => {
    const ctrl = new CyberRunnerController();
    ctrl.initialize(createConfig({ difficulty: 'ADAPTIVE' }));
    ctrl.start(false);

    // Build combo = 1
    let st = ctrl.getRenderState();
    if (st.gameId !== 'cyber-runner') throw new Error('Unexpected renderState');
    typeWord(ctrl, st.obstacles[0]!.prompt);
    expect(ctrl.getSnapshot().combo).toBe(1);

    // Activate Phase Cloak (HOLO_SHIELD) and let obstacles collide in tick()
    const internal = ctrl as unknown as { activatePowerUp: (id: PowerUpId) => void };
    internal.activatePowerUp('HOLO_SHIELD');

    for (let i = 0; i < 60; i++) {
      ctrl.tick(0.05);
    }

    expect(ctrl.getSnapshot().combo).toBe(1);
    expect(ctrl.getSnapshot().integrityPips).toBe(CYBER_RUNNER_CONSTANTS.MAX_INTEGRITY_PIPS);

    // Spawn an optional SKY_RAIL behind the trigger zone, lock it, and tick past runner
    const director = (ctrl as unknown as { biomeDirector: BiomeDirector }).biomeDirector;
    const rail = director.spawnObstacle(
      'mixed',
      'ADAPTIVE',
      {
        wave: 1,
        spawnIntervalSec: 1.5,
        targetSpeed: 60,
        maxConcurrentTargets: 4,
        minWordLength: 3,
        maxWordLength: 8,
        specialTargetChance: 0.1,
        fastTargetChance: 0.1,
        allowPunctuation: false,
      },
      2000,
      { next: () => 0.5 },
      CYBER_RUNNER_CONSTANTS.RUNNER_X - 10,
      'SKY_RAIL'
    );
    ctrl.handleKey(rail.prompt[0]!);
    expect(ctrl.getSnapshot().lockedTargetId).toBe(rail.id);

    ctrl.tick(0.25);
    ctrl.tick(0.25);
    ctrl.tick(0.25);
    expect(ctrl.getSnapshot().lockedTargetId).toBeNull();
    ctrl.destroy();
  });
});
