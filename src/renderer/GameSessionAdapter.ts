import { ENGINE_CONSTANTS } from '../engine/constants';
import type {
  GameControllerEvent,
  GameHudSnapshot,
  GameRunConfig,
  IGameController,
} from '../engine/core/IGameController';
import type { FrameScheduler } from '../engine/core/GameLoop';
import type { EngineClock } from '../engine/types';
import type { ArenaSurface } from './ArenaAdapter';
import { EffectsManager } from './EffectsManager';
import type { IGameRenderer } from './IGameRenderer';
import type { RendererOptions } from './types';

export interface GameHudUiState {
  snapshot: GameHudSnapshot;
  lockedWord: string | null;
  lockedTypedIndex: number;
  mistakeFlash: boolean;
}

const defaultClock: EngineClock = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
};

const defaultScheduler: FrameScheduler = {
  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),
};

export class GameSessionAdapter {
  private static activeAdapter: GameSessionAdapter | null = null;

  private controller: IGameController;
  private renderer: IGameRenderer;
  private readonly surface: ArenaSurface;
  private readonly effects: EffectsManager;
  private readonly clock: EngineClock;
  private readonly scheduler: FrameScheduler;
  private readonly onHudUpdate: (hud: GameHudUiState) => void;
  private unsubscribeController: () => void;

  private options: RendererOptions;
  private rafHandle: number | null = null;
  private lastFrameMs = 0;
  private lastHudEmitMs = 0;
  private runningLoop = false;
  private visible = true;
  private destroyed = false;

  constructor(
    controller: IGameController,
    renderer: IGameRenderer,
    surface: ArenaSurface,
    onHudUpdate: (hud: GameHudUiState) => void,
    options: Partial<RendererOptions> = {},
    clock: EngineClock = defaultClock,
    scheduler: FrameScheduler = defaultScheduler
  ) {
    this.controller = controller;
    this.renderer = renderer;
    this.surface = surface;
    this.onHudUpdate = onHudUpdate;
    this.clock = clock;
    this.scheduler = scheduler;
    this.options = {
      visualEffects: options.visualEffects ?? true,
      screenShake: options.screenShake ?? true,
      reducedMotion: options.reducedMotion ?? false,
      personalBestScore: options.personalBestScore ?? 0,
      showComboPopups: options.showComboPopups ?? true,
      calmEffectsMode: options.calmEffectsMode ?? false,
    };
    this.effects = new EffectsManager(this.options);
    this.unsubscribeController = this.subscribeToController(this.controller);
  }

  public static getActiveAdapter(): GameSessionAdapter | null {
    return GameSessionAdapter.activeAdapter;
  }

  public static resetActiveAdapterForTests(): void {
    if (GameSessionAdapter.activeAdapter) {
      GameSessionAdapter.activeAdapter.destroy();
      GameSessionAdapter.activeAdapter = null;
    }
  }

  public updateOptions(options: Partial<RendererOptions>): void {
    this.options = { ...this.options, ...options };
    this.effects.updateOptions(this.options);
  }

  public initialize(config: GameRunConfig): void {
    if (this.destroyed) {
      return;
    }
    this.stopRenderLoop();
    this.effects.reset();
    this.controller.initialize(config);
    this.emitHud(true);
  }

  public switchController(
    nextController: IGameController,
    nextRenderer: IGameRenderer,
    config?: GameRunConfig
  ): void {
    if (this.destroyed) {
      return;
    }
    this.stop();

    if (config) {
      try {
        nextController.initialize(config);
      } catch (err) {
        if (nextController !== this.controller) {
          try {
            nextController.destroy();
          } catch {
            // Ignore cleanup errors on failed controller initialization
          }
        }
        throw err;
      }
    }

    this.unsubscribeController();
    if (nextController !== this.controller) {
      this.controller.destroy();
    }

    this.controller = nextController;
    this.renderer = nextRenderer;
    this.effects.reset();
    this.unsubscribeController = this.subscribeToController(this.controller);
    this.emitHud(true);
  }

  public start(): void {
    if (this.destroyed) {
      return;
    }

    // Enforce single active game loop / controller across the application
    if (GameSessionAdapter.activeAdapter && GameSessionAdapter.activeAdapter !== this) {
      GameSessionAdapter.activeAdapter.stop();
    }

    this.effects.reset();
    this.controller.start(false); // Adapter drives ticks in sync with RAF
    GameSessionAdapter.activeAdapter = this;
    this.emitHud(true);
    if (this.visible) {
      this.startRenderLoop();
    }
  }

  public pause(): boolean {
    if (this.destroyed) {
      return false;
    }
    if (this.controller.pause()) {
      this.stopRenderLoop();
      this.renderSingleFrame();
      this.emitHud(true);
      return true;
    }
    return false;
  }

  public resume(): boolean {
    if (this.destroyed) {
      return false;
    }

    if (!this.controller.resume(false)) {
      return false;
    }

    if (GameSessionAdapter.activeAdapter && GameSessionAdapter.activeAdapter !== this) {
      GameSessionAdapter.activeAdapter.stop();
    }
    GameSessionAdapter.activeAdapter = this;

    this.emitHud(true);
    if (this.visible) {
      this.startRenderLoop();
    }
    return true;
  }

  public stop(): void {
    if (this.destroyed) {
      return;
    }
    this.stopRenderLoop();
    this.controller.stop();
    if (GameSessionAdapter.activeAdapter === this) {
      GameSessionAdapter.activeAdapter = null;
    }
    this.emitHud(true);
  }

  public finish(): void {
    if (this.destroyed) {
      return;
    }
    this.controller.finish();
    this.stopRenderLoop();
    if (GameSessionAdapter.activeAdapter === this) {
      GameSessionAdapter.activeAdapter = null;
    }
    this.renderSingleFrame();
    this.emitHud(true);
  }

  public setVisible(isVisible: boolean, pauseWhenHidden = true): void {
    if (this.destroyed) {
      return;
    }
    this.visible = isVisible;
    const state = this.controller.getState();
    if (!isVisible) {
      if (state === 'RUNNING' && pauseWhenHidden) {
        this.pause();
      } else {
        this.stopRenderLoop();
      }
    } else if (state === 'RUNNING') {
      this.startRenderLoop();
    } else {
      this.renderSingleFrame();
    }
  }

  public handleKey(key: string): void {
    if (this.destroyed) {
      return;
    }
    this.controller.handleKey(key);
  }

  public stepFrame(nowMs: number): void {
    if (this.destroyed) {
      return;
    }
    const rawDt = this.lastFrameMs === 0 ? 0.016 : Math.max(0, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;
    const dt = Math.min(rawDt, ENGINE_CONSTANTS.MAX_DELTA_SEC);

    if (this.controller.getState() === 'RUNNING') {
      this.controller.tick(dt);
      this.effects.update(dt);
      this.renderer.updateBackground(dt, this.options.reducedMotion);
    }

    this.renderSingleFrame();

    if (nowMs - this.lastHudEmitMs >= 85) {
      this.lastHudEmitMs = nowMs;
      this.emitHud(false);
    }
  }

  public renderSingleFrame(): void {
    const ctx = this.surface.getContext();
    if (!ctx) {
      return;
    }
    const { width, height } = this.surface.getPixelSize();
    const renderState = this.controller.getRenderState();
    this.renderer.render(ctx, width, height, renderState, this.effects, this.options.reducedMotion);
  }

  public isLoopRunning(): boolean {
    return this.runningLoop;
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public getController(): IGameController {
    return this.controller;
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.stopRenderLoop();
    this.unsubscribeController();
    try {
      this.controller.destroy();
    } finally {
      if (GameSessionAdapter.activeAdapter === this) {
        GameSessionAdapter.activeAdapter = null;
      }
    }
  }

  private subscribeToController(controller: IGameController): () => void {
    return controller.onEvent((event) => {
      const snapshot = controller.getSnapshot();
      this.effects.handleControllerEvent(event, snapshot, controller.getTargets());

      if (
        event.type === 'STATE_CHANGED' &&
        (event.state === 'PAUSED' || event.state === 'COMPLETED' || event.state === 'GAME_OVER')
      ) {
        this.renderSingleFrame();
        this.stopRenderLoop();
        if (event.state !== 'PAUSED' && GameSessionAdapter.activeAdapter === this) {
          GameSessionAdapter.activeAdapter = null;
        }
      }

      this.emitHud(true);
    });
  }

  private startRenderLoop(): void {
    if (this.runningLoop || this.destroyed) {
      return;
    }
    this.runningLoop = true;
    this.lastFrameMs = this.clock.now();
    this.scheduleNextFrame();
  }

  private stopRenderLoop(): void {
    this.runningLoop = false;
    if (this.rafHandle !== null) {
      this.scheduler.cancelFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  private scheduleNextFrame(): void {
    if (!this.runningLoop || this.destroyed) {
      return;
    }
    this.rafHandle = this.scheduler.requestFrame(() => {
      this.rafHandle = null;
      if (!this.runningLoop || this.destroyed) {
        return;
      }
      this.stepFrame(this.clock.now());
      if (this.runningLoop && !this.destroyed) {
        this.scheduleNextFrame();
      }
    });
  }

  private emitHud(force: boolean): void {
    if (force) {
      this.lastHudEmitMs = this.clock.now();
    }
    const snapshot = this.controller.getSnapshot();
    const locked =
      snapshot.lockedTargetId !== null
        ? this.controller.getTargets().find((t) => t.id === snapshot.lockedTargetId) ?? null
        : null;
    const mistake = this.effects.getMistakeState();

    this.onHudUpdate({
      snapshot,
      lockedWord: locked ? locked.word : snapshot.currentPrompt ?? null,
      lockedTypedIndex: locked ? locked.typedIndex : snapshot.currentPromptTypedIndex ?? 0,
      mistakeFlash: mistake.timer > 0,
    });
  }
}
