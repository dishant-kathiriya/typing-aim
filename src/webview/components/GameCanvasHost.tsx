import { useEffect, useRef, useState } from 'react';
import type { DifficultyLevel } from '../../engine/types';
import { GameSessionAdapter, type GameHudUiState } from '../../renderer/GameSessionAdapter';
import {
  wordPackToContentCategory,
  type ContentCategory,
  type GameId,
  type GameMode,
  type SessionResult,
  type WordPack,
} from '../../shared/types';
import type { SoundManager } from '../audio/SoundManager';
import { createWebviewGameRegistry } from '../gameRegistry';
import { KeyboardVisualizer } from './KeyboardVisualizer';
import { ArenaHud } from './huds/ArenaHud';
import { DeepDiveHud } from './huds/DeepDiveHud';
import { RacerHud } from './huds/RacerHud';
import { RunnerHud } from './huds/RunnerHud';
import { SpaceHud } from './huds/SpaceHud';

export interface GameCanvasHostProps {
  gameId: GameId;
  mode: GameMode;
  contentCategory?: ContentCategory;
  durationSec: number;
  targetWave: number;
  trackId?: string;
  environmentId?: string;
  difficulty: DifficultyLevel;
  wordPack?: WordPack;
  visualEffects: boolean;
  screenShake: boolean;
  reducedMotion: boolean;
  keyboardVisualization: boolean;
  autoPauseOnBlur?: boolean;
  personalBestScore: number;
  hostVisible: boolean;
  soundManager?: SoundManager;
  onExit: () => void;
  onSessionEnd: (result: SessionResult) => void;
}

export function GameCanvasHost({
  gameId,
  mode,
  contentCategory,
  durationSec,
  targetWave,
  trackId,
  environmentId,
  difficulty,
  wordPack = 'mixed',
  visualEffects,
  screenShake,
  reducedMotion,
  keyboardVisualization,
  autoPauseOnBlur = true,
  personalBestScore,
  hostVisible,
  soundManager,
  onExit,
  onSessionEnd,
}: GameCanvasHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const adapterRef = useRef<GameSessionAdapter | null>(null);
  const [hud, setHud] = useState<GameHudUiState | null>(null);
  const onSessionEndRef = useRef(onSessionEnd);
  onSessionEndRef.current = onSessionEnd;
  const soundRef = useRef(soundManager);
  soundRef.current = soundManager;
  const autoPauseRef = useRef(autoPauseOnBlur);
  autoPauseRef.current = autoPauseOnBlur;

  const resolvedCategory = contentCategory ?? wordPackToContentCategory(wordPack);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      return;
    }

    const osReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const effectiveReducedMotion = reducedMotion || osReducedMotion;

    const registry = createWebviewGameRegistry();
    const controller = registry.acquireController(gameId, {
      gameId,
      mode,
      difficulty,
      contentCategory: resolvedCategory,
      durationSec,
      targetWave,
      trackId,
      environmentId,
    });
    const renderer = registry.createRenderer(gameId);

    const unsubEvents = controller.onEvent((event) => {
      soundRef.current?.handleControllerEvent(event, controller.getSnapshot());
      if (event.type === 'SESSION_ENDED') {
        onSessionEndRef.current(event.result);
      }
    });

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
    };

    syncCanvasSize();

    const adapter = new GameSessionAdapter(
      controller,
      renderer,
      {
        getContext: () => canvas.getContext('2d'),
        getPixelSize: () => ({ width: canvas.width, height: canvas.height }),
      },
      (nextHud) => setHud(nextHud),
      {
        visualEffects,
        screenShake,
        reducedMotion: effectiveReducedMotion,
        personalBestScore,
      }
    );
    adapterRef.current = adapter;

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
      adapter.renderSingleFrame();
    });
    resizeObserver.observe(container);

    const handleVisibility = () => {
      if (document.hidden && !autoPauseRef.current) {
        return;
      }
      adapter.setVisible(!document.hidden);
    };
    const handleBlur = () => {
      if (autoPauseRef.current) {
        adapter.pause();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const state = controller.getState();
      if (state !== 'RUNNING') {
        return;
      }
      soundRef.current?.unlock();
      if (e.key === 'Escape' && controller.getSnapshot().lockedTargetId === null) {
        e.preventDefault();
        adapter.pause();
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Escape' || e.key.length === 1) {
        e.preventDefault();
        adapter.handleKey(e.key);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('keydown', handleKeyDown);

    soundRef.current?.unlock();
    adapter.start();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('keydown', handleKeyDown);
      resizeObserver.disconnect();
      unsubEvents();
      soundRef.current?.stopMusic();
      adapter.destroy();
      registry.releaseActiveController();
      adapterRef.current = null;
    };
  }, [gameId, mode, resolvedCategory, durationSec, targetWave, trackId, environmentId, difficulty, personalBestScore]);

  useEffect(() => {
    adapterRef.current?.updateOptions({
      visualEffects,
      screenShake,
      reducedMotion,
      personalBestScore,
    });
  }, [visualEffects, screenShake, reducedMotion, personalBestScore]);

  useEffect(() => {
    if (!hostVisible && !autoPauseOnBlur) {
      return;
    }
    adapterRef.current?.setVisible(hostVisible);
  }, [hostVisible, autoPauseOnBlur]);

  const snap = hud?.snapshot;
  const isPaused = snap?.state === 'PAUSED';
  const nextExpectedChar =
    hud?.lockedWord && hud.lockedTypedIndex < hud.lockedWord.length
      ? hud.lockedWord[hud.lockedTypedIndex] ?? null
      : null;

  const handleTogglePause = () => {
    soundManager?.playButton();
    if (isPaused) {
      adapterRef.current?.resume();
    } else {
      adapterRef.current?.pause();
    }
  };

  const handleFinishEndless = () => {
    soundManager?.playButton();
    adapterRef.current?.finish();
  };

  const stageContent = (
    <div className="arena-canvas-wrap" ref={containerRef}>
      <canvas ref={canvasRef} className="arena-canvas" />

      {isPaused && (
        <div className="arena-overlay">
          <div className="overlay-card">
            <h2>PAUSED</h2>
            <p>Resume when you are ready to continue the mission.</p>
            <div className="overlay-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  soundManager?.playButton();
                  adapterRef.current?.resume();
                }}
              >
                Resume
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  soundManager?.playButton();
                  adapterRef.current?.start();
                }}
              >
                Restart
              </button>
              {mode === 'NEVER_STOP' && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleFinishEndless}
                >
                  Finish &amp; Save
                </button>
              )}
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  soundManager?.playButton();
                  onExit();
                }}
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const keyboardContent = keyboardVisualization ? (
    <KeyboardVisualizer nextExpectedChar={nextExpectedChar} />
  ) : null;

  const commonHudProps = {
    hud,
    mode,
    targetWave,
    isPaused,
    onTogglePause: handleTogglePause,
    onFinishEndless: handleFinishEndless,
    stageContent,
    keyboardContent,
  };

  switch (gameId) {
    case 'typing-racer':
      return <RacerHud {...commonHudProps} />;
    case 'deep-dive':
      return <DeepDiveHud {...commonHudProps} />;
    case 'space-survival':
      return <SpaceHud {...commonHudProps} />;
    case 'cyber-runner':
      return <RunnerHud {...commonHudProps} />;
    case 'typing-arena':
    default:
      return <ArenaHud {...commonHudProps} />;
  }
}
