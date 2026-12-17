import { ENGINE_CONSTANTS } from '../constants';
import type { EngineClock } from '../types';

export interface FrameScheduler {
  requestFrame(cb: () => void): number;
  cancelFrame(handle: number): void;
}

const defaultScheduler: FrameScheduler = {
  requestFrame(cb: () => void): number {
    if (typeof requestAnimationFrame === 'function') {
      return requestAnimationFrame(cb);
    }
    return setTimeout(cb, ENGINE_CONSTANTS.FRAME_INTERVAL_MS) as unknown as number;
  },
  cancelFrame(handle: number): void {
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(handle);
    } else {
      clearTimeout(handle);
    }
  },
};

export class GameLoop {
  private readonly clock: EngineClock;
  private readonly scheduler: FrameScheduler;
  private readonly onTick: (dt: number) => void;
  private handle: number | null = null;
  private lastTickMs = 0;
  private running = false;

  constructor(
    onTick: (dt: number) => void,
    clock: EngineClock,
    scheduler: FrameScheduler = defaultScheduler
  ) {
    this.onTick = onTick;
    this.clock = clock;
    this.scheduler = scheduler;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTickMs = this.clock.now();
    this.scheduleNext();
  }

  public stop(): void {
    this.running = false;
    if (this.handle !== null) {
      this.scheduler.cancelFrame(this.handle);
      this.handle = null;
    }
  }

  private scheduleNext(): void {
    if (!this.running) {
      return;
    }
    this.handle = this.scheduler.requestFrame(() => {
      this.handle = null;
      if (!this.running) {
        return;
      }
      const now = this.clock.now();
      const rawDt = Math.max(0, (now - this.lastTickMs) / 1000);
      this.lastTickMs = now;
      const clampedDt = Math.min(rawDt, ENGINE_CONSTANTS.MAX_DELTA_SEC);

      this.onTick(clampedDt);

      if (this.running) {
        this.scheduleNext();
      }
    });
  }
}
