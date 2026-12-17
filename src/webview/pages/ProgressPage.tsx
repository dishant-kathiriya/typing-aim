import { useState } from 'react';
import { AchievementEngine } from '../../engine/achievements/AchievementEngine';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  type AchievementUnlock,
  type ContentCategory,
  type ContentMasteryRecord,
  type GameId,
  type PersonalRecords,
  type PlayerProfile,
  type SessionSummary,
} from '../../shared/types';
import { CONTENT_CATEGORY_META, getXpProgressInLevel } from '../contentCatalog';

export interface ProgressPageProps {
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: readonly SessionSummary[];
  achievements: readonly AchievementUnlock[];
  contentMastery: Record<ContentCategory, ContentMasteryRecord>;
  onBack: () => void;
}

function formatDuration(totalSec: number): string {
  const secs = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs % 60}s`;
  return `${secs}s`;
}

export function ProgressPage({
  profile,
  records,
  recentSessions,
  achievements,
  contentMastery,
  onBack,
}: ProgressPageProps) {
  const [selectedFilterGame, setSelectedFilterGame] = useState<GameId | 'ALL'>('ALL');
  const xpInfo = getXpProgressInLevel(profile.xp);
  const unlockedMap = new Map(achievements.map((a) => [a.id, a.unlockedAt]));
  const allAchievements = AchievementEngine.getAllDefinitions();

  let totalPrompts = 0;
  let bestWpm = Math.max(records.quickPlay.bestNetWpm, records.endless.bestNetWpm);
  let bestAccuracy = Math.max(records.quickPlay.bestAccuracy, records.endless.bestAccuracy);
  for (const gid of ALL_GAME_IDS) {
    const gr = records.byGame?.[gid];
    if (gr) {
      totalPrompts += gr.totalPromptsCompleted;
      bestWpm = Math.max(bestWpm, gr.bestNetWpm);
      bestAccuracy = Math.max(bestAccuracy, gr.bestAccuracy);
    }
  }
  totalPrompts = Math.max(
    totalPrompts,
    records.quickPlay.totalWordsDestroyed + records.endless.totalWordsDestroyed
  );

  const filteredSessions =
    selectedFilterGame === 'ALL'
      ? recentSessions
      : recentSessions.filter((s) => (s.gameId ?? 'typing-arena') === selectedFilterGame);

  return (
    <main className="page-container progress-page">
      <header className="page-header">
        <div>
          <span className="hud-label">PILOT TELEMETRY &amp; MILESTONES</span>
          <h1>Personal Progress</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home
        </button>
      </header>

      {/* Overview */}
      <section className="progress-section">
        <div className="overview-grid">
          <div className="overview-card">
            <span className="hud-label">PILOT LEVEL</span>
            <strong className="hud-value hud-cyan">LV. {profile.level}</strong>
            <div className="xp-bar-track">
              <div className="xp-bar-fill" style={{ width: `${xpInfo.pct}%` }} />
            </div>
            <span className="side-sub">
              {profile.xp} Total XP ({xpInfo.currentLevelXp}/{xpInfo.nextLevelThreshold})
            </span>
          </div>
          <div className="overview-card">
            <span className="hud-label">DAILY STREAK</span>
            <strong className="hud-value hud-orange">{profile.currentStreak} days</strong>
            <span className="side-sub">Longest: {profile.longestStreak} days</span>
          </div>
          <div className="overview-card">
            <span className="hud-label">TOTAL PLAYTIME</span>
            <strong className="hud-value">{formatDuration(profile.totalPlaytimeSec)}</strong>
            <span className="side-sub">{profile.totalGamesPlayed} sessions</span>
          </div>
          <div className="overview-card">
            <span className="hud-label">PEAK SPEED &amp; ACCURACY</span>
            <strong className="hud-value hud-lime">{bestWpm} WPM</strong>
            <span className="side-sub">
              Best Acc: {bestAccuracy}% · {totalPrompts} prompts
            </span>
          </div>
        </div>
      </section>

      {/* 5-Game Breakdown */}
      <section className="progress-section">
        <div className="section-head">
          <h2>5-Game Breakdown</h2>
          <span className="hud-label">CLICK A GAME TO FILTER HISTORY</span>
        </div>
        <div className="progress-games-grid">
          {ALL_GAME_IDS.map((gameId) => {
            const meta = GAME_METADATA_CATALOG[gameId];
            const gr = records.byGame?.[gameId];
            const active = selectedFilterGame === gameId;
            return (
              <button
                key={gameId}
                type="button"
                className={`progress-game-card ${active ? 'progress-game-active' : ''}`}
                onClick={() =>
                  setSelectedFilterGame(active ? 'ALL' : gameId)
                }
              >
                <div className="progress-game-head">
                  <strong>{meta.title}</strong>
                  <span className="hud-label">{gr?.gamesPlayed ?? 0} runs</span>
                </div>
                <div className="progress-game-metrics">
                  <span>Score: <strong>{gr?.bestScore ?? 0}</strong></span>
                  <span>WPM: <strong>{gr?.bestNetWpm ?? 0}</strong></span>
                  <span>Acc: <strong>{gr?.bestAccuracy ?? 0}%</strong></span>
                </div>
              </button>
            );
          })}
        </div>

        {filteredSessions.length > 0 && (
          <div className="progress-recent-box">
            <div className="section-head">
              <span className="hud-label">
                RECENT SESSIONS ({selectedFilterGame === 'ALL' ? 'ALL GAMES' : GAME_METADATA_CATALOG[selectedFilterGame].title.toUpperCase()})
              </span>
              {selectedFilterGame !== 'ALL' && (
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setSelectedFilterGame('ALL')}
                >
                  Show All
                </button>
              )}
            </div>
            <ul className="recent-list">
              {filteredSessions.slice(0, 8).map((s) => (
                <li key={s.id} className="recent-item">
                  <span className="recent-game">
                    {GAME_METADATA_CATALOG[s.gameId ?? 'typing-arena'].title}
                  </span>
                  <span className="recent-mode">{s.mode.replace('_', ' ')}</span>
                  <span className="recent-score">{s.score} pts</span>
                  <span className="recent-wpm">{s.netWpm} WPM</span>
                  <span className="recent-acc">{s.accuracy}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 9-Category Content Mastery */}
      <section className="progress-section">
        <div className="section-head">
          <h2>Content Mastery (9 Categories)</h2>
        </div>
        <div className="mastery-grid">
          {ALL_CONTENT_CATEGORIES.map((catId) => {
            const meta = CONTENT_CATEGORY_META[catId];
            const rec = contentMastery[catId];
            return (
              <div key={catId} className="mastery-card">
                <div className="mastery-head">
                  <strong>{meta.label}</strong>
                  <span className="hud-label">{meta.group}</span>
                </div>
                <div className="mastery-stats">
                  <span>{rec?.promptsCompleted ?? 0} prompts</span>
                  <span>{rec?.bestWpm ?? 0} WPM</span>
                  <span>{rec?.bestAccuracy ?? 0}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievements Gallery */}
      <section className="progress-section">
        <div className="section-head">
          <h2>Achievements Gallery</h2>
          <span className="hud-label">
            {achievements.length} / {allAchievements.length} UNLOCKED
          </span>
        </div>
        <div className="achievements-gallery">
          {allAchievements.map((def) => {
            const isUnlocked = unlockedMap.has(def.id);
            return (
              <article
                key={def.id}
                className={`achievement-card tier-${def.tier} ${
                  isUnlocked ? 'achievement-unlocked' : 'achievement-locked'
                }`}
              >
                <div className="achievement-card-head">
                  <span className="achievement-tier">{def.tier.toUpperCase()}</span>
                  <span className="achievement-status">
                    {isUnlocked ? 'UNLOCKED' : 'LOCKED'}
                  </span>
                </div>
                <h3>{def.title}</h3>
                <p>{def.description}</p>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
