import type { GameSpecificRenderState } from '../engine/core/IGameController';
import type { EffectsManager } from './EffectsManager';

export interface IGameRenderer {
  updateBackground(dt: number, reducedMotion: boolean): void;
  render(
    ctx: CanvasRenderingContext2D,
    canvasWidthPx: number,
    canvasHeightPx: number,
    renderState: GameSpecificRenderState,
    effects: EffectsManager,
    reducedMotion: boolean
  ): void;
}
