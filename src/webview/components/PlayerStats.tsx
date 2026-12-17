import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_GAME_IDS,
  type PersonalRecords,
  type PlayerProfile,
  type SessionSummary,
} from '../../shared/types';
import { CONTENT_CATEGORY_META } from '../contentCatalog';

export interface PlayerStatsProps {
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: readonly SessionSummary[];
}

export function PlayerStats({ profile, records, recentSessions }: PlayerStatsProps) {
  let bestScore = Math.max(records.quickPlay.bestScore, records.endless.bestScore);
  let bestWpm = Math.max(records.quickPlay.bestNetWpm, records.endless.bestNetWpm);
  let bestAccuracy = Math.max(records.quickPlay.bestAccuracy, records.endless.bestAccuracy);
  let totalPrompts = 0;

  for (const gameId of ALL_GAME_IDS) {
    const gr = records.byGame?.[gameId];
    if (gr) {
      bestScore = Math.max(bestScore, gr.bestScore);
      bestWpm = Math.max(bestWpm, gr.bestNetWpm);
      bestAccuracy = Math.max(bestAccuracy, gr.bestAccuracy);
      totalPrompts += gr.totalPromptsCompleted;
    }
  }
  totalPrompts = Math.max(
    totalPrompts,
    records.quickPlay.totalWordsDestroyed + records.endless.totalWordsDestroyed
  );

  return (
    <section className="player-stats">
      <div className="profile-header">
        <div className="profile-avatar" aria-hidden="true">
          TA
        </div>
        <div className="profile-info">
          <div className="profile-name-row">
            <strong>SECTOR PILOT</strong>
            <span className="level-pill">LV. {profile.level}</span>
          </div>
          <span className="profile-sub">
            {profile.xp} XP · {profile.totalGamesPlayed} missions · {profile.currentStreak}d streak
            {profile.longestStreak > 0 ? ` (best ${profile.longestStreak}d)` : ''}
          </span>
        </div>
      </div>

      <div className="stats-mini-grid">
        <div className="mini-stat-box">
          <span className="hud-label">PERSONAL BEST</span>
          <span className="hud-value hud-cyan">{bestScore}</span>
        </div>
        <div className="mini-stat-box">
          <span className="hud-label">BEST WPM</span>
          <span className="hud-value hud-lime">{bestWpm}</span>
        </div>
        <div className="mini-stat-box">
          <span className="hud-label">BEST ACCURACY</span>
          <span className="hud-value hud-purple">{bestAccuracy}%</span>
        </div>
        <div className="mini-stat-box">
          <span className="hud-label">PROMPTS CLEARED</span>
          <span className="hud-value hud-orange">{totalPrompts}</span>
        </div>
      </div>

      <div className="recent-sessions">
        <h4 className="hud-label">RECENT SESSIONS (ALL GAMES)</h4>
        {recentSessions.length === 0 ? (
          <p className="recent-empty">No missions logged yet. Launch a run to set a record!</p>
        ) : (
          <ul className="recent-list">
            {recentSessions.slice(0, 5).map((s) => {
              const gameMeta = s.gameId ? GAME_METADATA_CATALOG[s.gameId] : null;
              const catMeta = s.contentCategory ? CONTENT_CATEGORY_META[s.contentCategory] : null;
              return (
                <li key={s.id} className="recent-item">
                  <div className="recent-item-main">
                    <span className="recent-game">{gameMeta?.title ?? 'Typing Arena'}</span>
                    <span className="recent-mode">
                      {s.mode.replace('_', ' ')}
                      {catMeta ? ` · ${catMeta.shortLabel}` : ''}
                    </span>
                  </div>
                  <span className="recent-score">{s.score} pts</span>
                  <span className="recent-wpm">{s.netWpm} WPM</span>
                  <span className="recent-acc">{s.accuracy}%</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
