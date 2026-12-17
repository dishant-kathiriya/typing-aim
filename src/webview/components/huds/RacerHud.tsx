import { formatHudTime, type GameHudProps } from './HudTypes';

export function RacerHud({
  hud,
  mode,
  isPaused,
  onTogglePause,
  onFinishEndless,
  stageContent,
  keyboardContent,
}: GameHudProps) {
  const snap = hud?.snapshot;
  const speedKmh = Math.round(snap?.speedKmh ?? 0);
  const nitroPct = Math.round(snap?.nitroPct ?? 0);
  const hullPct = Math.round(snap?.hullPct ?? 100);
  const progressPct = Math.round(snap?.raceProgressPct ?? 0);
  const rank = snap?.positionRank ?? 1;

  return (
    <div className="arena-root hud-theme-racer">
      <header className="arena-hud-top">
        <div className="hud-stat">
          <span className="hud-label">POSITION</span>
          <span className="hud-value hud-orange">{rank}/6</span>
        </div>
        <div className="hud-stat">
          <span className="hud-label">SPEED</span>
          <span className="hud-value hud-cyan">{speedKmh} km/h</span>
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
            {snap?.timeRemainingSec !== null ? 'TIME LEFT' : 'RACE PROGRESS'}
          </span>
          <span className="hud-value hud-purple">
            {snap?.timeRemainingSec !== null
              ? formatHudTime(snap?.timeRemainingSec ?? 0)
              : `${progressPct}%`}
          </span>
        </div>
      </header>

      <div className="arena-stage">
        <aside className="arena-hud-side">
          <div className="side-card">
            <span className="hud-label">NITRO BOOST</span>
            <div className="shield-track">
              <div className="shield-fill nitro-fill" style={{ width: `${nitroPct}%` }} />
            </div>
            <span className="side-sub">{nitroPct}%</span>
          </div>

          <div className="side-card">
            <span className="hud-label">HULL INTEGRITY</span>
            <div className="shield-track">
              <div
                className={`shield-fill ${hullPct <= 30 ? 'shield-low' : ''}`}
                style={{ width: `${hullPct}%` }}
              />
            </div>
            <span className="side-sub">{hullPct}%</span>
          </div>

          <div className="side-card">
            <span className="hud-label">SCORE</span>
            <span className="hud-value hud-cyan">{snap?.score ?? 0}</span>
          </div>

          {snap?.activePowerUps && snap.activePowerUps.length > 0 && (
            <div className="side-card">
              <span className="hud-label">BOOSTERS</span>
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
          <span className="hud-label">ROAD PROMPT</span>
          {hud?.lockedWord ? (
            <span className="feedback-word">
              <span className="char-typed">{hud.lockedWord.slice(0, hud.lockedTypedIndex)}</span>
              <span className="char-remaining">{hud.lockedWord.slice(hud.lockedTypedIndex)}</span>
            </span>
          ) : (
            <span className="feedback-idle">Type lane prompts or Nitro Gates to surge ahead...</span>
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
