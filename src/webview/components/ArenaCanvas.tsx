import type { DifficultyLevel } from '../../engine/types';
import type { GameMode, SessionResult, WordPack } from '../../shared/types';
import type { SoundManager } from '../audio/SoundManager';
import { GameCanvasHost } from './GameCanvasHost';

export interface ArenaCanvasProps {
  mode: GameMode;
  durationSec: number;
  targetWave: number;
  difficulty: DifficultyLevel;
  wordPack: WordPack;
  visualEffects: boolean;
  screenShake: boolean;
  reducedMotion: boolean;
  keyboardVisualization: boolean;
  personalBestScore: number;
  hostVisible: boolean;
  soundManager?: SoundManager;
  onExit: () => void;
  onSessionEnd: (result: SessionResult) => void;
}

export function ArenaCanvas(props: ArenaCanvasProps) {
  return <GameCanvasHost {...props} gameId="typing-arena" />;
}
