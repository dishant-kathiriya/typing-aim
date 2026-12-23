import { useEffect, useState } from 'react';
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
import { CONTENT_CATEGORY_META, formatOutcomeLabel, getXpProgressInLevel } from '../contentCatalog';

export interface ProgressPageProps {
  profile: PlayerProfile;
  records: PersonalRecords;
  recentSessions: readonly SessionSummary[];
  achievements: readonly AchievementUnlock[];
  contentMastery: Record<ContentCategory, ContentMasteryRecord>;
  onBack: () => void;
  onPracticeCategory?: (category: ContentCategory) => void;
}

type ProgressTab = 'ALL' | 'GAMES' | 'MASTERY' | 'ACHIEVEMENTS';
type AchievementFilter = 'ALL' | 'UNLOCKED' | 'LOCKED';

function formatDuration(totalSec: number): string {
  const secs = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs % 60}s`;
  return `${secs}s`;
}

function getMasteryTier(promptsCompleted: number): { label: string; pct: number } {
  if (promptsCompleted >= 200) return { label: 'Master', pct: 100 };
  if (promptsCompleted >= 100) return { label: 'Adept', pct: Math.round((promptsCompleted / 200) * 100) };
  if (promptsCompleted >= 40) return { label: 'Specialist', pct: Math.round((promptsCompleted / 200) * 100) };
  if (promptsCompleted >= 10) return { label: 'Apprentice', pct: Math.round((promptsCompleted / 200) * 100) };
  return { label: 'Novice', pct: Math.max(4, Math.round((promptsCompleted / 200) * 100)) };
}

export function ProgressPage({
  profile,
  records,
  recentSessions,
  achievements,
  contentMastery,
  onBack,
  onPracticeCategory,
}: ProgressPageProps) {
  const [activeTab, setActiveTab] = useState<ProgressTab>('ALL');
  const [selectedFilterGame, setSelectedFilterGame] = useState<GameId | 'ALL'>('ALL');
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [achievementFilter, setAchievementFilter] = useState<AchievementFilter>('ALL');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack]);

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

  const visibleSessions = showAllSessions
    ? filteredSessions.slice(0, 50)
    : filteredSessions.slice(0, 8);

  const filteredAchievements = allAchievements.filter((def) => {
    const unlocked = unlockedMap.has(def.id);
    if (achievementFilter === 'UNLOCKED') return unlocked;
    if (achievementFilter === 'LOCKED') return !unlocked;
    return true;
  });

  const showGames = activeTab === 'ALL' || activeTab === 'GAMES';
  const showMastery = activeTab === 'ALL' || activeTab === 'MASTERY';
  const showAchievements = activeTab === 'ALL' || activeTab === 'ACHIEVEMENTS';

  return (
    <main className="page-container progress-page">
      <header className="page-header">
        <div>
          <span className="hud-label">PILOT TELEMETRY &amp; MILESTONES</span>
          <h1>Personal Progress</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home (Esc)
        </button>
      </header>

      {/* Overview */}
      <section className="progress-section">
        <div className="overview-grid">
          <div className="overview-card">
            <span className="hud-label">PILOT LEVEL</span>
            <strong className="hud-value hud-cyan stat-tabular">LV. {profile.level}</strong>
            <div className="xp-bar-track">
              <div className="xp-bar-fill" style={{ width: `${xpInfo.pct}%` }} />
            </div>
            <span className="side-sub stat-tabular">
              {profile.xp} Total XP ({xpInfo.currentLevelXp}/{xpInfo.nextLevelThreshold})
            </span>
          </div>
          <div className="overview-card">
            <span className="hud-label">DAILY STREAK</span>
            <strong className="hud-value hud-orange stat-tabular">{profile.currentStreak} days</strong>
            <span className="side-sub stat-tabular">Longest: {profile.longestStreak} days</span>
          </div>
          <div className="overview-card">
            <span className="hud-label">TOTAL PLAYTIME</span>
            <strong className="hud-value stat-tabular">{formatDuration(profile.totalPlaytimeSec)}</strong>
            <span className="side-sub stat-tabular">{profile.totalGamesPlayed} sessions</span>
          </div>
          <div className="overview-card">
            <span className="hud-label">PEAK SPEED &amp; ACCURACY</span>
            <strong className="hud-value hud-lime stat-tabular">{bestWpm} WPM</strong>
            <span className="side-sub stat-tabular">
              Best Acc: {bestAccuracy}% · {totalPrompts} prompts
            </span>
          </div>
        </div>
      </section>

      {/* Section Tabs */}
      <div className="progress-tabs" role="tablist" aria-label="Progress sections">
        {(
          [
            ['ALL', 'All'],
            ['GAMES', 'Games & History'],
            ['MASTERY', 'Content Mastery'],
            ['ACHIEVEMENTS', 'Achievements'],
          ] as const
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={activeTab === tabId}
            className={`pill-btn ${activeTab === tabId ? 'pill-active' : ''}`}
            onClick={() => setActiveTab(tabId)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 5-Game Breakdown */}
      {showGames && (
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
                  onClick={() => setSelectedFilterGame(active ? 'ALL' : gameId)}
                >
                  <div className="progress-game-head">
                    <strong>{meta.title}</strong>
                    <span className="hud-label">{gr?.gamesPlayed ?? 0} runs</span>
                  </div>
                  <div className="progress-game-metrics stat-tabular">
                    <span>
                      Score: <strong>{gr?.bestScore ?? 0}</strong>
                    </span>
                    <span>
                      WPM: <strong>{gr?.bestNetWpm ?? 0}</strong>
                    </span>
                    <span>
                      Acc: <strong>{gr?.bestAccuracy ?? 0}%</strong>
                    </span>
                    <span>
                      Combo: <strong>{gr?.longestCombo ?? 0}x</strong>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="progress-recent-box">
            <div className="section-head">
              <span className="hud-label">
                RECENT SESSIONS (
                {selectedFilterGame === 'ALL'
                  ? 'ALL GAMES'
                  : GAME_METADATA_CATALOG[selectedFilterGame].title.toUpperCase()}
                )
              </span>
              <div className="header-actions">
                {filteredSessions.length > 8 && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => setShowAllSessions((v) => !v)}
                  >
                    {showAllSessions ? 'Show Recent 8' : `Show All (${Math.min(50, filteredSessions.length)})`}
                  </button>
                )}
                {selectedFilterGame !== 'ALL' && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => setSelectedFilterGame('ALL')}
                  >
                    Show All Games
                  </button>
                )}
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="empty-state-box">
                <p className="recent-empty">No sessions logged for this filter yet.</p>
                <button type="button" className="btn-secondary btn-sm" onClick={onBack}>
                  Launch a Mission
                </button>
              </div>
            ) : (
              <ul className="recent-list">
                {visibleSessions.map((s) => {
                  const catMeta = s.contentCategory ? CONTENT_CATEGORY_META[s.contentCategory] : null;
                  return (
                    <li key={s.id} className="recent-item">
                      <div className="recent-item-main">
                        <span className="recent-game">
                          {GAME_METADATA_CATALOG[s.gameId ?? 'typing-arena'].title}
                        </span>
                        <span className="recent-mode">
                          {s.mode.replace('_', ' ')}
                          {catMeta ? ` · ${catMeta.shortLabel}` : ''}
                          {` · ${formatOutcomeLabel(s.outcome)}`}
                        </span>
                      </div>
                      <span className="recent-score stat-tabular">{s.score} pts</span>
                      <span className="recent-wpm stat-tabular">{s.netWpm} WPM</span>
                      <span className="recent-acc stat-tabular">{s.accuracy}%</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* 9-Category Content Mastery */}
      {showMastery && (
        <section className="progress-section">
          <div className="section-head">
            <h2>Content Mastery (9 Categories)</h2>
          </div>
          <div className="mastery-grid">
            {ALL_CONTENT_CATEGORIES.map((catId) => {
              const meta = CONTENT_CATEGORY_META[catId];
              const rec = contentMastery[catId];
              const prompts = rec?.promptsCompleted ?? 0;
              const tier = getMasteryTier(prompts);
              return (
                <div key={catId} className="mastery-card">
                  <div className="mastery-head">
                    <strong>{meta.label}</strong>
                    <span className="hud-label">
                      {meta.group} · {tier.label}
                    </span>
                  </div>
                  <div className="mastery-bar-track" aria-label={`${meta.label} mastery`}>
                    <div className="mastery-bar-fill" style={{ width: `${tier.pct}%` }} />
                  </div>
                  <div className="mastery-stats stat-tabular">
                    <span>{prompts} prompts</span>
                    <span>{rec?.bestWpm ?? 0} WPM</span>
                    <span>{rec?.bestAccuracy ?? 0}%</span>
                    {onPracticeCategory && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onPracticeCategory(catId)}
                      >
                        Practice
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Achievements Gallery */}
      {showAchievements && (
        <section className="progress-section">
          <div className="section-head">
            <h2>Achievements Gallery</h2>
            <div className="header-actions">
              <span className="hud-label">
                {achievements.length} / {allAchievements.length} UNLOCKED
              </span>
              <div className="pill-row">
                {(['ALL', 'UNLOCKED', 'LOCKED'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`pill-btn pill-sm ${achievementFilter === f ? 'pill-active' : ''}`}
                    onClick={() => setAchievementFilter(f)}
                  >
                    {f === 'ALL' ? 'All' : f === 'UNLOCKED' ? 'Unlocked' : 'Locked'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="achievements-gallery">
            {filteredAchievements.map((def) => {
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
      )}
    </main>
  );
}
