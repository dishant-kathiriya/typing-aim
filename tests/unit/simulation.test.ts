import { describe, expect, it } from 'vitest';
import { ENGINE_CONSTANTS } from '../../src/engine/constants';
import { CollisionManager } from '../../src/engine/core/CollisionManager';
import { DifficultyManager } from '../../src/engine/core/DifficultyManager';
import { GameLoop, type FrameScheduler } from '../../src/engine/core/GameLoop';
import { GameStateManager } from '../../src/engine/core/GameStateManager';
import { SessionManager } from '../../src/engine/core/SessionManager';
import { TargetGenerator } from '../../src/engine/core/TargetGenerator';
import { TargetManager } from '../../src/engine/core/TargetManager';
import { TargetMovement } from '../../src/engine/core/TargetMovement';
import { WordBank } from '../../src/engine/words/WordBank';

function createSeqRng(values: number[]) {
  let idx = 0;
  return {
    next() {
      const v = values[idx % values.length] ?? 0.5;
      idx++;
      return v;
    },
  };
}

describe('WordBank', () => {
  it('filters by pack, length, punctuation, and starting characters with fallbacks', () => {
    const bank = new WordBank();
    expect(bank.getPool('standard').length).toBeGreaterThan(20);
    expect(bank.getPool('developer').length).toBeGreaterThan(40);
    expect(bank.getPool('sentences').length).toBeGreaterThan(500);
    expect(bank.getPool('mixed').length).toBeGreaterThan(10000);

    const sentenceCandidates = bank.getCandidates({
      pack: 'sentences',
      minLength: 3,
      maxLength: 8,
      allowPunctuation: false,
    });
    expect(sentenceCandidates.some((s) => s.includes(' '))).toBe(true);

    const alphaOnly = bank.getCandidates({
      pack: 'developer',
      minLength: 3,
      maxLength: 6,
      allowPunctuation: false,
    });
    expect(alphaOnly.every((w) => /^[a-zA-Z]+$/.test(w) && w.length >= 3 && w.length <= 6)).toBe(true);

    // Fallback when all starting chars excluded
    const allLetters = new Set('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
    const fallbackWord = bank.pickWord(
      {
        pack: 'standard',
        minLength: 3,
        maxLength: 5,
        allowPunctuation: false,
        excludeStartingChars: allLetters,
      },
      { next: () => 0.25 }
    );
    expect(fallbackWord.length).toBeGreaterThanOrEqual(3);

    // Fallback when impossible length requested
    const relaxed = bank.pickWord(
      {
        pack: 'standard',
        minLength: 99,
        maxLength: 100,
        allowPunctuation: false,
      },
      { next: () => 0 }
    );
    expect(relaxed.length).toBeGreaterThan(0);
  });
});

describe('DifficultyManager', () => {
  it('scales smoothly across presets and adaptive mode without sudden spikes', () => {
    const normal = new DifficultyManager('NORMAL', 'ENDLESS');
    const t0 = normal.getParameters(0);
    const t60 = normal.getParameters(60);
    const t180 = normal.getParameters(180);

    expect(t60.targetSpeed).toBeGreaterThan(t0.targetSpeed);
    expect(t180.spawnIntervalSec).toBeLessThan(t0.spawnIntervalSec);
    expect(t180.wave).toBeGreaterThan(t0.wave);

    const adaptive = new DifficultyManager('ADAPTIVE', 'QUICK_PLAY');
    const before = adaptive.getParameters(10);
    adaptive.updateAdaptive({ accuracy: 98, netWpm: 95, recentMisses: 0 }, 0.05);
    const afterSingleTick = adaptive.getParameters(10);
    // Smooth ramp: single 50ms frame should not jump speed dramatically
    expect(Math.abs(afterSingleTick.targetSpeed - before.targetSpeed)).toBeLessThan(5);

    adaptive.updateAdaptive({ accuracy: 70, netWpm: 20, recentMisses: 3 }, 1.0);
    adaptive.updateAdaptive({ accuracy: 85, netWpm: 50, recentMisses: 0 }, 0);
    adaptive.reset();
    expect(adaptive.getLevel()).toBe('ADAPTIVE');
  });
});

describe('TargetGenerator, TargetMovement, CollisionManager & TargetManager', () => {
  it('spawns, moves, detects breaches, and removes targets', () => {
    const gen = new TargetGenerator('mixed');
    const tm = new TargetManager(gen, new CollisionManager(500));
    const dm = new DifficultyManager('HARD', 'ENDLESS');
    const params = dm.getParameters(60);

    const rng = createSeqRng([0.02, 0.5, 0.9, 0.2, 0.8]); // triggers BONUS & FAST
    const t1 = tm.spawnIfReady(params, 1000, rng);
    const t2 = tm.spawnIfReady(params, 1100, rng);
    expect(t1).not.toBeNull();
    expect(t2).not.toBeNull();
    expect(tm.getTargets().length).toBe(2);

    // Move targets by 10s -> breaches y=500
    const breached = tm.updateMovement(10);
    expect(breached.length).toBe(2);
    expect(tm.getTargets().length).toBe(0);
    for (const b of breached) {
      expect(tm.getShieldDamage(b)).toBeGreaterThan(0);
    }

    // Respects maxConcurrentTargets
    const capParams = { ...params, maxConcurrentTargets: 1 };
    const t3 = tm.spawnIfReady(capParams, 2000, rng);
    expect(t3).not.toBeNull();
    expect(tm.spawnIfReady(capParams, 2100, rng)).toBeNull();
    expect(tm.removeById(t3!.id)?.id).toBe(t3!.id);
    expect(tm.removeById(9999)).toBeNull();

    // Movement ignores non-positive dt
    const mov = new TargetMovement();
    mov.advanceAll([], 0);
    tm.reset();
  });
});

describe('GameStateManager, SessionManager & GameLoop', () => {
  it('manages shield, lives, pause/resume, and game over transitions', () => {
    const gsm = new GameStateManager(100, 2);
    expect(gsm.getState()).toBe('IDLE');
    expect(gsm.pause()).toBe(false);
    expect(gsm.resume()).toBe(false);

    expect(gsm.start()).toBe(true);
    expect(gsm.start()).toBe(false);
    expect(gsm.pause()).toBe(true);
    expect(gsm.resume()).toBe(true);

    // Damage consumes shield, then 1 life and refills shield
    const hit1 = gsm.applyShieldDamage(100);
    expect(hit1).toEqual({ shield: 100, lives: 1, gameOver: false });
    expect(gsm.restoreShield(10)).toBe(100);

    const hit2 = gsm.applyShieldDamage(40);
    expect(hit2.shield).toBe(60);
    expect(gsm.restoreShield(15)).toBe(75);

    const hit3 = gsm.applyShieldDamage(100);
    expect(hit3).toEqual({ shield: 0, lives: 0, gameOver: true });
    expect(gsm.isEnded()).toBe(true);
    expect(gsm.complete()).toBe(false);

    gsm.reset();
    expect(gsm.getState()).toBe('IDLE');
    expect(gsm.start()).toBe(true);
    expect(gsm.complete()).toBe(true);
  });

  it('tracks session elapsed time, Quick Play countdown, and Loop clamping', () => {
    const sm = new SessionManager('QUICK_PLAY', 30);
    expect(sm.getMode()).toBe('QUICK_PLAY');
    expect(sm.getTimeRemainingSec()).toBe(30);
    expect(sm.advanceTime(0)).toBe(false);
    expect(sm.advanceTime(15)).toBe(false);
    expect(sm.getTimeRemainingSec()).toBe(15);
    expect(sm.advanceTime(20)).toBe(true);
    expect(sm.getElapsedSec()).toBe(30);

    let nowMs = 1000;
    const scheduledCbs: Array<() => void> = [];
    let cancelled = false;
    const scheduler: FrameScheduler = {
      requestFrame(cb) {
        scheduledCbs.push(cb);
        return 42;
      },
      cancelFrame() {
        cancelled = true;
        scheduledCbs.length = 0;
      },
    };
    const ticks: number[] = [];
    const loop = new GameLoop((dt) => ticks.push(dt), { now: () => nowMs }, scheduler);
    loop.start();
    expect(loop.isRunning()).toBe(true);
    nowMs += 500; // 500ms jump should clamp to MAX_DELTA_SEC (0.05)
    scheduledCbs.shift()?.();
    expect(ticks[0]).toBe(ENGINE_CONSTANTS.MAX_DELTA_SEC);
    loop.stop();
    expect(cancelled).toBe(true);
    expect(loop.isRunning()).toBe(false);
  });
});
