import { describe, expect, it, vi } from 'vitest';
import type { GameSpecificRenderState } from '../../src/engine/core/IGameController';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { TypingRacerOverlayRenderer } from '../../src/renderer/TypingRacerOverlayRenderer';
import { TypingRacer3DRenderer } from '../../src/renderer/racer3d/TypingRacer3DRenderer';

function createMockCtx() {
  const fillTexts: string[] = [];
  const fillTextYs: number[] = [];
  const fillRectCalls: Array<[number, number, number, number]> = [];
  const clearRectCalls: Array<[number, number, number, number]> = [];
  const moveToCalls: Array<[number, number]> = [];

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      moveToCalls.push([x, y]);
    }),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clearRect: vi.fn((x: number, y: number, w: number, h: number) => {
      clearRectCalls.push([x, y, w, h]);
    }),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fillRectCalls.push([x, y, w, h]);
    }),
    fillText: vi.fn((text: string, _x: number, y: number) => {
      fillTexts.push(text);
      fillTextYs.push(y);
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillTexts, fillTextYs, fillRectCalls, clearRectCalls, moveToCalls };
}

function makeRacerRenderState(
  obstacles: Array<{
    id: number;
    prompt: string;
    typedIndex: number;
    lane: number;
    distanceAheadMeters: number;
    kind: 'NITRO_GATE' | 'HAZARD' | 'STEER_LEFT';
  }> = []
): GameSpecificRenderState {
  return {
    gameId: 'typing-racer',
    snapshot: {
      gameId: 'typing-racer',
      mode: 'QUICK_PLAY',
      state: 'RUNNING',
      score: 120,
      netWpm: 68,
      rawWpm: 72,
      accuracy: 97,
      combo: 4,
      maxCombo: 6,
      lives: 3,
      maxLives: 3,
      elapsedSec: 12,
      remainingSec: 78,
      wave: 1,
      targetsDestroyed: 4,
      targetsMissed: 0,
      lockedTargetId: obstacles[0]?.id ?? null,
      speedKmh: 165,
      distanceMeters: 420,
      racePosition: 1,
      totalRacers: 4,
      shieldActive: false,
      currentPrompt: obstacles[0]?.prompt,
      currentPromptTypedIndex: obstacles[0]?.typedIndex ?? 0,
    },
    speedKmh: 165,
    nitroActive: false,
    rivals: [],
    obstacles: obstacles.map((o) => ({
      ...o,
      hazardType: o.kind === 'HAZARD' ? 'BARRIER' : undefined,
    })),
    player: {
      lane: 1,
      lateralOffset: 0,
      steeringAngleRad: 0,
      rpm: 5200,
      gear: 4,
      throttle: 0.85,
      braking: false,
      drifting: false,
      misfireTimerSec: 0,
      shieldActive: false,
      distanceMeters: 420,
      topSpeedKmh: 190,
    },
    track: {
      environmentId: 'neon-city',
      curvature: 0,
      sectionType: 'STRAIGHT',
      upcomingSectionType: 'STRAIGHT',
      lap: 1,
      totalLaps: 3,
      lapProgressPct: 25,
      stage: 1,
      totalStages: 1,
      championshipScore: 0,
      personalBestTimeSec: null,
      racerMode: 'QUICK_RACE',
    },
  };
}

describe('TypingRacerOverlayRenderer', () => {
  it('clears with clearRect (transparent) and never draws an opaque full-canvas fillRect', () => {
    const renderer = new TypingRacerOverlayRenderer();
    const { ctx, clearRectCalls, fillRectCalls } = createMockCtx();
    const effects = new EffectsManager({
      visualEffects: true,
      screenShake: false,
      reducedMotion: false,
      personalBestScore: 0,
      showComboPopups: true,
      calmEffectsMode: false,
    });

    renderer.render(ctx, 1280, 720, makeRacerRenderState([]), effects, false);

    expect(clearRectCalls).toEqual([[0, 0, 1280, 720]]);
    const opaqueFullCanvas = fillRectCalls.some(
      ([x, y, w, h]) => x === 0 && y === 0 && w >= 1280 && h >= 720
    );
    expect(opaqueFullCanvas).toBe(false);
  });

  it('draws crisp typing prompt plates for upcoming obstacles', () => {
    const renderer = new TypingRacerOverlayRenderer();
    const { ctx, fillTexts } = createMockCtx();
    const effects = new EffectsManager({
      visualEffects: true,
      screenShake: false,
      reducedMotion: false,
      personalBestScore: 0,
      showComboPopups: true,
      calmEffectsMode: false,
    });

    const state = makeRacerRenderState([
      {
        id: 1,
        prompt: 'turbo',
        typedIndex: 2,
        lane: 1,
        distanceAheadMeters: 60,
        kind: 'NITRO_GATE',
      },
      {
        id: 2,
        prompt: 'dodge',
        typedIndex: 0,
        lane: 0,
        distanceAheadMeters: 110,
        kind: 'HAZARD',
      },
    ]);

    renderer.render(ctx, 1000, 700, state, effects, false);

    // Typed prefix 'tu' + remaining 'rbo', and unlocked 'dodge'
    expect(fillTexts).toContain('tu');
    expect(fillTexts).toContain('rbo');
    expect(fillTexts).toContain('dodge');
  });

  it('handles zero dimensions and non-racer state safely', () => {
    const renderer = new TypingRacerOverlayRenderer();
    const { ctx, clearRectCalls } = createMockCtx();
    const effects = new EffectsManager({
      visualEffects: true,
      screenShake: false,
      reducedMotion: false,
      personalBestScore: 0,
      showComboPopups: true,
      calmEffectsMode: false,
    });

    renderer.render(ctx, 0, 0, makeRacerRenderState([]), effects, false);
    expect(clearRectCalls.length).toBe(0);

    const arenaState = {
      ...makeRacerRenderState([]),
      gameId: 'typing-arena',
    } as unknown as GameSpecificRenderState;
    renderer.render(ctx, 1000, 700, arenaState, effects, false);
    expect(clearRectCalls).toEqual([[0, 0, 1000, 700]]);
  });

  it('clamps typing prompt plates strictly above the car (y <= 340) with >= 32px separation', () => {
    const renderer = new TypingRacerOverlayRenderer();
    const { ctx, fillTexts, fillTextYs } = createMockCtx();
    const effects = new EffectsManager({
      visualEffects: true,
      screenShake: false,
      reducedMotion: false,
      personalBestScore: 0,
      showComboPopups: true,
      calmEffectsMode: false,
    });

    const state = makeRacerRenderState([
      {
        id: 1,
        prompt: 'alpha',
        typedIndex: 0,
        lane: 1,
        distanceAheadMeters: 2,
        kind: 'HAZARD',
      },
      {
        id: 2,
        prompt: 'bravo',
        typedIndex: 0,
        lane: 1,
        distanceAheadMeters: 3,
        kind: 'NITRO_GATE',
      },
    ]);

    renderer.render(ctx, 1000, 700, state, effects, false);

    const alphaIdx = fillTexts.indexOf('alpha');
    const bravoIdx = fillTexts.indexOf('bravo');
    expect(alphaIdx).toBeGreaterThanOrEqual(0);
    expect(bravoIdx).toBeGreaterThanOrEqual(0);
    const alphaY = fillTextYs[alphaIdx]!;
    const bravoY = fillTextYs[bravoIdx]!;
    expect(alphaY).toBeLessThanOrEqual(340);
    expect(bravoY).toBeLessThanOrEqual(340);
    expect(Math.abs(alphaY - bravoY)).toBeGreaterThanOrEqual(32);
  });

  it('draws peripheral nitro speed lines only when nitroActive and not lowGraphics or reducedMotion', () => {
    const effects = new EffectsManager({
      visualEffects: true,
      screenShake: false,
      reducedMotion: false,
      personalBestScore: 0,
      showComboPopups: true,
      calmEffectsMode: false,
    });
    const nitroState: GameSpecificRenderState = {
      ...makeRacerRenderState([]),
      nitroActive: true,
    } as GameSpecificRenderState;

    // Normal mode with nitroActive -> draws speed lines
    const rNormal = new TypingRacerOverlayRenderer();
    const normalCtx = createMockCtx();
    rNormal.updateBackground(0.016, false);
    rNormal.render(normalCtx.ctx, 1000, 700, nitroState, effects, false);
    expect(normalCtx.moveToCalls.length).toBeGreaterThanOrEqual(10);

    // reducedMotion -> no speed lines
    const rReduced = new TypingRacerOverlayRenderer();
    const reducedCtx = createMockCtx();
    rReduced.render(reducedCtx.ctx, 1000, 700, nitroState, effects, true);
    expect(reducedCtx.moveToCalls.length).toBe(0);

    // lowGraphics -> no speed lines
    const rLow = new TypingRacerOverlayRenderer();
    rLow.setLowGraphics(true);
    const lowCtx = createMockCtx();
    rLow.render(lowCtx.ctx, 1000, 700, nitroState, effects, false);
    expect(lowCtx.moveToCalls.length).toBe(0);
  });
});

describe('TypingRacer3DRenderer fallback safety', () => {
  it('invokes onWebGLFailed gracefully when WebGL context is unavailable in headless env', () => {
    const mockCanvas = {
      width: 1000,
      height: 700,
      clientWidth: 1000,
      clientHeight: 700,
      getBoundingClientRect: () => ({ width: 1000, height: 700 }),
      getContext: () => null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      style: {},
    } as unknown as HTMLCanvasElement;

    const onWebGLFailed = vi.fn();
    const renderer3d = new TypingRacer3DRenderer(mockCanvas, {
      assetsBaseUri: '',
      lowGraphics: false,
      reducedMotion: false,
      onWebGLFailed,
    });

    expect(onWebGLFailed).toHaveBeenCalledTimes(1);
    expect(renderer3d.isWebGLFailed()).toBe(true);
    expect(renderer3d.getFps()).toBe(0);
    expect(renderer3d.getActiveRivalCount()).toBe(0);
    expect(renderer3d.isNitroVisible()).toBe(false);

    // Subsequent lifecycle calls must be safe no-ops
    expect(() => {
      renderer3d.setLowGraphics(true);
      renderer3d.setVisible(false);
      renderer3d.resize(800, 600);
      renderer3d.renderFrame(makeRacerRenderState([]), 0.016);
      renderer3d.dispose();
    }).not.toThrow();
  });
});
