export { ENGINE_CONSTANTS, DIFFICULTY_PROFILES } from './constants';
export type * from './types';

export { GameEngine } from './core/GameEngine';
export { GameLoop, type FrameScheduler } from './core/GameLoop';
export { GameStateManager } from './core/GameStateManager';
export { TargetManager } from './core/TargetManager';
export { TargetGenerator } from './core/TargetGenerator';
export { TargetMovement } from './core/TargetMovement';
export { CollisionManager } from './core/CollisionManager';
export { DifficultyManager } from './core/DifficultyManager';
export { SessionManager } from './core/SessionManager';

export { TypingEngine, type KeyOutcome } from './typing/TypingEngine';
export { CharacterValidator } from './typing/CharacterValidator';
export { WordValidator } from './typing/WordValidator';
export { WpmCalculator } from './typing/WpmCalculator';
export { CpmCalculator } from './typing/CpmCalculator';
export { AccuracyCalculator } from './typing/AccuracyCalculator';
export { KeyAnalyzer } from './typing/KeyAnalyzer';

export { ScoreManager } from './scoring/ScoreManager';
export { ComboManager } from './scoring/ComboManager';
export { MultiplierManager } from './scoring/MultiplierManager';

export { WordBank } from './words/WordBank';
