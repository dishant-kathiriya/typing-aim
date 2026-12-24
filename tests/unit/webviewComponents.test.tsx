import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AchievementEngine } from '../../src/engine/achievements/AchievementEngine';
import type { GameHudSnapshot } from '../../src/engine/core/IGameController';
import { GAME_METADATA_CATALOG } from '../../src/engine/registry/GameRegistry';
import type { GameHudUiState } from '../../src/renderer/GameSessionAdapter';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  DEFAULT_USER_SETTINGS,
  type SessionResult,
} from '../../src/shared/types';
import { GamePreviewArt } from '../../src/webview/components/GamePreviewArt';
import { KeyboardVisualizer } from '../../src/webview/components/KeyboardVisualizer';
import { SponsorBanner } from '../../src/webview/components/SponsorBanner';
import { ArenaHud } from '../../src/webview/components/huds/ArenaHud';
import { DeepDiveHud } from '../../src/webview/components/huds/DeepDiveHud';
import { RacerHud } from '../../src/webview/components/huds/RacerHud';
import { RunnerHud } from '../../src/webview/components/huds/RunnerHud';
import { SpaceHud } from '../../src/webview/components/huds/SpaceHud';
import { CONTENT_CATEGORY_META } from '../../src/webview/contentCatalog';
import { GameConfigPage, getPreviewContentEngine } from '../../src/webview/pages/GameConfigPage';
import { GameSelectionPage } from '../../src/webview/pages/GameSelectionPage';
import { HomePage } from '../../src/webview/pages/HomePage';
import { ProgressPage } from '../../src/webview/pages/ProgressPage';
import { ResultsPage } from '../../src/webview/pages/ResultsPage';
import { SettingsPage } from '../../src/webview/pages/SettingsPage';
import { appReducer, createInitialAppState } from '../../src/webview/stores/appReducer';
import {
  isEditableElement,
  isInteractiveActivationTarget,
} from '../../src/webview/utils/keyboardShortcuts';
import sponsorsData from '../../assets/sponsors.json';

const noop = () => {};

function makeSampleSnapshot(gameId: GameHudSnapshot['gameId']): GameHudSnapshot {
  return {
    gameId,
    state: 'RUNNING',
    mode: 'QUICK_PLAY',
    difficulty: 'NORMAL',
    wave: 2,
    score: 1240,
    combo: 14,
    maxCombo: 18,
    multiplier: 2.0,
    shield: 80,
    maxShield: 100,
    lives: 3,
    maxLives: 3,
    elapsedSec: 25,
    timeRemainingSec: 65,
    netWpm: 68,
    rawWpm: 72,
    accuracy: 96,
    wordsDestroyed: 22,
    mistakes: 2,
    lockedTargetId: 1,
    ammoTier: 2,
    activePowerUps: [{ id: 'p1', kind: 'OVERDRIVE', label: 'OVERDRIVE', remainingSec: 4 }],
    speedKmh: 260,
    nitroPct: 75,
    hullPct: 90,
    positionRank: 2,
    raceProgressPct: 48,
    depthMeters: 420,
    oxygenPct: 82,
    treasuresCollected: 3,
    shieldPct: 80,
    weaponUpgrade: 'DUAL_BLASTERS',
    abilityPrompt: 'emp blast',
    abilityTypedIndex: 3,
    abilityLabel: 'EMP Nova',
    distanceMeters: 640,
    integrityPips: 3,
    maxIntegrityPips: 3,
    biomeName: 'Neon Downtown',
  };
}

describe('Webview v2.0 React components render cleanly across all 7 screens and 5 HUDs', () => {
  it('renders HomePage and GameSelectionPage with all 5 games and SVG previews', () => {
    const state = createInitialAppState();
    const homeHtml = renderToStaticMarkup(
      <HomePage
        connected={true}
        profile={{ ...state.profile, level: 4, xp: 340, currentStreak: 5 }}
        settings={state.settings}
        records={state.records}
        recentSessions={[
          {
            id: 's1',
            gameId: 'typing-racer',
            contentCategory: 'prog-syntax',
            mode: 'QUICK_PLAY',
            outcome: 'RACE_FINISHED',
            durationSec: 90,
            score: 1500,
            netWpm: 74,
            netCpm: 370,
            accuracy: 97,
            maxCombo: 15,
            wordsDestroyed: 20,
            targetsMissed: 1,
            timestamp: 1000,
          },
        ]}
        selectedGameId={state.selectedGameId}
        selectedContentCategory={state.selectedContentCategory}
        onPlayNow={noop}
        onStartMode={noop}
        onConfigureGame={noop}
        onOpenSelect={noop}
        onOpenProgress={noop}
        onOpenSettings={noop}
      />
    );

    expect(homeHtml).toContain('Typing Aim');
    expect(homeHtml).toContain('Your stats');
    expect(homeHtml).toContain('Games');
    expect(homeHtml).toContain('Play');
    expect(homeHtml).toContain('Configure');
    expect(homeHtml).toContain('Settings');
    expect(homeHtml).toContain('5d');
    expect(homeHtml).toContain('sponsor-banner');
    expect(homeHtml).not.toContain('SECTOR PILOT');
    expect(homeHtml).not.toContain('ARCADE FLEET');
    expect(homeHtml).not.toContain('LAUNCH DECK');
    for (const gid of ALL_GAME_IDS) {
      expect(homeHtml).toContain(GAME_METADATA_CATALOG[gid].title);
      expect(homeHtml).toContain(`${gid}.webp`);
    }

    const selectHtml = renderToStaticMarkup(
      <GameSelectionPage
        selectedGameId="deep-dive"
        records={state.records}
        onSelectAndConfigure={noop}
        onQuickPlayGame={noop}
        onBack={noop}
      />
    );
    for (const gid of ALL_GAME_IDS) {
      expect(selectHtml).toContain(GAME_METADATA_CATALOG[gid].title);
      const artHtml = renderToStaticMarkup(<GamePreviewArt gameId={gid} />);
      expect(artHtml).toContain('<svg');
    }
    expect(selectHtml).toContain('Select &amp; Configure');
  });

  it('renders GameConfigPage with all 9 content categories and game-specific options', () => {
    const state = createInitialAppState();
    const racerConfigHtml = renderToStaticMarkup(
      <GameConfigPage
        gameId="typing-racer"
        initialMode="QUICK_PLAY"
        initialCategory="prog-syntax"
        initialTrackId="neon-city"
        initialEnvironmentId="NEON_DOWNTOWN"
        initialConfig={state.runConfig}
        settings={state.settings}
        onLaunch={noop}
        onBackToSelect={noop}
        onBackHome={noop}
      />
    );

    for (const cat of ALL_CONTENT_CATEGORIES) {
      expect(racerConfigHtml).toContain(CONTENT_CATEGORY_META[cat].label);
    }
    expect(racerConfigHtml).toContain('LIVE SAMPLE PROMPT');
    expect(racerConfigHtml).toContain('Refresh Sample (R)');
    expect(racerConfigHtml).toContain('Neon City');
    expect(racerConfigHtml).toContain('Desert Highway');
    expect(racerConfigHtml).toContain('Alpine Circuit');
    expect(racerConfigHtml).toContain('Cybernetic metro straights &amp; nitro arches');
    expect(racerConfigHtml).toContain('Launch Mission');
    expect(racerConfigHtml).not.toContain('sponsor-banner');

    const runnerConfigHtml = renderToStaticMarkup(
      <GameConfigPage
        gameId="cyber-runner"
        initialMode="ENDLESS"
        initialCategory="mixed"
        initialTrackId="neon-city"
        initialEnvironmentId="ORBITAL_SKYBRIDGE"
        initialConfig={state.runConfig}
        settings={state.settings}
        onLaunch={noop}
        onBackToSelect={noop}
        onBackHome={noop}
      />
    );
    expect(runnerConfigHtml).toContain('Neon Downtown');
    expect(runnerConfigHtml).toContain('Orbital Skybridge');
    expect(runnerConfigHtml).toContain('Core Mainframe');
    expect(runnerConfigHtml).toContain('Rooftop billboards &amp; laser gates');
  });

  it('renders all 5 distinct game HUDs', () => {
    const makeHud = (gameId: GameHudSnapshot['gameId']): GameHudUiState => ({
      snapshot: makeSampleSnapshot(gameId),
      lockedWord: 'async',
      lockedTypedIndex: 2,
      mistakeFlash: false,
    });

    const common = {
      mode: 'QUICK_PLAY' as const,
      targetWave: 5,
      isPaused: false,
      onTogglePause: noop,
      onFinishEndless: noop,
      stageContent: <div className="arena-canvas-wrap" />,
    };

    const arenaHtml = renderToStaticMarkup(<ArenaHud {...common} hud={makeHud('typing-arena')} />);
    expect(arenaHtml).toContain('CANNON TIER');
    expect(arenaHtml).toContain('Plasma II');

    for (const [tier, label] of [
      [1, 'Pulse I'],
      [2, 'Plasma II'],
      [3, 'Heavy III'],
      [4, 'EMP IV'],
    ] as const) {
      const tierHud = makeHud('typing-arena');
      tierHud.snapshot = { ...tierHud.snapshot, ammoTier: tier };
      expect(renderToStaticMarkup(<ArenaHud {...common} hud={tierHud} />)).toContain(label);
    }

    const racerHtml = renderToStaticMarkup(<RacerHud {...common} hud={makeHud('typing-racer')} />);
    expect(racerHtml).toContain('NITRO BOOST');
    expect(racerHtml).toContain('2/5');
    expect(racerHtml).toContain('90%');

    expect(renderToStaticMarkup(<DeepDiveHud {...common} hud={makeHud('deep-dive')} />)).toContain('OXYGEN (O2)');

    const spaceHtml = renderToStaticMarkup(<SpaceHud {...common} hud={makeHud('space-survival')} />);
    expect(spaceHtml).toContain('DEFLECTOR SHIELD');
    expect(spaceHtml).toContain('Dual Blasters');
    expect(spaceHtml).toContain('<span class="char-typed">emp</span><span class="char-remaining"> blast</span>');

    for (const [upgrade, label] of [
      ['SINGLE_BLASTER', 'Single Blaster'],
      ['DUAL_BLASTERS', 'Dual Blasters'],
      ['SPREAD_CANNON', 'Spread Cannon'],
      ['AUTO_TURRET_DRONE', 'Auto-Turret Drone'],
    ] as const) {
      const spaceHud = makeHud('space-survival');
      spaceHud.snapshot = { ...spaceHud.snapshot, weaponUpgrade: upgrade };
      expect(renderToStaticMarkup(<SpaceHud {...common} hud={spaceHud} />)).toContain(label);
    }

    const runnerHtml = renderToStaticMarkup(<RunnerHud {...common} hud={makeHud('cyber-runner')} />);
    expect(runnerHtml).toContain('ACTION QUEUE');
    expect(runnerHtml).toContain('260 km/h');
    expect(runnerHtml).toContain('14 <small>(2.0x)</small>');
  });

  it('renders ResultsPage, ProgressPage, and SettingsPage with v2.0 features', () => {
    const result: SessionResult = {
      gameId: 'deep-dive',
      contentCategory: 'prog-terminology',
      mode: 'ENDLESS',
      outcome: 'OXYGEN_DEPLETED',
      score: 2100,
      netWpm: 71,
      rawWpm: 75,
      netCpm: 355,
      accuracy: 95.5,
      maxCombo: 22,
      wordsDestroyed: 34,
      targetsMissed: 3,
      mistakes: 4,
      avgReactionMs: 290,
      durationSec: 112,
      timestamp: 5000,
      gameMetrics: {
        maxDepthMeters: 840,
        treasuresCollected: 5,
      },
    };

    const resultsHtml = renderToStaticMarkup(
      <ResultsPage
        result={result}
        newRecords={{ score: true, netWpm: true, accuracy: false, longestCombo: false }}
        xpReward={{ xpAwarded: 120, leveledUp: true, newLevel: 3, totalXp: 270 }}
        newAchievements={[{ id: 'first-launch', unlockedAt: 5000 }]}
        onPlayAgain={noop}
        onChangeConfig={noop}
        onReturnHome={noop}
      />
    );
    expect(resultsHtml).toContain('Deep Dive');
    expect(resultsHtml).toContain('OXYGEN DEPLETED');
    expect(resultsHtml).toContain('840m');
    expect(resultsHtml).toContain('NEW SCORE');
    expect(resultsHtml).toContain('LEVEL UP! LV. 3');
    expect(resultsHtml).toContain('Play Again');
    expect(resultsHtml).toContain('AVG REACTION');
    expect(resultsHtml).toContain('290 ms');
    expect(resultsHtml).toContain('sponsor-banner');

    const state = appReducer(createInitialAppState(), { type: 'COMPLETE_SESSION', result });
    const progressHtml = renderToStaticMarkup(
      <ProgressPage
        profile={state.profile}
        records={state.records}
        recentSessions={state.recentSessions}
        achievements={state.achievements}
        contentMastery={state.contentMastery}
        onBack={noop}
        onPracticeCategory={noop}
      />
    );
    expect(progressHtml).toContain('5-Game Breakdown');
    expect(progressHtml).toContain('Content Mastery (9 Categories)');
    expect(progressHtml).toContain('Achievements Gallery');
    expect(progressHtml).toContain('Games &amp; History');
    expect(progressHtml).toContain('Unlocked');
    expect(progressHtml).toContain('Locked');
    expect(progressHtml).toContain('Practice');
    expect(progressHtml).toContain(`${AchievementEngine.getAllDefinitions().length} UNLOCKED`);
    expect(progressHtml).not.toContain('sponsor-banner');

    const settingsHtml = renderToStaticMarkup(
      <SettingsPage
        settings={DEFAULT_USER_SETTINGS}
        lastExportJson={null}
        onChange={noop}
        onReset={noop}
        onExportData={noop}
        onResetScope={noop}
        onBack={noop}
      />
    );
    expect(settingsHtml).toContain('Default Game');
    expect(settingsHtml).toContain('Default Content Category');
    expect(settingsHtml).toContain('Auto-Pause on Blur');
    expect(settingsHtml).toContain('Show Combo Popups');
    expect(settingsHtml).toContain('Export Progress (JSON)');
    expect(settingsHtml).not.toContain('Legacy Word Pack');
    expect(settingsHtml).toContain('vscode-adaptive');
    expect(settingsHtml).toContain('Calm Cockpit Mode');
    expect(settingsHtml).toContain('HUD Density');
    expect(settingsHtml).toContain('Keystroke Audio');
    expect(settingsHtml).toContain('Test Sound');
    expect(settingsHtml).not.toContain('sponsor-banner');
  });

  it('renders extended KeyboardVisualizer and SponsorBanner cleanly', () => {
    const semiHtml = renderToStaticMarkup(<KeyboardVisualizer nextExpectedChar=";" />);
    expect(semiHtml).toContain(';');
    expect(semiHtml).toContain('Shift');
    expect(semiHtml).toContain('␣');
    expect(semiHtml).toContain('kb-key-active');

    const shiftUpperHtml = renderToStaticMarkup(<KeyboardVisualizer nextExpectedChar="A" />);
    expect(shiftUpperHtml).toContain('kb-key-shift kb-key-active');

    const spaceHtml = renderToStaticMarkup(<KeyboardVisualizer nextExpectedChar=" " />);
    expect(spaceHtml).toContain('kb-key-space kb-key-active');

    const fallbackHtml = renderToStaticMarkup(<KeyboardVisualizer nextExpectedChar="|" />);
    expect(fallbackHtml).toContain('NEXT: |');

    const sponsorHtml = renderToStaticMarkup(<SponsorBanner placement="home" />);
    expect(sponsorHtml).toContain('sponsor-banner');
    expect(sponsorHtml).toContain('SUPPORT');
    expect(sponsorHtml).toContain('Buy Me a Coffee');
    expect(sponsorHtml).toContain('Dismiss sponsor banner');

    const sponsorResultsHtml = renderToStaticMarkup(<SponsorBanner placement="results" />);
    expect(sponsorResultsHtml).toContain('FEATURED');
    expect(sponsorResultsHtml).toContain('Read Guide');

    const dismissedHtml = renderToStaticMarkup(<SponsorBanner placement="home" dismissed={true} />);
    expect(dismissedHtml).toBe('');

    for (const entry of sponsorsData) {
      expect(entry.url.startsWith('https://')).toBe(true);
      expect(entry.url.length).toBeLessThanOrEqual(256);
    }

    const previewCounts = getPreviewContentEngine().getCategoryCounts();
    for (const cat of ALL_CONTENT_CATEGORIES) {
      expect(previewCounts[cat]).toBeGreaterThan(0);
    }
  });

  it('guards global keyboard shortcuts against editable and interactive activation targets', () => {
    expect(isEditableElement({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);

    expect(isInteractiveActivationTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(true);
    expect(isInteractiveActivationTarget({ tagName: 'A' } as unknown as EventTarget)).toBe(true);
    expect(
      isInteractiveActivationTarget({
        tagName: 'SPAN',
        closest: (sel: string) => (sel.includes('button') ? { tagName: 'BUTTON' } : null),
      } as unknown as EventTarget)
    ).toBe(true);
    expect(
      isInteractiveActivationTarget({
        tagName: 'MAIN',
        closest: () => null,
      } as unknown as EventTarget)
    ).toBe(false);
  });
});
