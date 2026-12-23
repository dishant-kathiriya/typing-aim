import { describe, expect, it } from 'vitest';
import { ContentEngine } from '../../src/engine/content/ContentEngine';
import { TargetGenerator } from '../../src/engine/core/TargetGenerator';
import type { GameSpecificRenderState } from '../../src/engine/core/IGameController';
import { BiomeDirector } from '../../src/engine/games/cyber-runner/BiomeDirector';
import { CyberRunnerController } from '../../src/engine/games/cyber-runner/CyberRunnerController';
import { RUNNER_BIOMES } from '../../src/engine/games/cyber-runner/types';
import { DeepDiveController } from '../../src/engine/games/deep-dive/DeepDiveController';
import { OceanDirector } from '../../src/engine/games/deep-dive/OceanDirector';
import { SpaceSurvivalController } from '../../src/engine/games/space-survival/SpaceSurvivalController';
import { SpaceWaveDirector } from '../../src/engine/games/space-survival/SpaceWaveDirector';
import { TypingRacerController } from '../../src/engine/games/typing-racer/TypingRacerController';
import type { DifficultyParameters, TargetEntity } from '../../src/engine/types';
import { CyberRunnerRenderer } from '../../src/renderer/CyberRunnerRenderer';
import { DeepDiveRenderer } from '../../src/renderer/DeepDiveRenderer';
import { EffectsManager } from '../../src/renderer/EffectsManager';
import { SpaceSurvivalRenderer } from '../../src/renderer/SpaceSurvivalRenderer';
import { TypingArenaRenderer } from '../../src/renderer/TypingArenaRenderer';
import { TypingRacerRenderer } from '../../src/renderer/TypingRacerRenderer';

function createTracingCtx() {
  const texts: Array<{ text: string; fillStyle: string; x: number; y: number; font: string }> = [];
  const shadowBlurs: number[] = [];
  const transforms: string[] = [];
  const clips: number[] = [];
  const grad = { addColorStop: () => {} };

  let currentFillStyle = '#000';
  let currentFont = '';
  let currentShadowBlur = 0;

  const ctx = {
    strokeStyle: '#000',
    shadowColor: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(v: string) {
      currentFillStyle = v;
    },
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    get shadowBlur() {
      return currentShadowBlur;
    },
    set shadowBlur(v: number) {
      currentShadowBlur = v;
      shadowBlurs.push(v);
    },
    save: () => {},
    restore: () => {},
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      transforms.push(`${a.toFixed(3)},${b},${c},${d.toFixed(3)},${Math.round(e)},${Math.round(f)}`);
    },
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    rect: (x: number, y: number, w: number, h: number) => clips.push(x, y, w, h),
    clip: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    fillRect: () => {},
    fillText: (text: string, x: number, y: number) => {
      texts.push({ text, fillStyle: currentFillStyle, x, y, font: currentFont });
    },
    measureText: (text: string) => ({ width: text.length * 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, texts, shadowBlurs, transforms, clips };
}

const DEFAULT_DIFF_PARAMS: DifficultyParameters = {
  wave: 1,
  spawnIntervalSec: 1.5,
  targetSpeed: 65,
  maxConcurrentTargets: 6,
  minWordLength: 4,
  maxWordLength: 10,
  specialTargetChance: 0.15,
  fastTargetChance: 0.2,
  allowPunctuation: false,
};

describe('Phase 3: 5 Canvas Games & Directors', () => {
  it('applies uniform ViewportMath and zero shadowBlur across all 5 renderers', () => {
    const renderers = [
      new TypingArenaRenderer(),
      new TypingRacerRenderer(),
      new DeepDiveRenderer(),
      new SpaceSurvivalRenderer(),
      new CyberRunnerRenderer(),
    ];

    const arenaState: GameSpecificRenderState = {
      gameId: 'typing-arena',
      snapshot: {
        gameId: 'typing-arena',
        contentCategory: 'mixed',
        state: 'RUNNING',
        mode: 'QUICK_PLAY',
        difficulty: 'NORMAL',
        wave: 1,
        score: 100,
        combo: 2,
        maxCombo: 2,
        multiplier: 1,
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
        lockedTargetId: 1,
      },
      targets: [
        {
          id: 1,
          word: 'orbital',
          typedIndex: 2,
          hadMistake: false,
          kind: 'STANDARD',
          x: 400,
          y: 220,
          speed: 55,
          spawnedAtMs: 0,
          lockableAtMs: 0,
        },
      ],
      projectiles: [],
      ammoTier: 3,
    };

    const racerCtrl = new TypingRacerController(new ContentEngine());
    racerCtrl.initialize({
      gameId: 'typing-racer',
      mode: 'QUICK_PLAY',
      difficulty: 'NORMAL',
      contentCategory: 'mixed',
      durationSec: 90,
      targetWave: 1,
      allowBackspace: true,
    });
    racerCtrl.start(false);

    const diveCtrl = new DeepDiveController();
    diveCtrl.initialize({
      gameId: 'deep-dive',
      mode: 'ENDLESS',
      difficulty: 'NORMAL',
      contentCategory: 'mixed',
      durationSec: 90,
      targetWave: 1,
      allowBackspace: true,
    });
    diveCtrl.start(false);

    const spaceCtrl = new SpaceSurvivalController();
    spaceCtrl.initialize({
      gameId: 'space-survival',
      mode: 'ENDLESS',
      difficulty: 'NORMAL',
      contentCategory: 'mixed',
      durationSec: 90,
      targetWave: 1,
      allowBackspace: true,
    });
    spaceCtrl.start(false);

    const runnerCtrl = new CyberRunnerController();
    runnerCtrl.initialize({
      gameId: 'cyber-runner',
      mode: 'ENDLESS',
      difficulty: 'NORMAL',
      contentCategory: 'mixed',
      durationSec: 90,
      targetWave: 1,
      allowBackspace: true,
    });
    runnerCtrl.start(false);

    const states: GameSpecificRenderState[] = [
      arenaState,
      racerCtrl.getRenderState(),
      diveCtrl.getRenderState(),
      spaceCtrl.getRenderState(),
      runnerCtrl.getRenderState(),
    ];

    const effects = new EffectsManager();
    for (let i = 0; i < renderers.length; i++) {
      const { ctx, shadowBlurs, transforms, texts } = createTracingCtx();
      renderers[i]!.render(ctx, 420, 520, states[i]!, effects, false);

      expect(shadowBlurs.every((b) => b === 0)).toBe(true);
      // Uniform aspect fit: 420/1000 = 0.420 (scaleX === scaleY)
      expect(transforms.some((t) => t.startsWith('0.420,0,0,0.420,'))).toBe(true);

      // No duplicate in-canvas HUD strings
      expect(texts.some((t) => t.text.includes('TIER 3'))).toBe(false);
      expect(texts.some((t) => t.text.includes('ACTION QUEUE:'))).toBe(false);
      expect(texts.some((t) => t.text.includes('SECTOR WAVE'))).toBe(false);
      expect(texts.some((t) => t.text.includes('DEPTH '))).toBe(false);
      expect(texts.some((t) => t.text.includes('KM/H'))).toBe(false);
    }

    racerCtrl.destroy();
    diveCtrl.destroy();
    spaceCtrl.destroy();
    runnerCtrl.destroy();
  });

  it('TargetGenerator.pickX enforces >= 18px width-aware horizontal clearance in y < 240', () => {
    const gen = new TargetGenerator('coding-ts');
    let seed = 0.13;
    const rng = {
      next: () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      },
    };

    const existing: TargetEntity[] = [
      {
        id: 1,
        word: 'interface',
        typedIndex: 0,
        hadMistake: false,
        kind: 'STANDARD',
        x: 500,
        y: 120,
        speed: 60,
        spawnedAtMs: 0,
        lockableAtMs: 0,
      },
      {
        id: 2,
        word: 'typescript',
        typedIndex: 0,
        hadMistake: false,
        kind: 'STANDARD',
        x: 240,
        y: 150,
        speed: 60,
        spawnedAtMs: 0,
        lockableAtMs: 0,
      },
    ];

    const spawned = gen.generate(DEFAULT_DIFF_PARAMS, existing, 100, rng);
    const halfNew = Math.max(40, (spawned.word.length * 10 + 36) / 2);
    for (const t of existing) {
      const halfT = Math.max(40, (t.word.length * 10 + 36) / 2);
      const clearance = Math.abs(spawned.x - t.x) - (halfNew + halfT);
      expect(clearance).toBeGreaterThanOrEqual(18);
    }
  });

  it('TypingRacer renders clean obs.prompt without prefixes, caps road badges to 2 (<= 165m) with >= 32px separation', () => {
    const renderer = new TypingRacerRenderer();
    const effects = new EffectsManager();
    const { ctx, texts } = createTracingCtx();

    const state: GameSpecificRenderState = {
      gameId: 'typing-racer',
      snapshot: {
        gameId: 'typing-racer',
        contentCategory: 'mixed',
        state: 'RUNNING',
        mode: 'QUICK_PLAY',
        difficulty: 'NORMAL',
        wave: 1,
        score: 0,
        combo: 0,
        maxCombo: 0,
        multiplier: 1,
        shield: 100,
        maxShield: 100,
        hullPct: 100,
        lives: 3,
        maxLives: 3,
        wordsDestroyed: 0,
        mistakes: 0,
        netWpm: 0,
        rawWpm: 0,
        netCpm: 0,
        accuracy: 100,
        elapsedSec: 1,
        timeRemainingSec: 89,
        lockedTargetId: null,
        currentPrompt: 'accelerate',
        currentPromptTypedIndex: 0,
      },
      speedKmh: 180,
      nitroPct: 50,
      nitroActive: false,
      trackId: 'neon-city',
      rivals: [],
      obstacles: [
        { id: 10, prompt: 'boost', typedIndex: 0, lane: 1, distanceAheadMeters: 40, kind: 'NITRO_GATE' },
        { id: 11, prompt: 'apex', typedIndex: 0, lane: 0, distanceAheadMeters: 42, kind: 'STEER_LEFT' },
        { id: 12, prompt: 'farword', typedIndex: 0, lane: 2, distanceAheadMeters: 180, kind: 'HAZARD', hazardType: 'BARRIER' },
      ],
      player: {
        lane: 1,
        lateralOffset: 0,
        steeringAngleRad: 0,
        rpm: 3000,
        gear: 3,
        throttle: 0.8,
        braking: false,
        drifting: false,
        misfireTimerSec: 0,
        shieldActive: false,
        distanceMeters: 100,
        topSpeedKmh: 180,
      },
      track: {
        environmentId: 'neon-city',
        curvature: 0,
        sectionType: 'STRAIGHT',
        upcomingSectionType: 'STRAIGHT',
        lap: 1,
        totalLaps: 2,
        lapProgressPct: 10,
        stage: 1,
        totalStages: 1,
        championshipScore: 0,
        personalBestTimeSec: null,
        racerMode: 'QUICK_RACE',
      },
    };

    renderer.render(ctx, 1000, 700, state, effects, false);

    const renderedStrings = texts.map((t) => t.text);
    // Clean obs.prompt without concatenated prefixes
    expect(renderedStrings).toContain('boost');
    expect(renderedStrings).toContain('apex');
    expect(renderedStrings.some((s) => s.includes('NITRO: '))).toBe(false);
    expect(renderedStrings.some((s) => s.includes('<< '))).toBe(false);
    expect(renderedStrings.some((s) => s.includes('BRAKE '))).toBe(false);
    // Separate 10px action chips
    expect(renderedStrings).toContain('NITRO');
    expect(renderedStrings).toContain('STEER <<');
    // 180m threat badge is capped out (> 165m and > 2 threats)
    expect(renderedStrings).not.toContain('farword');

    // >= 32px vertical separation between the 2 rendered badges
    const boostEntry = texts.find((t) => t.text === 'boost')!;
    const apexEntry = texts.find((t) => t.text === 'apex')!;
    expect(Math.abs(boostEntry.y - apexEntry.y)).toBeGreaterThanOrEqual(32);

    // Also verify >= 32px separation when both threats are near the horizon (near.y < 108)
    const { ctx: horizonCtx, texts: horizonTexts } = createTracingCtx();
    const horizonState: GameSpecificRenderState = {
      ...state,
      obstacles: [
        { id: 20, prompt: 'horizonA', typedIndex: 0, lane: 1, distanceAheadMeters: 155, kind: 'HAZARD', hazardType: 'BARRIER' },
        { id: 21, prompt: 'horizonB', typedIndex: 0, lane: 0, distanceAheadMeters: 160, kind: 'HAZARD', hazardType: 'DRONE' },
      ],
    };
    renderer.render(horizonCtx, 1000, 700, horizonState, effects, false);
    const hA = horizonTexts.find((t) => t.text === 'horizonA')!;
    const hB = horizonTexts.find((t) => t.text === 'horizonB')!;
    expect(hA).toBeDefined();
    expect(hB).toBeDefined();
    expect(Math.abs(hA.y - hB.y)).toBeGreaterThanOrEqual(32);
  });

  it('DeepDive anchors THERMAL_VENT to seabed, uses 5 depth corridors, and emits <= 2 sonar rings per word', () => {
    const director = new OceanDirector(new ContentEngine());
    let seed = 0.37;
    const rng = {
      next: () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      },
    };

    const vent = director.spawnEntity('THERMAL_VENT', 'mixed', 'NORMAL', DEFAULT_DIFF_PARAMS, 1000, rng);
    expect(vent.vy).toBe(0);
    expect(vent.bobAmplitude).toBe(0);
    expect(vent.target.y).toBeGreaterThanOrEqual(560);
    expect(vent.target.y).toBeLessThanOrEqual(625);

    for (let i = 0; i < 6; i++) {
      const entity = director.spawnEntity('SONAR_PING', 'mixed', 'NORMAL', DEFAULT_DIFF_PARAMS, 1000, rng);
      expect(entity.target.y).toBeGreaterThanOrEqual(120);
      expect(entity.target.y).toBeLessThanOrEqual(560);
    }

    // Sonar rings only on target lock and word completion (max 2 rings per word)
    const ctrl = new DeepDiveController();
    ctrl.initialize({
      gameId: 'deep-dive',
      mode: 'ENDLESS',
      difficulty: 'NORMAL',
      contentCategory: 'mixed',
      durationSec: 90,
      targetWave: 1,
      allowBackspace: true,
    });
    ctrl.start(false);

    const initialState = ctrl.getRenderState();
    if (initialState.gameId !== 'deep-dive') throw new Error('Unexpected state');
    const target = initialState.entities.find((e) => e.prompt.length >= 4) ?? initialState.entities[0]!;
    for (const ch of target.prompt) {
      ctrl.handleKey(ch);
    }
    const afterState = ctrl.getRenderState();
    if (afterState.gameId !== 'deep-dive') throw new Error('Unexpected state');
    expect(afterState.sonarRings.length).toBeLessThanOrEqual(2);
    ctrl.destroy();
  });

  it('SpaceSurvival constrains perimeter spawns to y in [76, 624], splits asteroids >= 80px, and renders #f8fafc untyped text', () => {
    const director = new SpaceWaveDirector(new ContentEngine());
    let seed = 0.21;
    const rng = {
      next: () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      },
    };

    for (let i = 0; i < 12; i++) {
      const t = director.spawnNextThreat('mixed', 'HARD', DEFAULT_DIFF_PARAMS, 1000, rng, 500, 350, null);
      expect(t.y).toBeGreaterThanOrEqual(76);
      expect(t.y).toBeLessThanOrEqual(624);
    }

    const parent = director.spawnNextThreat(
      'mixed',
      'HARD',
      DEFAULT_DIFF_PARAMS,
      1000,
      rng,
      500,
      350,
      null,
      'ASTEROID_LARGE'
    );
    parent.x = 300;
    parent.y = 350;
    const children = director.splitLargeAsteroid(parent, 'mixed', 'HARD', 1000, rng, 500, 350, null);
    expect(children.length).toBe(2);
    const sep = Math.hypot(children[0]!.x - children[1]!.x, children[0]!.y - children[1]!.y);
    expect(sep).toBeGreaterThanOrEqual(80);
    for (const child of children) {
      expect(child.y).toBeGreaterThanOrEqual(76);
      expect(child.y).toBeLessThanOrEqual(624);
    }

    // Check #f8fafc untyped text + radial exclusion around ship
    const renderer = new SpaceSurvivalRenderer();
    const effects = new EffectsManager();
    const { ctx, texts } = createTracingCtx();
    const state: GameSpecificRenderState = {
      gameId: 'space-survival',
      snapshot: {
        gameId: 'space-survival',
        contentCategory: 'mixed',
        state: 'RUNNING',
        mode: 'ENDLESS',
        difficulty: 'NORMAL',
        wave: 1,
        score: 0,
        combo: 0,
        maxCombo: 0,
        multiplier: 1,
        shield: 100,
        maxShield: 100,
        lives: 3,
        maxLives: 3,
        wordsDestroyed: 0,
        mistakes: 0,
        netWpm: 0,
        rawWpm: 0,
        netCpm: 0,
        accuracy: 100,
        elapsedSec: 1,
        timeRemainingSec: null,
        lockedTargetId: null,
      },
      wave: 1,
      shieldPct: 100,
      hullPips: 3,
      ship: {
        x: 500,
        y: 350,
        angleRad: 0,
        shieldPct: 100,
        hullPips: 3,
        maxHullPips: 3,
        weaponTier: 1,
        weaponUpgrade: 'SINGLE_BLASTER',
        dodging: false,
        invulnerable: false,
        damageFlashTimerSec: 0,
        empFlashTimerSec: 0,
        thrusterGlow: 0.5,
        droneAngleRad: 0,
      },
      ability: {
        id: 'EMP_NOVA',
        label: 'EMP Nova',
        prompt: 'emp',
        typedIndex: 0,
        ready: true,
        cooldownSec: 0,
      },
      threats: [
        {
          id: 99,
          kind: 'ENEMY_FIGHTER',
          prompt: 'viper',
          typedIndex: 0,
          x: 500,
          y: 350,
          vx: 0,
          vy: 0,
          radius: 18,
          angleRad: 0,
          hp: 1,
          maxHp: 1,
          locked: false,
        },
      ],
      projectiles: [],
    };

    renderer.render(ctx, 1000, 700, state, effects, false);
    const labelDraw = texts.find((t) => t.text === 'viper')!;
    expect(labelDraw).toBeDefined();
    expect(labelDraw.fillStyle).toBe('#f8fafc');
    // Pushed radially outside ship exclusion radius (r >= 56)
    expect(Math.hypot(labelDraw.x - 500, labelDraw.y - 350)).toBeGreaterThanOrEqual(56);
  });

  it('CyberRunner caps SKY_RAIL <= 20 chars, deduplicates clear bursts (<= 8 sparks, 0 shake), and freezes on reducedMotion', () => {
    const director = new BiomeDirector(new ContentEngine());
    let seed = 0.41;
    const rng = {
      next: () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      },
    };
    for (let i = 0; i < 8; i++) {
      const rail = director.spawnObstacle('pro-sentences', 'EXPERT', DEFAULT_DIFF_PARAMS, 1000, rng, 900, 'SKY_RAIL');
      expect(rail.prompt.length).toBeLessThanOrEqual(20);
    }

    // Calm CORE_MAINFRAME palette (no #2b0b1e / #4ade80)
    const core = RUNNER_BIOMES[2]!;
    expect(core.skyBottom).not.toBe('#2b0b1e');
    expect(core.gridColor).not.toBe('#4ade80');

    // Deduplicated RUNNER_ACTION_TRIGGERED + TARGET_DESTROYED bursts (<= 8 sparks, 0px shake)
    const ctrl = new CyberRunnerController();
    ctrl.initialize({
      gameId: 'cyber-runner',
      mode: 'ENDLESS',
      difficulty: 'NORMAL',
      contentCategory: 'mixed',
      durationSec: 90,
      targetWave: 1,
      allowBackspace: true,
    });
    const effects = new EffectsManager({ screenShake: true });
    ctrl.onEvent((e) => effects.handleControllerEvent(e, ctrl.getSnapshot(), ctrl.getTargets()));
    ctrl.start(false);

    const state = ctrl.getRenderState();
    if (state.gameId !== 'cyber-runner') throw new Error('Unexpected state');
    const first = state.obstacles[0]!;
    for (const ch of first.prompt) {
      ctrl.handleKey(ch);
    }
    expect(effects.getActiveParticleCount()).toBeLessThanOrEqual(8);
    expect(effects.getShakeOffset()).toEqual({ x: 0, y: 0 });

    // reducedMotion freeze: updateBackground(dt, true) keeps background offsets static
    const renderer = new CyberRunnerRenderer();
    const { ctx: ctx1 } = createTracingCtx();
    renderer.updateBackground(0.5, true);
    renderer.render(ctx1, 1000, 700, ctrl.getRenderState(), effects, true);
    expect((renderer as unknown as { floorGridOffset: number }).floorGridOffset).toBe(0);

    ctrl.destroy();
  });
});
