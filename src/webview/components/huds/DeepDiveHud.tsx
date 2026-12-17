import { formatHudTime, type GameHudProps } from './HudTypes';

export function DeepDiveHud({
  hud,
  mode,
  isPaused,
  onTogglePause,
  onFinishEndless,
  stageContent,
  keyboardContent,
}: GameHudProps) {
  const snap = hud?.snapshot;
  const oxygenPct = Math.round(snap?.oxygenPct ?? 100);
  const hullPct = Math.round(snap?.hullPct ?? 100);
  const depthMeters = Math.round(snap?.depthMeters ?? 0);
  const treasures = snap?.treasuresCollected ?? 0;

  return (
    <div className="arena-root hud-theme-deepdive">
      <header className="arena-hud-top">
        <div className="hud-stat">
          <span className="hud-label">DEPTH</span>
          <span className="hud-value hud-cyan">{depthMeters}m</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">SCORE</span>
          <span className="hud-value">{snap?.score ?? 0}</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">WPM</span>
          <span className="hud-value">{snap?.netWpm ?? 0}</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">TREASURE</span>
          <span className="hud-value hud-orange">{treasures}</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">
            {snap?.timeRemainingSec !== null ? 'TIME LEFT' : 'DIVE TIME'}
          </span>
          <span className="hud-value hud-lime">
            {snap?.timeRemainingSec !== null
              ? formatHudTime(snap?.timeRemainingSec ?? 0)
              : formatHudTime(snap?.elapsedSec ?? 0)}
          </span>
        </div>
      </header>

      <div className="arena-stage">
        <aside className="arena-hud-side">
          <div className="side-card">
            <span className="hud-label">OXYGEN (O2)</span>
            <div className="shield-track">
              <div
                className={`shield-fill oxygen-fill ${oxygenPct <= 25 ? 'shield-low' : ''}`}
                style={{ width: `${oxygenPct}%` }}
              />
            </div>
            <span className="side-sub">{oxygenPct}%</span>
          </div>

          <div className="side-card">
            <span className="hud-label">HULL</span>
            <div className="shield-track">
              <div
                className={`shield-fill ${hullPct <= 30 ? 'shield-low' : ''}`}
                style={{ width: `${hullPct}%` }}
              />
            </div>
            <span className="side-sub">{hullPct}%</span>
          </div>

          <div className="side-card">
            <span className="hud-label">COMBO</span>
            <span className="hud-value hud-purple">{snap?.combo ?? 0}x</span>
          </div>

          {snap?.activePowerUps && snap.activePowerUps.length > 0 && (
            <div className="side-card">
              <span className="hud-label">SONAR MODS</span>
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
          <span className="hud-label">SONAR LOCK</span>
          {hud?.lockedWord ? (
            <span className="feedback-word">
              <span className="char-typed">{hud.lockedWord.slice(0, hud.lockedTypedIndex)}</span>
              <span className="char-remaining">{hud.lockedWord.slice(hud.lockedTypedIndex)}</span>
            </span>
          ) : (
            <span className="feedback-idle">Type mine tags or treasure codes to ping sonar...</span>
          )}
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
