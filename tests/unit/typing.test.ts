import { describe, expect, it } from 'vitest';
import { AccuracyCalculator } from '../../src/engine/typing/AccuracyCalculator';
import { CharacterValidator } from '../../src/engine/typing/CharacterValidator';
import { CpmCalculator } from '../../src/engine/typing/CpmCalculator';
import { KeyAnalyzer } from '../../src/engine/typing/KeyAnalyzer';
import { TypingEngine } from '../../src/engine/typing/TypingEngine';
import { WordValidator } from '../../src/engine/typing/WordValidator';
import { WpmCalculator } from '../../src/engine/typing/WpmCalculator';
import type { TargetEntity } from '../../src/engine/types';

function makeTarget(id: number, word: string, y = 100): TargetEntity {
  return {
    id,
    word,
    typedIndex: 0,
    hadMistake: false,
    kind: 'STANDARD',
    x: 200,
    y,
    speed: 50,
    spawnedAtMs: 0,
    lockableAtMs: 0,
  };
}

describe('CharacterValidator & WordValidator', () => {
  it('validates printable ASCII including punctuation and rejects control keys', () => {
    const cv = new CharacterValidator();
    expect(cv.isPrintableKey('a')).toBe(true);
    expect(cv.isPrintableKey('>')).toBe(true);
    expect(cv.isPrintableKey(' ')).toBe(true);
    expect(cv.isPrintableKey('Enter')).toBe(false);
    expect(cv.isPrintableKey('\n')).toBe(false);
    expect(cv.isMatch('?', '?')).toBe(true);
    expect(cv.isMatch('a', 'A')).toBe(false);
  });

  it('tracks word progress and remaining characters', () => {
    const wv = new WordValidator();
    expect(wv.nextChar('async', 0)).toBe('a');
    expect(wv.nextChar('async', -1)).toBeNull();
    expect(wv.nextChar('async', 5)).toBeNull();
    expect(wv.isComplete('async', 4)).toBe(false);
    expect(wv.isComplete('async', 5)).toBe(true);
    expect(wv.isComplete('', 0)).toBe(false);
    expect(wv.remaining('async', 0)).toBe('async');
    expect(wv.remaining('async', 2)).toBe('ync');
  });
});

describe('WpmCalculator, CpmCalculator, AccuracyCalculator & KeyAnalyzer', () => {
  it('computes raw, net, and burst WPM with time floor', () => {
    const wpm = new WpmCalculator(3, 6000);
    expect(wpm.calculateRawWpm(0, 10)).toBe(0);
    expect(wpm.calculateNetWpm(0, 0, 10)).toBe(0);
    // 50 chars in 60s = 10 WPM
    expect(wpm.calculateRawWpm(50, 60)).toBe(10);
    // Time floor: 15 chars in 1s uses 3s floor -> (15/5)/(3/60) = 60 WPM
    expect(wpm.calculateRawWpm(15, 1)).toBe(60);
    // Net WPM subtracts 0.5 word per mistake, floored at 0
    expect(wpm.calculateNetWpm(50, 2, 60)).toBe(9);
    expect(wpm.calculateNetWpm(5, 10, 60)).toBe(0);

    // Burst WPM over 6s window (0.1 min): 10 chars = 2 words / 0.1 min = 20 WPM
    expect(wpm.calculateBurstWpm([], 10000)).toBe(0);
    expect(wpm.calculateBurstWpm([1000, 2000], 10000)).toBe(0);
    expect(wpm.calculateBurstWpm([1000, 5000, 6000, 7000, 8000, 9000, 9100, 9200, 9300, 9400, 9500], 10000)).toBe(20);
  });

  it('computes raw and net CPM', () => {
    const cpm = new CpmCalculator(3);
    expect(cpm.calculateRawCpm(0, 60)).toBe(0);
    expect(cpm.calculateNetCpm(0, 0, 60)).toBe(0);
    expect(cpm.calculateRawCpm(300, 60)).toBe(300);
    expect(cpm.calculateNetCpm(300, 4, 60)).toBe(290);
    expect(cpm.calculateNetCpm(5, 10, 60)).toBe(0);
  });

  it('computes accuracy percentage', () => {
    const acc = new AccuracyCalculator();
    expect(acc.calculate(0, 0)).toBe(100);
    expect(acc.calculate(9, 10)).toBe(90);
    expect(acc.calculate(15, 10)).toBe(100);
  });

  it('tracks keystrokes, errors per char, reaction times, and resets', () => {
    const ka = new KeyAnalyzer();
    expect(ka.getAverageReactionMs()).toBeNull();
    ka.recordHit(1000, 'a');
    ka.recordHit(8000, 'b');
    ka.recordMistake('c');
    ka.recordMistake(null);
    ka.recordBackspace();
    ka.recordReactionTime(300);
    ka.recordReactionTime(500);
    ka.recordReactionTime(-10);

    expect(ka.getTotalKeystrokes()).toBe(4);
    expect(ka.getCorrectKeystrokes()).toBe(2);
    expect(ka.getMistakes()).toBe(2);
    expect(ka.getBackspaces()).toBe(1);
    expect(ka.getErrorCountForChar('c')).toBe(1);
    expect(ka.getAverageReactionMs()).toBe(400);
    expect(ka.getRecentCorrectTimestamps(8500)).toEqual([8000]);

    ka.reset();
    expect(ka.getTotalKeystrokes()).toBe(0);
    expect(ka.getAverageReactionMs()).toBeNull();
  });
});

describe('TypingEngine', () => {
  it('locks onto closest target matching first character and completes punctuation words', () => {
    const engine = new TypingEngine();
    const far = makeTarget(1, '=>', 100);
    const near = makeTarget(2, '=>', 400);

    const hit1 = engine.processKey('=', [far, near], 250);
    expect(hit1.kind).toBe('HIT');
    if (hit1.kind === 'HIT') {
      expect(hit1.target.id).toBe(2);
      expect(hit1.lockedNow).toBe(true);
      expect(hit1.completed).toBe(false);
    }

    const hit2 = engine.processKey('>', [far, near], 350);
    expect(hit2.kind).toBe('HIT');
    if (hit2.kind === 'HIT') {
      expect(hit2.completed).toBe(true);
    }
    expect(engine.getLockedTargetId()).toBeNull();
    expect(engine.getStats(10, 350).avgReactionMs).toBe(250);
  });

  it('handles mistakes, backspace, Escape unlock, and stale locked targets', () => {
    const engine = new TypingEngine({ allowBackspace: true });
    const target = makeTarget(1, 'Pick<T>', 200);

    expect(engine.processKey('Shift', [target], 100).kind).toBe('IGNORED');
    expect(engine.processKey('Escape', [target], 100).kind).toBe('IGNORED');
    expect(engine.processKey('Backspace', [target], 100).kind).toBe('IGNORED');

    // Miss while unlocked
    const missUnlocked = engine.processKey('z', [target], 100);
    expect(missUnlocked.kind).toBe('MISTAKE');

    // Lock and type 2 chars
    engine.processKey('P', [target], 120);
    engine.processKey('i', [target], 140);
    expect(target.typedIndex).toBe(2);

    // Mistake on locked target marks hadMistake
    const missLocked = engine.processKey('x', [target], 160);
    expect(missLocked.kind).toBe('MISTAKE');
    expect(target.hadMistake).toBe(true);

    // Backspace steps back to index 1, then unlocks at 0
    const bs1 = engine.processKey('Backspace', [target], 180);
    expect(bs1).toEqual({ kind: 'BACKSPACE', targetId: 1, typedIndex: 1 });
    const bs2 = engine.processKey('Backspace', [target], 200);
    expect(bs2).toEqual({ kind: 'UNLOCKED', targetId: 1 });
    expect(engine.getLockedTargetId()).toBeNull();

    // Lock again and unlock via Escape
    engine.processKey('P', [target], 220);
    expect(engine.processKey('Escape', [target], 240)).toEqual({ kind: 'UNLOCKED', targetId: 1 });

    // Stale locked target disappears from list
    engine.processKey('P', [target], 260);
    expect(engine.processKey('Backspace', [], 280).kind).toBe('IGNORED');
    expect(engine.getLockedTargetId()).toBeNull();

    // Re-lock and check stale target during printable key
    const t2 = makeTarget(2, 'code', 300);
    engine.processKey('c', [t2], 300);
    expect(engine.processKey('z', [], 320).kind).toBe('MISTAKE');
    expect(engine.getLockedTargetId()).toBeNull();
  });

  it('respects allowBackspace=false and clearLock', () => {
    const engine = new TypingEngine({ allowBackspace: false });
    const target = makeTarget(1, 'ab', 100);
    engine.processKey('a', [target], 100);
    expect(engine.processKey('Backspace', [target], 110).kind).toBe('IGNORED');
    expect(engine.clearLock()).toBe(1);
    expect(engine.getLockedTargetId()).toBeNull();
  });
});
