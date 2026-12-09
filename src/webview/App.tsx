import { useEffect, useReducer } from 'react';
import {
  DEFAULT_USER_SETTINGS,
  type ResetScope,
  type SessionResult,
  type UserSettings,
} from '../shared/types';
import { vscodeBridge } from './bridge/vscodeApi';
import { ArenaCanvas } from './components/ArenaCanvas';
import { useSoundManager } from './hooks/useSoundManager';
import { GameSelectionPage } from './pages/GameSelectionPage';
import { HomePage } from './pages/HomePage';
import { ResultsPage } from './pages/ResultsPage';
import { SettingsPage } from './pages/SettingsPage';
import {
  appReducer,
  createInitialAppState,
  type ArenaRunConfig,
} from './stores/appReducer';

export function App() {
  const [state, dispatch] = useReducer(appReducer, undefined, () => createInitialAppState());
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
          type: 'START_GAME',
          config: { mode: message.payload.mode, durationSec: 90, targetWave: 5 },
        });
      }
    });

    vscodeBridge.postMessage({ type: 'LOAD_STATE' });
    return unsubscribe;
  }, []);

  const handleStartGame = (config: ArenaRunConfig) => {
    soundManager.unlock();
    soundManager.playButton();
    dispatch({ type: 'START_GAME', config });
  };

  const handleSessionEnd = (result: SessionResult) => {
    const withId: SessionResult = {
      ...result,
      sessionId:
        result.sessionId ??
        `${result.timestamp}-${result.mode}-${Math.random().toString(36).slice(2, 8)}`,
    };
    dispatch({ type: 'COMPLETE_SESSION', result: withId });
    vscodeBridge.postMessage({ type: 'SAVE_SESSION', payload: withId });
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

  const bestScore =
    state.runConfig.mode === 'ENDLESS' || state.runConfig.mode === 'WAVE_CHALLENGE'
      ? state.records.endless.bestScore
      : state.records.quickPlay.bestScore;

  return (
    <div className={`app-shell theme-${state.settings.theme}`}>
      {state.page === 'HOME' && (
        <HomePage
          connected={state.connected}
          profile={state.profile}
          settings={state.settings}
          records={state.records}
          recentSessions={state.recentSessions}
          onPlayNow={() =>
            handleStartGame({ mode: 'QUICK_PLAY', durationSec: 90, targetWave: 5 })
          }
          onStartMode={handleStartGame}
          onOpenSelect={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'SELECT' });
          }}
          onOpenSettings={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'SETTINGS' });
          }}
        />
      )}

      {state.page === 'SELECT' && (
        <GameSelectionPage
          settings={state.settings}
          initialConfig={state.runConfig}
          onStart={handleStartGame}
          onBack={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
        />
      )}

      {state.page === 'ARENA' && (
        <ArenaCanvas
          mode={state.runConfig.mode}
          durationSec={state.runConfig.durationSec}
          targetWave={state.runConfig.targetWave}
          difficulty={state.settings.difficulty}
          wordPack={state.settings.wordPack}
          visualEffects={state.settings.visualEffects}
          screenShake={state.settings.screenShake}
          reducedMotion={state.settings.reducedMotion}
          keyboardVisualization={state.settings.keyboardVisualization}
          personalBestScore={bestScore}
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
          onPlayAgain={() => handleStartGame(state.runConfig)}
          onReturnHome={() => {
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
          onBack={() => {
            soundManager.playButton();
            dispatch({ type: 'NAVIGATE', page: 'HOME' });
          }}
        />
      )}
    </div>
  );
}
