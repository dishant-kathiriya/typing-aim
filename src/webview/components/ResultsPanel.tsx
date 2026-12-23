import { AchievementEngine } from '../../engine/achievements/AchievementEngine';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import type {
  AchievementUnlock,
  NewRecordFlags,
  SessionResult,
  XpRewardSummary,
} from '../../shared/types';
import { CONTENT_CATEGORY_META, formatOutcomeLabel } from '../contentCatalog';

export interface ResultsPanelProps {
  result: SessionResult;
  newRecords: NewRecordFlags;
  xpReward?: XpRewardSummary | null;
  newAchievements?: readonly AchievementUnlock[];
  priorBestScore?: number;
}

export function ResultsPanel({
  result,
  newRecords,
  xpReward,
  newAchievements = [],
  priorBestScore,
}: ResultsPanelProps) {
  const isVictory = result.outcome === 'COMPLETED' || result.outcome === 'RACE_FINISHED';
  const gameMeta = result.gameId
    ? GAME_METADATA_CATALOG[result.gameId]
    : GAME_METADATA_CATALOG['typing-arena'];
  const contentMeta = result.contentCategory
    ? CONTENT_CATEGORY_META[result.contentCategory]
    : CONTENT_CATEGORY_META.mixed;

  const recordBadges: string[] = [];
  if (newRecords.score) recordBadges.push('NEW SCORE');
  if (newRecords.netWpm) recordBadges.push('NEW WPM');
  if (newRecords.accuracy) recordBadges.push('NEW ACCURACY');
  if (newRecords.longestCombo) recordBadges.push('NEW COMBO');

  const gm = result.gameMetrics;
  const scoreDelta =
    priorBestScore !== undefined && priorBestScore > 0 ? result.score - priorBestScore : null;

  return (
    <div className="results-panel">
      <div className="results-header">
        <div className="results-badges-row">
          <span className="game-card-badge">{gameMeta.title}</span>
          <span className="content-pill">{result.mode.replace('_', ' ')}</span>
          <span className="content-pill">{contentMeta.label}</span>
          <span className={`outcome-badge ${isVictory ? 'outcome-win' : 'outcome-loss'}`}>
            {formatOutcomeLabel(result.outcome)}
          </span>
        </div>

        <h2 className="results-title">{gameMeta.title.toUpperCase()} DEBRIEF</h2>

        {recordBadges.length > 0 && (
          <div className="new-best-row">
            {recordBadges.map((badge) => (
              <span key={badge} className="new-best-banner">
                {badge}
              </span>
            ))}
          </div>
        )}

        {xpReward && xpReward.xpAwarded > 0 && (
          <div className="xp-reward-banner">
            +{xpReward.xpAwarded} XP
            {xpReward.leveledUp ? ` · LEVEL UP! LV. ${xpReward.newLevel}` : ''}
          </div>
        )}
      </div>

      {/* 3-Column Hero Debrief */}
      <div className="results-hero-trio">
        <div className="results-hero-card">
          <span className="hud-label">NET WPM</span>
          <span className="hero-trio-val hud-cyan stat-tabular">{result.netWpm}</span>
          <span className="hero-trio-sub stat-tabular">Raw {result.rawWpm} WPM</span>
        </div>
        <div className="results-hero-card">
          <span className="hud-label">ACCURACY</span>
          <span className="hero-trio-val hud-lime stat-tabular">{result.accuracy}%</span>
          <span className="hero-trio-sub stat-tabular">{result.mistakes} mistakes</span>
        </div>
        <div className="results-hero-card results-hero-primary">
          <span className="hud-label">SCORE</span>
          <span className="hero-score-val stat-tabular">{result.score}</span>
          {scoreDelta !== null && (
            <span className={`hero-trio-sub stat-tabular ${scoreDelta >= 0 ? 'hud-lime' : ''}`}>
              {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta} vs prior best
            </span>
          )}
        </div>
      </div>

      <div className="results-grid">
        <div className="result-stat">
          <span className="hud-label">AVG REACTION</span>
          <span className="hud-value hud-cyan stat-tabular">
            {result.avgReactionMs !== null && result.avgReactionMs > 0
              ? `${Math.round(result.avgReactionMs)} ms`
              : '—'}
          </span>
        </div>
        <div className="result-stat">
          <span className="hud-label">NET CPM</span>
          <span className="hud-value stat-tabular">{result.netCpm}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">HIGHEST COMBO</span>
          <span className="hud-value hud-purple stat-tabular">{result.maxCombo}x</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">PROMPTS CLEARED</span>
          <span className="hud-value stat-tabular">{result.wordsDestroyed}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">MISSED</span>
          <span className="hud-value hud-orange stat-tabular">{result.targetsMissed}</span>
        </div>
        <div className="result-stat">
          <span className="hud-label">DURATION</span>
          <span className="hud-value stat-tabular">{result.durationSec}s</span>
        </div>

        {gm?.topSpeedKmh !== undefined && (
          <div className="result-stat">
            <span className="hud-label">TOP SPEED</span>
            <span className="hud-value hud-cyan stat-tabular">{Math.round(gm.topSpeedKmh)} km/h</span>
          </div>
        )}
        {gm?.raceRank !== undefined && (
          <div className="result-stat">
            <span className="hud-label">RACE RANK</span>
            <span className="hud-value hud-orange stat-tabular">#{gm.raceRank}</span>
          </div>
        )}
        {gm?.maxDepthMeters !== undefined && (
          <div className="result-stat">
            <span className="hud-label">MAX DEPTH</span>
            <span className="hud-value hud-cyan stat-tabular">{Math.round(gm.maxDepthMeters)}m</span>
          </div>
        )}
        {gm?.treasuresCollected !== undefined && (
          <div className="result-stat">
            <span className="hud-label">TREASURES</span>
            <span className="hud-value hud-orange stat-tabular">{gm.treasuresCollected}</span>
          </div>
        )}
        {gm?.distanceMeters !== undefined && (
          <div className="result-stat">
            <span className="hud-label">DISTANCE</span>
            <span className="hud-value hud-lime stat-tabular">{Math.round(gm.distanceMeters)}m</span>
          </div>
        )}
        {gm?.maxWaveReached !== undefined && (
          <div className="result-stat">
            <span className="hud-label">MAX WAVE</span>
            <span className="hud-value hud-purple stat-tabular">{gm.maxWaveReached}</span>
          </div>
        )}
      </div>

      {newAchievements.length > 0 && (
        <div className="results-achievements">
          <span className="hud-label">NEW ACHIEVEMENTS UNLOCKED</span>
          <div className="achievement-unlock-list">
            {newAchievements.map((unlock) => {
              const def = AchievementEngine.getDefinition(unlock.id);
              return (
                <div key={unlock.id} className={`achievement-chip tier-${def?.tier ?? 'bronze'}`}>
                  <strong>{def?.title ?? unlock.id}</strong>
                  <span>{def?.description ?? 'Milestone unlocked!'}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
