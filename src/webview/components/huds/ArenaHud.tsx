import { formatHudTime, type GameHudProps } from './HudTypes';

const AMMO_TIER_LABELS: Record<number, string> = {
  1: 'Pulse I',
  2: 'Plasma II',
  3: 'Heavy III',
  4: 'EMP IV',
};

export function ArenaHud({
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
  const shieldPct =
    snap && snap.maxShield > 0 ? Math.round((snap.shield / snap.maxShield) * 100) : 100;
  const timeDisplay = snap
    ? snap.timeRemainingSec !== null
      ? formatHudTime(snap.timeRemainingSec)
      : formatHudTime(snap.elapsedSec)
    : '0:00';

  return (
    <div className="arena-root hud-theme-arena">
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

          <div className="side-card">
            <span className="hud-label">CANNON TIER</span>
            <span className="side-badge">
              {AMMO_TIER_LABELS[snap?.ammoTier ?? 1] ?? 'Pulse I'}
            </span>
          </div>

          {snap?.activePowerUps && snap.activePowerUps.length > 0 && (
            <div className="side-card">
              <span className="hud-label">POWER-UPS</span>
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
            <span className="feedback-idle">Type any incoming word to lock on...</span>
          )}
        </div>

        <div className="bottom-controls">
          <span className="control-hint">Esc: Unlock / Pause</span>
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
