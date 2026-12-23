import { type GameHudProps } from './HudTypes';

export function RunnerHud({
  hud,
  mode,
  isPaused,
  onTogglePause,
  onFinishEndless,
  stageContent,
  keyboardContent,
}: GameHudProps) {
  const snap = hud?.snapshot;
  const distanceMeters = Math.round(snap?.distanceMeters ?? 0);
  const integrity = snap?.integrityPips ?? snap?.lives ?? 3;
  const maxIntegrity = snap?.maxIntegrityPips ?? snap?.maxLives ?? 3;

  return (
    <div className="arena-root hud-theme-runner">
      <header className="arena-hud-top">
        <div className="hud-stat">
          <span className="hud-label">DISTANCE</span>
          <span className="hud-value hud-lime">{distanceMeters}m</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">SPEED</span>
          <span className="hud-value hud-cyan">{Math.round(snap?.speedKmh ?? 0)} km/h</span>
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
          <span className="hud-label">SCORE</span>
          <span className="hud-value hud-orange">{snap?.score ?? 0}</span>
        </div>
      </header>

      <div className="arena-stage">
        <aside className="arena-hud-side">
          <div className="side-card">
            <span className="hud-label">INTEGRITY</span>
            <div className="lives-row">
              {Array.from({ length: maxIntegrity }).map((_, idx) => (
                <span
                  key={idx}
                  className={`life-pip ${idx < integrity ? 'life-active' : ''}`}
                />
              ))}
            </div>
          </div>

          <div className="side-card">
            <span className="hud-label">BIOME</span>
            <span className="side-badge">{snap?.biomeName ?? 'Neon Downtown'}</span>
          </div>

          <div className="side-card">
            <span className="hud-label">COMBO</span>
            <span className="hud-value hud-purple">
              {snap?.combo ?? 0} <small>({snap?.multiplier.toFixed(1) ?? '1.0'}x)</small>
            </span>
          </div>

          {snap?.activePowerUps && snap.activePowerUps.length > 0 && (
            <div className="side-card">
              <span className="hud-label">CYBER MODS</span>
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
          <span className="hud-label">ACTION QUEUE</span>
          {hud?.lockedWord ? (
            <span className="feedback-word">
              <span className="char-typed">{hud.lockedWord.slice(0, hud.lockedTypedIndex)}</span>
              <span className="char-remaining">{hud.lockedWord.slice(hud.lockedTypedIndex)}</span>
            </span>
          ) : (
            <span className="feedback-idle">Type obstacle cues to Jump, Slide, or Dash...</span>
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
