import { useEffect, useRef, useState } from 'react';
import { GameEngine } from '../../engine/core/GameEngine';
import type { DifficultyLevel } from '../../engine/types';
import { ArenaAdapter, type HudUiState } from '../../renderer/ArenaAdapter';
import type { GameMode, SessionResult, WordPack } from '../../shared/types';
import type { SoundManager } from '../audio/SoundManager';
import { KeyboardVisualizer } from './KeyboardVisualizer';

export interface ArenaCanvasProps {
  mode: GameMode;
  durationSec: number;
  targetWave: number;
  difficulty: DifficultyLevel;
  wordPack: WordPack;
  visualEffects: boolean;
  screenShake: boolean;
  reducedMotion: boolean;
  keyboardVisualization: boolean;
  personalBestScore: number;
  hostVisible: boolean;
  soundManager?: SoundManager;
  onExit: () => void;
  onSessionEnd: (result: SessionResult) => void;
}

function formatTime(totalSec: number): string {
  const secs = Math.max(0, Math.ceil(totalSec));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function ArenaCanvas({
  mode,
  durationSec,
  targetWave,
  difficulty,
  wordPack,
  visualEffects,
  screenShake,
  reducedMotion,
  keyboardVisualization,
  personalBestScore,
  hostVisible,
  soundManager,
  onExit,
  onSessionEnd,
}: ArenaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const adapterRef = useRef<ArenaAdapter | null>(null);
  const [hud, setHud] = useState<HudUiState | null>(null);
  const onSessionEndRef = useRef(onSessionEnd);
  onSessionEndRef.current = onSessionEnd;
  const soundRef = useRef(soundManager);
  soundRef.current = soundManager;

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

    const engine = new GameEngine({
      mode,
      difficulty,
      wordPack,
      quickPlayDurationSec: durationSec,
      targetWave,
    });

    const unsubEvents = engine.onEvent((event) => {
      soundRef.current?.handleEngineEvent(event, engine.getSnapshot());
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

    const adapter = new ArenaAdapter(
      engine,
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
      adapter.setVisible(!document.hidden);
    };
    const handleBlur = () => {
      adapter.pause();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const state = engine.getSnapshot().state;
      if (state !== 'RUNNING') {
        return;
      }
      soundRef.current?.unlock();
      if (e.key === 'Escape' && engine.getSnapshot().lockedTargetId === null) {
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
      adapterRef.current = null;
    };
  }, [mode, durationSec, targetWave, difficulty, wordPack, personalBestScore]);

  useEffect(() => {
    adapterRef.current?.updateOptions({
      visualEffects,
      screenShake,
      reducedMotion,
      personalBestScore,
    });
  }, [visualEffects, screenShake, reducedMotion, personalBestScore]);

  useEffect(() => {
    adapterRef.current?.setVisible(hostVisible);
  }, [hostVisible]);

  const snap = hud?.snapshot;
  const shieldPct =
    snap && snap.maxShield > 0 ? Math.round((snap.shield / snap.maxShield) * 100) : 100;
  const timeDisplay = snap
    ? snap.timeRemainingSec !== null
      ? formatTime(snap.timeRemainingSec)
      : formatTime(snap.elapsedSec)
    : '0:00';
  const nextExpectedChar =
    hud?.lockedWord && hud.lockedTypedIndex < hud.lockedWord.length
      ? hud.lockedWord[hud.lockedTypedIndex] ?? null
      : null;

  return (
    <div className="arena-root">
      <header className="arena-hud-top">
        <div className="hud-stat">
          <span className="hud-label">SCORE</span>
          <span className="hud-value hud-cyan">{snap?.score ?? 0}</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">WPM</span>
          <span className="hud-value">{snap?.netWpm ?? 0}</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">ACCURACY</span>
          <span className="hud-value hud-lime">{snap?.accuracy ?? 100}%</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">COMBO</span>
          <span className="hud-value hud-purple">
            {snap?.combo ?? 0} <small>({snap?.multiplier.toFixed(1) ?? '1.0'}x)</small>
          </span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">
            {snap?.timeRemainingSec !== null ? 'TIME LEFT' : 'SURVIVAL'}
          </span>
          <span className="hud-value hud-orange">{timeDisplay}</span>
        </div>
      </header>

      <div className="arena-stage">
        <aside className="arena-hud-side">
          <div className="side-card">
            <span className="hud-label">SHIELD</span>
            <div className="shield-track">
              <div
                className={`shield-fill ${shieldPct <= 30 ? 'shield-low' : ''}`}
                style={{ width: `${shieldPct}%` }}
              />
            </div>
            <span className="side-sub">{shieldPct}%</span>
          </div>

          <div className="side-card">
            <span className="hud-label">LIVES</span>
            <div className="lives-row">
              {Array.from({ length: snap?.maxLives ?? 3 }).map((_, idx) => (
                <span
                  key={idx}
                  className={`life-pip ${idx < (snap?.lives ?? 3) ? 'life-active' : ''}`}
                />
              ))}
            </div>
          </div>

          <div className="side-card">
            <span className="hud-label">WAVE</span>
            <span className="hud-value hud-cyan">
              {snap?.wave ?? 1}
              {mode === 'WAVE_CHALLENGE' ? `/${targetWave}` : ''}
            </span>
          </div>
        </aside>

        <div className="arena-canvas-wrap" ref={containerRef}>
          <canvas ref={canvasRef} className="arena-canvas" />

          {snap?.state === 'PAUSED' && (
            <div className="arena-overlay">
              <div className="overlay-card">
                <h2>PAUSED</h2>
                <p>Resume when you are ready to defend the sector.</p>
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
                      onClick={() => {
                        soundManager?.playButton();
                        adapterRef.current?.finishNow();
                      }}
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
      </div>

      {keyboardVisualization && <KeyboardVisualizer nextExpectedChar={nextExpectedChar} />}

      <footer className="arena-hud-bottom">
        <div className={`target-feedback ${hud?.mistakeFlash ? 'feedback-mistake' : ''}`}>
          <span className="hud-label">TARGET LOCK</span>
          {hud?.lockedWord ? (
            <span className="feedback-word">
              <span className="char-typed">{hud.lockedWord.slice(0, hud.lockedTypedIndex)}</span>
              <span className="char-remaining">{hud.lockedWord.slice(hud.lockedTypedIndex)}</span>
            </span>
          ) : (
            <span className="feedback-idle">Type any incoming word to lock on...</span>
          )}
        </div>

        <div className="bottom-controls">
          <span className="control-hint">Esc: Unlock / Pause</span>
          {mode === 'NEVER_STOP' && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                soundManager?.playButton();
                adapterRef.current?.finishNow();
              }}
            >
              Finish &amp; Save
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              soundManager?.playButton();
              if (snap?.state === 'PAUSED') {
                adapterRef.current?.resume();
              } else {
                adapterRef.current?.pause();
              }
            }}
          >
            {snap?.state === 'PAUSED' ? 'Resume' : 'Pause'}
          </button>
        </div>
      </footer>
    </div>
  );
}
