import type { NewRecordFlags, SessionResult, XpRewardSummary } from '../../shared/types';
import { ResultsPanel } from '../components/ResultsPanel';

export interface ResultsPageProps {
  result: SessionResult;
  newRecords: NewRecordFlags;
  xpReward: XpRewardSummary | null;
  onPlayAgain: () => void;
  onReturnHome: () => void;
}

export function ResultsPage({
  result,
  newRecords,
  xpReward,
  onPlayAgain,
  onReturnHome,
}: ResultsPageProps) {
  return (
    <main className="page-container results-page">
      <ResultsPanel result={result} newRecords={newRecords} xpReward={xpReward} />

      <footer className="results-actions">
        <button type="button" className="btn-primary btn-hero" onClick={onPlayAgain}>
          Play Again
        </button>
        <button type="button" className="btn-secondary" onClick={onReturnHome}>
          Return Home
        </button>
      </footer>
    </main>
  );
}
