import { useEffect, useRef, useState } from 'react';
import type { DifficultyLevel } from '../../engine/types';
import { GameSessionAdapter, type GameHudUiState } from '../../renderer/GameSessionAdapter';
import type { IGameRenderer } from '../../renderer/IGameRenderer';
import { TypingRacerOverlayRenderer } from '../../renderer/TypingRacerOverlayRenderer';
import { TypingRacerRenderer } from '../../renderer/TypingRacerRenderer';
import { TypingRacer3DRenderer } from '../../renderer/racer3d/TypingRacer3DRenderer';
import { clampDpr } from '../../renderer/ViewportMath';
import {
  wordPackToContentCategory,
  type ContentCategory,
  type GameId,
  type GameMode,
  type HudDensity,
  type KeystrokeSoundProfile,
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
import { syncGameVisibility } from '../utils/gameVisibility';

const DEV_FPS_OVERLAY_KEY = 'typingAim.devFpsOverlay';

interface DevFpsStats {
  averageMs: number;
  worstMs: number;
  fps: number;
  samples: number;
}

function readDevFpsOverlayPreference(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.sessionStorage.getItem(DEV_FPS_OVERLAY_KEY) === '1';
  } catch {
    return false;
  }
}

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
  lowGraphics?: boolean;
  showComboPopups?: boolean;
  calmEffectsMode?: boolean;
  keystrokeSound?: KeystrokeSoundProfile;
  keyboardVisualization: boolean;
  autoPauseOnBlur?: boolean;
  hudDensity?: HudDensity;
  soundEnabled?: boolean;
  onToggleMute?: () => void;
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
  lowGraphics = false,
  showComboPopups = true,
  calmEffectsMode = false,
  keystrokeSound = 'tactile',
  keyboardVisualization,
  autoPauseOnBlur = true,
  hudDensity = 'compact',
  soundEnabled = true,
  onToggleMute,
  personalBestScore,
  hostVisible,
  soundManager,
  onExit,
  onSessionEnd,
}: GameCanvasHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const racer3dCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const racer3dRef = useRef<TypingRacer3DRenderer | null>(null);
  const adapterRef = useRef<GameSessionAdapter | null>(null);
  const [hud, setHud] = useState<GameHudUiState | null>(null);
  const [stageFocused, setStageFocused] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [devFpsOverlay, setDevFpsOverlay] = useState(readDevFpsOverlayPreference);
  const [devFpsStats, setDevFpsStats] = useState<DevFpsStats>({
    averageMs: 0,
    worstMs: 0,
    fps: 0,
    samples: 0,
  });
  const onSessionEndRef = useRef(onSessionEnd);
  onSessionEndRef.current = onSessionEnd;
  const onToggleMuteRef = useRef(onToggleMute);
  onToggleMuteRef.current = onToggleMute;
  const soundRef = useRef(soundManager);
  soundRef.current = soundManager;
  const autoPauseRef = useRef(autoPauseOnBlur);
  autoPauseRef.current = autoPauseOnBlur;
  const hostVisibleRef = useRef(hostVisible);
  hostVisibleRef.current = hostVisible;
  const documentHiddenRef = useRef(false);
  const personalBestScoreRef = useRef(personalBestScore);
  personalBestScoreRef.current = personalBestScore;
  const visualEffectsRef = useRef(visualEffects);
  visualEffectsRef.current = visualEffects;
  const screenShakeRef = useRef(screenShake);
  screenShakeRef.current = screenShake;
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const lowGraphicsRef = useRef(lowGraphics);
  lowGraphicsRef.current = lowGraphics;
  const showComboPopupsRef = useRef(showComboPopups);
  showComboPopupsRef.current = showComboPopups;
  const calmEffectsModeRef = useRef(calmEffectsMode);
  calmEffectsModeRef.current = calmEffectsMode;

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
    const effectiveReducedMotion = reducedMotionRef.current || osReducedMotion;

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

    let racer3d: TypingRacer3DRenderer | null = null;
    let renderer: IGameRenderer;

    if (gameId === 'typing-racer' && racer3dCanvasRef.current && !webglFailed) {
      const assetsBaseUri =
        document.getElementById('root')?.getAttribute('data-racer-assets-uri') ?? '';
      const overlayRenderer = new TypingRacerOverlayRenderer();
      const fallback2dRenderer = new TypingRacerRenderer();
      let pendingDt = 0.016;

      racer3d = new TypingRacer3DRenderer(racer3dCanvasRef.current, {
        assetsBaseUri,
        lowGraphics: lowGraphicsRef.current,
        reducedMotion: effectiveReducedMotion,
        onWebGLFailed: () => {
          setWebglFailed(true);
        },
      });
      racer3dRef.current = racer3d;

      renderer = {
        updateBackground(dt, isReducedMotion) {
          pendingDt = dt;
          if (racer3d && !racer3d.isWebGLFailed()) {
            overlayRenderer.updateBackground(dt, isReducedMotion);
          } else {
            fallback2dRenderer.updateBackground(dt, isReducedMotion);
          }
        },
        render(ctx, w, h, renderState, effects, isReducedMotion) {
          if (racer3d && !racer3d.isWebGLFailed()) {
            overlayRenderer.setLowGraphics(lowGraphicsRef.current);
            racer3d.renderFrame(renderState, pendingDt);
            pendingDt = 0;
            overlayRenderer.render(ctx, w, h, renderState, effects, isReducedMotion);
          } else {
            fallback2dRenderer.render(ctx, w, h, renderState, effects, isReducedMotion);
          }
        },
      };
    } else {
      renderer = registry.createRenderer(gameId);
    }

    const unsubEvents = controller.onEvent((event) => {
      soundRef.current?.handleControllerEvent(event, controller.getSnapshot());
      if (event.type === 'SESSION_ENDED') {
        onSessionEndRef.current(event.result);
      }
    });

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = clampDpr(window.devicePixelRatio);
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      racer3d?.resize(rect.width, rect.height);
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
        visualEffects: visualEffectsRef.current,
        screenShake: screenShakeRef.current,
        reducedMotion: effectiveReducedMotion,
        personalBestScore: personalBestScoreRef.current,
        showComboPopups: showComboPopupsRef.current,
        calmEffectsMode: calmEffectsModeRef.current,
      }
    );
    adapterRef.current = adapter;

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
      adapter.renderSingleFrame();
    });
    resizeObserver.observe(container);

    const handleVisibility = () => {
      documentHiddenRef.current = document.hidden;
      syncGameVisibility({
        hostVisible: hostVisibleRef.current,
        documentHidden: documentHiddenRef.current,
        pauseWhenHidden: autoPauseRef.current,
        adapter,
        renderer3d: racer3d,
        sound: soundRef.current,
        getState: () => controller.getState(),
      });
    };
    const handleBlur = () => {
      setStageFocused(false);
      if (autoPauseRef.current) {
        adapter.pause();
      }
    };
    const handleFocus = () => {
      setStageFocused(true);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const state = controller.getState();
      if (state === 'PAUSED') {
        if (e.key === 'Escape') {
          e.preventDefault();
          soundRef.current?.playButton();
          adapter.resume();
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          soundRef.current?.playButton();
          adapter.start();
        } else if (e.key === 'm' || e.key === 'M') {
          e.preventDefault();
          onToggleMuteRef.current?.();
        }
        return;
      }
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
    window.addEventListener('focus', handleFocus);
    window.addEventListener('keydown', handleKeyDown);

    soundRef.current?.unlock();
    adapter.start();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('keydown', handleKeyDown);
      resizeObserver.disconnect();
      unsubEvents();
      soundRef.current?.stopMusic();
      racer3d?.dispose();
      racer3dRef.current = null;
      adapter.destroy();
      registry.releaseActiveController();
      adapterRef.current = null;
    };
  }, [gameId, mode, resolvedCategory, durationSec, targetWave, trackId, environmentId, difficulty]);

  useEffect(() => {
    const osReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    adapterRef.current?.updateOptions({
      visualEffects,
      screenShake,
      reducedMotion: reducedMotion || osReducedMotion,
      personalBestScore,
      showComboPopups,
      calmEffectsMode,
    });
  }, [visualEffects, screenShake, reducedMotion, personalBestScore, showComboPopups, calmEffectsMode]);

  useEffect(() => {
    racer3dRef.current?.setLowGraphics(lowGraphics);
  }, [lowGraphics]);

  useEffect(() => {
    soundManager?.setKeystrokeSound(keystrokeSound);
  }, [soundManager, keystrokeSound]);

  useEffect(() => {
    const handleDevOverlayShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey && event.altKey && event.shiftKey) || event.key.toLowerCase() !== 'f') {
        return;
      }
      event.preventDefault();
      setDevFpsOverlay((enabled) => {
        const next = !enabled;
        try {
          window.sessionStorage.setItem(DEV_FPS_OVERLAY_KEY, next ? '1' : '0');
        } catch {
          // The overlay can still be toggled for this session if storage is unavailable.
        }
        return next;
      });
    };

    window.addEventListener('keydown', handleDevOverlayShortcut);
    return () => window.removeEventListener('keydown', handleDevOverlayShortcut);
  }, []);

  useEffect(() => {
    if (!devFpsOverlay) {
      return;
    }

    let rafHandle = 0;
    let lastFrameMs = performance.now();
    let lastReportMs = lastFrameMs;
    let frameTimes: number[] = [];

    const measureFrame = (nowMs: number) => {
      if (document.hidden) {
        lastFrameMs = nowMs;
        lastReportMs = nowMs;
        frameTimes = [];
      } else {
        const frameTimeMs = Math.max(0, nowMs - lastFrameMs);
        frameTimes.push(frameTimeMs);
        if (frameTimes.length > 120) {
          frameTimes = frameTimes.slice(-120);
        }
        if (frameTimeMs > 100) {
          console.warn(
            `[Typing Aim][FPS] ${gameId} freeze: ${frameTimeMs.toFixed(1)} ms frame`
          );
        }
        if (nowMs - lastReportMs >= 500 && frameTimes.length > 0) {
          const totalMs = frameTimes.reduce((sum, value) => sum + value, 0);
          const averageMs = totalMs / frameTimes.length;
          const worstMs = Math.max(...frameTimes);
          setDevFpsStats({
            averageMs,
            worstMs,
            fps: averageMs > 0 ? 1000 / averageMs : 0,
            samples: frameTimes.length,
          });
          lastReportMs = nowMs;
        }
        lastFrameMs = nowMs;
      }
      rafHandle = requestAnimationFrame(measureFrame);
    };

    rafHandle = requestAnimationFrame(measureFrame);
    return () => cancelAnimationFrame(rafHandle);
  }, [devFpsOverlay, gameId]);

  useEffect(() => {
    const adapter = adapterRef.current;
    if (!adapter) {
      return;
    }
    syncGameVisibility({
      hostVisible,
      documentHidden: documentHiddenRef.current || document.hidden,
      pauseWhenHidden: autoPauseOnBlur,
      adapter,
      renderer3d: racer3dRef.current,
      sound: soundRef.current,
      getState: () => adapter.getController().getState(),
    });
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
    <div
      className="arena-canvas-wrap"
      ref={containerRef}
      tabIndex={-1}
      onClick={() => {
        setStageFocused(true);
        containerRef.current?.focus();
      }}
    >
      {gameId === 'typing-racer' && !webglFailed && (
        <canvas ref={racer3dCanvasRef} className="racer-3d-canvas" />
      )}
      <canvas ref={canvasRef} className="arena-canvas" />

      {!autoPauseOnBlur && !stageFocused && !isPaused && (
        <div className="focus-lost-banner" role="status">
          Focus Lost — Click stage to type
        </div>
      )}

      {devFpsOverlay && (
        <div className="dev-fps-overlay" role="status" aria-label="Developer frame timing">
          <strong>DEV FPS · {gameId}</strong>
          <span>AVG {devFpsStats.averageMs.toFixed(1)} ms</span>
          <span>WORST {devFpsStats.worstMs.toFixed(1)} ms</span>
          <span>FPS {devFpsStats.fps.toFixed(1)}</span>
          <span>N {devFpsStats.samples}</span>
        </div>
      )}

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
                Resume (Esc)
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  soundManager?.playButton();
                  adapterRef.current?.start();
                }}
              >
                Restart (R)
              </button>
              {onToggleMute && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onToggleMute()}
                >
                  {soundEnabled ? 'Mute SFX (M)' : 'Unmute SFX (M)'}
                </button>
              )}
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

  const renderedHud = (() => {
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
  })();

  return <div className={`cockpit-host hud-${hudDensity}`}>{renderedHud}</div>;
}
