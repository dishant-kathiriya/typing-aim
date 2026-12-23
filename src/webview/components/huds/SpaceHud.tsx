import { formatHudTime, type GameHudProps } from './HudTypes';

const WEAPON_UPGRADE_LABELS: Record<string, string> = {
  SINGLE_BLASTER: 'Single Blaster',
  DUAL_BLASTERS: 'Dual Blasters',
  SPREAD_CANNON: 'Spread Cannon',
  AUTO_TURRET_DRONE: 'Auto-Turret Drone',
};

export function SpaceHud({
  hud,
  mode,
  targetWave,
  isPaused,
  onTogglePause,
  onFinishEndless,
  stageContent,
  keyboardContent,
}: GameHudProps) {
  const snap = hud?.snapshot;
  const shieldPct = Math.round(
    snap?.shieldPct ??
      (snap && snap.maxShield > 0 ? (snap.shield / snap.maxShield) * 100 : 100)
  );
  const timeDisplay = snap
    ? snap.timeRemainingSec !== null
      ? formatHudTime(snap.timeRemainingSec)
      : formatHudTime(snap.elapsedSec)
    : '0:00';

  return (
    <div className="arena-root hud-theme-space">
      <header className="arena-hud-top">
        <div className="hud-stat">
          <span className="hud-label">SECTOR WAVE</span>
          <span className="hud-value hud-purple">
            {snap?.wave ?? 1}
            {mode === 'WAVE_CHALLENGE' ? `/${targetWave}` : ''}
          </span>
        </div>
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
          <span className="hud-label">
            {snap?.timeRemainingSec !== null ? 'TIME LEFT' : 'SURVIVAL'}
          </span>
          <span className="hud-value hud-orange">{timeDisplay}</span>
        </div>
      </header>

      <div className="arena-stage">
        <aside className="arena-hud-side">
          <div className="side-card">
            <span className="hud-label">DEFLECTOR SHIELD</span>
            <div className="shield-track">
              <div
                className={`shield-fill ${shieldPct <= 30 ? 'shield-low' : ''}`}
                style={{ width: `${shieldPct}%` }}
              />
            </div>
            <span className="side-sub">{shieldPct}%</span>
          </div>

          <div className="side-card">
            <span className="hud-label">HULL PIPS</span>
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
            <span className="hud-label">WEAPON</span>
            <span className="side-badge">
              {WEAPON_UPGRADE_LABELS[snap?.weaponUpgrade ?? 'SINGLE_BLASTER'] ??
                snap?.weaponUpgrade ??
                'Single Blaster'}
            </span>
          </div>

          {snap?.activePowerUps && snap.activePowerUps.length > 0 && (
            <div className="side-card">
              <span className="hud-label">UPGRADES</span>
              <div className="powerup-list">
                {snap.activePowerUps.map((p) => (
                  <span key={p.id} className="powerup-chip">
                    {p.label} {Math.ceil(p.remainingSec)}s
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>

        {stageContent}
      </div>

      {keyboardContent}

      <footer className="arena-hud-bottom">
        <div className={`target-feedback ${hud?.mistakeFlash ? 'feedback-mistake' : ''}`}>
          <span className="hud-label">TARGET LOCK</span>
          {hud?.lockedWord ? (
            <span className="feedback-word">
              <span className="char-typed">{hud.lockedWord.slice(0, hud.lockedTypedIndex)}</span>
              <span className="char-remaining">{hud.lockedWord.slice(hud.lockedTypedIndex)}</span>
            </span>
          ) : (
            <span className="feedback-idle">Lock onto asteroids or type ability commands...</span>
          )}
          {snap?.abilityPrompt && (() => {
            const typedIdx = Math.max(
              0,
              Math.min(snap.abilityTypedIndex ?? 0, snap.abilityPrompt.length)
            );
            return (
              <span className="ability-pill">
                [{snap.abilityLabel ?? 'ABILITY'}]:{' '}
                <span className="char-typed">{snap.abilityPrompt.slice(0, typedIdx)}</span>
                <span className="char-remaining">{snap.abilityPrompt.slice(typedIdx)}</span>
              </span>
            );
          })()}
        </div>

        <div className="bottom-controls">
          <span className="control-hint">Esc: Pause</span>
          {mode === 'NEVER_STOP' && onFinishEndless && (
            <button type="button" className="btn-primary" onClick={onFinishEndless}>
              Finish &amp; Save
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onTogglePause}>
            {isPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </footer>
    </div>
  );
}
