import type { ReactNode } from 'react';
import type { GameMode } from '../../../shared/types';
import type { GameHudUiState } from '../../../renderer/GameSessionAdapter';

export interface GameHudProps {
  hud: GameHudUiState | null;
  mode: GameMode;
  targetWave: number;
  isPaused: boolean;
  onTogglePause: () => void;
  onFinishEndless?: () => void;
  stageContent: ReactNode;
  keyboardContent?: ReactNode;
}

export function formatHudTime(totalSec: number): string {
  const secs = Math.max(0, Math.ceil(totalSec));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
