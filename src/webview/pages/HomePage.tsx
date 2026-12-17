import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_GAME_IDS,
  type ContentCategory,
  type GameId,
  type PersonalRecords,
  type PlayerProfile,
  type SessionSummary,
  type UserSettings,
} from '../../shared/types';
import { GamePreviewArt } from '../components/GamePreviewArt';
import { PlayerStats } from '../components/PlayerStats';
import { CONTENT_CATEGORY_META, getXpProgressInLevel } from '../contentCatalog';
import type { ArenaRunConfig } from '../stores/appReducer';

export interface HomePageProps {
  connected: boolean;
  profile: PlayerProfile;
  settings: UserSettings;
  records: PersonalRecords;
  recentSessions: readonly SessionSummary[];
  selectedGameId: GameId;
  selectedContentCategory: ContentCategory;
  onPlayNow: () => void;
  onStartMode: (config: ArenaRunConfig) => void;
  onConfigureGame: (gameId: GameId) => void;
  onOpenSelect: () => void;
  onOpenProgress: () => void;
  onOpenSettings: () => void;
}

export function HomePage({
  connected,
  profile,
  settings,
  records,
  recentSessions,
  selectedGameId,
  selectedContentCategory,
  onPlayNow,
  onStartMode,
  onConfigureGame,
  onOpenSelect,
  onOpenProgress,
  onOpenSettings,
}: HomePageProps) {
  const featuredGame = GAME_METADATA_CATALOG[selectedGameId] ?? GAME_METADATA_CATALOG['typing-arena'];
  const contentMeta = CONTENT_CATEGORY_META[selectedContentCategory] ?? CONTENT_CATEGORY_META.mixed;
  const xpProgress = getXpProgressInLevel(profile.xp);

  return (
    <main className="dashboard-root">
      <header className="dashboard-header">
        <div className="brand-block">
          <div className="brand-badges">
            <span className="shell-badge">
              {connected ? 'VS Code Arcade Ready' : 'Offline Arcade Mode'}
            </span>
            <span className="streak-pill">
              {profile.currentStreak}d Streak
            </span>
          </div>
          <h1 className="brand-title">TYPING AIM 2.0</h1>
          <div className="pilot-xp-strip">
            <span className="level-pill">LV. {profile.level}</span>
            <div className="xp-bar-track" aria-label="Pilot XP progress">
              <div className="xp-bar-fill" style={{ width: `${xpProgress.pct}%` }} />
            </div>
            <span className="xp-bar-label">
              {xpProgress.currentLevelXp} / {xpProgress.nextLevelThreshold} XP
            </span>
          </div>
        </div>

        <div className="header-actions">
          <button type="button" className="btn-primary btn-hero" onClick={onPlayNow}>
            Quick Play
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenSelect}>
            Games
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenProgress}>
            Progress
          </button>
          <button type="button" className="btn-ghost" onClick={onOpenSettings}>
            Settings
          </button>
        </div>
      </header>

      <section className="hero-featured-strip">
        <div className="hero-featured-art">
          <GamePreviewArt gameId={featuredGame.id} compact />
        </div>
        <div className="hero-featured-info">
          <div className="hero-pills">
            <span className="game-card-badge">FEATURED MISSION</span>
            <span className="content-pill">Content: {contentMeta.label}</span>
            <span className="content-pill">Difficulty: {settings.difficulty}</span>
          </div>
          <h2>{featuredGame.title}</h2>
          <p>{featuredGame.description}</p>
        </div>
        <div className="hero-featured-actions">
          <button
            type="button"
            className="btn-primary btn-hero"
            onClick={() =>
              onStartMode({
                gameId: featuredGame.id,
                mode: featuredGame.defaultMode,
                contentCategory: selectedContentCategory,
                durationSec: 90,
                targetWave: 5,
              })
            }
          >
            Launch {featuredGame.title}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onConfigureGame(featuredGame.id)}
          >
            Configure
          </button>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="modes-column">
          <div className="section-head">
            <h2>ARCADE FLEET (5 GAMES)</h2>
            <button type="button" className="btn-ghost btn-sm" onClick={onOpenSelect}>
              View Full Gallery
            </button>
          </div>
          <div className="hub-games-grid">
            {ALL_GAME_IDS.map((gameId) => {
              const meta = GAME_METADATA_CATALOG[gameId];
              const gameRec = records.byGame?.[gameId];
              const isSelected = gameId === selectedGameId;
              return (
                <article
                  key={gameId}
                  className={`hub-game-card ${isSelected ? 'hub-game-card-active' : ''}`}
                >
                  <GamePreviewArt gameId={gameId} compact />
                  <div className="hub-game-body">
                    <div className="hub-game-head">
                      <h3>{meta.title}</h3>
                      <span className="hud-label">{meta.tagline}</span>
                    </div>
                    <div className="hub-game-stats">
                      <span>Best: <strong>{gameRec?.bestScore ?? 0}</strong></span>
                      <span>WPM: <strong>{gameRec?.bestNetWpm ?? 0}</strong></span>
                    </div>
                    <div className="hub-game-actions">
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() =>
                          onStartMode({
                            gameId,
                            mode: meta.defaultMode,
                            contentCategory: selectedContentCategory,
                            durationSec: 90,
                            targetWave: 5,
                          })
                        }
                      >
                        Play
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onConfigureGame(gameId)}
                      >
                        Configure
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside className="profile-column">
          <PlayerStats profile={profile} records={records} recentSessions={recentSessions} />
        </aside>
      </div>
    </main>
  );
}
