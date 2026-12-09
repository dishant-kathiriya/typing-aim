import { useState } from 'react';
import type { GameMode, UserSettings } from '../../shared/types';
import type { ArenaRunConfig } from '../stores/appReducer';

export interface GameSelectionPageProps {
  settings: UserSettings;
  initialConfig: ArenaRunConfig;
  onStart: (config: ArenaRunConfig) => void;
  onBack: () => void;
}

const QUICK_PLAY_DURATIONS = [60, 90, 120, 180];
const TIME_ATTACK_DURATIONS = [15, 30, 60, 120];
const WAVE_TARGETS = [3, 5, 8];

export function GameSelectionPage({
  settings,
  initialConfig,
  onStart,
  onBack,
}: GameSelectionPageProps) {
  const [mode, setMode] = useState<GameMode>(initialConfig.mode);
  const [quickDuration, setQuickDuration] = useState(90);
  const [timeAttackDuration, setTimeAttackDuration] = useState(60);
  const [targetWave, setTargetWave] = useState(initialConfig.targetWave);

  const handleLaunch = () => {
    const durationSec =
      mode === 'TIME_ATTACK'
        ? timeAttackDuration
        : mode === 'QUICK_PLAY'
          ? quickDuration
          : 90;
    onStart({ mode, durationSec, targetWave });
  };

  return (
    <main className="page-container">
      <header className="page-header">
        <div>
          <span className="hud-label">TYPING ARENA</span>
          <h1>Game Mode Selection</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home
        </button>
      </header>

      <div className="mode-selector-grid">
        <button
          type="button"
          className={`mode-option ${mode === 'QUICK_PLAY' ? 'mode-option-active' : ''}`}
          onClick={() => setMode('QUICK_PLAY')}
        >
          <strong>Quick Play</strong>
          <span>1–3 minute balanced arcade sprint</span>
        </button>

        <button
          type="button"
          className={`mode-option ${mode === 'ENDLESS' ? 'mode-option-active' : ''}`}
          onClick={() => setMode('ENDLESS')}
        >
          <strong>Endless Survival</strong>
          <span>Survive escalating waves until shields fail</span>
        </button>

        <button
          type="button"
          className={`mode-option ${mode === 'TIME_ATTACK' ? 'mode-option-active' : ''}`}
          onClick={() => setMode('TIME_ATTACK')}
        >
          <strong>Time Attack</strong>
          <span>Short high-speed sprints (15s–120s)</span>
        </button>

        <button
          type="button"
          className={`mode-option ${mode === 'WAVE_CHALLENGE' ? 'mode-option-active' : ''}`}
          onClick={() => setMode('WAVE_CHALLENGE')}
        >
          <strong>Wave Challenge</strong>
          <span>Clear a target number of waves to win</span>
        </button>

        <button
          type="button"
          className={`mode-option ${mode === 'NEVER_STOP' ? 'mode-option-active' : ''}`}
          onClick={() => setMode('NEVER_STOP')}
        >
          <strong>Never Stop</strong>
          <span>Zero game-over interruptions; type endlessly</span>
        </button>
      </div>

      <section className="mode-config-box">
        {mode === 'QUICK_PLAY' && (
          <div className="pill-group">
            <span className="hud-label">SESSION DURATION</span>
            <div className="pill-row">
              {QUICK_PLAY_DURATIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`pill-btn ${quickDuration === sec ? 'pill-active' : ''}`}
                  onClick={() => setQuickDuration(sec)}
                >
                  {sec / 60} min ({sec}s)
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'TIME_ATTACK' && (
          <div className="pill-group">
            <span className="hud-label">BLITZ TIMER</span>
            <div className="pill-row">
              {TIME_ATTACK_DURATIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`pill-btn ${timeAttackDuration === sec ? 'pill-active' : ''}`}
                  onClick={() => setTimeAttackDuration(sec)}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'WAVE_CHALLENGE' && (
          <div className="pill-group">
            <span className="hud-label">TARGET WAVES</span>
            <div className="pill-row">
              {WAVE_TARGETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`pill-btn ${targetWave === w ? 'pill-active' : ''}`}
                  onClick={() => setTargetWave(w)}
                >
                  {w} Waves
                </button>
              ))}
            </div>
          </div>
        )}

        {(mode === 'ENDLESS' || mode === 'NEVER_STOP') && (
          <p className="config-note">
            {mode === 'NEVER_STOP'
              ? 'Never Stop keeps targets flowing endlessly without game-over.'
              : 'Endless Survival scales continuously from Wave 1.'}{' '}
            Difficulty: <strong>{settings.difficulty}</strong> · Word Pack:{' '}
            <strong>{settings.wordPack}</strong>.
          </p>
        )}
      </section>

      <footer className="page-footer">
        <button type="button" className="btn-primary btn-hero" onClick={handleLaunch}>
          Launch Mission
        </button>
      </footer>
    </main>
  );
}
