import { useEffect } from 'react';
import type { ResetScope, UserSettings } from '../../shared/types';
import { SettingsPanel } from '../components/SettingsPanel';

export interface SettingsPageProps {
  settings: UserSettings;
  lastExportJson: string | null;
  onChange: (next: UserSettings) => void;
  onReset: () => void;
  onExportData: () => void;
  onResetScope: (scope: ResetScope) => void;
  onBack: () => void;
  onTestSound?: () => void;
}

export function SettingsPage({
  settings,
  lastExportJson,
  onChange,
  onReset,
  onExportData,
  onResetScope,
  onBack,
  onTestSound,
}: SettingsPageProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack]);

  return (
    <main className="page-container">
      <header className="page-header">
        <div>
          <span className="hud-label">CONFIGURATION</span>
          <h1>Settings</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home (Esc)
        </button>
      </header>

      <SettingsPanel
        settings={settings}
        lastExportJson={lastExportJson}
        onChange={onChange}
        onReset={onReset}
        onExportData={onExportData}
        onResetScope={onResetScope}
        onTestSound={onTestSound}
      />
    </main>
  );
}
