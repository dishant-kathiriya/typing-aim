import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/core/GameEngine';
import type { FrameScheduler } from '../../src/engine/core/GameLoop';
import type { HudSnapshot, TargetEntity } from '../../src/engine/types';
import { ArenaAdapter, type HudUiState } from '../../src/renderer/ArenaAdapter';
import { ARCADE_COLORS, EffectsManager, MAX_PARTICLES } from '../../src/renderer/EffectsManager';
import { GameRenderer } from '../../src/renderer/GameRenderer';
import { getTargetAccentColor } from '../../src/renderer/TargetRenderer';

function createMockCtx() {
  const calls: string[] = [];
  const grad = { addColorStop: () => {} };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    setTransform: () => {},
    translate: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillRect: () => {},
    fillText: (text: string) => calls.push(`text:${text}`),
    measureText: (text: string) => ({ width: text.length * 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}

function makeSnapshot(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    state: 'RUNNING',
    mode: 'QUICK_PLAY',
    difficulty: 'NORMAL',
    wave: 1,
    score: 100,
    combo: 1,
    maxCombo: 1,
    multiplier: 1.0,
    shield: 100,
    maxShield: 100,
    lives: 3,
    maxLives: 3,
    wordsDestroyed: 1,
    mistakes: 0,
    netWpm: 50,
    rawWpm: 50,
    netCpm: 250,
    accuracy: 100,
    elapsedSec: 5,
    timeRemainingSec: 85,
    lockedTargetId: null,
    ...overrides,
  };
}

function makeTarget(id: number, word: string, kind: TargetEntity['kind'] = 'STANDARD'): TargetEntity {
  return {
    id,
    word,
    typedIndex: 1,
    hadMistake: false,
    kind,
    x: 300,
    y: 250,
    speed: 60,
    spawnedAtMs: 0,
    lockableAtMs: 0,
  };
}

describe('EffectsManager & Particle Lifecycle', () => {
  it('spawns, updates, and recycles pooled particles without exceeding pool size', () => {
    const effects = new EffectsManager({ screenShake: true, reducedMotion: false });
    expect(effects.getParticles().length).toBe(MAX_PARTICLES);
    expect(effects.getActiveParticleCount()).toBe(0);

    effects.spawnBurst(200, 200, 20, ARCADE_COLORS.lime, 120, 0.3);
    expect(effects.getActiveParticleCount()).toBe(20);

    effects.update(0.15);
    expect(effects.getActiveParticleCount()).toBe(20);

    // After life expires, all particles deactivate cleanly
    effects.update(0.2);
    expect(effects.getActiveParticleCount()).toBe(0);
  });

  it('handles engine events for lasers, floating scores, combo/personal-best celebrations, and misses', () => {
    const effects = new EffectsManager({
      screenShake: true,
      reducedMotion: false,
      personalBestScore: 200,
    });
    const target = makeTarget(1, 'async', 'BONUS');

    effects.handleEngineEvent({ type: 'TARGET_LOCKED', targetId: 1 }, makeSnapshot(), [target]);
    effects.handleEngineEvent(
      { type: 'KEY_HIT', targetId: 1, char: 'a', typedIndex: 1 },
      makeSnapshot(),
      [target]
    );
    expect(effects.getLasers().length).toBe(1);

    effects.handleEngineEvent(
      { type: 'KEY_MISTAKE', targetId: 1, char: 'z' },
      makeSnapshot(),
      [target]
    );
    expect(effects.getMistakeState().targetId).toBe(1);

    // Combo x10 celebration
    effects.handleEngineEvent(
      { type: 'TARGET_DESTROYED', target, pointsAwarded: 150, perfect: true },
      makeSnapshot({ combo: 10, score: 150 }),
      []
    );
    expect(effects.getCelebration().banner).toBe('COMBO x10!');
    expect(effects.getFloatingTexts().length).toBe(1);

    // Personal best celebration
    effects.handleEngineEvent(
      { type: 'TARGET_DESTROYED', target, pointsAwarded: 120, perfect: false },
      makeSnapshot({ combo: 11, score: 270 }),
      []
    );
    expect(effects.getCelebration().banner).toBe('NEW PERSONAL BEST!');

    // Shield miss warning
    effects.handleEngineEvent(
      { type: 'TARGET_MISSED', target, shieldDamage: 20 },
      makeSnapshot({ shield: 80 }),
      []
    );
    expect(effects.getShieldWarningTimer()).toBeGreaterThan(0);

    // Advance enough time to clear timers
    effects.update(2.0);
    expect(effects.getLasers().length).toBe(0);
    expect(effects.getFloatingTexts().length).toBe(0);
    expect(effects.getCelebration().banner).toBeNull();
  });

  it('respects reducedMotion by capping particle bursts and disabling shake', () => {
    const effects = new EffectsManager({ screenShake: true, reducedMotion: true });
    effects.spawnBurst(100, 100, 18, ARCADE_COLORS.cyan, 100, 0.5);
    expect(effects.getActiveParticleCount()).toBe(4);

    effects.handleEngineEvent(
      { type: 'KEY_MISTAKE', targetId: 1, char: 'x' },
      makeSnapshot(),
      []
    );
    effects.update(0.016);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });
  });
});

describe('GameRenderer & Target Rendering States', () => {
  it('renders background, shield, targets (standard, bonus, fast, locked, mistake), lasers, and particles', () => {
    const renderer = new GameRenderer();
    const effects = new EffectsManager();
    const { ctx, calls } = createMockCtx();

    const targets: TargetEntity[] = [
      makeTarget(1, 'code', 'STANDARD'),
      makeTarget(2, 'async', 'BONUS'),
      makeTarget(3, 'fast', 'FAST'),
    ];

    expect(getTargetAccentColor('STANDARD')).toBe(ARCADE_COLORS.cyan);
    expect(getTargetAccentColor('BONUS')).toBe(ARCADE_COLORS.purple);
    expect(getTargetAccentColor('FAST')).toBe(ARCADE_COLORS.orange);

    effects.spawnLaser(300, 250, ARCADE_COLORS.orange, 0.2, 3);
    effects.spawnBurst(300, 250, 5, ARCADE_COLORS.lime, 100, 0.4);
    effects.spawnFloatingText(300, 230, '+120', ARCADE_COLORS.lime, 0.8, 1);

    renderer.updateBackground(0.016, false);
    renderer.render(
      ctx,
      1000,
      700,
      {
        targets,
        lockedTargetId: 1,
        shield: 25,
        maxShield: 100,
        lifecycleState: 'RUNNING',
        mistakeTargetId: 1,
        mistakeFlashTimer: 0.2,
        shieldWarningTimer: 0.3,
        shakeOffsetX: 2,
        shakeOffsetY: -1,
        turretAngleRad: -Math.PI / 2,
        celebrationBanner: 'COMBO x10!',
        celebrationTimer: 1.0,
      },
      effects,
      false
    );

    expect(calls.some((c) => c === 'text:c')).toBe(true);
    expect(calls.some((c) => c === 'text:ode')).toBe(true);
    expect(calls.some((c) => c === 'text:+SHIELD')).toBe(true);
    expect(calls.some((c) => c === 'text:FAST')).toBe(true);
    expect(calls.some((c) => c === 'text:COMBO x10!')).toBe(true);
  });
});

describe('ArenaAdapter Integration, Visibility & Cleanup', () => {
  it('connects GameEngine to GameRenderer, handles visibility pause/resume, and cleans up RAF', () => {
    let nowMs = 1000;
    let cancelledHandle: number | null = null;
    let nextHandle = 1;
    const callbacks = new Map<number, () => void>();

    const scheduler: FrameScheduler = {
      requestFrame(cb) {
        const id = nextHandle++;
        callbacks.set(id, cb);
        return id;
      },
      cancelFrame(id) {
        cancelledHandle = id;
        callbacks.delete(id);
      },
    };

    const engine = new GameEngine(
      {
        mode: 'QUICK_PLAY',
        difficulty: 'BEGINNER',
        wordPack: 'standard',
        clock: { now: () => nowMs },
        rng: { next: () => 0.4 },
      },
      undefined,
      scheduler
    );

    const { ctx } = createMockCtx();
    const hudUpdates: HudUiState[] = [];

    const adapter = new ArenaAdapter(
      engine,
      {
        getContext: () => ctx,
        getPixelSize: () => ({ width: 1000, height: 700 }),
      },
      (hud) => hudUpdates.push(hud),
      { screenShake: true, reducedMotion: false, personalBestScore: 500 },
      { now: () => nowMs },
      scheduler
    );

    adapter.start();
    expect(adapter.isLoopRunning()).toBe(true);
    expect(hudUpdates.length).toBeGreaterThan(0);

    // Step a frame
    nowMs += 100;
    adapter.stepFrame(nowMs);
    expect(hudUpdates[hudUpdates.length - 1]?.snapshot.elapsedSec).toBeGreaterThan(0);

    // Visibility hidden pauses engine & stops RAF
    adapter.setVisible(false);
    expect(adapter.isLoopRunning()).toBe(false);
    expect(engine.getSnapshot().state).toBe('PAUSED');
    expect(cancelledHandle).not.toBeNull();

    // Visibility restored keeps game paused until explicit resume
    adapter.setVisible(true);
    expect(engine.getSnapshot().state).toBe('PAUSED');
    expect(adapter.isLoopRunning()).toBe(false);

    // Resume restarts RAF
    adapter.resume();
    expect(engine.getSnapshot().state).toBe('RUNNING');
    expect(adapter.isLoopRunning()).toBe(true);

    // Destroy cleans up RAF & ignores subsequent calls
    adapter.destroy();
    expect(adapter.isLoopRunning()).toBe(false);
    expect(callbacks.size).toBe(0);
    adapter.handleKey('a'); // no-op after destroy
    adapter.start(); // no-op after destroy
    adapter.stepFrame(nowMs + 16); // no-op after destroy
    adapter.destroy(); // idempotent
  });

  it('handles visualEffects=false, reducedMotion background, zero canvas size, and null context', () => {
    const effects = new EffectsManager({ visualEffects: false, screenShake: false });
    effects.spawnBurst(100, 100, 10, ARCADE_COLORS.cyan, 100, 0.5);
    effects.spawnLaser(100, 100, ARCADE_COLORS.orange, 0.2, 3);
    expect(effects.getActiveParticleCount()).toBe(0);
    expect(effects.getLasers().length).toBe(0);
    effects.update(0); // non-positive dt no-op

    const renderer = new GameRenderer();
    const { ctx } = createMockCtx();
    renderer.updateBackground(0.016, true);
    renderer.render(
      ctx,
      0,
      0,
      {
        targets: [],
        lockedTargetId: null,
        shield: 10,
        maxShield: 0,
        lifecycleState: 'IDLE',
        mistakeTargetId: null,
        mistakeFlashTimer: 0,
        shieldWarningTimer: 0,
        shakeOffsetX: 0,
        shakeOffsetY: 0,
        turretAngleRad: -Math.PI / 2,
        celebrationBanner: null,
        celebrationTimer: 0,
      },
      effects,
      true
    );
    renderer.render(
      ctx,
      1000,
      700,
      {
        targets: [],
        lockedTargetId: null,
        shield: 10,
        maxShield: 0,
        lifecycleState: 'IDLE',
        mistakeTargetId: null,
        mistakeFlashTimer: 0,
        shieldWarningTimer: 0,
        shakeOffsetX: 0,
        shakeOffsetY: 0,
        turretAngleRad: -Math.PI / 2,
        celebrationBanner: null,
        celebrationTimer: 0,
      },
      effects,
      true
    );

    const engine = new GameEngine({ mode: 'ENDLESS', difficulty: 'NORMAL', wordPack: 'mixed' });
    const nullSurfaceAdapter = new ArenaAdapter(
      engine,
      { getContext: () => null, getPixelSize: () => ({ width: 0, height: 0 }) },
      () => {}
    );
    nullSurfaceAdapter.renderSingleFrame();
    nullSurfaceAdapter.updateOptions({ visualEffects: true });
    nullSurfaceAdapter.destroy();
  });
});
