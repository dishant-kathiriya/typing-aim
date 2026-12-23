import { useEffect, useReducer, useState } from 'react';
import { GAME_METADATA_CATALOG } from '../engine/registry/GameRegistry';
import {
  contentCategoryToWordPack,
  DEFAULT_USER_SETTINGS,
  type GameId,
  type LastGameRunPreset,
  type ResetScope,
  type SessionResult,
  type UserSettings,
} from '../shared/types';
import { vscodeBridge } from './bridge/vscodeApi';
import { GameCanvasHost } from './components/GameCanvasHost';
import { useSoundManager } from './hooks/useSoundManager';
import { GameConfigPage } from './pages/GameConfigPage';
import { GameSelectionPage } from './pages/GameSelectionPage';
import { HomePage } from './pages/HomePage';
import { ProgressPage } from './pages/ProgressPage';
import { ResultsPage } from './pages/ResultsPage';
import { SettingsPage } from './pages/SettingsPage';
import {
  appReducer,
  createInitialAppState,
  type ArenaRunConfig,
} from './stores/appReducer';

export function App() {
  const [state, dispatch] = useReducer(appReducer, undefined, () => createInitialAppState());
  const [sponsorDismissed, setSponsorDismissed] = useState(false);
  const soundManager = useSoundManager(state.settings);

  useEffect(() => {
    const unsubscribe = vscodeBridge.onMessage((message) => {
      if (message.type === 'INIT_STATE') {
        dispatch({ type: 'INIT_STATE', payload: message.payload });
      } else if (message.type === 'STATE_SYNC') {
        dispatch({ type: 'STATE_SYNC', payload: message.payload });
      } else if (message.type === 'EXPORT_READY') {
        dispatch({ type: 'EXPORT_READY', json: message.payload.json });
      } else if (message.type === 'HOST_VISIBILITY') {
        dispatch({
          type: 'SET_HOST_VISIBILITY',
          visible: message.payload.visible && message.payload.active,
        });
      } else if (message.type === 'START_MODE') {
        dispatch({
          type: 'START_MODE',
          mode: message.payload.mode,
          gameId: message.payload.gameId,
          contentCategory: message.payload.contentCategory,
        });
      }
    });

    vscodeBridge.postMessage({ type: 'LOAD_STATE' });
    return unsubscribe;
  }, []);

  const handleStartGame = (config: ArenaRunConfig) => {
    soundManager.unlock();
    soundManager.playButton();
    const gameId = config.gameId ?? state.selectedGameId;
    const contentCategory = config.contentCategory ?? state.selectedContentCategory;
    const nextPreset: LastGameRunPreset = {
      mode: config.mode,
      contentCategory,
      durationSec: config.durationSec,
      targetWave: config.targetWave,
      difficulty: config.difficulty ?? state.settings.difficulty,
      ...(config.trackId ? { trackId: config.trackId } : {}),
      ...(config.environmentId ? { environmentId: config.environmentId } : {}),
    };
    const nextSettings: UserSettings = {
      ...state.settings,
      lastSelectedGame: gameId,
      defaultContentCategory: contentCategory,
      wordPack: contentCategoryToWordPack(contentCategory),
      lastRunByGame: {
        ...state.settings.lastRunByGame,
        [gameId]: nextPreset,
      },
    };
    dispatch({ type: 'START_GAME', config });
    dispatch({ type: 'UPDATE_SETTINGS', settings: nextSettings });
    vscodeBridge.postMessage({ type: 'SAVE_SETTINGS', payload: nextSettings });
  };

  const handleConfigureGame = (gameId: GameId) => {
    soundManager.playButton();
    dispatch({ type: 'SELECT_GAME', gameId, openConfig: true });
  };

  const handleSessionEnd = (result: SessionResult) => {
    const withMeta: SessionResult = {
      ...result,
      gameId: result.gameId ?? state.selectedGameId,
      contentCategory: result.contentCategory ?? state.selectedContentCategory,
      sessionId:
        result.sessionId ??
        `${result.timestamp}-${result.mode}-${Math.random().toString(36).slice(2, 8)}`,
    };
    dispatch({ type: 'COMPLETE_SESSION', result: withMeta });
    vscodeBridge.postMessage({ type: 'SAVE_SESSION', payload: withMeta });
  };

  const handleUpdateSettings = (next: UserSettings) => {
    dispatch({ type: 'UPDATE_SETTINGS', settings: next });
    vscodeBridge.postMessage({ type: 'SAVE_SETTINGS', payload: next });
  };

  const handleResetSettings = () => {
    soundManager.playButton();
    dispatch({ type: 'RESET_SETTINGS' });
    vscodeBridge.postMessage({
      type: 'SAVE_SETTINGS',
      payload: { ...DEFAULT_USER_SETTINGS },
    });
  };

  const handleExportData = () => {
    soundManager.playButton();
    vscodeBridge.postMessage({ type: 'EXPORT_DATA' });
  };

  const handleResetScope = (scope: ResetScope) => {
    soundManager.playButton();
    vscodeBridge.postMessage({ type: 'RESET_RECORDS', payload: { scope } });
  };

  const activeGameId = state.runConfig.gameId ?? state.selectedGameId;
  const gameBestScore = state.records.byGame?.[activeGameId]?.bestScore ?? 0;
  const modeBestScore =
    activeGameId === 'typing-arena'
      ? state.runConfig.mode === 'ENDLESS' ||
        state.runConfig.mode === 'WAVE_CHALLENGE' ||
        state.runConfig.mode === 'NEVER_STOP'
        ? state.records.endless.bestScore
        : state.records.quickPlay.bestScore
      : 0;
  const personalBestScore = Math.max(gameBestScore, modeBestScore);

  const shellClassName = [
    'app-shell',
    `theme-${state.settings.theme}`,
    state.settings.reducedMotion ? 'reduced-motion' : '',
    state.settings.calmEffectsMode ? 'calm-effects' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClassName}>
      {state.page === 'HOME' && (
        <HomePage
          connected={state.connected}
          profile={state.profile}
          settings={state.settings}
          records={state.records}
          recentSessions={state.recentSessions}
          selectedGameId={state.selectedGameId}
          selectedContentCategory={state.selectedContentCategory}
          onPlayNow={() =>
            handleStartGame({
              gameId: state.selectedGameId,
              mode: 'QUICK_PLAY',
              contentCategory: state.selectedContentCategory,
              durationSec: 90,
              targetWave: 5,
            })
          }
          onStartMode={handleStartGame}
          onConfigureGame={handleConfigureGame}
          onOpenSelect={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'SELECT' });
          }}
          onOpenProgress={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'PROGRESS' });
          }}
          onOpenSettings={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'SETTINGS' });
          }}
          onSelectGame={(gameId) => {
            soundManager.playButton();
            dispatch({ type: 'SELECT_GAME', gameId, openConfig: false });
          }}
          onSelectContentCategory={(selectedContentCategory) => {
            dispatch({ type: 'UPDATE_SELECTION', patch: { selectedContentCategory } });
          }}
          sponsorDismissed={sponsorDismissed}
          onDismissSponsor={() => setSponsorDismissed(true)}
        />
      )}

      {state.page === 'SELECT' && (
        <GameSelectionPage
          selectedGameId={state.selectedGameId}
          records={state.records}
          lastRunByGame={state.settings.lastRunByGame}
          onSelectAndConfigure={handleConfigureGame}
          onQuickPlayGame={(gameId) => {
            const preset = state.settings.lastRunByGame?.[gameId];
            const meta = GAME_METADATA_CATALOG[gameId];
            handleStartGame({
              gameId,
              mode: preset?.mode ?? meta.defaultMode,
              contentCategory: preset?.contentCategory ?? state.selectedContentCategory,
              durationSec: preset?.durationSec ?? 90,
              targetWave: preset?.targetWave ?? 5,
              difficulty: preset?.difficulty ?? state.settings.difficulty,
              trackId: preset?.trackId,
              environmentId: preset?.environmentId,
            });
          }}
          onBack={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
        />
      )}

      {state.page === 'CONFIG' && (
        <GameConfigPage
          gameId={state.selectedGameId}
          initialMode={state.selectedMode}
          initialCategory={state.selectedContentCategory}
          initialTrackId={state.selectedTrackId}
          initialEnvironmentId={state.selectedEnvironmentId}
          initialConfig={state.runConfig}
          settings={state.settings}
          onLaunch={handleStartGame}
          onBackToSelect={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'SELECT' });
          }}
          onBackHome={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
        />
      )}

      {state.page === 'PLAY' && (
        <GameCanvasHost
          gameId={activeGameId}
          mode={state.runConfig.mode}
          contentCategory={state.runConfig.contentCategory ?? state.selectedContentCategory}
          durationSec={state.runConfig.durationSec}
          targetWave={state.runConfig.targetWave}
          trackId={state.runConfig.trackId ?? state.selectedTrackId}
          environmentId={state.runConfig.environmentId ?? state.selectedEnvironmentId}
          difficulty={state.runConfig.difficulty ?? state.settings.difficulty}
          wordPack={state.settings.wordPack}
          visualEffects={state.settings.visualEffects}
          screenShake={state.settings.screenShake}
          reducedMotion={state.settings.reducedMotion}
          lowGraphics={state.settings.lowGraphics}
          showComboPopups={state.settings.showComboPopups}
          calmEffectsMode={state.settings.calmEffectsMode}
          keystrokeSound={state.settings.keystrokeSound}
          keyboardVisualization={state.settings.keyboardVisualization}
          autoPauseOnBlur={state.settings.autoPauseOnBlur}
          hudDensity={state.settings.hudDensity}
          soundEnabled={state.settings.soundEnabled}
          onToggleMute={() => {
            const next = { ...state.settings, soundEnabled: !state.settings.soundEnabled };
            handleUpdateSettings(next);
          }}
          personalBestScore={personalBestScore}
          hostVisible={state.hostVisible}
          soundManager={soundManager}
          onExit={() => dispatch({ type: 'NAVIGATE', page: 'HOME' })}
          onSessionEnd={handleSessionEnd}
        />
      )}

      {state.page === 'RESULTS' && state.lastResult && (
        <ResultsPage
          result={state.lastResult}
          newRecords={state.newRecordFlags}
          xpReward={state.lastXpReward}
          newAchievements={state.newAchievements}
          priorBestScore={state.newRecordFlags.score ? undefined : gameBestScore}
          onPlayAgain={() => handleStartGame(state.runConfig)}
          onChangeConfig={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'CONFIG' });
          }}
          onViewProgress={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'PROGRESS' });
          }}
          onReturnHome={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
          sponsorDismissed={sponsorDismissed}
          onDismissSponsor={() => setSponsorDismissed(true)}
        />
      )}

      {state.page === 'PROGRESS' && (
        <ProgressPage
          profile={state.profile}
          records={state.records}
          recentSessions={state.recentSessions}
          achievements={state.achievements}
          contentMastery={state.contentMastery}
          onPracticeCategory={(selectedContentCategory) => {
            soundManager.playButton();
            dispatch({ type: 'UPDATE_SELECTION', patch: { selectedContentCategory } });
            dispatch({ type: 'NAVIGATE', page: 'CONFIG' });
          }}
          onBack={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
        />
      )}

      {state.page === 'SETTINGS' && (
        <SettingsPage
          settings={state.settings}
          lastExportJson={state.lastExportJson}
          onChange={handleUpdateSettings}
          onReset={handleResetSettings}
          onExportData={handleExportData}
          onResetScope={handleResetScope}
          onTestSound={() => {
            soundManager.unlock();
            soundManager.playButton();
          }}
          onBack={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
        />
      )}
    </div>
  );
}
