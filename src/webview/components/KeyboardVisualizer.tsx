const ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
];

export interface KeyboardVisualizerProps {
  nextExpectedChar: string | null;
}

export function KeyboardVisualizer({ nextExpectedChar }: KeyboardVisualizerProps) {
  const targetUpper = nextExpectedChar ? nextExpectedChar.toUpperCase() : null;

  return (
    <div className="keyboard-viz" aria-label="Keyboard Guide">
      {ROWS.map((row, idx) => (
        <div key={idx} className="kb-row">
          {row.map((keyLabel) => {
            const isNext = targetUpper === keyLabel;
            return (
              <span key={keyLabel} className={`kb-key ${isNext ? 'kb-key-active' : ''}`}>
                {keyLabel}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
