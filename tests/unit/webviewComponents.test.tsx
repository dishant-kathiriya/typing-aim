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
import { ArenaHud } from '../../src/webview/components/huds/ArenaHud';
import { DeepDiveHud } from '../../src/webview/components/huds/DeepDiveHud';
import { RacerHud } from '../../src/webview/components/huds/RacerHud';
import { RunnerHud } from '../../src/webview/components/huds/RunnerHud';
import { SpaceHud } from '../../src/webview/components/huds/SpaceHud';
import { CONTENT_CATEGORY_META } from '../../src/webview/contentCatalog';
import { GameConfigPage } from '../../src/webview/pages/GameConfigPage';
import { GameSelectionPage } from '../../src/webview/pages/GameSelectionPage';
import { HomePage } from '../../src/webview/pages/HomePage';
import { ProgressPage } from '../../src/webview/pages/ProgressPage';
import { ResultsPage } from '../../src/webview/pages/ResultsPage';
import { SettingsPage } from '../../src/webview/pages/SettingsPage';
import { appReducer, createInitialAppState } from '../../src/webview/stores/appReducer';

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
    ammoTier: 'TWIN',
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
    weaponUpgrade: 'DUAL_LASER',
    abilityPrompt: 'EMP',
    abilityLabel: 'EMP PULSE',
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

    expect(homeHtml).toContain('TYPING AIM 2.0');
    expect(homeHtml).toContain('LV. 4');
    expect(homeHtml).toContain('5d Streak');
    expect(homeHtml).toContain('Quick Play');
    for (const gid of ALL_GAME_IDS) {
      expect(homeHtml).toContain(GAME_METADATA_CATALOG[gid].title);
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
    expect(racerConfigHtml).toContain('Neon City');
    expect(racerConfigHtml).toContain('Desert Highway');
    expect(racerConfigHtml).toContain('Alpine Circuit');
    expect(racerConfigHtml).toContain('Launch Mission');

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

    expect(renderToStaticMarkup(<ArenaHud {...common} hud={makeHud('typing-arena')} />)).toContain('CANNON TIER');
    expect(renderToStaticMarkup(<RacerHud {...common} hud={makeHud('typing-racer')} />)).toContain('NITRO BOOST');
    expect(renderToStaticMarkup(<DeepDiveHud {...common} hud={makeHud('deep-dive')} />)).toContain('OXYGEN (O2)');
    expect(renderToStaticMarkup(<SpaceHud {...common} hud={makeHud('space-survival')} />)).toContain('DEFLECTOR SHIELD');
    expect(renderToStaticMarkup(<RunnerHud {...common} hud={makeHud('cyber-runner')} />)).toContain('ACTION QUEUE');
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

    const state = appReducer(createInitialAppState(), { type: 'COMPLETE_SESSION', result });
    const progressHtml = renderToStaticMarkup(
      <ProgressPage
        profile={state.profile}
        records={state.records}
        recentSessions={state.recentSessions}
        achievements={state.achievements}
        contentMastery={state.contentMastery}
        onBack={noop}
      />
    );
    expect(progressHtml).toContain('5-Game Breakdown');
    expect(progressHtml).toContain('Content Mastery (9 Categories)');
    expect(progressHtml).toContain('Achievements Gallery');
    expect(progressHtml).toContain(`${AchievementEngine.getAllDefinitions().length} UNLOCKED`);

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
  });
});
