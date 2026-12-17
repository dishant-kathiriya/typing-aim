import { useMemo, useState } from 'react';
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
import { CONTENT_CATEGORY_META, CONTENT_GROUPS, MODE_LABELS } from '../contentCatalog';
import type { ArenaRunConfig } from '../stores/appReducer';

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
function getPreviewContentEngine(): ContentEngine {
  if (!sharedPreviewEngine) {
    sharedPreviewEngine = new ContentEngine({ includeLegacyWords: false });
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

  const samplePrompt = useMemo(() => {
    const engine = getPreviewContentEngine();
    const diffForSample: DifficultyLevel = difficulty === 'ADAPTIVE' ? 'NORMAL' : difficulty;
    const item = engine.pickPrompt(
      {
        category: contentCategory,
        preferredKind: 'ANY',
        minLength: 2,
        maxLength: 72,
        allowPunctuation: true,
        difficulty: diffForSample,
      },
      { next: () => 0.25 }
    );
    return item.text;
  }, [contentCategory, difficulty]);

  const handleLaunch = () => {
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
  };

  return (
    <main className="page-container config-page">
      <header className="page-header">
        <div>
          <span className="hud-label">MISSION BRIEFING · {meta.tagline.toUpperCase()}</span>
          <h1>Configure {meta.title}</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={onBackToSelect}>
            Change Game
          </button>
          <button type="button" className="btn-ghost" onClick={onBackHome}>
            Home
          </button>
        </div>
      </header>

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
              <span className="hud-label">{CONTENT_CATEGORY_META[contentCategory].group}</span>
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
                          <span>{cat.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="sample-prompt-box" aria-live="polite">
              <span className="hud-label">LIVE SAMPLE PROMPT</span>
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
