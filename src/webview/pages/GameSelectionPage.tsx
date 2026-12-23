import { useEffect, useState } from 'react';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_GAME_IDS,
  type GameId,
  type LastGameRunPreset,
  type PersonalRecords,
} from '../../shared/types';
import { GamePreviewArt } from '../components/GamePreviewArt';
import { CONTENT_CATEGORY_META, MODE_LABELS } from '../contentCatalog';
import { isEditableElement, isInteractiveActivationTarget } from '../utils/keyboardShortcuts';

export interface GameSelectionPageProps {
  selectedGameId: GameId;
  records: PersonalRecords;
  lastRunByGame?: Partial<Record<GameId, LastGameRunPreset>>;
  onSelectAndConfigure: (gameId: GameId) => void;
  onQuickPlayGame: (gameId: GameId) => void;
  onBack: () => void;
}

function getSignatureRecord(gameId: GameId, rec: PersonalRecords['byGame'][GameId] | undefined): {
  label: string;
  value: string;
} {
  switch (gameId) {
    case 'typing-arena':
      return { label: 'BEST COMBO', value: `${rec?.longestCombo ?? 0}x` };
    case 'typing-racer':
      return { label: 'BEST ACCURACY', value: `${rec?.bestAccuracy ?? 0}%` };
    case 'deep-dive':
      return { label: 'PROMPTS', value: `${rec?.totalPromptsCompleted ?? 0}` };
    case 'space-survival':
      return { label: 'BEST ACCURACY', value: `${rec?.bestAccuracy ?? 0}%` };
    case 'cyber-runner':
      return { label: 'BEST COMBO', value: `${rec?.longestCombo ?? 0}x` };
  }
}

export function GameSelectionPage({
  selectedGameId,
  records,
  lastRunByGame,
  onSelectAndConfigure,
  onQuickPlayGame,
  onBack,
}: GameSelectionPageProps) {
  const [focusedGameId, setFocusedGameId] = useState<GameId>(selectedGameId);

  useEffect(() => {
    setFocusedGameId(selectedGameId);
  }, [selectedGameId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditableElement(e.target)) {
        return;
      }
      if (e.key >= '1' && e.key <= '5') {
        const target = ALL_GAME_IDS[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          setFocusedGameId(target);
        }
      } else if (e.key === 'Enter') {
        if (isInteractiveActivationTarget(e.target)) {
          return;
        }
        e.preventDefault();
        onSelectAndConfigure(focusedGameId);
      } else if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        onQuickPlayGame(focusedGameId);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusedGameId, onSelectAndConfigure, onQuickPlayGame, onBack]);

  return (
    <main className="page-container select-page">
      <header className="page-header">
        <div>
          <span className="hud-label">TYPING AIM 3.0 · FLEET HANGAR (1–5 SELECT · ENTER CONFIG · Q QUICK PLAY · ESC BACK)</span>
          <h1>Select Your Arcade Game</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home (Esc)
        </button>
      </header>

      <div className="game-showcase-grid">
        {ALL_GAME_IDS.map((gameId, idx) => {
          const meta = GAME_METADATA_CATALOG[gameId];
          const rec = records.byGame?.[gameId];
          const isCurrent = gameId === focusedGameId;
          const sig = getSignatureRecord(gameId, rec);
          const quickMode = lastRunByGame?.[gameId]?.mode ?? meta.defaultMode;
          const quickModeLabel = MODE_LABELS[quickMode]?.title ?? 'Quick Play';

          return (
            <article
              key={gameId}
              className={`showcase-card ${isCurrent ? 'showcase-card-active' : ''}`}
              onClick={() => setFocusedGameId(gameId)}
            >
              <GamePreviewArt gameId={gameId} />
              <div className="showcase-body">
                <div className="showcase-head">
                  <div>
                    <div className="showcase-title-row">
                      <span className="kbd-chip">{idx + 1}</span>
                      <h2>{meta.title}</h2>
                    </div>
                    <span className="showcase-tagline">{meta.tagline}</span>
                  </div>
                  {isCurrent && <span className="game-card-badge">SELECTED</span>}
                </div>

                <p className="showcase-desc">{meta.description}</p>

                <div className="showcase-badges">
                  <span className="mechanic-badge">
                    {meta.supportsProjectiles ? 'Projectiles' : 'Action Cues'}
                  </span>
                  <span className="mechanic-badge">
                    {meta.recommendedContent
                      .slice(0, 2)
                      .map((c) => CONTENT_CATEGORY_META[c].shortLabel)
                      .join(' · ')}
                  </span>
                  <span className="mechanic-badge">
                    {meta.supportedModes.length} Modes
                  </span>
                </div>

                <div className="showcase-records">
                  <div className="showcase-stat">
                    <span className="hud-label">BEST SCORE</span>
                    <strong className="hud-cyan stat-tabular">{rec?.bestScore ?? 0}</strong>
                  </div>
                  <div className="showcase-stat">
                    <span className="hud-label">BEST WPM</span>
                    <strong className="hud-lime stat-tabular">{rec?.bestNetWpm ?? 0}</strong>
                  </div>
                  <div className="showcase-stat">
                    <span className="hud-label">{sig.label}</span>
                    <strong className="stat-tabular">{sig.value}</strong>
                  </div>
                </div>

                <div className="showcase-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAndConfigure(gameId);
                    }}
                  >
                    Select &amp; Configure
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    title={`Launch ${quickModeLabel}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickPlayGame(gameId);
                    }}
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
