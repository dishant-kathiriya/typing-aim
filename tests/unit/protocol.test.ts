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

  it('maintains v1 backward compatibility while validating optional v2 fields', () => {
    // v1 UserSettings without v2 fields must remain valid
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          soundEnabled: true,
          musicEnabled: false,
          masterVolume: 0.7,
          difficulty: 'NORMAL',
          visualEffects: true,
          screenShake: true,
          reducedMotion: false,
          theme: 'neon-arcade',
          keyboardVisualization: false,
          wordPack: 'mixed',
        },
      })
    ).toBe(true);

    // v2 UserSettings with valid optional fields
    expect(
      isWebviewMessage({
        type: 'UPDATE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          defaultContentCategory: 'prog-syntax',
          lastSelectedGame: 'cyber-runner',
          autoPauseOnBlur: false,
          showComboPopups: true,
        },
      })
    ).toBe(true);

    // Reject invalid v2 UserSettings fields
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          lastSelectedGame: 'unknown-game',
        },
      })
    ).toBe(false);
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          defaultContentCategory: 'invalid-category',
        },
      })
    ).toBe(false);

    // v2 SAVE_SESSION with gameId, contentCategory, v2 outcome, and gameMetrics
    expect(
      isWebviewMessage({
        type: 'SAVE_SESSION',
        payload: {
          sessionId: 'v2-racer-1',
          gameId: 'typing-racer',
          contentCategory: 'business-comm',
          mode: 'QUICK_PLAY',
          outcome: 'RACE_FINISHED',
          score: 1400,
          netWpm: 80,
          rawWpm: 84,
          netCpm: 400,
          accuracy: 96,
          maxCombo: 20,
          wordsDestroyed: 28,
          targetsMissed: 1,
          mistakes: 2,
          avgReactionMs: 260,
          durationSec: 75,
          timestamp: 1700000000000,
          gameMetrics: {
            topSpeedKmh: 185,
            raceRank: 1,
          },
        },
      })
    ).toBe(true);

    // Reject invalid gameId, contentCategory, or out-of-range gameMetrics
    expect(
      isWebviewMessage({
        type: 'SAVE_SESSION',
        payload: {
          gameId: 'bad-game',
          mode: 'QUICK_PLAY',
          outcome: 'OXYGEN_DEPLETED',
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

    expect(
      isWebviewMessage({
        type: 'SAVE_SESSION',
        payload: {
          gameId: 'deep-dive',
          mode: 'ENDLESS',
          outcome: 'OXYGEN_DEPLETED',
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
          gameMetrics: { maxDepthMeters: -5 },
        },
      })
    ).toBe(false);
  });

  it('validates v3.1 UserSettings fields and OPEN_EXTERNAL_URL https:// allowlist', () => {
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          theme: 'vscode-adaptive',
          calmEffectsMode: true,
          keystrokeSound: 'arcade',
          hudDensity: 'standard',
          lastRunByGame: {
            'typing-racer': {
              mode: 'TIME_ATTACK',
              contentCategory: 'prog-syntax',
              durationSec: 120,
              targetWave: 5,
              difficulty: 'HARD',
              trackId: 'alpine-circuit',
            },
          },
        },
      })
    ).toBe(true);

    // Rejects invalid v3.1 fields
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          keystrokeSound: 'mechanical-loud',
        },
      })
    ).toBe(false);
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          hudDensity: 'ultra-wide',
        },
      })
    ).toBe(false);
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          lastRunByGame: {
            'unknown-game': {
              mode: 'QUICK_PLAY',
              contentCategory: 'mixed',
              durationSec: 90,
              targetWave: 5,
              difficulty: 'NORMAL',
            },
          },
        },
      })
    ).toBe(false);
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          ...DEFAULT_USER_SETTINGS,
          lastRunByGame: {
            'typing-arena': {
              mode: 'QUICK_PLAY',
              contentCategory: 'mixed',
              durationSec: 5, // below [15..600]
              targetWave: 5,
              difficulty: 'NORMAL',
            },
          },
        },
      })
    ).toBe(false);

    // OPEN_EXTERNAL_URL allowlist
    expect(
      isWebviewMessage({
        type: 'OPEN_EXTERNAL_URL',
        payload: { url: 'https://marketplace.visualstudio.com/items?itemName=typing-aim' },
      })
    ).toBe(true);

    for (const badUrl of [
      'http://example.com',
      'javascript:alert(1)',
      'command:workbench.action.openSettings',
      'file:///etc/passwd',
      'not-a-url',
      '',
      `https://example.com/${'a'.repeat(250)}`,
    ]) {
      expect(
        isWebviewMessage({
          type: 'OPEN_EXTERNAL_URL',
          payload: { url: badUrl },
        })
      ).toBe(false);
    }
  });

  it('validates optional lowGraphics boolean setting', () => {
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: { ...DEFAULT_USER_SETTINGS, lowGraphics: true },
      })
    ).toBe(true);
    expect(
      isWebviewMessage({
        type: 'SAVE_SETTINGS',
        payload: { ...DEFAULT_USER_SETTINGS, lowGraphics: 'yes' },
      })
    ).toBe(false);
  });
});
