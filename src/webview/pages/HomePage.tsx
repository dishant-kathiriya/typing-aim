import { useCallback, useEffect } from 'react';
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
import { SponsorBanner } from '../components/SponsorBanner';
import type { ArenaRunConfig } from '../stores/appReducer';
import { isEditableElement } from '../utils/keyboardShortcuts';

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

const PLAIN_GAME_SUMMARIES: Record<GameId, string> = {
  'typing-arena': 'Type words to stop incoming targets.',
  'typing-racer': 'Type faster to drive and beat rivals.',
  'deep-dive': 'Clear mines and collect oxygen underwater.',
  'space-survival': 'Type to destroy asteroids and enemy ships.',
  'cyber-runner': 'Jump and slide past obstacles by typing.',
};

function readThumbnailsBaseUri(): string {
  if (typeof document === 'undefined') {
    return '';
  }
  const raw = document.getElementById('root')?.getAttribute('data-thumbnails-uri') ?? '';
  return raw.replace(/\/+$/, '');
}

export function HomePage({
  profile,
  settings,
  records,
  selectedGameId,
  selectedContentCategory,
  onStartMode,
  onConfigureGame,
  onOpenSelect,
  onOpenProgress,
  onOpenSettings,
  sponsorDismissed,
  onDismissSponsor,
}: HomePageProps) {
  const thumbnailsBaseUri = readThumbnailsBaseUri();

  let bestScore = Math.max(records.quickPlay.bestScore, records.endless.bestScore);
  let bestWpm = Math.max(records.quickPlay.bestNetWpm, records.endless.bestNetWpm);
  let bestAccuracy = Math.max(records.quickPlay.bestAccuracy, records.endless.bestAccuracy);

  for (const gameId of ALL_GAME_IDS) {
    const gr = records.byGame?.[gameId];
    if (gr) {
      bestScore = Math.max(bestScore, gr.bestScore);
      bestWpm = Math.max(bestWpm, gr.bestNetWpm);
      bestAccuracy = Math.max(bestAccuracy, gr.bestAccuracy);
    }
  }

  const launchGame = useCallback(
    (gameId: GameId) => {
      const meta = GAME_METADATA_CATALOG[gameId];
      const preset = settings.lastRunByGame?.[gameId];
      const mode =
        preset && meta.supportedModes.includes(preset.mode) ? preset.mode : meta.defaultMode;
      onStartMode({
        gameId,
        mode,
        contentCategory: preset?.contentCategory ?? selectedContentCategory,
        durationSec: preset?.durationSec ?? 90,
        targetWave: preset?.targetWave ?? 5,
        difficulty: preset?.difficulty ?? settings.difficulty,
        trackId: preset?.trackId,
        environmentId: preset?.environmentId,
      });
    },
    [onStartMode, selectedContentCategory, settings.difficulty, settings.lastRunByGame]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditableElement(e.target)) {
        return;
      }
      if (e.key >= '1' && e.key <= '5') {
        const targetId = ALL_GAME_IDS[Number(e.key) - 1];
        if (targetId) {
          e.preventDefault();
          launchGame(targetId);
        }
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        onConfigureGame(selectedGameId);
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
  }, [launchGame, onConfigureGame, selectedGameId, onOpenSelect, onOpenProgress, onOpenSettings]);

  return (
    <main className="home-native">
      <header className="home-header">
        <h1 className="home-title">Typing Aim</h1>
        <nav className="home-nav" aria-label="Primary navigation">
          <button type="button" className="home-link" onClick={onOpenProgress}>
            Progress
          </button>
          <button type="button" className="home-link" onClick={onOpenSettings}>
            Settings
          </button>
        </nav>
      </header>

      <section className="home-stats" aria-label="Your stats">
        <h2 className="home-section-title">Your stats</h2>
        <div className="home-stats-row">
          <div className="home-stat">
            <span className="home-stat-label">Best score</span>
            <span className="home-stat-value">{bestScore}</span>
          </div>
          <div className="home-stat">
            <span className="home-stat-label">Best WPM</span>
            <span className="home-stat-value">{bestWpm}</span>
          </div>
          <div className="home-stat">
            <span className="home-stat-label">Best accuracy</span>
            <span className="home-stat-value">{bestAccuracy}%</span>
          </div>
          <div className="home-stat">
            <span className="home-stat-label">Games played</span>
            <span className="home-stat-value">{profile.totalGamesPlayed}</span>
          </div>
          <div className="home-stat">
            <span className="home-stat-label">Streak</span>
            <span className="home-stat-value">{profile.currentStreak}d</span>
          </div>
        </div>
      </section>

      <section className="home-games" aria-label="Games">
        <h2 className="home-section-title">Games</h2>
        <div className="home-games-grid">
          {ALL_GAME_IDS.map((gameId) => {
            const meta = GAME_METADATA_CATALOG[gameId];
            const best = records.byGame?.[gameId]?.bestScore ?? 0;
            const thumbSrc = thumbnailsBaseUri
              ? `${thumbnailsBaseUri}/${gameId}.webp`
              : `./assets/thumbnails/${gameId}.webp`;

            return (
              <article key={gameId} className="home-card">
                <img
                  className="home-card-thumb"
                  src={thumbSrc}
                  alt={meta.title}
                  width={640}
                  height={360}
                  loading="eager"
                />
                <div className="home-card-body">
                  <h3 className="home-card-title">{meta.title}</h3>
                  <p className="home-card-desc">{PLAIN_GAME_SUMMARIES[gameId]}</p>
                  <div className="home-card-footer">
                    <span className="home-card-best">Best score: {best}</span>
                    <div className="home-card-actions">
                      <button
                        type="button"
                        className="home-link"
                        onClick={() => onConfigureGame(gameId)}
                      >
                        Configure
                      </button>
                      <button
                        type="button"
                        className="home-btn"
                        onClick={() => launchGame(gameId)}
                      >
                        Play
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="home-banner-slot">
        <SponsorBanner
          placement="home"
          dismissed={sponsorDismissed}
          onDismiss={onDismissSponsor}
        />
      </div>
    </main>
  );
}
