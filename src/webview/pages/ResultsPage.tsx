import { useEffect } from 'react';
import type {
  AchievementUnlock,
  NewRecordFlags,
  SessionResult,
  XpRewardSummary,
} from '../../shared/types';
import { ResultsPanel } from '../components/ResultsPanel';
import { SponsorBanner } from '../components/SponsorBanner';
import { isEditableElement, isInteractiveActivationTarget } from '../utils/keyboardShortcuts';

export interface ResultsPageProps {
  result: SessionResult;
  newRecords: NewRecordFlags;
  xpReward: XpRewardSummary | null;
  newAchievements: readonly AchievementUnlock[];
  priorBestScore?: number;
  onPlayAgain: () => void;
  onChangeConfig: () => void;
  onViewProgress?: () => void;
  onReturnHome: () => void;
  sponsorDismissed?: boolean;
  onDismissSponsor?: () => void;
}

export function ResultsPage({
  result,
  newRecords,
  xpReward,
  newAchievements,
  priorBestScore,
  onPlayAgain,
  onChangeConfig,
  onViewProgress,
  onReturnHome,
  sponsorDismissed,
  onDismissSponsor,
}: ResultsPageProps) {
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
        onPlayAgain();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        onPlayAgain();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        onChangeConfig();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onReturnHome();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPlayAgain, onChangeConfig, onReturnHome]);

  return (
    <main className="page-container results-page">
      <div className="results-scroll-inner">
        <ResultsPanel
          result={result}
          newRecords={newRecords}
          xpReward={xpReward}
          newAchievements={newAchievements}
          priorBestScore={priorBestScore}
        />

        <footer className="results-actions">
          <button type="button" className="btn-primary btn-hero" onClick={onPlayAgain}>
            Play Again (Enter)
          </button>
          <button type="button" className="btn-secondary" onClick={onChangeConfig}>
            Change Config (C)
          </button>
          {onViewProgress && (
            <button type="button" className="btn-secondary" onClick={onViewProgress}>
              View Progress
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onReturnHome}>
            Return Home (Esc)
          </button>
        </footer>

        <SponsorBanner
          placement="results"
          dismissed={sponsorDismissed}
          onDismiss={onDismissSponsor}
        />
      </div>
    </main>
  );
}
