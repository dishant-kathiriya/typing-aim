import { describe, expect, it } from 'vitest';
import { ENGINE_CONSTANTS } from '../../src/engine/constants';
import { ComboManager } from '../../src/engine/scoring/ComboManager';
import { MultiplierManager } from '../../src/engine/scoring/MultiplierManager';
import { ScoreManager } from '../../src/engine/scoring/ScoreManager';
import type { TargetEntity } from '../../src/engine/types';

function makeTarget(word: string, kind: TargetEntity['kind'] = 'STANDARD', hadMistake = false): TargetEntity {
  return {
    id: 1,
    word,
    typedIndex: word.length,
    hadMistake,
    kind,
    x: 100,
    y: 100,
    speed: 50,
    spawnedAtMs: 0,
    lockableAtMs: 0,
  };
}

describe('ComboManager & MultiplierManager', () => {
  it('tracks combo, maxCombo, and combo bonus steps', () => {
    const cm = new ComboManager();
    for (let i = 0; i < 6; i++) {
      cm.increment();
    }
    expect(cm.getCombo()).toBe(6);
    expect(cm.getMaxCombo()).toBe(6);
    expect(cm.getComboBonus()).toBe(ENGINE_CONSTANTS.COMBO_BONUS_PER_STEP);

    cm.breakCombo();
    expect(cm.getCombo()).toBe(0);
    expect(cm.getMaxCombo()).toBe(6);

    cm.reset();
    expect(cm.getMaxCombo()).toBe(0);
  });

  it('calculates clamped multipliers from burst WPM and combo', () => {
    const mm = new MultiplierManager();
    expect(mm.calculate(0, 0)).toBe(ENGINE_CONSTANTS.MIN_MULTIPLIER);
    expect(mm.calculate(200, 100)).toBeLessThanOrEqual(ENGINE_CONSTANTS.MAX_MULTIPLIER);
    expect(mm.calculate(110, 10)).toBeGreaterThan(2.0);
  });
});

describe('ScoreManager', () => {
  it('awards base, perfect, special, and fast bonuses and applies penalties', () => {
    const sm = new ScoreManager();
    const standardPerfect = sm.awardTarget(makeTarget('code', 'STANDARD', false), 40);
    expect(standardPerfect.perfect).toBe(true);
    expect(standardPerfect.pointsAwarded).toBeGreaterThan(0);

    const bonusTarget = sm.awardTarget(makeTarget('async', 'BONUS', true), 80);
    expect(bonusTarget.perfect).toBe(false);
    expect(bonusTarget.pointsAwarded).toBeGreaterThan(standardPerfect.pointsAwarded);

    const fastTarget = sm.awardTarget(makeTarget('node', 'FAST', false), 90);
    expect(fastTarget.combo).toBe(3);

    const beforePenalty = sm.getScore();
    sm.applyMistakePenalty(50);
    expect(sm.getCombo()).toBe(0);
    expect(sm.getScore()).toBe(beforePenalty - ENGINE_CONSTANTS.MISTAKE_SCORE_PENALTY);

    sm.applyMissPenalty(50);
    expect(sm.getScore()).toBe(
      beforePenalty - ENGINE_CONSTANTS.MISTAKE_SCORE_PENALTY - ENGINE_CONSTANTS.MISS_SCORE_PENALTY
    );

    sm.reset();
    expect(sm.getScore()).toBe(0);
    expect(sm.getMultiplier()).toBe(ENGINE_CONSTANTS.MIN_MULTIPLIER);

    // Score never drops below 0
    sm.applyMissPenalty(0);
    expect(sm.getScore()).toBe(0);
  });
});
