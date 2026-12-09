import type { NewRecordFlags, SessionResult, XpRewardSummary } from '../../shared/types';

export interface ResultsPanelProps {
  result: SessionResult;
  newRecords: NewRecordFlags;
  xpReward?: XpRewardSummary | null;
}

export function ResultsPanel({ result, newRecords, xpReward }: ResultsPanelProps) {
  const isVictory = result.outcome === 'COMPLETED';
  const hasNewBest = newRecords.score || newRecords.netWpm || newRecords.accuracy;

  return (
    <div className="results-panel">
      <div className="results-header">
        <span className={`outcome-badge ${isVictory ? 'outcome-win' : 'outcome-loss'}`}>
          {isVictory ? 'MISSION COMPLETE' : 'SHIELDS DEPLETED'}
        </span>
        <h2 className="results-title">{result.mode.replace('_', ' ')} DEBRIEF</h2>
        {hasNewBest && (
          <div className="new-best-banner">NEW PERSONAL RECORD ACHIEVED!</div>
        )}
        {xpReward && xpReward.xpAwarded > 0 && (
          <div className="xp-reward-banner">
            +{xpReward.xpAwarded} XP
            {xpReward.leveledUp ? ` · LEVEL UP! LV. ${xpReward.newLevel}` : ''}
          </div>
        )}
      </div>

      <div className="results-score-hero">
        <span className="hud-label">FINAL SCORE</span>
        <span className="hero-score-val">{result.score}</span>
      </div>

      <div className="results-grid">
        <div className="result-stat">
          <span className="hud-label">NET WPM</span>
          <span className="hud-value hud-cyan">{result.netWpm}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">NET CPM</span>
          <span className="hud-value">{result.netCpm}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">ACCURACY</span>
          <span className="hud-value hud-lime">{result.accuracy}%</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">HIGHEST COMBO</span>
          <span className="hud-value hud-purple">{result.maxCombo}x</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">TARGETS DESTROYED</span>
          <span className="hud-value">{result.wordsDestroyed}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">MISSED TARGETS</span>
          <span className="hud-value hud-orange">{result.targetsMissed}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">DURATION</span>
          <span className="hud-value">{result.durationSec}s</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">MISTAKES</span>
          <span className="hud-value">{result.mistakes}</span>
        </div>
      </div>
    </div>
  );
}
