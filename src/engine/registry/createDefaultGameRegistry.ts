import { CyberRunnerRenderer } from '../../renderer/CyberRunnerRenderer';
import { DeepDiveRenderer } from '../../renderer/DeepDiveRenderer';
import { SpaceSurvivalRenderer } from '../../renderer/SpaceSurvivalRenderer';
import { TypingArenaRenderer } from '../../renderer/TypingArenaRenderer';
import { TypingRacerRenderer } from '../../renderer/TypingRacerRenderer';
import { CyberRunnerController } from '../games/cyber-runner/CyberRunnerController';
import { DeepDiveController } from '../games/deep-dive/DeepDiveController';
import { SpaceSurvivalController } from '../games/space-survival/SpaceSurvivalController';
import { TypingArenaController } from '../games/typing-arena/TypingArenaController';
import { TypingRacerController } from '../games/typing-racer/TypingRacerController';
import { GameRegistry } from './GameRegistry';

export function registerTypingArena(registry: GameRegistry): GameRegistry {
  registry.registerController('typing-arena', () => new TypingArenaController());
  registry.registerRenderer('typing-arena', () => new TypingArenaRenderer());
  return registry;
}

export function registerTypingRacer(registry: GameRegistry): GameRegistry {
  registry.registerController('typing-racer', () => new TypingRacerController());
  registry.registerRenderer('typing-racer', () => new TypingRacerRenderer());
  return registry;
}

export function registerDeepDive(registry: GameRegistry): GameRegistry {
  registry.registerController('deep-dive', () => new DeepDiveController());
  registry.registerRenderer('deep-dive', () => new DeepDiveRenderer());
  return registry;
}

export function registerSpaceSurvival(registry: GameRegistry): GameRegistry {
  registry.registerController('space-survival', () => new SpaceSurvivalController());
  registry.registerRenderer('space-survival', () => new SpaceSurvivalRenderer());
  return registry;
}

export function registerCyberRunner(registry: GameRegistry): GameRegistry {
  registry.registerController('cyber-runner', () => new CyberRunnerController());
  registry.registerRenderer('cyber-runner', () => new CyberRunnerRenderer());
  return registry;
}

export function createDefaultGameRegistry(): GameRegistry {
  const registry = new GameRegistry();
  registerTypingArena(registry);
  registerTypingRacer(registry);
  registerDeepDive(registry);
  registerSpaceSurvival(registry);
  registerCyberRunner(registry);
  return registry;
}
