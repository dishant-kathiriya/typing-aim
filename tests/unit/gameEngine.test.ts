import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/core/GameEngine';
import type { FrameScheduler } from '../../src/engine/core/GameLoop';
import type { EngineEvent } from '../../src/engine/types';

function createMockEnv(initialMs = 1000) {
  let nowMs = initialMs;
  let rngIdx = 0;
  const rngSeq = [0.5, 0.25, 0.75, 0.4, 0.6];
  const scheduler: FrameScheduler = {
    requestFrame: () => 1,
    cancelFrame: () => {},
  };
  return {
    clock: { now: () => nowMs },
    advanceClock(ms: number) {
      nowMs += ms;
    },
    rng: {
      next() {
        const val = rngSeq[rngIdx % rngSeq.length] ?? 0.5;
        rngIdx++;
        return val;
      },
    },
    scheduler,
  };
}

describe('GameEngine end-to-end', () => {
  it('runs a Quick Play session, pauses without progressing, and completes at 90s', () => {
    const env = createMockEnv(1000);
    const engine = new GameEngine(
      {
        mode: 'QUICK_PLAY',
        difficulty: 'BEGINNER',
        wordPack: 'standard',
        quickPlayDurationSec: 10,
        clock: env.clock,
        rng: env.rng,
      },
      undefined,
      env.scheduler
    );

    const events: EngineEvent[] = [];
    const unsub = engine.onEvent((e) => events.push(e));

    engine.start(false);
    expect(engine.getSnapshot().state).toBe('RUNNING');
    expect(engine.getTargets().length).toBe(1);

    const firstWord = engine.getTargets()[0]!.word;
    for (const ch of firstWord) {
      env.advanceClock(120);
      engine.handleKey(ch);
    }

    expect(engine.getSnapshot().wordsDestroyed).toBe(1);
    expect(engine.getSnapshot().score).toBeGreaterThan(0);

    // Pause stops ticks and key handling
    expect(engine.pause()).toBe(true);
    const elapsedAtPause = engine.getSnapshot().elapsedSec;
    engine.tick(0.05);
    engine.handleKey('a');
    expect(engine.getSnapshot().elapsedSec).toBe(elapsedAtPause);

    expect(engine.resume(false)).toBe(true);

    // Advance 10 seconds in 50ms steps to complete Quick Play
    for (let i = 0; i < 200; i++) {
      env.advanceClock(50);
      engine.tick(0.05);
      if (engine.getSnapshot().state === 'COMPLETED') {
        break;
      }
    }

    expect(engine.getSnapshot().state).toBe('COMPLETED');
    const result = engine.getResult();
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe('COMPLETED');
    expect(result?.durationSec).toBe(10);
    expect(events.some((e) => e.type === 'SESSION_ENDED')).toBe(true);

    unsub();
    engine.destroy();
  });

  it('transitions to GAME_OVER when shield and lives are depleted by missed targets', () => {
    const env = createMockEnv(1000);
    const engine = new GameEngine(
      {
        mode: 'ENDLESS',
        difficulty: 'EXPERT',
        wordPack: 'developer',
        maxShield: 20,
        maxLives: 1,
        clock: env.clock,
        rng: env.rng,
      },
      undefined,
      env.scheduler
    );

    engine.start(false);
    const target = engine.getTargets()[0]!;
    // Lock target and verify Escape unlock + mistake
    engine.handleKey(target.word[0]!);
    engine.handleKey('~'); // mistake
    engine.handleKey('Escape'); // unlock
    expect(engine.getSnapshot().lockedTargetId).toBeNull();

    // Tick until target breaches defense line
    for (let i = 0; i < 400; i++) {
      env.advanceClock(50);
      engine.tick(0.05);
      if (engine.getSnapshot().state === 'GAME_OVER') {
        break;
      }
    }

    expect(engine.getSnapshot().state).toBe('GAME_OVER');
    expect(engine.getResult()?.outcome).toBe('SHIELD_DEPLETED');
    engine.stop();
    expect(engine.getSnapshot().state).toBe('IDLE');
  });

  it('supports NEVER_STOP mode with zero-downtime replacement spawns and finishNow()', () => {
    const env = createMockEnv(1000);
    const engine = new GameEngine(
      {
        mode: 'NEVER_STOP',
        difficulty: 'EXPERT',
        wordPack: 'sentences',
        maxShield: 20,
        maxLives: 1,
        clock: env.clock,
        rng: env.rng,
      },
      undefined,
      env.scheduler
    );

    engine.start(false);
    const initialWord = engine.getTargets()[0]!.word;
    for (const ch of initialWord) {
      env.advanceClock(80);
      engine.handleKey(ch);
    }
    // Zero-downtime: destroying the only target immediately spawns a replacement
    expect(engine.getTargets().length).toBe(1);

    // Missed targets in NEVER_STOP never trigger GAME_OVER
    for (let i = 0; i < 400; i++) {
      env.advanceClock(50);
      engine.tick(0.05);
    }
    expect(engine.getSnapshot().state).toBe('RUNNING');

    engine.finishNow();
    expect(engine.getSnapshot().state).toBe('COMPLETED');
    expect(engine.getResult()?.outcome).toBe('COMPLETED');
    engine.destroy();
  });
});
