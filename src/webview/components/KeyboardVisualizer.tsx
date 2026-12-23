interface KeySpec {
  id: string;
  label: string;
  shiftLabel?: string;
  matchChars: readonly string[];
  kind?: 'char' | 'shift' | 'space';
}

const KEY_ROWS: readonly (readonly KeySpec[])[] = [
  [
    { id: '1', label: '1', shiftLabel: '!', matchChars: ['1', '!'] },
    { id: '2', label: '2', shiftLabel: '@', matchChars: ['2', '@'] },
    { id: '3', label: '3', shiftLabel: '#', matchChars: ['3', '#'] },
    { id: '4', label: '4', shiftLabel: '$', matchChars: ['4', '$'] },
    { id: '5', label: '5', shiftLabel: '%', matchChars: ['5', '%'] },
    { id: '6', label: '6', shiftLabel: '^', matchChars: ['6', '^'] },
    { id: '7', label: '7', shiftLabel: '&', matchChars: ['7', '&'] },
    { id: '8', label: '8', shiftLabel: '*', matchChars: ['8', '*'] },
    { id: '9', label: '9', shiftLabel: '(', matchChars: ['9', '('] },
    { id: '0', label: '0', shiftLabel: ')', matchChars: ['0', ')'] },
    { id: '-', label: '-', shiftLabel: '_', matchChars: ['-', '_'] },
    { id: '=', label: '=', shiftLabel: '+', matchChars: ['=', '+'] },
  ],
  [
    { id: 'Q', label: 'Q', matchChars: ['q', 'Q'] },
    { id: 'W', label: 'W', matchChars: ['w', 'W'] },
    { id: 'E', label: 'E', matchChars: ['e', 'E'] },
    { id: 'R', label: 'R', matchChars: ['r', 'R'] },
    { id: 'T', label: 'T', matchChars: ['t', 'T'] },
    { id: 'Y', label: 'Y', matchChars: ['y', 'Y'] },
    { id: 'U', label: 'U', matchChars: ['u', 'U'] },
    { id: 'I', label: 'I', matchChars: ['i', 'I'] },
    { id: 'O', label: 'O', matchChars: ['o', 'O'] },
    { id: 'P', label: 'P', matchChars: ['p', 'P'] },
    { id: '[', label: '[', shiftLabel: '{', matchChars: ['[', '{'] },
    { id: ']', label: ']', shiftLabel: '}', matchChars: [']', '}'] },
  ],
  [
    { id: 'A', label: 'A', matchChars: ['a', 'A'] },
    { id: 'S', label: 'S', matchChars: ['s', 'S'] },
    { id: 'D', label: 'D', matchChars: ['d', 'D'] },
    { id: 'F', label: 'F', matchChars: ['f', 'F'] },
    { id: 'G', label: 'G', matchChars: ['g', 'G'] },
    { id: 'H', label: 'H', matchChars: ['h', 'H'] },
    { id: 'J', label: 'J', matchChars: ['j', 'J'] },
    { id: 'K', label: 'K', matchChars: ['k', 'K'] },
    { id: 'L', label: 'L', matchChars: ['l', 'L'] },
    { id: ';', label: ';', shiftLabel: ':', matchChars: [';', ':'] },
    { id: "'", label: "'", shiftLabel: '"', matchChars: ["'", '"'] },
  ],
  [
    { id: 'SHIFT', label: 'Shift', matchChars: [], kind: 'shift' },
    { id: 'Z', label: 'Z', matchChars: ['z', 'Z'] },
    { id: 'X', label: 'X', matchChars: ['x', 'X'] },
    { id: 'C', label: 'C', matchChars: ['c', 'C'] },
    { id: 'V', label: 'V', matchChars: ['v', 'V'] },
    { id: 'B', label: 'B', matchChars: ['b', 'B'] },
    { id: 'N', label: 'N', matchChars: ['n', 'N'] },
    { id: 'M', label: 'M', matchChars: ['m', 'M'] },
    { id: ',', label: ',', shiftLabel: '<', matchChars: [',', '<'] },
    { id: '.', label: '.', shiftLabel: '>', matchChars: ['.', '>'] },
    { id: '/', label: '/', shiftLabel: '?', matchChars: ['/', '?'] },
  ],
  [{ id: 'SPACE', label: '␣', matchChars: [' '], kind: 'space' }],
];

const SHIFTED_CHARS = new Set([
  '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '_', '+',
  '{', '}', ':', '"', '<', '>', '?', '~', '|',
]);

const ALL_MAPPED_CHARS = new Set(
  KEY_ROWS.flat().flatMap((spec) => spec.matchChars)
);

function isShiftRequired(ch: string | null): boolean {
  if (!ch) return false;
  if (SHIFTED_CHARS.has(ch)) return true;
  return ch >= 'A' && ch <= 'Z';
}

export interface KeyboardVisualizerProps {
  nextExpectedChar: string | null;
}

export function KeyboardVisualizer({ nextExpectedChar }: KeyboardVisualizerProps) {
  const shiftActive = isShiftRequired(nextExpectedChar);
  const isUnmapped =
    nextExpectedChar !== null &&
    nextExpectedChar.length > 0 &&
    !ALL_MAPPED_CHARS.has(nextExpectedChar);

  return (
    <div className="keyboard-viz" aria-label="Keyboard Guide">
      {isUnmapped && (
        <div className="kb-fallback-row">
          <span className="kb-fallback-chip">NEXT: {nextExpectedChar}</span>
        </div>
      )}
      {KEY_ROWS.map((row, idx) => (
        <div key={idx} className="kb-row">
          {row.map((spec) => {
            const isNext =
              spec.kind === 'shift'
                ? shiftActive
                : nextExpectedChar !== null && spec.matchChars.includes(nextExpectedChar);
            const kindClass =
              spec.kind === 'space'
                ? 'kb-key-space'
                : spec.kind === 'shift'
                  ? 'kb-key-shift'
                  : spec.shiftLabel
                    ? 'kb-key-dual'
                    : '';

            return (
              <span
                key={spec.id}
                className={`kb-key ${kindClass} ${isNext ? 'kb-key-active' : ''}`.trim()}
              >
                {spec.shiftLabel ? (
                  <>
                    <span className="kb-shift-sub">{spec.shiftLabel}</span>
                    <span className="kb-primary-sub">{spec.label}</span>
                  </>
                ) : (
                  spec.label
                )}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
