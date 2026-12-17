import type {
  AchievementUnlock,
  NewRecordFlags,
  SessionResult,
  XpRewardSummary,
} from '../../shared/types';
import { ResultsPanel } from '../components/ResultsPanel';

export interface ResultsPageProps {
  result: SessionResult;
  newRecords: NewRecordFlags;
  xpReward: XpRewardSummary | null;
  newAchievements: readonly AchievementUnlock[];
  onPlayAgain: () => void;
  onChangeConfig: () => void;
  onReturnHome: () => void;
}

export function ResultsPage({
  result,
  newRecords,
  xpReward,
  newAchievements,
  onPlayAgain,
  onChangeConfig,
  onReturnHome,
}: ResultsPageProps) {
  return (
    <main className="page-container results-page">
      <ResultsPanel
        result={result}
        newRecords={newRecords}
        xpReward={xpReward}
        newAchievements={newAchievements}
      />

      <footer className="results-actions">
        <button type="button" className="btn-primary btn-hero" onClick={onPlayAgain}>
          Play Again
        </button>
        <button type="button" className="btn-secondary" onClick={onChangeConfig}>
          Change Config
        </button>
        <button type="button" className="btn-ghost" onClick={onReturnHome}>
          Return Home
        </button>
      </footer>
    </main>
  );
}
