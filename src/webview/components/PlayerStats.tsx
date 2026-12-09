import type { PersonalRecords, PlayerProfile, SessionSummary } from '../../shared/types';

export interface PlayerStatsProps {
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: readonly SessionSummary[];
}

export function PlayerStats({ profile, records, recentSessions }: PlayerStatsProps) {
  const bestScore = Math.max(records.quickPlay.bestScore, records.endless.bestScore);
  const bestWpm = Math.max(records.quickPlay.bestNetWpm, records.endless.bestNetWpm);
  const bestAccuracy = Math.max(records.quickPlay.bestAccuracy, records.endless.bestAccuracy);
  const longestSurvival = Math.max(
    records.quickPlay.longestSurvivalSec,
    records.endless.longestSurvivalSec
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
          <span className="hud-label">LONGEST RUN</span>
          <span className="hud-value hud-orange">{Math.round(longestSurvival)}s</span>
        </div>
      </div>

      <div className="recent-sessions">
        <h4 className="hud-label">RECENT SESSIONS</h4>
        {recentSessions.length === 0 ? (
          <p className="recent-empty">No missions logged yet. Launch a run to set a record!</p>
        ) : (
          <ul className="recent-list">
            {recentSessions.slice(0, 5).map((s) => (
              <li key={s.id} className="recent-item">
                <span className="recent-mode">{s.mode.replace('_', ' ')}</span>
                <span className="recent-score">{s.score} pts</span>
                <span className="recent-wpm">{s.netWpm} WPM</span>
                <span className="recent-acc">{s.accuracy}%</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
