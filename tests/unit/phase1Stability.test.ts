import { describe, expect, it, vi } from 'vitest';
import { createWebviewGameRegistry } from '../../src/webview/gameRegistry';
import type { GameId } from '../../src/shared/types';
import {
  resolveGameVisibility,
  syncGameVisibility,
} from '../../src/webview/utils/gameVisibility';

const gameIds: readonly GameId[] = [
  'typing-arena',
  'typing-racer',
  'deep-dive',
  'space-survival',
  'cyber-runner',
];

describe('Phase 1 visibility and audio lifecycle', () => {
  it('keeps a hidden host hidden across document visibility event ordering', () => {
    let hostVisible = true;
    let documentHidden = false;
    const adapter = { setVisible: vi.fn() };
    const renderer3d = { setVisible: vi.fn() };
    const sound = { stopMusic: vi.fn(), startMusic: vi.fn() };
    const getState = () => 'RUNNING' as const;

    const apply = () =>
      syncGameVisibility({
        hostVisible,
        documentHidden,
        pauseWhenHidden: false,
        adapter,
        renderer3d,
        sound,
        getState,
      });

    expect(apply()).toBe(true);

    // Host hides first, then the document reports hidden.
    hostVisible = false;
    expect(apply()).toBe(false);
    documentHidden = true;
    expect(apply()).toBe(false);

    // Document restores first, but host is still hidden: do not restart.
    documentHidden = false;
    expect(apply()).toBe(false);
    hostVisible = true;
    expect(apply()).toBe(true);

    expect(adapter.setVisible.mock.calls.map(([visible]) => visible)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
    expect(renderer3d.setVisible.mock.calls.map(([visible]) => visible)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it('stops music while hidden and restarts it when a running game becomes visible', () => {
    const adapter = { setVisible: vi.fn() };
    const sound = { stopMusic: vi.fn(), startMusic: vi.fn() };

    syncGameVisibility({
      hostVisible: true,
      documentHidden: true,
      pauseWhenHidden: false,
      adapter,
      sound,
      getState: () => 'RUNNING',
    });
    expect(sound.stopMusic).toHaveBeenCalledTimes(1);
    expect(sound.startMusic).not.toHaveBeenCalled();

    syncGameVisibility({
      hostVisible: true,
      documentHidden: false,
      pauseWhenHidden: false,
      adapter,
      sound,
      getState: () => 'RUNNING',
    });
    expect(sound.startMusic).toHaveBeenCalledTimes(1);
  });

  it('simulates three minutes at 60 Hz for all five games and releases each controller', () => {
    const registry = createWebviewGameRegistry();

    for (const gameId of gameIds) {
      const controller = registry.acquireController(gameId, {
        gameId,
        mode: 'ENDLESS',
        difficulty: 'NORMAL',
        contentCategory: 'mixed',
        durationSec: 180,
        targetWave: 8,
        allowBackspace: true,
      });
      controller.start(false);

      for (let frame = 0; frame < 180 * 60; frame++) {
        if (frame % 12 === 0) {
          controller.handleKey('a');
        }
        controller.tick(1 / 60);
        controller.getRenderState();
      }

      expect(controller.getState()).toBeDefined();
      registry.releaseActiveController();
      expect(registry.getActiveController()).toBeNull();
    }
  }, 30_000);
});


describe('Phase 1 visibility resolution', () => {
  it('uses host visibility AND document visibility', () => {
    expect(resolveGameVisibility(true, false)).toBe(true);
    expect(resolveGameVisibility(false, false)).toBe(false);
    expect(resolveGameVisibility(true, true)).toBe(false);
    expect(resolveGameVisibility(false, true)).toBe(false);
  });
});
