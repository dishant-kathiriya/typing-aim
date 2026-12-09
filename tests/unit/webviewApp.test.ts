import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/core/GameEngine';
import { DEFAULT_USER_SETTINGS, type SessionResult } from '../../src/shared/types';
import { SoundManager } from '../../src/webview/audio/SoundManager';
import { appReducer, createInitialAppState } from '../../src/webview/stores/appReducer';

function createMockAudioContext() {
  let state: AudioContextState = 'suspended';
  let resumed = 0;
  let closed = 0;
  let oscCreated = 0;
  const masterGainValues: number[] = [];

  const mockCtx = {
    get state() {
      return state;
    },
    currentTime: 0,
    destination: {},
    resume: async () => {
      resumed++;
      state = 'running';
    },
    close: async () => {
      closed++;
    },
    createGain: () => ({
      gain: {
        setValueAtTime: (val: number) => {
          masterGainValues.push(val);
        },
        exponentialRampToValueAtTime: () => {},
      },
      connect: () => {},
    }),
    createOscillator: () => {
      oscCreated++;
      return {
        type: 'sine',
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        start: () => {},
        stop: () => {},
      };
    },
  } as unknown as AudioContext;

  return {
    factory: () => mockCtx,
    stats: () => ({ state, resumed, closed, oscCreated, masterGainValues }),
  };
}

describe('appReducer navigation, mode selection, results, and settings', () => {
  it('handles full flow: HOME -> SELECT -> ARENA -> RESULTS -> Play Again -> HOME', () => {
    let state = createInitialAppState();
    expect(state.page).toBe('HOME');

    state = appReducer(state, { type: 'NAVIGATE', page: 'SELECT' });
    expect(state.page).toBe('SELECT');

    state = appReducer(state, {
      type: 'START_GAME',
      config: { mode: 'TIME_ATTACK', durationSec: 30, targetWave: 5 },
    });
    expect(state.page).toBe('ARENA');
    expect(state.runConfig.mode).toBe('TIME_ATTACK');
    expect(state.runConfig.durationSec).toBe(30);

    const result: SessionResult = {
      mode: 'TIME_ATTACK',
      outcome: 'COMPLETED',
      score: 950,
      netWpm: 68,
      rawWpm: 72,
      netCpm: 340,
      accuracy: 95.2,
      maxCombo: 12,
      wordsDestroyed: 18,
      targetsMissed: 1,
      mistakes: 2,
      avgReactionMs: 320,
      durationSec: 30,
      timestamp: 1000,
    };

    state = appReducer(state, { type: 'COMPLETE_SESSION', result });
    expect(state.page).toBe('RESULTS');
    expect(state.lastResult?.score).toBe(950);
    expect(state.newRecordFlags.score).toBe(true);
    expect(state.records.quickPlay.bestScore).toBe(950);
    expect(state.recentSessions.length).toBe(1);

    // Play Again re-enters ARENA with same runConfig
    state = appReducer(state, { type: 'START_GAME', config: state.runConfig });
    expect(state.page).toBe('ARENA');

    // Return Home
    state = appReducer(state, { type: 'NAVIGATE', page: 'HOME' });
    expect(state.page).toBe('HOME');
  });

  it('persists and resets settings within app session and handles visibility', () => {
    let state = createInitialAppState();
    state = appReducer(state, {
      type: 'UPDATE_SETTINGS',
      settings: {
        ...DEFAULT_USER_SETTINGS,
        soundEnabled: false,
        difficulty: 'HARD',
        theme: 'solar-flare',
      },
    });
    expect(state.settings.soundEnabled).toBe(false);
    expect(state.settings.difficulty).toBe('HARD');
    expect(state.settings.theme).toBe('solar-flare');

    state = appReducer(state, { type: 'RESET_SETTINGS' });
    expect(state.settings).toEqual(DEFAULT_USER_SETTINGS);

    state = appReducer(state, { type: 'SET_HOST_VISIBILITY', visible: false });
    expect(state.hostVisible).toBe(false);
  });
});

describe('GameEngine modes integration (TIME_ATTACK & WAVE_CHALLENGE)', () => {
  it('completes TIME_ATTACK at configured duration and WAVE_CHALLENGE when targetWave is surpassed', () => {
    let nowMs = 1000;
    const timeAttack = new GameEngine({
      mode: 'TIME_ATTACK',
      difficulty: 'NORMAL',
      wordPack: 'mixed',
      quickPlayDurationSec: 15,
      clock: { now: () => nowMs },
      rng: { next: () => 0.4 },
    });

    timeAttack.start(false);
    for (let i = 0; i < 300; i++) {
      nowMs += 50;
      timeAttack.tick(0.05);
      if (timeAttack.getSnapshot().state === 'COMPLETED') {
        break;
      }
    }
    expect(timeAttack.getSnapshot().state).toBe('COMPLETED');
    expect(timeAttack.getResult()?.durationSec).toBe(15);
    expect(timeAttack.getResult()?.netCpm).toBe(0);
    timeAttack.destroy();

    const waveChallenge = new GameEngine({
      mode: 'WAVE_CHALLENGE',
      difficulty: 'BEGINNER',
      wordPack: 'standard',
      targetWave: 2,
      maxShield: 1000,
      maxLives: 10,
      clock: { now: () => nowMs },
      rng: { next: () => 0.4 },
    });
    waveChallenge.start(false);
    // Wave 1: 0-20s, Wave 2: 20-40s, Wave 3 (> targetWave 2): >=40s
    for (let i = 0; i < 820; i++) {
      nowMs += 50;
      waveChallenge.tick(0.05);
      if (waveChallenge.getSnapshot().state === 'COMPLETED') {
        break;
      }
    }
    expect(waveChallenge.getSnapshot().state).toBe('COMPLETED');
    waveChallenge.destroy();
  });
});

describe('SoundManager & SoundSynth Web Audio controls', () => {
  it('unlocks suspended AudioContext, respects mute/volume, manages music, and cleans up', () => {
    const mock = createMockAudioContext();
    const sm = new SoundManager(
      { soundEnabled: true, musicEnabled: true, masterVolume: 0.5 },
      mock.factory
    );

    sm.unlock();
    expect(mock.stats().resumed).toBe(1);

    sm.playButton();
    const snap = {
      state: 'RUNNING' as const,
      mode: 'QUICK_PLAY' as const,
      difficulty: 'NORMAL' as const,
      wave: 1,
      score: 100,
      combo: 10,
      maxCombo: 10,
      multiplier: 1.5,
      shield: 100,
      maxShield: 100,
      lives: 3,
      maxLives: 3,
      wordsDestroyed: 10,
      mistakes: 0,
      netWpm: 60,
      rawWpm: 60,
      netCpm: 300,
      accuracy: 100,
      elapsedSec: 10,
      timeRemainingSec: 80,
      lockedTargetId: null,
    };

    sm.handleEngineEvent({ type: 'STATE_CHANGED', state: 'RUNNING' }, snap);
    expect(sm.isMusicPlaying()).toBe(true);

    sm.handleEngineEvent({ type: 'KEY_HIT', targetId: 1, char: 'a', typedIndex: 1 }, snap);
    sm.handleEngineEvent({ type: 'KEY_MISTAKE', targetId: 1, char: 'x' }, snap);
    sm.handleEngineEvent(
      {
        type: 'TARGET_DESTROYED',
        target: {
          id: 1,
          word: 'aim',
          typedIndex: 3,
          hadMistake: false,
          kind: 'STANDARD',
          x: 100,
          y: 100,
          speed: 50,
          spawnedAtMs: 0,
          lockableAtMs: 0,
        },
        pointsAwarded: 50,
        perfect: true,
      },
      snap
    );
    sm.handleEngineEvent(
      {
        type: 'TARGET_MISSED',
        target: {
          id: 2,
          word: 'bug',
          typedIndex: 0,
          hadMistake: false,
          kind: 'STANDARD',
          x: 100,
          y: 620,
          speed: 50,
          spawnedAtMs: 0,
          lockableAtMs: 0,
        },
        shieldDamage: 20,
      },
      snap
    );

    const oscBeforeMute = mock.stats().oscCreated;
    expect(oscBeforeMute).toBeGreaterThan(5);

    // Muting stops music and suppresses further oscillator creation
    sm.updateConfig({ soundEnabled: false, musicEnabled: false, masterVolume: 0 });
    expect(sm.isMusicPlaying()).toBe(false);
    sm.playButton();
    expect(mock.stats().oscCreated).toBe(oscBeforeMute);

    // Re-enable and trigger game over
    sm.updateConfig({ soundEnabled: true, masterVolume: 0.8 });
    sm.handleEngineEvent(
      {
        type: 'SESSION_ENDED',
        result: {
          mode: 'ENDLESS',
          outcome: 'SHIELD_DEPLETED',
          score: 100,
          netWpm: 60,
          rawWpm: 60,
          netCpm: 300,
          accuracy: 100,
          maxCombo: 10,
          wordsDestroyed: 10,
          targetsMissed: 3,
          mistakes: 1,
          avgReactionMs: 300,
          durationSec: 20,
          timestamp: 2000,
        },
      },
      snap
    );
    expect(mock.stats().oscCreated).toBeGreaterThan(oscBeforeMute);

    sm.dispose();
    expect(mock.stats().closed).toBe(1);
  });
});
