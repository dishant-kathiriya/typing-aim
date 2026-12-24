import type { EngineLifecycleState } from '../../engine/types';

export interface GameVisibilityAdapter {
  setVisible(isVisible: boolean, pauseWhenHidden?: boolean): void;
}

export interface GameVisibilityRenderer {
  setVisible(isVisible: boolean): void;
}

export interface GameVisibilitySound {
  stopMusic(): void;
  startMusic(): void;
}

export function resolveGameVisibility(hostVisible: boolean, documentHidden: boolean): boolean {
  return hostVisible && !documentHidden;
}

export function syncGameVisibility(options: {
  hostVisible: boolean;
  documentHidden: boolean;
  pauseWhenHidden: boolean;
  adapter: GameVisibilityAdapter;
  renderer3d?: GameVisibilityRenderer | null;
  sound?: GameVisibilitySound | null;
  getState: () => EngineLifecycleState;
}): boolean {
  const visible = resolveGameVisibility(options.hostVisible, options.documentHidden);
  options.renderer3d?.setVisible(visible);
  options.adapter.setVisible(visible, options.pauseWhenHidden);

  if (!visible) {
    options.sound?.stopMusic();
  } else if (options.getState() === 'RUNNING') {
    options.sound?.startMusic();
  }

  return visible;
}
