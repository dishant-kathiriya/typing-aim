import { GameRegistry } from '../engine/registry/GameRegistry';
import {
  registerCyberRunner,
  registerDeepDive,
  registerSpaceSurvival,
  registerTypingArena,
  registerTypingRacer,
} from '../engine/registry/createDefaultGameRegistry';

export function registerDefaultGames(registry: GameRegistry): GameRegistry {
  registerTypingArena(registry);
  registerTypingRacer(registry);
  registerDeepDive(registry);
  registerSpaceSurvival(registry);
  registerCyberRunner(registry);
  return registry;
}

export function createWebviewGameRegistry(): GameRegistry {
  return registerDefaultGames(new GameRegistry());
}
