import { describe, expect, it } from 'vitest';
import { AchievementEngine } from '../../src/engine/achievements/AchievementEngine';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import { GameEngine } from '../../src/engine/core/GameEngine';
import { GAME_METADATA_CATALOG } from '../../src/engine/registry/GameRegistry';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  DEFAULT_USER_SETTINGS,
  type SessionResult,
} from '../../src/shared/types';
import { SoundManager } from '../../src/webview/audio/SoundManager';
import { CONTENT_CATEGORY_META } from '../../src/webview/contentCatalog';
import { createWebviewGameRegistry } from '../../src/webview/gameRegistry';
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

describe('appReducer navigation, 5-game selection, 9-category content, results, and settings', () => {
  it('handles full flow across all 7 screens: HOME -> SELECT -> CONFIG -> PLAY -> RESULTS -> PROGRESS -> SETTINGS', () => {
    let state = createInitialAppState();
    expect(state.page).toBe('HOME');
    expect(state.selectedGameId).toBe('typing-arena');
    expect(state.selectedContentCategory).toBe('mixed');

    state = appReducer(state, { type: 'NAVIGATE', page: 'SELECT' });
    expect(state.page).toBe('SELECT');

    state = appReducer(state, { type: 'SELECT_GAME', gameId: 'typing-racer', openConfig: true });
    expect(state.page).toBe('CONFIG');
    expect(state.selectedGameId).toBe('typing-racer');

    state = appReducer(state, {
      type: 'START_GAME',
      config: {
        gameId: 'typing-racer',
        mode: 'TIME_ATTACK',
        contentCategory: 'prog-syntax',
        trackId: 'alpine-circuit',
        durationSec: 30,
        targetWave: 5,
      },
    });
    expect(state.page).toBe('PLAY');
    expect(state.runConfig.gameId).toBe('typing-racer');
    expect(state.runConfig.mode).toBe('TIME_ATTACK');
    expect(state.runConfig.contentCategory).toBe('prog-syntax');
    expect(state.runConfig.trackId).toBe('alpine-circuit');
    expect(state.runConfig.durationSec).toBe(30);

    const result: SessionResult = {
      gameId: 'typing-racer',
      contentCategory: 'prog-syntax',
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
      gameMetrics: {
        topSpeedKmh: 280,
        raceRank: 1,
      },
    };

    state = appReducer(state, { type: 'COMPLETE_SESSION', result });
    expect(state.page).toBe('RESULTS');
    expect(state.lastResult?.score).toBe(950);
    expect(state.lastResult?.gameId).toBe('typing-racer');
    expect(state.newRecordFlags.score).toBe(true);
    expect(state.records.quickPlay.bestScore).toBe(0);
    expect(state.records.byGame['typing-racer'].bestScore).toBe(950);
    expect(state.records.byGame['typing-racer'].bestTopSpeedKmh).toBe(280);
    expect(state.contentMastery['prog-syntax'].promptsCompleted).toBe(18);
    expect(state.newAchievements.some((a) => a.id === 'first-launch')).toBe(true);
    expect(state.newAchievements.some((a) => a.id === 'racer-debut')).toBe(true);
    expect(state.recentSessions.length).toBe(1);

    // Play Again re-enters PLAY with same runConfig
    state = appReducer(state, { type: 'START_GAME', config: state.runConfig });
    expect(state.page).toBe('PLAY');

    // Progress & Settings screens
    state = appReducer(state, { type: 'NAVIGATE', page: 'PROGRESS' });
    expect(state.page).toBe('PROGRESS');

    state = appReducer(state, { type: 'NAVIGATE', page: 'SETTINGS' });
    expect(state.page).toBe('SETTINGS');

    // Legacy 'ARENA' alias resolves to 'PLAY'
    state = appReducer(state, { type: 'NAVIGATE', page: 'ARENA' });
    expect(state.page).toBe('PLAY');

    // Return Home
    state = appReducer(state, { type: 'NAVIGATE', page: 'HOME' });
    expect(state.page).toBe('HOME');
  });

  it('supports START_MODE quickPlay launch and all 5 games & 9 content categories', () => {
    let state = createInitialAppState();
    state = appReducer(state, {
      type: 'START_MODE',
      mode: 'QUICK_PLAY',
      gameId: 'deep-dive',
    });
    expect(state.page).toBe('PLAY');
    expect(state.selectedGameId).toBe('deep-dive');
    expect(state.runConfig.gameId).toBe('deep-dive');
    expect(state.runConfig.mode).toBe('QUICK_PLAY');

    // Unsupported mode for typing-racer (NEVER_STOP) falls back to game's defaultMode
    state = appReducer(state, {
      type: 'START_MODE',
      mode: 'NEVER_STOP',
      gameId: 'typing-racer',
    });
    expect(state.runConfig.gameId).toBe('typing-racer');
    expect(state.runConfig.mode).toBe('QUICK_PLAY');

    // Registry registers all 5 controllers and renderers
    const registry = createWebviewGameRegistry();
    for (const gameId of ALL_GAME_IDS) {
      expect(registry.hasController(gameId)).toBe(true);
      expect(registry.hasRenderer(gameId)).toBe(true);
      expect(GAME_METADATA_CATALOG[gameId].supportedModes.length).toBeGreaterThan(0);
    }

    // All 9 content categories have metadata and valid sample prompts
    const contentEngine = new ContentEngine({ includeLegacyWords: false });
    for (const cat of ALL_CONTENT_CATEGORIES) {
      expect(CONTENT_CATEGORY_META[cat].label.length).toBeGreaterThan(0);
      const sample = contentEngine.pickPrompt(
        {
          category: cat,
          preferredKind: 'ANY',
          minLength: 2,
          maxLength: 72,
          allowPunctuation: true,
          difficulty: 'NORMAL',
        },
        { next: () => 0.25 }
      );
      expect(sample.text.length).toBeGreaterThan(0);
    }

    // Achievement definitions are available offline for ProgressPage & ResultsPage
    expect(AchievementEngine.getAllDefinitions().length).toBeGreaterThan(10);
  });

  it('persists and resets v1 + v2 settings within app session and handles visibility', () => {
    let state = createInitialAppState();
    state = appReducer(state, {
      type: 'UPDATE_SETTINGS',
      settings: {
        ...DEFAULT_USER_SETTINGS,
        soundEnabled: false,
        difficulty: 'HARD',
        theme: 'solar-flare',
        defaultContentCategory: 'interview-sentences',
        lastSelectedGame: 'cyber-runner',
        autoPauseOnBlur: false,
        showComboPopups: false,
      },
    });
    expect(state.settings.soundEnabled).toBe(false);
    expect(state.settings.difficulty).toBe('HARD');
    expect(state.settings.theme).toBe('solar-flare');
    expect(state.settings.defaultContentCategory).toBe('interview-sentences');
    expect(state.settings.lastSelectedGame).toBe('cyber-runner');
    expect(state.settings.autoPauseOnBlur).toBe(false);
    expect(state.settings.showComboPopups).toBe(false);
    expect(state.selectedContentCategory).toBe('interview-sentences');
    expect(state.selectedGameId).toBe('cyber-runner');

    state = appReducer(state, { type: 'RESET_SETTINGS' });
    expect(state.settings).toEqual(DEFAULT_USER_SETTINGS);

    state = appReducer(state, { type: 'SET_HOST_VISIBILITY', visible: false });
    expect(state.hostVisible).toBe(false);
  });

  it('merges DEFAULT_USER_SETTINGS on STATE_SYNC, uses lastRunByGame on START_MODE, and guards 0-word accuracy', () => {
    let state = createInitialAppState({
      lastRunByGame: {
        'deep-dive': {
          mode: 'WAVE_CHALLENGE',
          contentCategory: 'prog-terminology',
          durationSec: 120,
          targetWave: 8,
          difficulty: 'HARD',
        },
      },
    });

    // START_MODE consults lastRunByGame[gameId] and supports explicit contentCategory override
    state = appReducer(state, {
      type: 'START_MODE',
      mode: 'ENDLESS',
      gameId: 'deep-dive',
      contentCategory: 'pro-vocab',
    });
    expect(state.runConfig.mode).toBe('ENDLESS');
    expect(state.runConfig.contentCategory).toBe('pro-vocab');
    expect(state.runConfig.durationSec).toBe(120);
    expect(state.runConfig.targetWave).toBe(8);
    expect(state.runConfig.difficulty).toBe('HARD');

    // STATE_SYNC merges DEFAULT_USER_SETTINGS when partial v1/v2 settings arrive
    const partialSettings = { ...DEFAULT_USER_SETTINGS } as Record<string, unknown>;
    delete partialSettings.calmEffectsMode;
    state = appReducer(state, {
      type: 'STATE_SYNC',
      payload: {
        profile: state.profile,
        settings: partialSettings as typeof DEFAULT_USER_SETTINGS,
        records: state.records,
        recentSessions: [],
      },
    });
    expect(state.settings.calmEffectsMode).toBe(false);
    expect(state.settings.screenShake).toBe(false);

    // 0-word session does not pollute bestAccuracy
    state = appReducer(state, {
      type: 'COMPLETE_SESSION',
      result: {
        gameId: 'space-survival',
        contentCategory: 'mixed',
        mode: 'WAVE_CHALLENGE',
        outcome: 'HULL_DESTROYED',
        score: 0,
        netWpm: 0,
        rawWpm: 0,
        netCpm: 0,
        accuracy: 100,
        maxCombo: 0,
        wordsDestroyed: 0,
        targetsMissed: 1,
        mistakes: 0,
        avgReactionMs: null,
        durationSec: 10,
        timestamp: 2000,
      },
    });
    expect(state.records.byGame['space-survival'].bestAccuracy).toBe(0);
    expect(state.newRecordFlags.accuracy).toBe(false);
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
