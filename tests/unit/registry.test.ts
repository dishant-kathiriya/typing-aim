import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FrameScheduler } from '../../src/engine/core/GameLoop';
import type {
  GameControllerEvent,
  GameControllerEventListener,
  GameHudSnapshot,
  GameRunConfig,
  GameSpecificRenderState,
  IGameController,
} from '../../src/engine/core/IGameController';
import { GameRegistry } from '../../src/engine/registry/GameRegistry';
import type { EngineLifecycleState, TargetEntity } from '../../src/engine/types';
import type { ArenaSurface } from '../../src/renderer/ArenaAdapter';
import type { EffectsManager } from '../../src/renderer/EffectsManager';
import { GameSessionAdapter, type GameHudUiState } from '../../src/renderer/GameSessionAdapter';
import type { IGameRenderer } from '../../src/renderer/IGameRenderer';
import { ALL_GAME_IDS, type GameId, type SessionResult } from '../../src/shared/types';

class MockGameController implements IGameController {
  public readonly gameId: GameId;
  public initializedConfig: GameRunConfig | null = null;
  public ticks = 0;
  public keys: string[] = [];
  public destroyed = false;
  public stoppedCount = 0;

  private state: EngineLifecycleState = 'IDLE';
  private readonly listeners = new Set<GameControllerEventListener>();

  constructor(gameId: GameId) {
    this.gameId = gameId;
  }

  public initialize(config: GameRunConfig): void {
    this.initializedConfig = config;
    this.state = 'IDLE';
  }

  public start(): void {
    this.state = 'RUNNING';
    this.emit({ type: 'STATE_CHANGED', state: 'RUNNING' });
  }

  public pause(): boolean {
    if (this.state !== 'RUNNING') {
      return false;
    }
    this.state = 'PAUSED';
    this.emit({ type: 'STATE_CHANGED', state: 'PAUSED' });
    return true;
  }

  public resume(): boolean {
    if (this.state !== 'PAUSED') {
      return false;
    }
    this.state = 'RUNNING';
    this.emit({ type: 'STATE_CHANGED', state: 'RUNNING' });
    return true;
  }

  public stop(): void {
    this.stoppedCount++;
    this.state = 'IDLE';
    this.emit({ type: 'STATE_CHANGED', state: 'IDLE' });
  }

  public finish(): void {
    this.state = 'COMPLETED';
    this.emit({ type: 'STATE_CHANGED', state: 'COMPLETED' });
  }

  public destroy(): void {
    this.destroyed = true;
    this.listeners.clear();
  }

  public tick(): void {
    this.ticks++;
  }

  public handleKey(key: string): void {
    this.keys.push(key);
    this.emit({ type: 'KEY_HIT', targetId: 1, char: key, typedIndex: this.keys.length });
  }

  public getState(): EngineLifecycleState {
    return this.state;
  }

  public getSnapshot(): GameHudSnapshot {
    return {
      gameId: this.gameId,
      contentCategory: this.initializedConfig?.contentCategory ?? 'general-vocab',
      state: this.state,
      mode: this.initializedConfig?.mode ?? 'QUICK_PLAY',
      difficulty: this.initializedConfig?.difficulty ?? 'NORMAL',
      wave: 1,
      score: this.ticks * 10,
      combo: 0,
      maxCombo: 0,
      multiplier: 1,
      shield: 100,
      maxShield: 100,
      lives: 3,
      maxLives: 3,
      wordsDestroyed: 0,
      mistakes: 0,
      netWpm: 60,
      rawWpm: 62,
      netCpm: 300,
      accuracy: 98,
      elapsedSec: 1,
      timeRemainingSec: 89,
      lockedTargetId: null,
      currentPrompt: 'alpha',
      currentPromptTypedIndex: this.keys.length,
    };
  }

  public getTargets(): readonly TargetEntity[] {
    return [];
  }

  public getRenderState(): GameSpecificRenderState {
    return {
      gameId: 'typing-arena',
      snapshot: this.getSnapshot(),
      targets: [],
      projectiles: [],
      ammoTier: 1,
    };
  }

  public getResult(): SessionResult | null {
    return null;
  }

  public onEvent(listener: GameControllerEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: GameControllerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

function createMockRenderer(): IGameRenderer & { renderCalls: number; bgUpdates: number } {
  return {
    renderCalls: 0,
    bgUpdates: 0,
    updateBackground() {
      this.bgUpdates++;
    },
    render(_ctx: CanvasRenderingContext2D, _w: number, _h: number, _state: GameSpecificRenderState, _effects: EffectsManager) {
      this.renderCalls++;
    },
  };
}

function createMockSurface(): ArenaSurface {
  const ctx = {} as CanvasRenderingContext2D;
  return {
    getContext: () => ctx,
    getPixelSize: () => ({ width: 1000, height: 700 }),
  };
}

function createManualScheduler(): FrameScheduler & { flushNext: () => void; pendingCount: () => number } {
  let nextId = 1;
  const callbacks = new Map<number, (ts: number) => void>();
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
        cb(16);
      }
    },
    pendingCount() {
      return callbacks.size;
    },
  };
}

describe('GameRegistry', () => {
  it('provides metadata for all five games and throws on unknown gameId', () => {
    const registry = new GameRegistry();
    const all = registry.getAllMetadata();
    expect(all.map((m) => m.id)).toEqual(ALL_GAME_IDS);

    for (const id of ALL_GAME_IDS) {
      const meta = registry.getMetadata(id);
      expect(meta.id).toBe(id);
      expect(meta.supportedModes.length).toBeGreaterThan(0);
      expect(meta.recommendedContent.length).toBeGreaterThan(0);
    }

    expect(() => registry.getMetadata('unknown-game' as GameId)).toThrow();
  });

  it('registers controller/renderer factories and enforces a single active controller', () => {
    const registry = new GameRegistry();
    const created: MockGameController[] = [];

    registry.registerController('typing-arena', () => {
      const ctrl = new MockGameController('typing-arena');
      created.push(ctrl);
      return ctrl;
    });
    registry.registerController('typing-racer', () => {
      const ctrl = new MockGameController('typing-racer');
      created.push(ctrl);
      return ctrl;
    });
    registry.registerRenderer('typing-arena', () => createMockRenderer());

    expect(registry.hasController('typing-arena')).toBe(true);
    expect(registry.hasRenderer('typing-arena')).toBe(true);
    expect(registry.getRegisteredGameIds()).toEqual(['typing-arena', 'typing-racer']);

    const configA: GameRunConfig = {
      gameId: 'typing-arena',
      mode: 'QUICK_PLAY',
      difficulty: 'NORMAL',
      contentCategory: 'general-vocab',
      durationSec: 90,
      targetWave: 5,
    };
    const first = registry.acquireController('typing-arena', configA) as MockGameController;
    expect(first.initializedConfig).toEqual(configA);
    expect(registry.getActiveController()).toBe(first);

    // Acquiring a second controller stops and destroys the first
    const second = registry.acquireController('typing-racer') as MockGameController;
    expect(first.stoppedCount).toBe(1);
    expect(first.destroyed).toBe(true);
    expect(registry.getActiveController()).toBe(second);

    const renderer = registry.createRenderer('typing-arena');
    expect(renderer).toBeDefined();

    registry.releaseActiveController();
    expect(second.destroyed).toBe(true);
    expect(registry.getActiveController()).toBeNull();
  });

  it('cleans up partially created controller if initialize throws during create or acquire', () => {
    const registry = new GameRegistry();
    const first = new MockGameController('typing-arena');
    const failing = new MockGameController('typing-racer');
    failing.initialize = () => {
      throw new Error('Init failed');
    };

    registry.registerController('typing-arena', () => first);
    registry.registerController('typing-racer', () => failing);

    const configA: GameRunConfig = {
      gameId: 'typing-arena',
      mode: 'QUICK_PLAY',
      difficulty: 'NORMAL',
      contentCategory: 'general-vocab',
      durationSec: 90,
      targetWave: 5,
    };
    const configB: GameRunConfig = {
      ...configA,
      gameId: 'typing-racer',
    };

    registry.acquireController('typing-arena', configA);
    expect(registry.getActiveController()).toBe(first);

    expect(() => registry.acquireController('typing-racer', configB)).toThrow('Init failed');
    expect(first.destroyed).toBe(true);
    expect(failing.destroyed).toBe(true);
    expect(registry.getActiveController()).toBeNull();
  });
});

describe('GameSessionAdapter', () => {
  afterEach(() => {
    GameSessionAdapter.resetActiveAdapterForTests();
  });

  it('drives lifecycle, RAF loop, visibility auto-pause, and HUD updates', () => {
    const ctrl = new MockGameController('typing-arena');
    const renderer = createMockRenderer();
    const hudUpdates: GameHudUiState[] = [];
    let nowMs = 1000;
    const scheduler = createManualScheduler();

    const adapter = new GameSessionAdapter(
      ctrl,
      renderer,
      createMockSurface(),
      (hud) => hudUpdates.push(hud),
      { reducedMotion: false },
      { now: () => nowMs },
      scheduler
    );

    adapter.initialize({
      gameId: 'typing-arena',
      mode: 'QUICK_PLAY',
      difficulty: 'NORMAL',
      contentCategory: 'pro-vocab',
      durationSec: 90,
      targetWave: 5,
    });
    expect(ctrl.initializedConfig?.contentCategory).toBe('pro-vocab');

    adapter.start();
    expect(ctrl.getState()).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(true);
    expect(GameSessionAdapter.getActiveAdapter()).toBe(adapter);

    nowMs += 100;
    scheduler.flushNext();
    expect(ctrl.ticks).toBe(1);
    expect(renderer.renderCalls).toBeGreaterThanOrEqual(1);
    expect(renderer.bgUpdates).toBe(1);

    adapter.handleKey('a');
    expect(ctrl.keys).toEqual(['a']);

    // Visibility false auto-pauses and stops loop
    adapter.setVisible(false);
    expect(ctrl.getState()).toBe('PAUSED');
    expect(adapter.isLoopRunning()).toBe(false);

    // Resume when visible
    adapter.setVisible(true);
    expect(adapter.resume()).toBe(true);
    expect(ctrl.getState()).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(true);

    adapter.finish();
    expect(ctrl.getState()).toBe('COMPLETED');
    expect(adapter.isLoopRunning()).toBe(false);
    expect(GameSessionAdapter.getActiveAdapter()).toBeNull();

    adapter.destroy();
    expect(ctrl.destroyed).toBe(true);
    expect(adapter.isDestroyed()).toBe(true);
  });

  it('stops background rendering without changing game state when auto-pause is disabled', () => {
    const ctrl = new MockGameController('typing-arena');
    const scheduler = createManualScheduler();
    const adapter = new GameSessionAdapter(
      ctrl,
      createMockRenderer(),
      createMockSurface(),
      () => {},
      {},
      { now: () => 1000 },
      scheduler
    );

    adapter.start();
    expect(ctrl.getState()).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(true);

    adapter.setVisible(false, false);
    expect(ctrl.getState()).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(false);

    adapter.setVisible(true, false);
    expect(ctrl.getState()).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(true);

    adapter.destroy();
  });

  it('enforces only one active game loop across adapters and supports switchController', () => {
    const ctrl1 = new MockGameController('typing-arena');
    const ctrl2 = new MockGameController('deep-dive');
    const renderer1 = createMockRenderer();
    const renderer2 = createMockRenderer();
    const scheduler = createManualScheduler();
    const onHud = vi.fn();

    const adapter1 = new GameSessionAdapter(
      ctrl1,
      renderer1,
      createMockSurface(),
      onHud,
      {},
      { now: () => 100 },
      scheduler
    );
    const adapter2 = new GameSessionAdapter(
      ctrl2,
      renderer2,
      createMockSurface(),
      onHud,
      {},
      { now: () => 200 },
      scheduler
    );

    adapter1.start();
    expect(adapter1.isLoopRunning()).toBe(true);
    expect(GameSessionAdapter.getActiveAdapter()).toBe(adapter1);

    // Starting adapter2 stops adapter1 cleanly
    adapter2.start();
    expect(adapter1.isLoopRunning()).toBe(false);
    expect(ctrl1.getState()).toBe('IDLE');
    expect(adapter2.isLoopRunning()).toBe(true);
    expect(GameSessionAdapter.getActiveAdapter()).toBe(adapter2);

    // Calling resume() on an IDLE adapter must fail without stopping the currently active adapter2
    expect(adapter1.resume()).toBe(false);
    expect(adapter2.isLoopRunning()).toBe(true);
    expect(ctrl2.getState()).toBe('RUNNING');
    expect(GameSessionAdapter.getActiveAdapter()).toBe(adapter2);

    // Switching controller on adapter2 destroys ctrl2 and initializes ctrl3
    const ctrl3 = new MockGameController('space-survival');
    const renderer3 = createMockRenderer();
    adapter2.switchController(ctrl3, renderer3, {
      gameId: 'space-survival',
      mode: 'WAVE_CHALLENGE',
      difficulty: 'HARD',
      contentCategory: 'prog-syntax',
      durationSec: 90,
      targetWave: 6,
    });
    expect(ctrl2.destroyed).toBe(true);
    expect(ctrl3.initializedConfig?.gameId).toBe('space-survival');
    expect(adapter2.getController()).toBe(ctrl3);
  });

  it('cleans up RAF and activeAdapter on destroy even if controller.destroy throws, and protects switchController on init failure', () => {
    const ctrl1 = new MockGameController('typing-arena');
    const failingCtrl = new MockGameController('deep-dive');
    failingCtrl.initialize = () => {
      throw new Error('Switch init failed');
    };

    const scheduler = createManualScheduler();
    const adapter = new GameSessionAdapter(
      ctrl1,
      createMockRenderer(),
      createMockSurface(),
      () => {},
      {},
      { now: () => 100 },
      scheduler
    );

    adapter.start();
    expect(scheduler.pendingCount()).toBe(1);
    expect(GameSessionAdapter.getActiveAdapter()).toBe(adapter);

    // Failed switchController destroys failingCtrl and keeps ctrl1 intact
    expect(() =>
      adapter.switchController(failingCtrl, createMockRenderer(), {
        gameId: 'deep-dive',
        mode: 'ENDLESS',
        difficulty: 'NORMAL',
        contentCategory: 'pro-vocab',
        durationSec: 90,
        targetWave: 5,
      })
    ).toThrow('Switch init failed');
    expect(failingCtrl.destroyed).toBe(true);
    expect(ctrl1.destroyed).toBe(false);
    expect(adapter.getController()).toBe(ctrl1);

    // Destroy cancels pending RAF and clears activeAdapter even if controller.destroy throws
    adapter.start();
    expect(scheduler.pendingCount()).toBe(1);
    ctrl1.destroy = () => {
      throw new Error('Destroy error');
    };
    expect(() => adapter.destroy()).toThrow('Destroy error');
    expect(adapter.isDestroyed()).toBe(true);
    expect(adapter.isLoopRunning()).toBe(false);
    expect(scheduler.pendingCount()).toBe(0);
    expect(GameSessionAdapter.getActiveAdapter()).toBeNull();
  });
});
