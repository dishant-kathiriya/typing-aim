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
}

export function SettingsPage({
  settings,
  lastExportJson,
  onChange,
  onReset,
  onExportData,
  onResetScope,
  onBack,
}: SettingsPageProps) {
  return (
    <main className="page-container">
      <header className="page-header">
        <div>
          <span className="hud-label">CONFIGURATION</span>
          <h1>Settings</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>
          Back to Home
        </button>
      </header>

      <SettingsPanel
        settings={settings}
        lastExportJson={lastExportJson}
        onChange={onChange}
        onReset={onReset}
        onExportData={onExportData}
        onResetScope={onResetScope}
      />
    </main>
  );
}
