import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContentEngine } from '../../engine/content/ContentEngine';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import type { DifficultyLevel } from '../../engine/types';
import {
  type ContentCategory,
  type DifficultySetting,
  type GameId,
  type GameMode,
  type UserSettings,
} from '../../shared/types';
import { GamePreviewArt } from '../components/GamePreviewArt';
import {
  CONTENT_CATEGORY_META,
  CONTENT_GROUPS,
  MODE_LABELS,
  SMART_MISSION_PRESETS,
  type SmartMissionPreset,
} from '../contentCatalog';
import type { ArenaRunConfig } from '../stores/appReducer';
import { isEditableElement, isInteractiveActivationTarget } from '../utils/keyboardShortcuts';

export interface GameConfigPageProps {
  gameId: GameId;
  initialMode: GameMode;
  initialCategory: ContentCategory;
  initialTrackId: string;
  initialEnvironmentId: string;
  initialConfig: ArenaRunConfig;
  settings: UserSettings;
  onLaunch: (config: ArenaRunConfig) => void;
  onBackToSelect: () => void;
  onBackHome: () => void;
}

const QUICK_PLAY_DURATIONS = [60, 90, 120, 180];
const TIME_ATTACK_DURATIONS = [15, 30, 60, 120];
const WAVE_TARGETS = [3, 5, 8];

let sharedPreviewEngine: ContentEngine | null = null;
export function getPreviewContentEngine(): ContentEngine {
  if (!sharedPreviewEngine) {
    sharedPreviewEngine = new ContentEngine({ includeLegacyWords: true });
  }
  return sharedPreviewEngine;
}

const DIFFICULTIES: DifficultySetting[] = [
  'BEGINNER',
  'EASY',
  'NORMAL',
  'HARD',
  'EXPERT',
  'ADAPTIVE',
];

const RACER_TRACKS = [
  { id: 'neon-city', label: 'Neon City', subtitle: 'Cybernetic metro straights & nitro arches' },
  { id: 'desert-highway', label: 'Desert Highway', subtitle: 'High-speed solar canyon curves' },
  { id: 'alpine-circuit', label: 'Alpine Circuit', subtitle: 'Technical hairpins & chicanes' },
] as const;

const RUNNER_BIOMES = [
  { id: 'NEON_DOWNTOWN', label: 'Neon Downtown', subtitle: 'Rooftop billboards & laser gates' },
  { id: 'ORBITAL_SKYBRIDGE', label: 'Orbital Skybridge', subtitle: 'High-altitude hyper-rails' },
  { id: 'CORE_MAINFRAME', label: 'Core Mainframe', subtitle: 'Firewall mechs & data grids' },
] as const;

export function GameConfigPage({
  gameId,
  initialMode,
  initialCategory,
  initialTrackId,
  initialEnvironmentId,
  initialConfig,
  settings,
  onLaunch,
  onBackToSelect,
  onBackHome,
}: GameConfigPageProps) {
  const meta = GAME_METADATA_CATALOG[gameId];
  const resolvedDefaultMode = meta.supportedModes.includes(initialMode)
    ? initialMode
    : meta.defaultMode;

  const [mode, setMode] = useState<GameMode>(resolvedDefaultMode);
  const [contentCategory, setContentCategory] = useState<ContentCategory>(initialCategory);
  const [quickDuration, setQuickDuration] = useState<number>(
    initialConfig.mode === 'QUICK_PLAY' && QUICK_PLAY_DURATIONS.includes(initialConfig.durationSec)
      ? initialConfig.durationSec
      : 90
  );
  const [timeAttackDuration, setTimeAttackDuration] = useState<number>(
    initialConfig.mode === 'TIME_ATTACK' && TIME_ATTACK_DURATIONS.includes(initialConfig.durationSec)
      ? initialConfig.durationSec
      : 60
  );
  const [targetWave, setTargetWave] = useState<number>(initialConfig.targetWave || 5);
  const [trackId, setTrackId] = useState<string>(initialTrackId || 'neon-city');
  const [environmentId, setEnvironmentId] = useState<string>(
    initialEnvironmentId || 'NEON_DOWNTOWN'
  );
  const [difficulty, setDifficulty] = useState<DifficultySetting>(
    initialConfig.difficulty ?? settings.difficulty
  );
  const [sampleNonce, setSampleNonce] = useState<number>(0);

  const previewEngine = useMemo(() => getPreviewContentEngine(), []);
  const categoryCounts = useMemo(() => previewEngine.getCategoryCounts(), [previewEngine]);
  const activeCategoryCount = categoryCounts[contentCategory] ?? 0;

  const samplePrompt = useMemo(() => {
    const diffForSample: DifficultyLevel = difficulty === 'ADAPTIVE' ? 'NORMAL' : difficulty;
    const seedFraction = ((sampleNonce * 0.37 + 0.25) % 0.99);
    const item = previewEngine.pickPrompt(
      {
        category: contentCategory,
        preferredKind: 'ANY',
        minLength: 2,
        maxLength: 72,
        allowPunctuation: true,
        difficulty: diffForSample,
      },
      { next: () => seedFraction }
    );
    return item.text;
  }, [previewEngine, contentCategory, difficulty, sampleNonce]);

  const handleLaunch = useCallback(() => {
    const durationSec =
      mode === 'TIME_ATTACK'
        ? timeAttackDuration
        : mode === 'QUICK_PLAY'
          ? quickDuration
          : 90;
    onLaunch({
      gameId,
      mode,
      contentCategory,
      durationSec,
      targetWave,
      trackId: gameId === 'typing-racer' ? trackId : undefined,
      environmentId: gameId === 'cyber-runner' ? environmentId : undefined,
      difficulty,
    });
  }, [
    mode,
    timeAttackDuration,
    quickDuration,
    onLaunch,
    gameId,
    contentCategory,
    targetWave,
    trackId,
    environmentId,
    difficulty,
  ]);

  const applyPreset = (preset: SmartMissionPreset) => {
    const resolvedMode = meta.supportedModes.includes(preset.mode)
      ? preset.mode
      : meta.defaultMode;
    setMode(resolvedMode);
    setContentCategory(preset.contentCategory);
    setDifficulty(preset.difficulty);
    if (resolvedMode === 'TIME_ATTACK') {
      setTimeAttackDuration(preset.durationSec);
    } else if (resolvedMode === 'QUICK_PLAY') {
      setQuickDuration(preset.durationSec);
    }
    setTargetWave(preset.targetWave);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditableElement(e.target)) {
        return;
      }
      if (e.key === 'Enter') {
        if (isInteractiveActivationTarget(e.target)) {
          return;
        }
        e.preventDefault();
        handleLaunch();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onBackToSelect();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setSampleNonce((n) => n + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleLaunch, onBackToSelect]);

  const activeTrack = RACER_TRACKS.find((t) => t.id === trackId) ?? RACER_TRACKS[0];
  const activeBiome = RUNNER_BIOMES.find((b) => b.id === environmentId) ?? RUNNER_BIOMES[0];

  return (
    <main className="page-container config-page">
      <header className="page-header">
        <div>
          <span className="hud-label">MISSION BRIEFING · {meta.tagline.toUpperCase()}</span>
          <h1>Configure {meta.title}</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={onBackToSelect}>
            Change Game (Esc)
          </button>
          <button type="button" className="btn-ghost" onClick={onBackHome}>
            Home
          </button>
        </div>
      </header>

      {/* Sticky Mission Launch Bar */}
      <div className="config-sticky-bar">
        <div className="config-sticky-summary">
          <strong>{meta.title}</strong>
          <span className="content-pill">{MODE_LABELS[mode].title}</span>
          <span className="content-pill">{CONTENT_CATEGORY_META[contentCategory].shortLabel}</span>
          <span className="content-pill">{difficulty}</span>
        </div>
        <button type="button" className="btn-primary" onClick={handleLaunch}>
          Launch Mission (Enter)
        </button>
      </div>

      {/* Smart Presets Strip */}
      <section className="smart-presets-strip" aria-label="Smart mission presets">
        <span className="hud-label">SMART PRESETS</span>
        <div className="smart-presets-row">
          {SMART_MISSION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="preset-chip"
              onClick={() => applyPreset(preset)}
            >
              <strong>{preset.label}</strong>
              <span>{preset.description}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="config-layout">
        <aside className="config-preview-col">
          <div className="config-card">
            <GamePreviewArt gameId={gameId} />
            <h2>{meta.title}</h2>
            <p className="config-desc">{meta.description}</p>
            <div className="config-rules-box">
              <span className="hud-label">CONTROLS &amp; MECHANICS</span>
              <p>{meta.controlsSummary}</p>
            </div>
            <div className="config-rules-box">
              <span className="hud-label">RECOMMENDED CONTENT</span>
              <div className="recommended-chips">
                {meta.recommendedContent.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`pill-btn pill-sm ${contentCategory === cat ? 'pill-active' : ''}`}
                    onClick={() => setContentCategory(cat)}
                  >
                    {CONTENT_CATEGORY_META[cat].shortLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>

        <section className="config-controls-col">
          {/* 1. Shared 9-Category Content Selector */}
          <div className="config-section">
            <div className="section-head">
              <h3>1. Content Category (9 Offline Tracks)</h3>
              <span className="hud-label">
                {CONTENT_CATEGORY_META[contentCategory].group} · {activeCategoryCount} items
              </span>
            </div>

            <div className="content-groups-wrap">
              {CONTENT_GROUPS.map((grp) => (
                <div key={grp.group} className="content-group-block">
                  <span className="hud-label">{grp.group.toUpperCase()}</span>
                  <div className="content-tiles-grid">
                    {grp.categories.map((catId) => {
                      const cat = CONTENT_CATEGORY_META[catId];
                      const active = contentCategory === catId;
                      return (
                        <button
                          key={catId}
                          type="button"
                          className={`content-tile ${active ? 'content-tile-active' : ''}`}
                          onClick={() => setContentCategory(catId)}
                        >
                          <strong>{cat.label}</strong>
                          <span className="content-tile-desc">{cat.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="sample-prompt-box" aria-live="polite">
              <div className="sample-prompt-head">
                <span className="hud-label">
                  LIVE SAMPLE PROMPT ({activeCategoryCount} ITEMS)
                </span>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setSampleNonce((n) => n + 1)}
                >
                  Refresh Sample (R)
                </button>
              </div>
              <code className="sample-prompt-text">{samplePrompt}</code>
            </div>
          </div>

          {/* 2. Supported Modes */}
          <div className="config-section">
            <h3>2. Game Mode</h3>
            <div className="mode-selector-grid">
              {meta.supportedModes.map((m) => {
                const info = MODE_LABELS[m];
                return (
                  <button
                    key={m}
                    type="button"
                    className={`mode-option ${mode === m ? 'mode-option-active' : ''}`}
                    onClick={() => setMode(m)}
                  >
                    <strong>{info.title}</strong>
                    <span>{info.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Game & Mode Specific Options */}
          <div className="config-section">
            <h3>3. Mission Parameters</h3>

            {mode === 'QUICK_PLAY' && (
              <div className="pill-group">
                <span className="hud-label">SESSION DURATION</span>
                <div className="pill-row">
                  {QUICK_PLAY_DURATIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className={`pill-btn ${quickDuration === sec ? 'pill-active' : ''}`}
                      onClick={() => setQuickDuration(sec)}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === 'TIME_ATTACK' && (
              <div className="pill-group">
                <span className="hud-label">BLITZ TIMER</span>
                <div className="pill-row">
                  {TIME_ATTACK_DURATIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className={`pill-btn ${timeAttackDuration === sec ? 'pill-active' : ''}`}
                      onClick={() => setTimeAttackDuration(sec)}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === 'WAVE_CHALLENGE' && (
              <div className="pill-group">
                <span className="hud-label">TARGET WAVES / STAGES</span>
                <div className="pill-row">
                  {WAVE_TARGETS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      className={`pill-btn ${targetWave === w ? 'pill-active' : ''}`}
                      onClick={() => setTargetWave(w)}
                    >
                      {w} Waves
                    </button>
                  ))}
                </div>
              </div>
            )}

            {gameId === 'typing-racer' && (
              <div className="pill-group">
                <span className="hud-label">CIRCUIT TRACK</span>
                <div className="pill-row">
                  {RACER_TRACKS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`pill-btn ${trackId === t.id ? 'pill-active' : ''}`}
                      onClick={() => setTrackId(t.id)}
                      title={t.subtitle}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <p className="pill-subtitle">{activeTrack.subtitle}</p>
              </div>
            )}

            {gameId === 'cyber-runner' && (
              <div className="pill-group">
                <span className="hud-label">STARTING BIOME</span>
                <div className="pill-row">
                  {RUNNER_BIOMES.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`pill-btn ${environmentId === b.id ? 'pill-active' : ''}`}
                      onClick={() => setEnvironmentId(b.id)}
                      title={b.subtitle}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                <p className="pill-subtitle">{activeBiome.subtitle}</p>
              </div>
            )}

            {/* 4. Difficulty Override */}
            <div className="pill-group">
              <span className="hud-label">DIFFICULTY</span>
              <div className="pill-row">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`pill-btn ${difficulty === d ? 'pill-active' : ''}`}
                    onClick={() => setDifficulty(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer className="page-footer">
        <button type="button" className="btn-primary btn-hero" onClick={handleLaunch}>
          Launch Mission
        </button>
      </footer>
    </main>
  );
}
