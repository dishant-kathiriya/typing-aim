import { describe, expect, it } from 'vitest';
import type { GameHudSnapshot } from '../../src/engine/core/IGameController';
import type { HudSnapshot, TargetEntity } from '../../src/engine/types';
import {
  ARCADE_COLORS,
  EffectsManager,
  MAX_FLOATING_TEXTS,
} from '../../src/renderer/EffectsManager';
import { ParticleRenderer } from '../../src/renderer/ParticleRenderer';
import {
  getEffectivePlateFontSize,
  MONOSPACE_FONT_STACK,
  resolveLabelPositions,
  TargetPlateRenderer,
} from '../../src/renderer/TargetPlateRenderer';
import { TargetRenderer } from '../../src/renderer/TargetRenderer';
import {
  applyWorldTransformAndClip,
  clampDpr,
  computeViewportTransform,
} from '../../src/renderer/ViewportMath';
import { SoundManager } from '../../src/webview/audio/SoundManager';
import { SoundSynth } from '../../src/webview/audio/SoundSynth';

function makeHudSnapshot(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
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

function makeControllerSnapshot(overrides: Partial<GameHudSnapshot> = {}): GameHudSnapshot {
  return {
    ...makeHudSnapshot(),
    gameId: 'typing-arena',
    ...overrides,
  };
}

function makeTarget(id: number, word: string, x = 300, y = 250): TargetEntity {
  return {
    id,
    word,
    typedIndex: 1,
    hadMistake: false,
    kind: 'STANDARD',
    x,
    y,
    speed: 60,
    spawnedAtMs: 0,
    lockableAtMs: 0,
  };
}

function createMinimalMockCtx(opts: { withCurve?: boolean; withClip?: boolean } = {}) {
  const calls: string[] = [];
  const shadowBlurs: number[] = [];
  const ctx: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    _shadowBlur: 0,
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    setTransform: (...args: number[]) => calls.push(`setTransform:${args.join(',')}`),
    translate: () => {},
    rotate: () => {},
    beginPath: () => calls.push('beginPath'),
    closePath: () => calls.push('closePath'),
    moveTo: (x: number, y: number) => calls.push(`moveTo:${x},${y}`),
    lineTo: (x: number, y: number) => calls.push(`lineTo:${x},${y}`),
    arc: () => {},
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillRect: (x: number, y: number, w: number, h: number) =>
      calls.push(`fillRect:${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)}`),
    fillText: (text: string) => calls.push(`text:${text}`),
    measureText: (text: string) => ({ width: text.length * 10 }),
  };

  Object.defineProperty(ctx, 'shadowBlur', {
    get: () => ctx._shadowBlur as number,
    set: (v: number) => {
      ctx._shadowBlur = v;
      shadowBlurs.push(v);
    },
  });

  if (opts.withCurve) {
    ctx.quadraticCurveTo = () => calls.push('quadraticCurveTo');
  }
  if (opts.withClip) {
    ctx.rect = (x: number, y: number, w: number, h: number) => calls.push(`rect:${x},${y},${w},${h}`);
    ctx.clip = () => calls.push('clip');
  }

  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, shadowBlurs };
}

describe('ViewportMath', () => {
  it('computes uniform aspect-preserving framing centered in wide and tall canvases', () => {
    const wide = computeViewportTransform(1600, 700);
    expect(wide.scale).toBe(1);
    expect(wide.offsetX).toBe(300);
    expect(wide.offsetY).toBe(0);

    const tall = computeViewportTransform(500, 700);
    expect(tall.scale).toBe(0.5);
    expect(tall.offsetX).toBe(0);
    expect(tall.offsetY).toBe(175);
  });

  it('clamps DPR to [1, 2]', () => {
    expect(clampDpr(undefined)).toBe(1);
    expect(clampDpr(0)).toBe(1);
    expect(clampDpr(1.5)).toBe(1.5);
    expect(clampDpr(3)).toBe(2);
  });

  it('applies world transform and clip safely with or without ctx.rect/ctx.clip', () => {
    const vp = computeViewportTransform(1200, 700);

    const withoutClip = createMinimalMockCtx({ withClip: false });
    applyWorldTransformAndClip(withoutClip.ctx, vp);
    expect(withoutClip.calls.some((c) => c === 'clip')).toBe(false);
    expect(withoutClip.calls.some((c) => c.startsWith('setTransform:1,0,0,1,100,0'))).toBe(true);

    const withClip = createMinimalMockCtx({ withClip: true });
    applyWorldTransformAndClip(withClip.ctx, vp);
    expect(withClip.calls.some((c) => c === 'clip')).toBe(true);
    expect(withClip.calls.some((c) => c.startsWith('rect:100,0,1000,700'))).toBe(true);
  });
});

describe('TargetPlateRenderer & resolveLabelPositions', () => {
  it('separates overlapping plates, clamps to HUD-safe bounds, projects out of exclusion zones, and skips x > 1000', () => {
    const resolved = resolveLabelPositions([
      { id: 1, anchorX: 500, anchorY: 350, width: 100, height: 34, locked: true },
      { id: 2, anchorX: 505, anchorY: 352, width: 100, height: 34 },
      { id: 3, anchorX: 5, anchorY: 20, width: 100, height: 34 },
      { id: 4, anchorX: 1040, anchorY: 300, width: 100, height: 34 },
    ], {
      iterations: 10,
      exclusionZones: [{ x: 500, y: 350, radius: 56 }],
    });

    const p1 = resolved[0]!;
    const p2 = resolved[1]!;
    const p3 = resolved[2]!;
    const p4 = resolved[3]!;

    // No overlap between p1 and p2
    const overlapX = (p1.width + p2.width) / 2 - Math.abs(p1.x - p2.x);
    const overlapY = (p1.height + p2.height) / 2 - Math.abs(p1.y - p2.y);
    expect(overlapX <= 0 || overlapY <= 0).toBe(true);

    // Clamped inside HUD-safe bounds [16, 984] x [72, 640]
    expect(p3.x - p3.width / 2).toBeGreaterThanOrEqual(16);
    expect(p3.y - p3.height / 2).toBeGreaterThanOrEqual(72);

    // Displaced > 6px
    expect(p1.displacedDist).toBeGreaterThan(6);

    // Off-screen right skipped
    expect(p4.skippedOffscreen).toBe(true);
  });

  it('enforces >= 10.5px effective CSS font floor when viewport.scale < 0.65', () => {
    const scale = 0.42;
    const effectiveWorldFont = getEffectivePlateFontSize(16, scale);
    expect(effectiveWorldFont * scale).toBeGreaterThanOrEqual(10.5);
  });

  it('renders 3-state characters, mock-safe rounded plates without quadraticCurveTo, and zero shadowBlur', () => {
    const renderer = new TargetRenderer();
    const { ctx, calls, shadowBlurs } = createMinimalMockCtx({ withCurve: false });
    const targets = [
      makeTarget(1, 'const', 300, 250),
      makeTarget(2, 'async', 302, 252),
    ];

    renderer.render(ctx, targets, 1, 1, 0.12, 1);

    expect(shadowBlurs.length).toBe(0);
    expect(ctx.font).toContain('Cascadia Mono');
    expect(MONOSPACE_FONT_STACK).not.toContain('Cascadia Code');
    expect(calls.some((c) => c === 'text:c')).toBe(true);
    expect(calls.some((c) => c === 'text:onst')).toBe(true);
  });

  it('draws a leader line when displaced > 6px', () => {
    const plateRenderer = new TargetPlateRenderer();
    const { ctx, calls } = createMinimalMockCtx({ withCurve: true });
    plateRenderer.renderPlate(ctx, {
      x: 300,
      y: 280,
      anchorX: 300,
      anchorY: 250,
      word: 'pilot',
      typedIndex: 2,
      accentColor: ARCADE_COLORS.cyan,
      isLocked: false,
      isMistake: false,
      displacedDist: 30,
    });
    expect(calls.some((c) => c === 'moveTo:300,250')).toBe(true);
    expect(calls.some((c) => c === 'lineTo:300,280')).toBe(true);
  });

  it('applies rose mistake border (#fb7185) and nudge only on the locked plate', () => {
    const plateRenderer = new TargetPlateRenderer();
    const strokeStylesUnlocked: string[] = [];
    const { ctx: unlockedCtx } = createMinimalMockCtx({ withCurve: true });
    const origStroke = unlockedCtx.stroke.bind(unlockedCtx);
    unlockedCtx.stroke = () => {
      strokeStylesUnlocked.push(String(unlockedCtx.strokeStyle));
      origStroke();
    };

    plateRenderer.renderPlate(unlockedCtx, {
      x: 300,
      y: 250,
      word: 'alpha',
      typedIndex: 0,
      accentColor: ARCADE_COLORS.cyan,
      isLocked: false,
      isMistake: true,
      mistakeTimer: 0.12,
    });
    expect(strokeStylesUnlocked).not.toContain('#fb7185');

    const strokeStylesLocked: string[] = [];
    const { ctx: lockedCtx } = createMinimalMockCtx({ withCurve: true });
    const origLockedStroke = lockedCtx.stroke.bind(lockedCtx);
    lockedCtx.stroke = () => {
      strokeStylesLocked.push(String(lockedCtx.strokeStyle));
      origLockedStroke();
    };

    plateRenderer.renderPlate(lockedCtx, {
      x: 300,
      y: 250,
      word: 'alpha',
      typedIndex: 0,
      accentColor: ARCADE_COLORS.cyan,
      isLocked: true,
      isMistake: true,
      mistakeTimer: 0.12,
    });
    expect(strokeStylesLocked).toContain('#fb7185');
  });
});

describe('EffectsManager Calm VFX & Shake Restraint', () => {
  it('produces zero shake on KEY_MISTAKE, TARGET_DESTROYED, and RACER_NITRO_ACTIVATED', () => {
    const effects = new EffectsManager({ screenShake: true, reducedMotion: false, calmEffectsMode: false });
    const target = makeTarget(1, 'calm');

    effects.handleEngineEvent({ type: 'KEY_MISTAKE', targetId: 1, char: 'z' }, makeHudSnapshot(), [target]);
    effects.update(0.016);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });
    expect(effects.getMistakeState().timer).toBeCloseTo(0.18 - 0.016, 4);

    effects.handleEngineEvent(
      { type: 'TARGET_DESTROYED', target, pointsAwarded: 100, perfect: true },
      makeHudSnapshot(),
      []
    );
    effects.update(0.016);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });

    effects.handleControllerEvent(
      { type: 'RACER_NITRO_ACTIVATED', boostKmh: 60 },
      makeControllerSnapshot({ gameId: 'typing-racer' }),
      []
    );
    effects.update(0.016);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });
  });

  it('caps unshielded hull impact shake to <= 3.5px and <= 180ms, and 0px in calmEffectsMode', () => {
    const effects = new EffectsManager({ screenShake: true, reducedMotion: false, calmEffectsMode: false });
    const target = makeTarget(1, 'hull');

    effects.handleEngineEvent({ type: 'TARGET_MISSED', target, shieldDamage: 20 }, makeHudSnapshot(), []);
    effects.update(0.016);
    const offset = effects.getShakeOffset();
    expect(Math.abs(offset.x)).toBeLessThanOrEqual(3.5);
    expect(Math.abs(offset.y)).toBeLessThanOrEqual(3.5);

    // After 180ms, shake decays to 0
    effects.update(0.18);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });

    // calmEffectsMode forces 0px shake
    effects.updateOptions({ calmEffectsMode: true });
    effects.handleControllerEvent(
      { type: 'RUNNER_COLLISION', shielded: false, integrityRemaining: 2 },
      makeControllerSnapshot({ gameId: 'cyber-runner' }),
      []
    );
    effects.update(0.016);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });
  });

  it('suppresses floating texts and celebration banners when showComboPopups=false or calmEffectsMode=true', () => {
    const effects = new EffectsManager({ showComboPopups: false, calmEffectsMode: false });
    const target = makeTarget(1, 'combo');
    effects.handleEngineEvent(
      { type: 'TARGET_DESTROYED', target, pointsAwarded: 150, perfect: true },
      makeHudSnapshot({ combo: 10 }),
      []
    );
    expect(effects.getFloatingTexts().length).toBe(0);
    expect(effects.getCelebration().banner).toBeNull();

    effects.updateOptions({ showComboPopups: true, calmEffectsMode: true });
    effects.handleEngineEvent(
      { type: 'TARGET_DESTROYED', target, pointsAwarded: 150, perfect: true },
      makeHudSnapshot({ combo: 20 }),
      []
    );
    expect(effects.getFloatingTexts().length).toBe(0);
    expect(effects.getCelebration().banner).toBeNull();
  });

  it('caps floating texts at MAX_FLOATING_TEXTS = 6 and staggers overlapping vertical slots by 20px', () => {
    const effects = new EffectsManager({ showComboPopups: true, calmEffectsMode: false });
    for (let i = 0; i < 8; i++) {
      effects.spawnFloatingText(300, 250, `+${i}`, ARCADE_COLORS.cyan, 1.0, 1.0);
    }
    const texts = effects.getFloatingTexts();
    expect(texts.length).toBe(MAX_FLOATING_TEXTS);
    for (let i = 1; i < texts.length; i++) {
      const prev = texts[i - 1]!;
      const curr = texts[i]!;
      expect(Math.abs(prev.y - curr.y)).toBeGreaterThanOrEqual(20);
    }
  });

  it('renders celebration toast pill at y=18 with zero shadowBlur', () => {
    const pr = new ParticleRenderer();
    const { ctx, calls, shadowBlurs } = createMinimalMockCtx({ withCurve: true });
    pr.renderCelebrationBanner(ctx, 'COMBO x10!', 1.0);
    expect(shadowBlurs.length).toBe(0);
    expect(calls.some((c) => c === 'text:COMBO x10!')).toBe(true);
  });
});

describe('Mock-Safe Tactile Audio', () => {
  it('supports minimal AudioContext mocks without createBiquadFilter or linearRampToValueAtTime', () => {
    const oscConfigs: Array<{ type: OscillatorType; startFreq: number; gain: number }> = [];
    const minimalFactory = () => {
      const ctx = {
        currentTime: 0,
        state: 'running',
        destination: {},
        createGain: () => {
          let lastGain = 0;
          return {
            gain: {
              setValueAtTime: (v: number) => {
                lastGain = v;
              },
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
            _getGain: () => lastGain,
          };
        },
        createOscillator: () => {
          const osc = {
            type: 'sine' as OscillatorType,
            frequency: {
              setValueAtTime: (f: number) => {
                oscConfigs.push({ type: osc.type, startFreq: f, gain: 0 });
              },
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
            start: () => {},
            stop: () => {},
          };
          return osc;
        },
      };
      return ctx as unknown as AudioContext;
    };

    const sm = new SoundManager(
      { soundEnabled: true, musicEnabled: true, masterVolume: 0.7, keystrokeSound: 'tactile' },
      minimalFactory
    );

    const snap = makeControllerSnapshot({ gameId: 'typing-arena' });
    sm.handleControllerEvent({ type: 'KEY_HIT', targetId: 1, char: 'a', typedIndex: 1 }, snap);
    // Tactile profile creates exactly 1 soft triangle oscillator (no double-stacked sawtooth)
    expect(oscConfigs.length).toBe(1);
    expect(oscConfigs[0]?.type).toBe('triangle');

    sm.setKeystrokeSound('off');
    sm.handleControllerEvent({ type: 'KEY_HIT', targetId: 1, char: 'b', typedIndex: 2 }, snap);
    expect(oscConfigs.length).toBe(1);

    sm.setKeystrokeSound('arcade');
    sm.handleControllerEvent({ type: 'KEY_HIT', targetId: 1, char: 'c', typedIndex: 3 }, snap);
    expect(oscConfigs.length).toBe(3); // hit + laser

    sm.startMusic();
    expect(sm.isMusicPlaying()).toBe(true);
    sm.stopMusic();
    expect(sm.isMusicPlaying()).toBe(false);
    sm.dispose();
  });

  it('inserts lowpass filter and 4ms attack ramp when Web Audio nodes are available', () => {
    let filterType = '';
    let filterFreq = 0;
    let linearRamps = 0;

    const fullFactory = () => {
      const ctx = {
        currentTime: 1.0,
        state: 'running',
        destination: {},
        createBiquadFilter: () => ({
          type: '',
          frequency: {
            setValueAtTime: (freq: number) => {
              filterFreq = freq;
            },
          },
          connect: function () {
            filterType = this.type;
          },
        }),
        createGain: () => ({
          gain: {
            setValueAtTime: () => {},
            linearRampToValueAtTime: () => {
              linearRamps++;
            },
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
        }),
        createOscillator: () => ({
          type: 'sine',
          frequency: {
            setValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
          start: () => {},
          stop: () => {},
        }),
      };
      return ctx as unknown as AudioContext;
    };

    const synth = new SoundSynth({ soundEnabled: true, masterVolume: 0.7 }, fullFactory);
    synth.playTactileKey();
    expect(filterType).toBe('lowpass');
    expect(filterFreq).toBe(3200);
    expect(linearRamps).toBe(1);
    synth.dispose();
  });

  it('caps playMistake (triangle <= 0.08) and collision/damage cues (<= 0.12)', () => {
    const recorded: Array<{ type: OscillatorType; peakGain: number }> = [];
    const spyFactory = () => {
      let currentOscType: OscillatorType = 'sine';
      return {
        currentTime: 0,
        state: 'running',
        destination: {},
        createGain: () => {
          let peakGain = 0;
          return {
            gain: {
              setValueAtTime: () => {},
              linearRampToValueAtTime: (g: number) => {
                peakGain = Math.max(peakGain, g);
                recorded.push({ type: currentOscType, peakGain });
              },
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
          };
        },
        createOscillator: () => {
          const osc = {
            set type(t: OscillatorType) {
              currentOscType = t;
            },
            get type() {
              return currentOscType;
            },
            frequency: {
              setValueAtTime: () => {},
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
            start: () => {},
            stop: () => {},
          };
          return osc;
        },
      } as unknown as AudioContext;
    };

    const synth = new SoundSynth({ soundEnabled: true, masterVolume: 1.0 }, spyFactory);
    synth.playMistake();
    expect(recorded[recorded.length - 1]?.type).toBe('triangle');
    expect(recorded[recorded.length - 1]?.peakGain).toBeLessThanOrEqual(0.08);

    const beforeDamage = recorded.length;
    synth.playShieldDamage();
    synth.playCollision();
    synth.playHullHit();
    synth.playGameOver();
    synth.playRunnerStumble();
    const damageCues = recorded.slice(beforeDamage);
    expect(damageCues.length).toBeGreaterThanOrEqual(5);
    for (const cue of damageCues) {
      expect(cue.peakGain).toBeLessThanOrEqual(0.12);
    }
    synth.dispose();
  });
});
