import { ENGINE_CONSTANTS } from '../engine/constants';
import { GameEngine } from '../engine/core/GameEngine';
import type { FrameScheduler } from '../engine/core/GameLoop';
import type { EngineClock, HudSnapshot } from '../engine/types';
import { EffectsManager } from './EffectsManager';
import { GameRenderer } from './GameRenderer';
import type { RendererOptions } from './types';

export interface HudUiState {
  snapshot: HudSnapshot;
  lockedWord: string | null;
  lockedTypedIndex: number;
  mistakeFlash: boolean;
}

export interface ArenaSurface {
  getContext(): CanvasRenderingContext2D | null;
  getPixelSize(): { width: number; height: number };
}

const defaultClock: EngineClock = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
};

const defaultScheduler: FrameScheduler = {
  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),
};

export class ArenaAdapter {
  private readonly engine: GameEngine;
  private readonly surface: ArenaSurface;
  private readonly renderer = new GameRenderer();
  private readonly effects: EffectsManager;
  private readonly clock: EngineClock;
  private readonly scheduler: FrameScheduler;
  private readonly onHudUpdate: (hud: HudUiState) => void;
  private readonly unsubscribeEngine: () => void;

  private options: RendererOptions;
  private rafHandle: number | null = null;
  private lastFrameMs = 0;
  private lastHudEmitMs = 0;
  private runningLoop = false;
  private visible = true;
  private destroyed = false;

  constructor(
    engine: GameEngine,
    surface: ArenaSurface,
    onHudUpdate: (hud: HudUiState) => void,
    options: Partial<RendererOptions> = {},
    clock: EngineClock = defaultClock,
    scheduler: FrameScheduler = defaultScheduler
  ) {
    this.engine = engine;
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

    this.unsubscribeEngine = this.engine.onEvent((event) => {
      const snapshot = this.engine.getSnapshot();
      this.effects.handleEngineEvent(event, snapshot, this.engine.getTargets());

      if (
        event.type === 'STATE_CHANGED' &&
        (event.state === 'PAUSED' || event.state === 'COMPLETED' || event.state === 'GAME_OVER')
      ) {
        this.renderSingleFrame();
        this.stopRenderLoop();
      }

      this.emitHud(true);
    });
  }

  public updateOptions(options: Partial<RendererOptions>): void {
    this.options = { ...this.options, ...options };
    this.effects.updateOptions(this.options);
  }

  public start(): void {
    if (this.destroyed) {
      return;
    }
    this.effects.reset();
    this.engine.start(false); // Adapter drives ticks in sync with RAF
    this.emitHud(true);
    if (this.visible) {
      this.startRenderLoop();
    }
  }

  public pause(): void {
    if (this.engine.pause()) {
      this.stopRenderLoop();
      this.renderSingleFrame();
      this.emitHud(true);
    }
  }

  public finishNow(): void {
    this.engine.finishNow();
  }

  public resume(): void {
    if (this.engine.resume(false)) {
      this.emitHud(true);
      if (this.visible) {
        this.startRenderLoop();
      }
    }
  }

  public setVisible(isVisible: boolean): void {
    this.visible = isVisible;
    if (!isVisible) {
      if (this.engine.getSnapshot().state === 'RUNNING') {
        this.pause();
      } else {
        this.stopRenderLoop();
      }
    } else if (this.engine.getSnapshot().state === 'RUNNING') {
      this.startRenderLoop();
    } else {
      this.renderSingleFrame();
    }
  }

  public handleKey(key: string): void {
    if (this.destroyed) {
      return;
    }
    this.engine.handleKey(key);
  }

  public stepFrame(nowMs: number): void {
    if (this.destroyed) {
      return;
    }
    const rawDt = this.lastFrameMs === 0 ? 0.016 : Math.max(0, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;
    const dt = Math.min(rawDt, ENGINE_CONSTANTS.MAX_DELTA_SEC);

    const snapshot = this.engine.getSnapshot();
    if (snapshot.state === 'RUNNING') {
      this.engine.tick(dt);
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
    const snapshot = this.engine.getSnapshot();
    const shake = this.effects.getShakeOffset();
    const mistake = this.effects.getMistakeState();
    const celebration = this.effects.getCelebration();

    this.renderer.render(
      ctx,
      width,
      height,
      {
        targets: this.engine.getTargets(),
        lockedTargetId: snapshot.lockedTargetId,
        shield: snapshot.shield,
        maxShield: snapshot.maxShield,
        lifecycleState: snapshot.state,
        mistakeTargetId: mistake.targetId,
        mistakeFlashTimer: mistake.timer,
        shieldWarningTimer: this.effects.getShieldWarningTimer(),
        shakeOffsetX: shake.x,
        shakeOffsetY: shake.y,
        turretAngleRad: this.effects.getTurretAngleRad(),
        celebrationBanner: celebration.banner,
        celebrationTimer: celebration.timer,
      },
      this.effects,
      this.options.reducedMotion
    );
  }

  public isLoopRunning(): boolean {
    return this.runningLoop;
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.stopRenderLoop();
    this.unsubscribeEngine();
    this.engine.destroy();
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
    const snapshot = this.engine.getSnapshot();
    const locked =
      snapshot.lockedTargetId !== null
        ? this.engine.getTargets().find((t) => t.id === snapshot.lockedTargetId) ?? null
        : null;
    const mistake = this.effects.getMistakeState();

    this.onHudUpdate({
      snapshot,
      lockedWord: locked ? locked.word : null,
      lockedTypedIndex: locked ? locked.typedIndex : 0,
      mistakeFlash: mistake.timer > 0,
    });
  }
}
