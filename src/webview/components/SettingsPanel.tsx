import { useState } from 'react';
import { GAME_METADATA_CATALOG } from '../../engine/registry/GameRegistry';
import {
  ALL_CONTENT_CATEGORIES,
  ALL_GAME_IDS,
  contentCategoryToWordPack,
  wordPackToContentCategory,
  type ArcadeTheme,
  type ContentCategory,
  type DifficultySetting,
  type GameId,
  type ResetScope,
  type UserSettings,
  type WordPack,
} from '../../shared/types';
import { CONTENT_CATEGORY_META } from '../contentCatalog';

export interface SettingsPanelProps {
  settings: UserSettings;
  lastExportJson: string | null;
  onChange: (next: UserSettings) => void;
  onReset: () => void;
  onExportData: () => void;
  onResetScope: (scope: ResetScope) => void;
}

const DIFFICULTIES: DifficultySetting[] = [
  'BEGINNER',
  'EASY',
  'NORMAL',
  'HARD',
  'EXPERT',
  'ADAPTIVE',
];

const THEMES: { id: ArcadeTheme; label: string }[] = [
  { id: 'neon-arcade', label: 'Neon Arcade' },
  { id: 'cyber-violet', label: 'Cyber Violet' },
  { id: 'solar-flare', label: 'Solar Flare' },
];

const WORD_PACKS: { id: WordPack; label: string }[] = [
  { id: 'mixed', label: 'Mixed (Words + Dev + Sentences)' },
  { id: 'standard', label: 'Standard English' },
  { id: 'developer', label: 'Developer Terms' },
  { id: 'sentences', label: 'Sentences & Phrases' },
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
}: SettingsPanelProps) {
  const [confirmScope, setConfirmScope] = useState<ResetScope | null>(null);

  const update = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    onChange({ ...settings, [key]: value });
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
          <span>Legacy Word Pack</span>
          <select
            value={settings.wordPack}
            onChange={(e) => {
              const pack = e.target.value as WordPack;
              onChange({
                ...settings,
                wordPack: pack,
                defaultContentCategory: wordPackToContentCategory(pack),
              });
            }}
          >
            {WORD_PACKS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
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
        <label className="setting-row">
          <span>Theme</span>
          <select
            value={settings.theme}
            onChange={(e) => update('theme', e.target.value as ArcadeTheme)}
          >
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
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
      </div>

      <div className="settings-group">
        <h3>Data &amp; Progress</h3>
        <div className="data-actions-row">
          <button type="button" className="btn-secondary" onClick={onExportData}>
            Export Progress (JSON)
          </button>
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
