import type {
  PersonalRecords,
  PlayerProfile,
  SessionSummary,
  UserSettings,
} from '../../shared/types';
import { GameCard } from '../components/GameCard';
import { PlayerStats } from '../components/PlayerStats';
import type { ArenaRunConfig } from '../stores/appReducer';

export interface HomePageProps {
  connected: boolean;
  profile: PlayerProfile;
  settings: UserSettings;
  records: PersonalRecords;
  recentSessions: readonly SessionSummary[];
  onPlayNow: () => void;
  onStartMode: (config: ArenaRunConfig) => void;
  onOpenSelect: () => void;
  onOpenSettings: () => void;
}

export function HomePage({
  connected,
  profile,
  settings,
  records,
  recentSessions,
  onPlayNow,
  onStartMode,
  onOpenSelect,
  onOpenSettings,
}: HomePageProps) {
  return (
    <main className="dashboard-root">
      <header className="dashboard-header">
        <div className="brand-block">
          <span className="shell-badge">
            {connected ? 'VS Code Arcade Ready' : 'Offline Arcade Mode'}
          </span>
          <h1 className="brand-title">TYPING AIM</h1>
          <p className="brand-sub">
            Futuristic Typing Defense · Difficulty: <strong>{settings.difficulty}</strong>
          </p>
        </div>

        <div className="header-actions">
          <button type="button" className="btn-primary btn-hero" onClick={onPlayNow}>
            Play Now
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenSelect}>
            All Modes
          </button>
          <button type="button" className="btn-ghost" onClick={onOpenSettings}>
            Settings
          </button>
        </div>
      </header>

      <div className="dashboard-grid">
        <section className="modes-column">
          <div className="section-head">
            <h2>SELECT MISSION</h2>
            <span className="hud-label">TYPING ARENA</span>
          </div>
          <div className="mode-cards-grid">
            <GameCard
              badge="POPULAR"
              title="Quick Play"
              description="Fast-paced 90-second defense sprint. Build combos and beat your high score."
              meta="90s Sprint"
              featured
              onSelect={() =>
                onStartMode({ mode: 'QUICK_PLAY', durationSec: 90, targetWave: 5 })
              }
            />
            <GameCard
              badge="SURVIVAL"
              title="Endless Survival"
              description="Progressive waves until shields reach zero. Test your endurance."
              meta="Endless"
              onSelect={() =>
                onStartMode({ mode: 'ENDLESS', durationSec: 90, targetWave: 5 })
              }
            />
            <GameCard
              badge="BLITZ"
              title="Time Attack"
              description="High-intensity 60-second burst challenge for maximum WPM."
              meta="60s Blitz"
              onSelect={() =>
                onStartMode({ mode: 'TIME_ATTACK', durationSec: 60, targetWave: 5 })
              }
            />
            <GameCard
              badge="CHALLENGE"
              title="Wave Challenge"
              description="Survive 5 escalating waves of incoming targets to clear the sector."
              meta="5 Waves"
              onSelect={() =>
                onStartMode({ mode: 'WAVE_CHALLENGE', durationSec: 90, targetWave: 5 })
              }
            />
            <GameCard
              badge="NON-STOP"
              title="Never Stop"
              description="Continuous typing flow with zero game-over interruptions. End and save anytime."
              meta="Zen Endless"
              onSelect={() =>
                onStartMode({ mode: 'NEVER_STOP', durationSec: 90, targetWave: 5 })
              }
            />
          </div>
        </section>

        <aside className="profile-column">
          <PlayerStats profile={profile} records={records} recentSessions={recentSessions} />
        </aside>
      </div>
    </main>
  );
}
