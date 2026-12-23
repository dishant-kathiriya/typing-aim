import { useState } from 'react';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  contentCategoryToWordPack,
  type ArcadeTheme,
  type ContentCategory,
  type DifficultySetting,
  type GameId,
  type HudDensity,
  type KeystrokeSoundProfile,
  type ResetScope,
  type UserSettings,
} from '../../shared/types';
import { CONTENT_CATEGORY_META } from '../contentCatalog';

export interface SettingsPanelProps {
  settings: UserSettings;
  lastExportJson: string | null;
  onChange: (next: UserSettings) => void;
  onReset: () => void;
  onExportData: () => void;
  onResetScope: (scope: ResetScope) => void;
  onTestSound?: () => void;
}

const DIFFICULTIES: DifficultySetting[] = [
  'BEGINNER',
  'EASY',
  'NORMAL',
  'HARD',
  'EXPERT',
  'ADAPTIVE',
];

const THEMES: { id: ArcadeTheme; label: string; subtitle: string; swatch: string }[] = [
  {
    id: 'vscode-adaptive',
    label: 'VS Code Adaptive',
    subtitle: 'Matches active Light / Dark / HC editor theme',
    swatch: 'linear-gradient(135deg, #0ea5e9 0%, #334155 100%)',
  },
  {
    id: 'neon-arcade',
    label: 'Studio Dark',
    subtitle: 'High-contrast cyan & slate cockpit',
    swatch: 'linear-gradient(135deg, #0a0d14 0%, #22d3ee 100%)',
  },
  {
    id: 'cyber-violet',
    label: 'Midnight Slate',
    subtitle: 'Calm indigo & violet studio palette',
    swatch: 'linear-gradient(135deg, #0b0914 0%, #a78bfa 100%)',
  },
  {
    id: 'solar-flare',
    label: 'Warm Amber',
    subtitle: 'Low-glare warm amber on charcoal',
    swatch: 'linear-gradient(135deg, #100d0b 0%, #f59e0b 100%)',
  },
];

const KEYSTROKE_PROFILES: { id: KeystrokeSoundProfile; label: string }[] = [
  { id: 'tactile', label: 'Tactile (Soft Mechanical)' },
  { id: 'arcade', label: 'Arcade (Synth Pulse)' },
  { id: 'off', label: 'Off (Silent Keys)' },
];

const HUD_DENSITIES: { id: HudDensity; label: string }[] = [
  { id: 'compact', label: 'Compact (Max Canvas Stage)' },
  { id: 'standard', label: 'Standard (With Side Rail)' },
];

const RESET_SCOPES: { scope: ResetScope; label: string }[] = [
  { scope: 'RECORDS', label: 'Reset Personal Records' },
  { scope: 'HISTORY', label: 'Clear Session History' },
  { scope: 'PROGRESSION', label: 'Reset XP & Streaks' },
  { scope: 'ALL', label: 'Reset All Data' },
];

export function SettingsPanel({
  settings,
  lastExportJson,
  onChange,
  onReset,
  onExportData,
  onResetScope,
  onTestSound,
}: SettingsPanelProps) {
  const [confirmScope, setConfirmScope] = useState<ResetScope | null>(null);
  const [copied, setCopied] = useState(false);

  const update = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const handleCopyJson = async () => {
    if (!lastExportJson) return;
    try {
      await navigator.clipboard?.writeText(lastExportJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="settings-panel">
      <div className="settings-group">
        <h3>Audio</h3>
        <label className="setting-row">
          <span>Sound Effects</span>
          <input
            type="checkbox"
            checked={settings.soundEnabled}
            onChange={(e) => update('soundEnabled', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Keystroke Audio</span>
          <select
            value={settings.keystrokeSound}
            onChange={(e) => update('keystrokeSound', e.target.value as KeystrokeSoundProfile)}
          >
            {KEYSTROKE_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          <span>Background Music</span>
          <input
            type="checkbox"
            checked={settings.musicEnabled}
            onChange={(e) => update('musicEnabled', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Master Volume ({Math.round(settings.masterVolume * 100)}%)</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.masterVolume * 100)}
            onChange={(e) => update('masterVolume', Number(e.target.value) / 100)}
          />
        </label>
        <div className="setting-row">
          <span>Audio Preview</span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => onTestSound?.()}
          >
            Test Sound
          </button>
        </div>
      </div>

      <div className="settings-group">
        <h3>Gameplay</h3>
        <label className="setting-row">
          <span>Default Game</span>
          <select
            value={settings.lastSelectedGame}
            onChange={(e) => update('lastSelectedGame', e.target.value as GameId)}
          >
            {ALL_GAME_IDS.map((id) => (
              <option key={id} value={id}>
                {GAME_METADATA_CATALOG[id].title}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          <span>Difficulty</span>
          <select
            value={settings.difficulty}
            onChange={(e) => update('difficulty', e.target.value as DifficultySetting)}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          <span>Default Content Category</span>
          <select
            value={settings.defaultContentCategory}
            onChange={(e) => {
              const cat = e.target.value as ContentCategory;
              onChange({
                ...settings,
                defaultContentCategory: cat,
                wordPack: contentCategoryToWordPack(cat),
              });
            }}
          >
            {ALL_CONTENT_CATEGORIES.map((catId) => (
              <option key={catId} value={catId}>
                {CONTENT_CATEGORY_META[catId].label}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          <span>HUD Density</span>
          <select
            value={settings.hudDensity}
            onChange={(e) => update('hudDensity', e.target.value as HudDensity)}
          >
            {HUD_DENSITIES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          <span>Auto-Pause on Blur / Tab Switch</span>
          <input
            type="checkbox"
            checked={settings.autoPauseOnBlur}
            onChange={(e) => update('autoPauseOnBlur', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Show Combo Popups</span>
          <input
            type="checkbox"
            checked={settings.showComboPopups}
            onChange={(e) => update('showComboPopups', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Keyboard Visualization</span>
          <input
            type="checkbox"
            checked={settings.keyboardVisualization}
            onChange={(e) => update('keyboardVisualization', e.target.checked)}
          />
        </label>
      </div>

      <div className="settings-group">
        <h3>Visuals &amp; Accessibility</h3>
        <div className="setting-stack">
          <span className="hud-label">THEME PALETTE</span>
          <div className="theme-swatches-grid" role="radiogroup" aria-label="Theme">
            {THEMES.map((t) => {
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-theme-id={t.id}
                  className={`theme-swatch-card ${active ? 'theme-swatch-active' : ''}`}
                  onClick={() => update('theme', t.id)}
                >
                  <span className="theme-swatch-preview" style={{ background: t.swatch }} />
                  <span className="theme-swatch-meta">
                    <strong>{t.label}</strong>
                    <span>{t.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <label className="setting-row">
          <span>Calm Cockpit Mode (Suppresses Popups &amp; Shake)</span>
          <input
            type="checkbox"
            checked={settings.calmEffectsMode}
            onChange={(e) => update('calmEffectsMode', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Visual Effects (Lasers &amp; Particles)</span>
          <input
            type="checkbox"
            checked={settings.visualEffects}
            onChange={(e) => update('visualEffects', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Screen Shake</span>
          <input
            type="checkbox"
            checked={settings.screenShake}
            onChange={(e) => update('screenShake', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Reduced Motion</span>
          <input
            type="checkbox"
            checked={settings.reducedMotion}
            onChange={(e) => update('reducedMotion', e.target.checked)}
          />
        </label>
        <label className="setting-row">
          <span>Low graphics (Typing Racer 3D)</span>
          <input
            type="checkbox"
            checked={settings.lowGraphics}
            onChange={(e) => update('lowGraphics', e.target.checked)}
          />
        </label>
      </div>

      <div className="settings-group">
        <h3>Data &amp; Progress</h3>
        <div className="data-actions-row">
          <button type="button" className="btn-secondary" onClick={onExportData}>
            Export Progress (JSON)
          </button>
          {lastExportJson && (
            <button type="button" className="btn-secondary" onClick={handleCopyJson}>
              {copied ? 'Copied!' : 'Copy JSON'}
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onReset}>
            Reset Settings
          </button>
        </div>

        {lastExportJson && (
          <textarea
            className="export-preview"
            readOnly
            rows={5}
            value={lastExportJson}
            aria-label="Exported JSON Progress"
          />
        )}

        <div className="reset-scopes-grid">
          {RESET_SCOPES.map((item) =>
            confirmScope === item.scope ? (
              <div key={item.scope} className="confirm-reset-row">
                <span>Confirm {item.label}?</span>
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    onResetScope(item.scope);
                    setConfirmScope(null);
                  }}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setConfirmScope(null)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                key={item.scope}
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmScope(item.scope)}
              >
                {item.label}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
