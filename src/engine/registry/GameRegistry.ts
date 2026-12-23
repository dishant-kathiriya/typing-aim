import type { IGameRenderer } from '../../renderer/IGameRenderer';
import { ALL_GAME_IDS, type GameId } from '../../shared/types';
import type { GameRunConfig, IGameController } from '../core/IGameController';
import { GAME_METADATA_CATALOG, type GameMetadata } from './GameMetadata';

export { GAME_METADATA_CATALOG, type GameMetadata };

export type GameControllerFactory = (config?: GameRunConfig) => IGameController;
export type GameRendererFactory = () => IGameRenderer;

export class GameRegistry {
  private readonly metadata = new Map<GameId, GameMetadata>();
  private readonly controllerFactories = new Map<GameId, GameControllerFactory>();
  private readonly rendererFactories = new Map<GameId, GameRendererFactory>();
  private activeController: IGameController | null = null;

  constructor(initialMetadata: Record<GameId, GameMetadata> = GAME_METADATA_CATALOG) {
    for (const gameId of ALL_GAME_IDS) {
      this.metadata.set(gameId, initialMetadata[gameId]);
    }
  }

  public getMetadata(gameId: GameId): GameMetadata {
    const meta = this.metadata.get(gameId);
    if (!meta) {
      throw new Error(`Unknown gameId: ${gameId}`);
    }
    return meta;
  }

  public getAllMetadata(): readonly GameMetadata[] {
    return ALL_GAME_IDS.map((id) => this.metadata.get(id)!);
  }

  public registerController(gameId: GameId, factory: GameControllerFactory): void {
    if (!this.metadata.has(gameId)) {
      throw new Error(`Cannot register controller for unknown gameId: ${gameId}`);
    }
    this.controllerFactories.set(gameId, factory);
  }

  public unregisterController(gameId: GameId): boolean {
    return this.controllerFactories.delete(gameId);
  }

  public hasController(gameId: GameId): boolean {
    return this.controllerFactories.has(gameId);
  }

  public getRegisteredGameIds(): readonly GameId[] {
    return Array.from(this.controllerFactories.keys());
  }

  public createController(gameId: GameId, config?: GameRunConfig): IGameController {
    const factory = this.controllerFactories.get(gameId);
    if (!factory) {
      throw new Error(`No controller registered for gameId: ${gameId}`);
    }
    const controller = factory(config);
    if (config) {
      try {
        controller.initialize(config);
      } catch (err) {
        try {
          controller.destroy();
        } catch {
          // Ignore cleanup errors during failed initialization
        }
        throw err;
      }
    }
    return controller;
  }

  /**
   * Acquires a controller for the requested gameId while enforcing that only one
   * controller instance is active at a time. Any previously active controller is
   * cleanly stopped and destroyed first.
   */
  public acquireController(gameId: GameId, config?: GameRunConfig): IGameController {
    this.releaseActiveController();
    const controller = this.createController(gameId, config);
    this.activeController = controller;
    return controller;
  }

  public getActiveController(): IGameController | null {
    return this.activeController;
  }

  public releaseActiveController(): void {
    if (!this.activeController) {
      return;
    }
    const prev = this.activeController;
    this.activeController = null;
    try {
      prev.stop();
    } finally {
      prev.destroy();
    }
  }

  public registerRenderer(gameId: GameId, factory: GameRendererFactory): void {
    if (!this.metadata.has(gameId)) {
      throw new Error(`Cannot register renderer for unknown gameId: ${gameId}`);
    }
    this.rendererFactories.set(gameId, factory);
  }

  public hasRenderer(gameId: GameId): boolean {
    return this.rendererFactories.has(gameId);
  }

  public createRenderer(gameId: GameId): IGameRenderer {
    const factory = this.rendererFactories.get(gameId);
    if (!factory) {
      throw new Error(`No renderer registered for gameId: ${gameId}`);
    }
    return factory();
  }
}
