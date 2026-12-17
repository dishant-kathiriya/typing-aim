import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultGameRegistry,
  SPACE_SURVIVAL_CONSTANTS,
  SpaceSurvivalController,
  SpaceWaveDirector,
  type GameControllerEvent,
  type GameRunConfig,
  type PowerUpId,
} from '../../src/engine';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { GameSessionAdapter } from '../../src/renderer/GameSessionAdapter';
import { SpaceSurvivalRenderer } from '../../src/renderer/SpaceSurvivalRenderer';
import { ALL_CONTENT_CATEGORIES } from '../../src/shared/types';
import { SoundManager } from '../../src/webview/audio/SoundManager';

function createConfig(overrides: Partial<GameRunConfig> = {}): GameRunConfig {
  let nowMs = 1000;
  let rngState = 0.31;
  return {
    gameId: 'space-survival',
    mode: 'WAVE_CHALLENGE',
    difficulty: 'NORMAL',
    contentCategory: 'mixed',
    durationSec: 90,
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

function typeWord(controller: SpaceSurvivalController, word: string): void {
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

describe('SpaceSurvivalController & Space Survival Systems', () => {
  it('registers space-survival in createDefaultGameRegistry and acquires controller + renderer', () => {
    const registry = createDefaultGameRegistry();
    expect(registry.hasController('space-survival')).toBe(true);
    expect(registry.hasRenderer('space-survival')).toBe(true);

    const meta = registry.getMetadata('space-survival');
    expect(meta.supportedModes).toContain('ENDLESS');
    expect(meta.supportedModes).toContain('WAVE_CHALLENGE');
    expect(meta.supportedModes).toContain('QUICK_PLAY');
    expect(meta.supportedModes).toContain('NEVER_STOP');

    const ctrl = registry.acquireController('space-survival', createConfig());
    const renderer = registry.createRenderer('space-survival');
    expect(ctrl.gameId).toBe('space-survival');
    expect(renderer).toBeInstanceOf(SpaceSurvivalRenderer);
    registry.releaseActiveController();
  });

  it('spawns threats, fires thruster-assisted plasma projectiles, and destroys threats on prompt completion', () => {
    const ctrl = new SpaceSurvivalController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const renderState = ctrl.getRenderState();
    expect(renderState.gameId).toBe('space-survival');
    if (renderState.gameId !== 'space-survival') throw new Error('Unexpected renderState');

    expect(renderState.threats.length).toBeGreaterThanOrEqual(1);
    const firstThreat = renderState.threats[0]!;

    typeWord(ctrl, firstThreat.prompt);
    ctrl.tick(0.05);

    expect(events.some((e) => e.type === 'PROJECTILE_SPAWNED')).toBe(true);
    expect(events.some((e) => e.type === 'TARGET_DESTROYED')).toBe(true);
    expect(ctrl.getSnapshot().wordsDestroyed).toBeGreaterThanOrEqual(1);
    expect(ctrl.getSnapshot().score).toBeGreaterThan(0);
    ctrl.destroy();
  });

  it('splits large asteroids into 2 mini-asteroids on HARD and EXPERT difficulties', () => {
    const director = new SpaceWaveDirector(new ContentEngine());
    const events: GameControllerEvent[] = [];
    const ctrl = new SpaceSurvivalController();
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig({ difficulty: 'HARD' }));
    ctrl.start(false);

    // Spawn a deterministic ASTEROID_LARGE via director unit test
    let rngVal = 0.25;
    const rng = { next: () => (rngVal = (rngVal + 0.17) % 1) };
    const parent = director.spawnNextThreat(
      'mixed',
      'HARD',
      {
        wave: 1,
        spawnIntervalSec: 1.5,
        targetSpeed: 60,
        maxConcurrentTargets: 6,
        minWordLength: 5,
        maxWordLength: 8,
        specialTargetChance: 0.1,
        fastTargetChance: 0.2,
        allowPunctuation: false,
      },
      1000,
      rng,
      500,
      360,
      'S',
      'ASTEROID_LARGE'
    );

    const children = director.splitLargeAsteroid(parent, 'mixed', 'HARD', 1200, rng, 500, 360, 'S');
    expect(children).toHaveLength(2);
    expect(children[0]!.kind).toBe('ASTEROID_MINI');
    expect(children[1]!.kind).toBe('ASTEROID_MINI');

    // Should NOT split on NORMAL
    const noSplit = director.splitLargeAsteroid(
      parent,
      'mixed',
      'NORMAL',
      1200,
      rng,
      500,
      360,
      'S'
    );
    expect(noSplit).toHaveLength(0);
    ctrl.destroy();
  });

  it('executes Ability Slot prompts: Shield Recharge (+25%), EMP Nova, and Afterburner Dodge', () => {
    const ctrl = new SpaceSurvivalController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    // Damage ship shield first by advancing ticks until a threat hits, then verify Shield Recharge (+25%)
    for (let i = 0; i < 80 && ctrl.getSnapshot().shieldPct === 100; i++) {
      ctrl.tick(0.25);
    }
    const damagedShield = ctrl.getSnapshot().shieldPct;
    expect(damagedShield).toBeLessThan(100);

    // 1. Complete lowercase 'shield up'
    let state = ctrl.getRenderState();
    if (state.gameId !== 'space-survival') throw new Error('Unexpected renderState');
    expect(state.ability.abilityId).toBe('SHIELD_RECHARGE');
    expect(state.ability.prompt).toBe('shield up');
    typeWord(ctrl, 'shield up');
    expect(
      events.some(
        (e) => e.type === 'SPACE_ABILITY_ACTIVATED' && e.abilityId === 'SHIELD_RECHARGE'
      )
    ).toBe(true);
    expect(ctrl.getSnapshot().shieldPct).toBe(Math.min(100, damagedShield + 25));

    // Wait out ability cooldown (2.5s)
    for (let i = 0; i < 30; i++) {
      ctrl.tick(0.1);
    }

    // 2. Complete lowercase 'emp blast'
    state = ctrl.getRenderState();
    if (state.gameId !== 'space-survival') throw new Error('Unexpected renderState');
    expect(state.ability.abilityId).toBe('EMP_NOVA');
    expect(state.ability.prompt).toBe('emp blast');
    typeWord(ctrl, 'emp blast');
    expect(
      events.some((e) => e.type === 'SPACE_ABILITY_ACTIVATED' && e.abilityId === 'EMP_NOVA')
    ).toBe(true);

    // Wait out cooldown again
    for (let i = 0; i < 30; i++) {
      ctrl.tick(0.1);
    }

    // 3. Complete lowercase 'warp dodge' (Afterburner Dodge)
    state = ctrl.getRenderState();
    if (state.gameId !== 'space-survival') throw new Error('Unexpected renderState');
    expect(state.ability.abilityId).toBe('AFTERBURNER_DODGE');
    expect(state.ability.prompt).toBe('warp dodge');
    const prevX = state.ship.x;
    const prevY = state.ship.y;
    typeWord(ctrl, 'warp dodge');
    expect(
      events.some(
        (e) => e.type === 'SPACE_ABILITY_ACTIVATED' && e.abilityId === 'AFTERBURNER_DODGE'
      )
    ).toBe(true);

    ctrl.tick(0.2);
    const afterDodge = ctrl.getRenderState();
    if (afterDodge.gameId !== 'space-survival') throw new Error('Unexpected renderState');
    expect(afterDodge.ship.invulnerable).toBe(true);
    expect(
      Math.hypot(afterDodge.ship.x - prevX, afterDodge.ship.y - prevY)
    ).toBeGreaterThan(1);

    ctrl.destroy();
  });

  it('supports weapon upgrades from Single Blaster up to Auto-Turret Drone', () => {
    const ctrl = new SpaceSurvivalController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    // Access internal waveDirector via typing UPGRADE_BEACONs spawned cleanly
    // We can verify upgrade progression by using ShipSystems directly + controller integration
    const initial = ctrl.getRenderState();
    if (initial.gameId !== 'space-survival') throw new Error('Unexpected renderState');
    expect(initial.ship.weaponUpgrade).toBe('SINGLE_BLASTER');
    expect(initial.ship.weaponTier).toBe(1);

    // Spawn and complete 3 UPGRADE_BEACONs on the director inside controller
    const director = (ctrl as unknown as { waveDirector: SpaceWaveDirector }).waveDirector;
    const rng = { next: () => 0.42 };
    const diffParams = {
      wave: 1,
      spawnIntervalSec: 1.5,
      targetSpeed: 40,
      maxConcurrentTargets: 6,
      minWordLength: 5,
      maxWordLength: 8,
      specialTargetChance: 0.1,
      fastTargetChance: 0.2,
      allowPunctuation: false,
    };

    const expectedUpgrades = ['DUAL_BLASTERS', 'SPREAD_CANNON', 'AUTO_TURRET_DRONE'] as const;
    for (let i = 0; i < expectedUpgrades.length; i++) {
      // Clear existing threats so no first-char collisions
      director.getMutableThreats().length = 0;
      const beacon = director.spawnNextThreat(
        'mixed',
        'NORMAL',
        diffParams,
        2000 + i * 100,
        rng,
        500,
        360,
        'S',
        'UPGRADE_BEACON'
      );
      typeWord(ctrl, beacon.prompt);
      const state = ctrl.getRenderState();
      if (state.gameId !== 'space-survival') throw new Error('Unexpected renderState');
      expect(state.ship.weaponUpgrade).toBe(expectedUpgrades[i]);
      expect(state.ship.weaponTier).toBe(i + 2);
    }

    // At Tier 4, ticking for AUTO_TURRET_INTERVAL_SEC triggers auto-turret drone fire
    director.spawnNextThreat(
      'mixed',
      'NORMAL',
      diffParams,
      3000,
      rng,
      500,
      360,
      'S',
      'ASTEROID_MINI'
    );
    const beforeSpawned = events.filter((e) => e.type === 'PROJECTILE_SPAWNED').length;
    for (let i = 0; i < 35; i++) {
      ctrl.tick(0.1);
    }
    const afterSpawned = events.filter((e) => e.type === 'PROJECTILE_SPAWNED').length;
    expect(afterSpawned).toBeGreaterThan(beforeSpawned);

    ctrl.destroy();
  });

  it('activates PowerUpManager buffs when POWER_UP threats are completed', () => {
    const ctrl = new SpaceSurvivalController();
    const events: GameControllerEvent[] = [];
    ctrl.onEvent((e) => events.push(e));
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const director = (ctrl as unknown as { waveDirector: SpaceWaveDirector }).waveDirector;
    const diffParams = {
      wave: 1,
      spawnIntervalSec: 1.5,
      targetSpeed: 40,
      maxConcurrentTargets: 6,
      minWordLength: 4,
      maxWordLength: 7,
      specialTargetChance: 0.1,
      fastTargetChance: 0.2,
      allowPunctuation: false,
    };

    const timedPowerUps: PowerUpId[] = ['OVERDRIVE_2X', 'RAPID_CANNON', 'TIME_FREEZE', 'MAGNET_PULSE'];
    for (const pid of timedPowerUps) {
      director.getMutableThreats().length = 0;
      const pod = director.spawnNextThreat(
        'mixed',
        'NORMAL',
        diffParams,
        2500,
        { next: () => 0.5 },
        500,
        360,
        'S',
        'POWER_UP'
      );
      pod.powerUpId = pid;
      typeWord(ctrl, pod.prompt);
      expect(events.some((e) => e.type === 'POWERUP_ACTIVATED' && e.powerUpId === pid)).toBe(true);
    }

    const snap = ctrl.getSnapshot();
    expect((snap.activePowerUps ?? []).length).toBeGreaterThanOrEqual(4);
    ctrl.destroy();
  });

  it('ends with HULL_DESTROYED in ENDLESS when shield and hull pips are depleted, and never ends in NEVER_STOP', () => {
    // 1. ENDLESS -> HULL_DESTROYED
    const endless = new SpaceSurvivalController();
    endless.initialize(createConfig({ mode: 'ENDLESS', difficulty: 'EXPERT' }));
    endless.start(false);

    for (let i = 0; i < 600 && endless.getState() === 'RUNNING'; i++) {
      endless.tick(0.25);
    }
    expect(endless.getState()).toBe('GAME_OVER');
    expect(endless.getResult()?.outcome).toBe('HULL_DESTROYED');
    endless.destroy();

    // 2. NEVER_STOP -> stays RUNNING even under sustained collisions
    const neverStop = new SpaceSurvivalController();
    neverStop.initialize(createConfig({ mode: 'NEVER_STOP', difficulty: 'EXPERT' }));
    neverStop.start(false);

    for (let i = 0; i < 400; i++) {
      neverStop.tick(0.25);
    }
    expect(neverStop.getState()).toBe('RUNNING');
    expect(neverStop.getSnapshot().lives).toBeGreaterThanOrEqual(1);
    neverStop.destroy();
  });

  it('completes QUICK_PLAY after durationSec and WAVE_CHALLENGE after targetWave', () => {
    // QUICK_PLAY
    const qp = new SpaceSurvivalController();
    qp.initialize(createConfig({ mode: 'QUICK_PLAY', durationSec: 15 }));
    qp.start(false);

    for (let i = 0; i < 80 && qp.getState() === 'RUNNING'; i++) {
      qp.tick(0.25);
    }
    expect(qp.getState()).toBe('COMPLETED');
    expect(qp.getResult()?.outcome).toBe('COMPLETED');
    qp.destroy();

    // WAVE_CHALLENGE
    const wc = new SpaceSurvivalController();
    wc.initialize(createConfig({ mode: 'WAVE_CHALLENGE', targetWave: 1 }));
    wc.start(false);

    // Clear all threats in wave 1
    let safety = 0;
    while (wc.getState() === 'RUNNING' && safety < 100) {
      safety++;
      const state = wc.getRenderState();
      if (state.gameId !== 'space-survival') break;
      if (state.threats.length > 0) {
        typeWord(wc, state.threats[0]!.prompt);
      }
      wc.tick(0.25);
    }
    expect(wc.getState()).toBe('COMPLETED');
    expect(wc.getResult()?.outcome).toBe('COMPLETED');
    wc.destroy();
  });

  it('supports all 9 ContentCategory values via ContentEngine', () => {
    const contentEngine = new ContentEngine();
    for (const category of ALL_CONTENT_CATEGORIES) {
      const ctrl = new SpaceSurvivalController(contentEngine);
      ctrl.initialize(createConfig({ contentCategory: category }));
      ctrl.start(false);
      const state = ctrl.getRenderState();
      expect(state.gameId).toBe('space-survival');
      if (state.gameId === 'space-survival') {
        expect(state.threats.length).toBeGreaterThanOrEqual(1);
        expect(state.threats[0]!.prompt.length).toBeGreaterThan(0);
      }
      ctrl.destroy();
    }
  });

  it('resets state cleanly on stop()/start(), supports pause/resume/finishNow, and guards against NaN dt', () => {
    const ctrl = new SpaceSurvivalController();
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const state = ctrl.getRenderState();
    if (state.gameId !== 'space-survival') throw new Error('Unexpected renderState');
    typeWord(ctrl, state.threats[0]!.prompt);
    ctrl.tick(0.5);
    expect(ctrl.getSnapshot().score).toBeGreaterThan(0);

    // NaN / negative dt safety
    const scoreBefore = ctrl.getSnapshot().score;
    ctrl.tick(Number.NaN);
    ctrl.tick(-1);
    ctrl.tick(Infinity);
    expect(ctrl.getSnapshot().score).toBe(scoreBefore);

    // Pause / Resume
    expect(ctrl.pause()).toBe(true);
    expect(ctrl.getState()).toBe('PAUSED');
    expect(ctrl.resume(false)).toBe(true);
    expect(ctrl.getState()).toBe('RUNNING');

    // Stop resets score & elapsedSec
    ctrl.stop();
    expect(ctrl.getState()).toBe('IDLE');
    expect(ctrl.getSnapshot().score).toBe(0);
    expect(ctrl.getSnapshot().elapsedSec).toBe(0);

    // Restart + finishNow
    ctrl.start(false);
    expect(ctrl.getState()).toBe('RUNNING');
    ctrl.finishNow();
    expect(ctrl.getState()).toBe('COMPLETED');
    expect(ctrl.getResult()?.outcome).toBe('COMPLETED');
    ctrl.destroy();
  });

  it('renders starfield, starship, threats, projectiles, and Space HUD via SpaceSurvivalRenderer', () => {
    const ctrl = new SpaceSurvivalController();
    ctrl.initialize(createConfig());
    ctrl.start(false);

    const renderer = new SpaceSurvivalRenderer();
    const effects = new EffectsManager();
    const ctx = createMockCanvasCtx();

    renderer.updateBackground(0.1, false);
    renderer.updateBackground(Number.NaN, false);
    renderer.render(ctx, 1000, 700, ctrl.getRenderState(), effects, false);

    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.arc).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalled();

    const texts = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(texts.some((t) => t.includes('SECTOR WAVE'))).toBe(true);
    expect(texts.some((t) => t.includes('SHIELD'))).toBe(true);
    expect(texts.some((t) => t.includes('ABILITY:'))).toBe(true);

    ctrl.destroy();
  });

  it('plays Space Survival audio cues in SoundManager and respects mute/volume settings', () => {
    const createdOscillators: Array<{ start: ReturnType<typeof vi.fn> }> = [];
    const gainNode = {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    const mockAudioCtx = {
      currentTime: 0,
      state: 'running',
      destination: {},
      createGain: vi.fn(() => gainNode),
      createOscillator: vi.fn(() => {
        const osc = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        createdOscillators.push(osc);
        return osc;
      }),
      resume: vi.fn(),
      close: vi.fn(),
    } as unknown as AudioContext;

    const sound = new SoundManager(
      { soundEnabled: true, musicEnabled: false, masterVolume: 0.8 },
      () => mockAudioCtx
    );

    const ctrl = new SpaceSurvivalController();
    ctrl.initialize(createConfig());
    const snap = ctrl.getSnapshot();

    sound.handleControllerEvent(
      { type: 'KEY_HIT', targetId: 1, char: 'a', typedIndex: 1 },
      snap
    );
    sound.handleControllerEvent(
      { type: 'SPACE_ABILITY_ACTIVATED', abilityId: 'EMP_NOVA', label: 'EMP Nova' },
      snap
    );
    sound.handleControllerEvent(
      { type: 'SPACE_ABILITY_ACTIVATED', abilityId: 'AFTERBURNER_DODGE', label: 'Afterburner Dodge' },
      snap
    );
    sound.handleControllerEvent(
      { type: 'SPACE_SHIELD_RECHARGED', amountPct: 25, shieldPct: 100 },
      snap
    );
    sound.handleControllerEvent(
      { type: 'SPACE_ASTEROID_SPLIT', x: 200, y: 200, childCount: 2 },
      snap
    );
    sound.handleControllerEvent(
      { type: 'SPACE_HULL_HIT', damagePct: 25, hullPct: 75, shieldPct: 0, evaded: false, shieldAbsorbed: false },
      snap
    );

    const countBeforeMute = createdOscillators.length;
    expect(countBeforeMute).toBeGreaterThanOrEqual(6);

    // Mute should suppress new oscillator playback
    sound.updateConfig({ soundEnabled: false });
    sound.handleControllerEvent(
      { type: 'SPACE_ABILITY_ACTIVATED', abilityId: 'SHIELD_RECHARGE', label: 'Deflector Shield Recharge' },
      snap
    );
    expect(createdOscillators.length).toBe(countBeforeMute);

    sound.dispose();
    ctrl.destroy();
  });

  it('does not grant free upgrades when UPGRADE_BEACON hits ship untyped, supports Backspace/Escape, and integrates with GameSessionAdapter', () => {
    const ctrl = new SpaceSurvivalController();
    ctrl.initialize(createConfig());

    // finishNow() while IDLE should be a no-op
    ctrl.finishNow();
    expect(ctrl.getState()).toBe('IDLE');
    expect(ctrl.getResult()).toBeNull();

    ctrl.start(false);
    const director = (ctrl as unknown as { waveDirector: SpaceWaveDirector }).waveDirector;
    director.getMutableThreats().length = 0;
    const beacon = director.spawnNextThreat(
      'mixed',
      'NORMAL',
      {
        wave: 1,
        spawnIntervalSec: 1.5,
        targetSpeed: 60,
        maxConcurrentTargets: 6,
        minWordLength: 5,
        maxWordLength: 8,
        specialTargetChance: 0.1,
        fastTargetChance: 0.2,
        allowPunctuation: false,
      },
      2000,
      { next: () => 0.4 },
      500,
      370,
      's',
      'UPGRADE_BEACON'
    );
    // Move beacon onto ship so it collides without being typed
    beacon.x = 500;
    beacon.y = 370;
    ctrl.tick(0.05);
    expect(ctrl.getSnapshot().weaponUpgrade).toBe('SINGLE_BLASTER');
    expect(ctrl.getSnapshot().wordsDestroyed).toBe(0);

    // Backspace & Escape unlock
    const target = director.spawnNextThreat(
      'mixed',
      'NORMAL',
      {
        wave: 1,
        spawnIntervalSec: 1.5,
        targetSpeed: 40,
        maxConcurrentTargets: 6,
        minWordLength: 5,
        maxWordLength: 8,
        specialTargetChance: 0.1,
        fastTargetChance: 0.2,
        allowPunctuation: false,
      },
      2100,
      { next: () => 0.2 },
      500,
      370,
      's',
      'ASTEROID_MINI'
    );
    ctrl.handleKey(target.prompt[0]!);
    expect(ctrl.getSnapshot().lockedTargetId).toBe(target.id);
    ctrl.handleKey('Backspace');
    ctrl.handleKey('Escape');
    expect(ctrl.getSnapshot().lockedTargetId).toBeNull();

    // GameSessionAdapter integration
    GameSessionAdapter.resetActiveAdapterForTests();
    const ctx = createMockCanvasCtx();
    const hudUpdates: number[] = [];
    const adapter = new GameSessionAdapter(
      ctrl,
      new SpaceSurvivalRenderer(),
      {
        getContext: () => ctx,
        getPixelSize: () => ({ width: 1000, height: 700 }),
      },
      (hud) => hudUpdates.push(hud.snapshot.score),
      {},
      { now: () => 1000 },
      { requestFrame: () => 1, cancelFrame: () => {} }
    );
    adapter.start();
    expect(GameSessionAdapter.getActiveAdapter()).toBe(adapter);
    adapter.stepFrame(1016);
    expect(ctx.fillText).toHaveBeenCalled();
    expect(hudUpdates.length).toBeGreaterThan(0);
    adapter.destroy();
    GameSessionAdapter.resetActiveAdapterForTests();
  });
});
