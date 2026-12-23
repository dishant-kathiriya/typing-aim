import { useCallback, useEffect, useState } from 'react';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  type ContentCategory,
  type GameId,
  type GameMode,
  type PersonalRecords,
  type PlayerProfile,
  type SessionSummary,
  type UserSettings,
} from '../../shared/types';
import { GamePreviewArt } from '../components/GamePreviewArt';
import { PlayerStats } from '../components/PlayerStats';
import { SponsorBanner } from '../components/SponsorBanner';
import { CONTENT_CATEGORY_META, MODE_LABELS, getXpProgressInLevel } from '../contentCatalog';
import type { ArenaRunConfig } from '../stores/appReducer';
import { isEditableElement, isInteractiveActivationTarget } from '../utils/keyboardShortcuts';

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
  onSelectGame?: (gameId: GameId) => void;
  onSelectContentCategory?: (category: ContentCategory) => void;
  sponsorDismissed?: boolean;
  onDismissSponsor?: () => void;
}

export function HomePage({
  connected,
  profile,
  settings,
  records,
  recentSessions,
  selectedGameId,
  selectedContentCategory,
  onStartMode,
  onConfigureGame,
  onOpenSelect,
  onOpenProgress,
  onOpenSettings,
  onSelectGame,
  onSelectContentCategory,
  sponsorDismissed,
  onDismissSponsor,
}: HomePageProps) {
  const [localGameId, setLocalGameId] = useState<GameId>(selectedGameId);
  const [localCategory, setLocalCategory] = useState<ContentCategory>(selectedContentCategory);

  useEffect(() => {
    setLocalGameId(selectedGameId);
  }, [selectedGameId]);

  useEffect(() => {
    setLocalCategory(selectedContentCategory);
  }, [selectedContentCategory]);

  const activeGameId = onSelectGame ? selectedGameId : localGameId;
  const activeCategory = onSelectContentCategory ? selectedContentCategory : localCategory;
  const featuredGame =
    GAME_METADATA_CATALOG[activeGameId] ?? GAME_METADATA_CATALOG['typing-arena'];

  const savedPreset = settings.lastRunByGame?.[featuredGame.id];
  const initialMode =
    savedPreset && featuredGame.supportedModes.includes(savedPreset.mode)
      ? savedPreset.mode
      : featuredGame.defaultMode;
  const [quickMode, setQuickMode] = useState<GameMode>(initialMode);

  useEffect(() => {
    const preset = settings.lastRunByGame?.[featuredGame.id];
    const nextMode =
      preset && featuredGame.supportedModes.includes(preset.mode)
        ? preset.mode
        : featuredGame.defaultMode;
    setQuickMode(nextMode);
  }, [featuredGame.id, featuredGame.defaultMode, featuredGame.supportedModes, settings.lastRunByGame]);

  const xpProgress = getXpProgressInLevel(profile.xp);

  const launchFeatured = useCallback(() => {
    const preset = settings.lastRunByGame?.[featuredGame.id];
    onStartMode({
      gameId: featuredGame.id,
      mode: quickMode,
      contentCategory: activeCategory,
      durationSec: preset?.durationSec ?? 90,
      targetWave: preset?.targetWave ?? 5,
      difficulty: preset?.difficulty ?? settings.difficulty,
      trackId: preset?.trackId,
      environmentId: preset?.environmentId,
    });
  }, [
    settings.lastRunByGame,
    settings.difficulty,
    featuredGame.id,
    onStartMode,
    quickMode,
    activeCategory,
  ]);

  const handleChooseGame = useCallback((gameId: GameId) => {
    setLocalGameId(gameId);
    onSelectGame?.(gameId);
  }, [onSelectGame]);

  const handleChooseCategory = (cat: ContentCategory) => {
    setLocalCategory(cat);
    onSelectContentCategory?.(cat);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditableElement(e.target)) {
        return;
      }
      if (e.key === 'Enter') {
        if (isInteractiveActivationTarget(e.target)) {
          return;
        }
        e.preventDefault();
        launchFeatured();
      } else if (e.key >= '1' && e.key <= '5') {
        const idx = Number(e.key) - 1;
        const targetId = ALL_GAME_IDS[idx];
        if (targetId) {
          e.preventDefault();
          handleChooseGame(targetId);
        }
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        onConfigureGame(featuredGame.id);
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        onOpenSelect();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        onOpenProgress();
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        onOpenSettings();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    launchFeatured,
    handleChooseGame,
    onConfigureGame,
    featuredGame.id,
    onOpenSelect,
    onOpenProgress,
    onOpenSettings,
  ]);

  return (
    <main className="dashboard-root">
      <header className="dashboard-header cockpit-topbar">
        <div className="brand-block">
          <div className="brand-badges">
            <span className="shell-badge">
              {connected ? 'VS Code Cockpit Ready' : 'Offline Cockpit Mode'}
            </span>
            <span className="streak-pill">{profile.currentStreak}d Streak</span>
          </div>
          <h1 className="brand-title">TYPING AIM 3.0</h1>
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

        <nav className="header-actions" aria-label="Primary navigation">
          <button type="button" className="btn-secondary" onClick={onOpenSelect}>
            Games (G)
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenProgress}>
            Progress (P)
          </button>
          <button type="button" className="btn-ghost" onClick={onOpenSettings}>
            Settings (S)
          </button>
        </nav>
      </header>

      <section className="hero-featured-strip">
        <div className="hero-featured-art">
          <GamePreviewArt gameId={featuredGame.id} compact />
        </div>
        <div className="hero-featured-info">
          <div className="hero-pills">
            <span className="game-card-badge">LAUNCH DECK</span>
            <span className="content-pill">Difficulty: {settings.difficulty}</span>
          </div>
          <h2>{featuredGame.title}</h2>
          <p>{featuredGame.description}</p>

          <div className="hero-quick-picks">
            <label className="quick-pick-field">
              <span className="hud-label">Content</span>
              <select
                aria-label="Quick-pick Content"
                value={activeCategory}
                onChange={(e) => handleChooseCategory(e.target.value as ContentCategory)}
              >
                {ALL_CONTENT_CATEGORIES.map((catId) => (
                  <option key={catId} value={catId}>
                    {CONTENT_CATEGORY_META[catId].shortLabel}
                  </option>
                ))}
              </select>
            </label>
            <label className="quick-pick-field">
              <span className="hud-label">Mode</span>
              <select
                aria-label="Quick-pick Mode"
                value={quickMode}
                onChange={(e) => setQuickMode(e.target.value as GameMode)}
              >
                {featuredGame.supportedModes.map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABELS[m].title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="hero-featured-actions">
          <button type="button" className="btn-primary btn-hero" onClick={launchFeatured}>
            Launch {featuredGame.title} (Enter)
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onConfigureGame(featuredGame.id)}
          >
            Configure (C)
          </button>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="modes-column">
          <div className="section-head">
            <h2>ARCADE FLEET (PRESS 1–5 TO SELECT)</h2>
            <button type="button" className="btn-ghost btn-sm" onClick={onOpenSelect}>
              View Full Gallery
            </button>
          </div>
          <div className="hub-games-grid">
            {ALL_GAME_IDS.map((gameId, idx) => {
              const meta = GAME_METADATA_CATALOG[gameId];
              const gameRec = records.byGame?.[gameId];
              const isSelected = gameId === featuredGame.id;
              return (
                <article
                  key={gameId}
                  className={`hub-game-card ${isSelected ? 'hub-game-card-active' : ''}`}
                >
                  <GamePreviewArt gameId={gameId} compact />
                  <div className="hub-game-body">
                    <div className="hub-game-head">
                      <div className="hub-game-title-row">
                        <span className="kbd-chip">{idx + 1}</span>
                        <h3>{meta.title}</h3>
                      </div>
                      <span className="hud-label">{meta.tagline}</span>
                    </div>
                    <div className="hub-game-stats">
                      <span>
                        Best: <strong className="stat-tabular">{gameRec?.bestScore ?? 0}</strong>
                      </span>
                      <span>
                        WPM: <strong className="stat-tabular">{gameRec?.bestNetWpm ?? 0}</strong>
                      </span>
                    </div>
                    <div className="hub-game-actions">
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => handleChooseGame(gameId)}
                      >
                        {isSelected ? 'Selected' : 'Select'}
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

      <SponsorBanner
        placement="home"
        dismissed={sponsorDismissed}
        onDismiss={onDismissSponsor}
      />
    </main>
  );
}
