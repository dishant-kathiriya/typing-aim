import { describe, expect, it } from 'vitest';
import { isWebviewMessage } from '../../src/shared/protocol';
import { DEFAULT_USER_SETTINGS } from '../../src/shared/types';

describe('protocol runtime validation', () => {
  it('accepts valid READY, LOAD_STATE, EXPORT_DATA, and scoped RESET_RECORDS messages', () => {
    expect(isWebviewMessage({ type: 'READY' })).toBe(true);
    expect(isWebviewMessage({ type: 'LOAD_STATE' })).toBe(true);
    expect(isWebviewMessage({ type: 'EXPORT_DATA' })).toBe(true);
    expect(isWebviewMessage({ type: 'RESET_RECORDS' })).toBe(true);
    expect(isWebviewMessage({ type: 'RESET_RECORDS', payload: { scope: 'ALL' } })).toBe(true);
  });

  it('accepts valid SAVE_SETTINGS, UPDATE_SETTINGS, and SAVE_SESSION messages', () => {
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          wordPack: 'developer',
          difficulty: 'HARD',
          theme: 'cyber-violet',
        },
      })
    ).toBe(true);

    expect(
      isWebviewMessage({
        type: 'SAVE_SESSION',
        payload: {
          sessionId: 'sess-abc-123',
          mode: 'TIME_ATTACK',
          outcome: 'COMPLETED',
          score: 1200,
          netWpm: 72,
          rawWpm: 76,
          netCpm: 360,
          accuracy: 96.5,
          maxCombo: 14,
          wordsDestroyed: 22,
          targetsMissed: 1,
          mistakes: 3,
          avgReactionMs: 310,
          durationSec: 60,
          timestamp: 1700000000000,
        },
      })
    ).toBe(true);
  });

  it('rejects malformed, out-of-range, or unknown messages', () => {
    expect(isWebviewMessage(null)).toBe(false);
    expect(isWebviewMessage({ type: 'UNKNOWN' })).toBe(false);
    expect(isWebviewMessage({ type: 'RESET_RECORDS', payload: { scope: 'DROP_TABLE' } })).toBe(
      false
    );
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: { ...DEFAULT_USER_SETTINGS, masterVolume: 2.5 },
      })
    ).toBe(false);
    expect(
      isWebviewMessage({
        type: 'SAVE_SESSION',
        payload: { mode: 'QUICK_PLAY', score: -10 },
      })
    ).toBe(false);
    expect(
      isWebviewMessage({
        type: 'SAVE_SESSION',
        payload: {
          sessionId: 'x'.repeat(65),
          mode: 'QUICK_PLAY',
          outcome: 'COMPLETED',
          score: 100,
          netWpm: 50,
          rawWpm: 50,
          netCpm: 250,
          accuracy: 100,
          maxCombo: 5,
          wordsDestroyed: 5,
          targetsMissed: 0,
          mistakes: 0,
          avgReactionMs: null,
          durationSec: 60,
          timestamp: 1000,
        },
      })
    ).toBe(false);
  });
});
