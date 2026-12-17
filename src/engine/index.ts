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
export { ContentEngine } from './content/ContentEngine';
export type * from './content/types';

export type * from './core/IGameController';
export {
  GameRegistry,
  GAME_METADATA_CATALOG,
  type GameMetadata,
  type GameControllerFactory,
  type GameRendererFactory,
} from './registry/GameRegistry';
export { ProjectileManager, MAX_PROJECTILES, type TargetPositionResolver } from './combat/ProjectileManager';
export { PowerUpManager, POWER_UP_CATALOG } from './combat/PowerUpManager';
export type * from './combat/types';
export {
  TypingArenaController,
  computeAmmoTierForCombo,
} from './games/typing-arena/TypingArenaController';
export { TypingRacerController } from './games/typing-racer/TypingRacerController';
export { VehiclePhysics } from './games/typing-racer/VehiclePhysics';
export { NitroManager } from './games/typing-racer/NitroManager';
export { RacingTrack, ENVIRONMENT_THEMES } from './games/typing-racer/RacingTrack';
export { RivalAI } from './games/typing-racer/RivalAI';
export { RacingCollisionManager } from './games/typing-racer/RacingCollisionManager';
export type * from './games/typing-racer/types';
export { DeepDiveController } from './games/deep-dive/DeepDiveController';
export { SubmarinePhysics } from './games/deep-dive/SubmarinePhysics';
export { OceanDirector } from './games/deep-dive/OceanDirector';
export {
  DEEP_DIVE_CONSTANTS,
  DEEP_DIVE_POWERUPS,
  DEEP_DIVE_ZONES,
  resolveDeepDiveZone,
  getBaseOxygenDepletionRate,
} from './games/deep-dive/types';
export type * from './games/deep-dive/types';
export { SpaceSurvivalController } from './games/space-survival/SpaceSurvivalController';
export { ShipSystems } from './games/space-survival/ShipSystems';
export { SpaceWaveDirector } from './games/space-survival/SpaceWaveDirector';
export {
  SPACE_SURVIVAL_CONSTANTS,
  SPACE_SURVIVAL_POWERUPS,
  SPACE_WEAPON_UPGRADES,
  SPACE_ABILITIES,
} from './games/space-survival/types';
export type * from './games/space-survival/types';
export { CyberRunnerController } from './games/cyber-runner/CyberRunnerController';
export { RunnerPhysics } from './games/cyber-runner/RunnerPhysics';
export { BiomeDirector } from './games/cyber-runner/BiomeDirector';
export {
  CYBER_RUNNER_CONSTANTS,
  CYBER_RUNNER_POWERUPS,
  RUNNER_BIOMES,
  resolveRunnerBiome,
} from './games/cyber-runner/types';
export type * from './games/cyber-runner/types';
export {
  createDefaultGameRegistry,
  registerTypingArena,
  registerTypingRacer,
  registerDeepDive,
  registerSpaceSurvival,
  registerCyberRunner,
} from './registry/createDefaultGameRegistry';
