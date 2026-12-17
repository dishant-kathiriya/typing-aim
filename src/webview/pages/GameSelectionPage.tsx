import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import { ALL_GAME_IDS, type GameId, type PersonalRecords } from '../../shared/types';
import { GamePreviewArt } from '../components/GamePreviewArt';

export interface GameSelectionPageProps {
  selectedGameId: GameId;
  records: PersonalRecords;
  onSelectAndConfigure: (gameId: GameId) => void;
  onQuickPlayGame: (gameId: GameId) => void;
  onBack: () => void;
}

export function GameSelectionPage({
  selectedGameId,
  records,
  onSelectAndConfigure,
  onQuickPlayGame,
  onBack,
}: GameSelectionPageProps) {
  return (
    <main className="page-container">
      <header className="page-header">
        <div>
          <span className="hud-label">TYPING AIM 2.0 · FLEET HANGAR</span>
          <h1>Select Your Arcade Game</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home
        </button>
      </header>

      <div className="game-showcase-grid">
        {ALL_GAME_IDS.map((gameId) => {
          const meta = GAME_METADATA_CATALOG[gameId];
          const rec = records.byGame?.[gameId];
          const isCurrent = gameId === selectedGameId;
          return (
            <article
              key={gameId}
              className={`showcase-card ${isCurrent ? 'showcase-card-active' : ''}`}
            >
              <GamePreviewArt gameId={gameId} />
              <div className="showcase-body">
                <div className="showcase-head">
                  <div>
                    <h2>{meta.title}</h2>
                    <span className="showcase-tagline">{meta.tagline}</span>
                  </div>
                  {isCurrent && <span className="game-card-badge">SELECTED</span>}
                </div>

                <p className="showcase-desc">{meta.description}</p>

                <div className="showcase-badges">
                  <span className="mechanic-badge">
                    {meta.supportsProjectiles ? 'Projectiles' : 'Action Cues'}
                  </span>
                  <span className="mechanic-badge">Power-Ups</span>
                  <span className="mechanic-badge">
                    {meta.supportedModes.length} Modes
                  </span>
                </div>

                <div className="showcase-records">
                  <div className="showcase-stat">
                    <span className="hud-label">BEST SCORE</span>
                    <strong className="hud-cyan">{rec?.bestScore ?? 0}</strong>
                  </div>
                  <div className="showcase-stat">
                    <span className="hud-label">BEST WPM</span>
                    <strong className="hud-lime">{rec?.bestNetWpm ?? 0}</strong>
                  </div>
                  <div className="showcase-stat">
                    <span className="hud-label">PLAYED</span>
                    <strong>{rec?.gamesPlayed ?? 0}</strong>
                  </div>
                </div>

                <div className="showcase-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onSelectAndConfigure(gameId)}
                  >
                    Select &amp; Configure
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onQuickPlayGame(gameId)}
                  >
                    Quick Play
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
