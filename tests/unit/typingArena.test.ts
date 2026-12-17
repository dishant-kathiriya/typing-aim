import { afterEach, describe, expect, it } from 'vitest';
import type { FrameScheduler } from '../../src/engine/core/GameLoop';
import type { GameControllerEvent, GameRunConfig } from '../../src/engine/core/IGameController';
import {
  TypingArenaController,
  computeAmmoTierForCombo,
} from '../../src/engine/games/typing-arena/TypingArenaController';
import { createDefaultGameRegistry } from '../../src/engine/registry/createDefaultGameRegistry';
import { WordBank } from '../../src/engine/words/WordBank';
import { StorageService, type MementoLike } from '../../src/extension/storage/StorageService';
import type { ArenaSurface } from '../../src/renderer/ArenaAdapter';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { GameSessionAdapter, type GameHudUiState } from '../../src/renderer/GameSessionAdapter';
import { TypingArenaRenderer } from '../../src/renderer/TypingArenaRenderer';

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
    quadraticCurveTo: () => {},
    arc: () => {},
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillRect: () => {},
    fillText: (text: string) => calls.push(`text:${text}`),
    measureText: (text: string) => ({ width: text.length * 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}

function createMemoryMemento(): MementoLike {
  const store = new Map<string, unknown>();
  return {
    get: <T>(key: string, defaultValue?: T) =>
      store.has(key) ? (store.get(key) as T) : (defaultValue as T),
    update: async (key: string, value: unknown) => {
      store.set(key, value);
    },
  };
}

function createManualScheduler(): FrameScheduler & { flushNext: (now?: number) => void; pendingCount: () => number } {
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

function makeConfig(overrides: Partial<GameRunConfig> = {}): GameRunConfig {
  return {
    gameId: 'typing-arena',
    mode: 'QUICK_PLAY',
    difficulty: 'NORMAL',
    contentCategory: 'general-vocab',
    durationSec: 90,
    targetWave: 5,
    ...overrides,
  };
}

describe('TypingArenaController (Phase 2D)', () => {
  afterEach(() => {
    GameSessionAdapter.resetActiveAdapterForTests();
  });

  it('spawns physical projectiles on key hits, resolves collisions, and destroys targets', () => {
    let nowMs = 1000;
    const bank = new WordBank({ standard: ['cat', 'dog', 'sun', 'map', 'box'] });
    const controller = new TypingArenaController(bank);
    const events: GameControllerEvent[] = [];
    controller.onEvent((e) => events.push(e));

    controller.initialize(
      makeConfig({
        difficulty: 'BEGINNER',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    const target = controller.getTargets()[0]!;
    expect(target).toBeDefined();
    const word = target.word;

    // Move target down slightly so projectile has visible travel distance
    nowMs += 500;
    for (let i = 0; i < 10; i++) {
      controller.tick(0.05);
    }

    // Type all characters of the target
    for (const ch of word) {
      nowMs += 80;
      controller.handleKey(ch);
    }

    const spawnedEvents = events.filter((e) => e.type === 'PROJECTILE_SPAWNED');
    expect(spawnedEvents.length).toBe(word.length);

    // Physical projectiles should be active and visible in render state before impact
    const renderState = controller.getRenderState();
    expect(renderState.gameId).toBe('typing-arena');
    if (renderState.gameId === 'typing-arena') {
      expect(renderState.projectiles.length).toBeGreaterThan(0);
    }

    // Advance ticks so projectiles travel and hit
    for (let i = 0; i < 20; i++) {
      nowMs += 50;
      controller.tick(0.05);
    }

    const hitEvents = events.filter((e) => e.type === 'PROJECTILE_HIT');
    expect(hitEvents.length).toBe(word.length);
    expect(controller.getSnapshot().wordsDestroyed).toBe(1);
    expect(controller.getSnapshot().score).toBeGreaterThan(0);

    controller.destroy();
  });

  it('upgrades and resets ammunition tiers based on combo progression', () => {
    expect(computeAmmoTierForCombo(0)).toBe(1);
    expect(computeAmmoTierForCombo(9)).toBe(1);
    expect(computeAmmoTierForCombo(10)).toBe(2);
    expect(computeAmmoTierForCombo(24)).toBe(2);
    expect(computeAmmoTierForCombo(25)).toBe(3);
    expect(computeAmmoTierForCombo(49)).toBe(3);
    expect(computeAmmoTierForCombo(50)).toBe(4);

    let nowMs = 1000;
    const bank = new WordBank({
      standard: ['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg', 'hh', 'ii', 'jj', 'kk', 'll'],
    });
    const controller = new TypingArenaController(bank);
    const tierChanges: number[] = [];
    controller.onEvent((e) => {
      if (e.type === 'AMMO_TIER_CHANGED') {
        tierChanges.push(e.ammoTier);
      }
    });

    controller.initialize(
      makeConfig({
        difficulty: 'BEGINNER',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);
    expect(controller.getAmmoTier()).toBe(1);

    // Destroy 10 words cleanly -> combo reaches 10 -> ammoTier upgrades to 2
    for (let w = 0; w < 10; w++) {
      const t = controller.getTargets()[0]!;
      for (const ch of t.word) {
        nowMs += 60;
        controller.handleKey(ch);
      }
    }

    expect(controller.getSnapshot().combo).toBe(10);
    expect(controller.getAmmoTier()).toBe(2);
    expect(tierChanges).toContain(2);

    // Next word: make a mistake -> combo breaks -> ammoTier resets to 1
    const nextTarget = controller.getTargets()[0]!;
    const wrongChar = nextTarget.word[0] === 'z' ? 'x' : 'z';
    nowMs += 60;
    controller.handleKey(wrongChar);

    expect(controller.getSnapshot().combo).toBe(0);
    expect(controller.getAmmoTier()).toBe(1);
    expect(tierChanges[tierChanges.length - 1]).toBe(1);

    controller.destroy();
  });

  it('activates, ticks, pauses/resumes, and expires cannon power-ups including instant effects', () => {
    let nowMs = 1000;
    const bank = new WordBank({ standard: ['alpha', 'bravo', 'delta'] });
    const controller = new TypingArenaController(bank);
    const expired: string[] = [];
    controller.onEvent((e) => {
      if (e.type === 'POWERUP_EXPIRED') {
        expired.push(e.powerUpId);
      }
    });

    controller.initialize(
      makeConfig({
        difficulty: 'BEGINNER',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    // Activate OVERDRIVE_2X and verify multiplier + snapshot HUD
    controller.activatePowerUp('OVERDRIVE_2X', 2);
    expect(controller.getSnapshot().activePowerUps?.some((p) => p.id === 'OVERDRIVE_2X')).toBe(true);

    // Pause preserves remaining power-up time
    expect(controller.pause()).toBe(true);
    controller.tick(0.05); // ignored while paused
    const pausedHud = controller.getSnapshot().activePowerUps?.find((p) => p.id === 'OVERDRIVE_2X');
    expect(pausedHud?.remainingSec).toBe(2);

    // Resume and advance 2.1s -> OVERDRIVE_2X expires
    expect(controller.resume(false)).toBe(true);
    for (let i = 0; i < 42; i++) {
      nowMs += 50;
      controller.tick(0.05);
    }
    expect(expired).toContain('OVERDRIVE_2X');
    expect(controller.getSnapshot().activePowerUps).toHaveLength(0);

    // EMP_BLAST pushes targets back toward spawn
    const target = controller.getTargets()[0]!;
    target.y = 400;
    controller.activatePowerUp('EMP_BLAST');
    expect(target.y).toBe(260);

    // TIME_FREEZE slows target descent
    controller.activatePowerUp('TIME_FREEZE', 3);
    const yBeforeFreeze = target.y;
    controller.tick(0.05);
    const frozenDelta = target.y - yBeforeFreeze;
    expect(frozenDelta).toBeGreaterThan(0);
    expect(frozenDelta).toBeLessThan(target.speed * 0.05 * 0.6);

    controller.destroy();
  });

  it('handles game over on shield depletion, restart, NEVER_STOP, and v1.0.0 result persistence', async () => {
    let nowMs = 1000;
    const bank = new WordBank({ standard: ['alpha', 'bravo', 'charlie', 'delta'] });
    const controller = new TypingArenaController(bank);

    controller.initialize(
      makeConfig({
        mode: 'ENDLESS',
        difficulty: 'EXPERT',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    // Type one word for score/stats
    const first = controller.getTargets()[0]!;
    for (const ch of first.word) {
      nowMs += 80;
      controller.handleKey(ch);
    }

    // Let targets breach until shield depletes -> GAME_OVER
    for (let i = 0; i < 600; i++) {
      nowMs += 50;
      controller.tick(0.05);
      if (controller.getState() === 'GAME_OVER') {
        break;
      }
    }

    expect(controller.getState()).toBe('GAME_OVER');
    const result = controller.getResult();
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe('SHIELD_DEPLETED');
    expect(result?.gameId).toBe('typing-arena');

    // Verify result is compatible with StorageService v1.0.0 persistence
    const storage = new StorageService(createMemoryMemento());
    const saved = await storage.saveSession(result!);
    expect(saved.data.profile.totalGamesPlayed).toBe(1);
    expect(saved.xpReward.xpAwarded).toBeGreaterThan(0);

    // Restart resets state cleanly
    controller.start(false);
    expect(controller.getState()).toBe('RUNNING');
    expect(controller.getSnapshot().score).toBe(0);
    expect(controller.getSnapshot().shield).toBe(100);
    expect(controller.getResult()).toBeNull();

    // NEVER_STOP mode never ends on shield breach
    controller.initialize(
      makeConfig({
        mode: 'NEVER_STOP',
        difficulty: 'NORMAL',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);
    for (let i = 0; i < 400; i++) {
      nowMs += 50;
      controller.tick(0.05);
    }
    expect(controller.getState()).toBe('RUNNING');
    controller.finish();
    expect(controller.getState()).toBe('COMPLETED');
    expect(controller.getResult()?.outcome).toBe('COMPLETED');

    controller.destroy();
  });

  it('integrates with GameRegistry, GameSessionAdapter, and TypingArenaRenderer with a single RAF loop', () => {
    const registry = createDefaultGameRegistry();
    expect(registry.hasController('typing-arena')).toBe(true);
    expect(registry.hasRenderer('typing-arena')).toBe(true);

    let nowMs = 1000;
    const scheduler = createManualScheduler();
    const controller = registry.acquireController(
      'typing-arena',
      makeConfig({
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    const renderer = registry.createRenderer('typing-arena');
    expect(renderer).toBeInstanceOf(TypingArenaRenderer);

    const { ctx, calls } = createMockCtx();
    const surface: ArenaSurface = {
      getContext: () => ctx,
      getPixelSize: () => ({ width: 1000, height: 700 }),
    };
    const hudUpdates: GameHudUiState[] = [];

    const adapter = new GameSessionAdapter(
      controller,
      renderer,
      surface,
      (hud) => hudUpdates.push(hud),
      { visualEffects: true, screenShake: true, reducedMotion: false },
      { now: () => nowMs },
      scheduler
    );

    adapter.start();
    expect(adapter.isLoopRunning()).toBe(true);
    expect(scheduler.pendingCount()).toBe(1);

    // Type a character to spawn a projectile, then flush one RAF frame
    const target = controller.getTargets()[0]!;
    adapter.handleKey(target.word[0]!);
    nowMs += 30;
    scheduler.flushNext();

    expect(calls.length).toBeGreaterThan(0);
    expect(hudUpdates.length).toBeGreaterThan(0);
    expect(hudUpdates[hudUpdates.length - 1]?.snapshot.gameId).toBe('typing-arena');

    adapter.destroy();
    registry.releaseActiveController();
    expect(scheduler.pendingCount()).toBe(0);
    expect(registry.getActiveController()).toBeNull();
  });

  it('guards against NaN delta time and non-running power-up activation', () => {
    let nowMs = 1000;
    const bank = new WordBank({ standard: ['alpha', 'bravo'] });
    const controller = new TypingArenaController(bank);
    controller.initialize(
      makeConfig({
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );

    // Power-up activation while IDLE is a no-op
    controller.activatePowerUp('OVERDRIVE_2X', 5);
    expect(controller.getSnapshot().activePowerUps).toHaveLength(0);

    controller.start(false);
    const target = controller.getTargets()[0]!;
    const initialY = target.y;

    // NaN dt must not corrupt target position or elapsedSec
    controller.tick(Number.NaN);
    expect(Number.isFinite(target.y)).toBe(true);
    expect(target.y).toBe(initialY);
    expect(controller.getSnapshot().elapsedSec).toBe(0);

    controller.destroy();
  });

  it('preserves POWERUP_ACTIVATED celebration banners at combo 15 and 30 without COMBO milestone overwrite', () => {
    let nowMs = 1000;
    const bank = new WordBank({ standard: ['aa', 'bb', 'cc', 'dd'] });
    const controller = new TypingArenaController(bank);
    const effects = new EffectsManager({ visualEffects: true, screenShake: false, reducedMotion: false });

    controller.onEvent((event) => {
      effects.handleControllerEvent(event, controller.getSnapshot(), controller.getTargets());
    });

    controller.initialize(
      makeConfig({
        difficulty: 'BEGINNER',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    const destroyOneWord = () => {
      const target = controller.getTargets()[0]!;
      for (const ch of target.word) {
        nowMs += 60;
        controller.handleKey(ch);
      }
    };

    for (let i = 1; i <= 30; i++) {
      destroyOneWord();
      if (i === 10) {
        expect(effects.getCelebration().banner).toBe('COMBO x10!');
      } else if (i === 15) {
        expect(effects.getCelebration().banner).toBe('RAPID CANNON!');
      } else if (i === 20) {
        expect(effects.getCelebration().banner).toBe('COMBO x20!');
      } else if (i === 30) {
        expect(effects.getCelebration().banner).toBe('2X OVERDRIVE!');
      }
    }

    expect(controller.getSnapshot().combo).toBe(30);
    controller.destroy();
  });

  it('preserves RAPID CANNON! over NEW PERSONAL BEST! at combo 15 while keeping personalBestCelebrated and later milestones working', () => {
    let nowMs = 1000;
    const bank = new WordBank({ standard: ['aa', 'bb', 'cc', 'dd'] });
    const controller = new TypingArenaController(bank);
    const effects = new EffectsManager({ visualEffects: true, screenShake: false, reducedMotion: false });

    controller.onEvent((event) => {
      effects.handleControllerEvent(event, controller.getSnapshot(), controller.getTargets());
    });

    controller.initialize(
      makeConfig({
        difficulty: 'BEGINNER',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    controller.start(false);

    const destroyOneWord = () => {
      const target = controller.getTargets()[0]!;
      for (const ch of target.word) {
        nowMs += 60;
        controller.handleKey(ch);
      }
    };

    // Destroy 14 words, then set personalBestScore to current score so word 15 crosses it
    for (let i = 1; i <= 14; i++) {
      destroyOneWord();
    }
    const scoreAfter14 = controller.getSnapshot().score;
    effects.updateOptions({ personalBestScore: scoreAfter14 });

    // Word 15 crosses personalBestScore AND activates RAPID_CANNON: RAPID CANNON! must remain on banner
    destroyOneWord();
    expect(controller.getSnapshot().score).toBeGreaterThan(scoreAfter14);
    expect(controller.getSnapshot().combo).toBe(15);
    expect(effects.getCelebration().banner).toBe('RAPID CANNON!');

    // Word 16 must NOT re-trigger NEW PERSONAL BEST! because personalBestCelebrated was already set on word 15
    effects.update(2.0); // expire previous banner timer
    expect(effects.getCelebration().banner).toBeNull();
    destroyOneWord();
    expect(effects.getCelebration().banner).toBeNull();

    // Later non-power-up milestone (combo 20) still displays COMBO x20!
    for (let i = 17; i <= 20; i++) {
      destroyOneWord();
    }
    expect(controller.getSnapshot().combo).toBe(20);
    expect(effects.getCelebration().banner).toBe('COMBO x20!');

    controller.destroy();

    // Also verify NEW PERSONAL BEST! still triggers on a non-power-up word
    const pbController = new TypingArenaController(bank);
    const pbEffects = new EffectsManager({
      visualEffects: true,
      screenShake: false,
      reducedMotion: false,
      personalBestScore: 10,
    });
    pbController.onEvent((event) => {
      pbEffects.handleControllerEvent(event, pbController.getSnapshot(), pbController.getTargets());
    });
    pbController.initialize(
      makeConfig({
        difficulty: 'BEGINNER',
        clock: { now: () => nowMs },
        rng: { next: () => 0.5 },
      })
    );
    pbController.start(false);
    const first = pbController.getTargets()[0]!;
    for (const ch of first.word) {
      nowMs += 60;
      pbController.handleKey(ch);
    }
    expect(pbController.getSnapshot().score).toBeGreaterThan(10);
    expect(pbEffects.getCelebration().banner).toBe('NEW PERSONAL BEST!');
    pbController.destroy();
  });
});
