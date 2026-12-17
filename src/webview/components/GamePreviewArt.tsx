import type { GameId } from '../../shared/types';

export interface GamePreviewArtProps {
  gameId: GameId;
  compact?: boolean;
}

export function GamePreviewArt({ gameId, compact = false }: GamePreviewArtProps) {
  return (
    <div
      className={`game-preview-art preview-${gameId} ${compact ? 'preview-compact' : ''}`}
      aria-hidden="true"
    >
      {gameId === 'typing-arena' && (
        <svg viewBox="0 0 280 140" className="preview-svg">
          <defs>
            <linearGradient id="arenaBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0b101b" />
              <stop offset="100%" stopColor="#060910" />
            </linearGradient>
          </defs>
          <rect width="280" height="140" rx="10" fill="url(#arenaBg)" />
          {/* Defense arc */}
          <path
            d="M 24 126 Q 140 88 256 126"
            fill="none"
            stroke="#22d3ee"
            strokeOpacity="0.38"
            strokeWidth="1.8"
            strokeDasharray="5 4"
          />
          {/* Target word nodes */}
          <g className="anim-float-slow">
            <rect x="44" y="22" width="62" height="20" rx="5" fill="#121a2b" stroke="#22d3ee" strokeWidth="1.2" />
            <text x="75" y="36" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontFamily="monospace">
              async
            </text>
          </g>
          <g className="anim-float-fast">
            <rect x="170" y="34" width="68" height="20" rx="5" fill="#19152b" stroke="#818cf8" strokeWidth="1.2" />
            <text x="204" y="48" textAnchor="middle" fill="#e0e7ff" fontSize="10" fontFamily="monospace">
              buffer
            </text>
          </g>
          {/* Laser beam */}
          <line
            x1="140"
            y1="108"
            x2="82"
            y2="42"
            stroke="#22d3ee"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="anim-pulse-line"
          />
          <circle cx="82" cy="42" r="4.5" fill="#22d3ee" opacity="0.65" className="anim-ping" />
          {/* Turret */}
          <circle cx="140" cy="114" r="13" fill="#111827" stroke="#22d3ee" strokeWidth="1.8" />
          <line x1="140" y1="114" x2="122" y2="96" stroke="#22d3ee" strokeWidth="3.8" strokeLinecap="round" />
          <circle cx="140" cy="114" r="4.5" fill="#818cf8" />
        </svg>
      )}

      {gameId === 'typing-racer' && (
        <svg viewBox="0 0 280 140" className="preview-svg">
          <defs>
            <linearGradient id="racerBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0c0e14" />
              <stop offset="100%" stopColor="#07080d" />
            </linearGradient>
          </defs>
          <rect width="280" height="140" rx="10" fill="url(#racerBg)" />
          {/* Horizon glow */}
          <ellipse cx="140" cy="46" rx="110" ry="20" fill="#f59e0b" opacity="0.11" />
          {/* Perspective highway */}
          <polygon points="108,46 172,46 266,140 14,140" fill="#141824" stroke="#f59e0b" strokeOpacity="0.32" />
          <line x1="140" y1="48" x2="140" y2="140" stroke="#fbbf24" strokeWidth="1.8" strokeDasharray="8 8" className="anim-road-dash" />
          {/* Nitro Gate Arch */}
          <path d="M 78 68 L 94 34 L 186 34 L 202 68" fill="none" stroke="#38bdf8" strokeWidth="2.5" />
          <rect x="104" y="25" width="72" height="15" rx="4" fill="#0d1b2a" stroke="#38bdf8" strokeWidth="1.2" />
          <text x="140" y="36" textAnchor="middle" fill="#bae6fd" fontSize="8.5" fontFamily="monospace" fontWeight="bold">
            NITRO GATE
          </text>
          {/* Rival car */}
          <rect x="164" y="64" width="26" height="14" rx="4" fill="#818cf8" />
          {/* Player car + nitro flame */}
          <polygon points="133,124 147,124 140,137" fill="#38bdf8" className="anim-flicker" />
          <rect x="118" y="96" width="44" height="26" rx="6" fill="#f59e0b" stroke="#fde68a" strokeWidth="1.2" />
          <rect x="125" y="101" width="30" height="10" rx="2" fill="#0f172a" />
        </svg>
      )}

      {gameId === 'deep-dive' && (
        <svg viewBox="0 0 280 140" className="preview-svg">
          <defs>
            <linearGradient id="oceanBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#081926" />
              <stop offset="100%" stopColor="#040a11" />
            </linearGradient>
          </defs>
          <rect width="280" height="140" rx="10" fill="url(#oceanBg)" />
          {/* Sonar rings */}
          <circle cx="88" cy="72" r="28" fill="none" stroke="#38bdf8" strokeOpacity="0.36" strokeWidth="1.5" className="anim-sonar" />
          <circle cx="88" cy="72" r="46" fill="none" stroke="#38bdf8" strokeOpacity="0.16" strokeWidth="1.2" />
          {/* Submarine */}
          <g className="anim-float-slow">
            <ellipse cx="86" cy="72" rx="34" ry="15" fill="#0284c7" stroke="#7dd3fc" strokeWidth="1.4" />
            <rect x="76" y="50" width="16" height="10" rx="3" fill="#0369a1" stroke="#7dd3fc" strokeWidth="1" />
            <circle cx="96" cy="72" r="5.5" fill="#fde047" />
          </g>
          {/* Bubbles */}
          <circle cx="132" cy="48" r="3" fill="#7dd3fc" opacity="0.5" className="anim-float-fast" />
          <circle cx="144" cy="34" r="2" fill="#7dd3fc" opacity="0.4" />
          {/* Sea Mine */}
          <circle cx="206" cy="46" r="11" fill="#161d29" stroke="#fb7185" strokeWidth="1.4" />
          <line x1="206" y1="30" x2="206" y2="62" stroke="#fb7185" strokeWidth="1.4" />
          <line x1="190" y1="46" x2="222" y2="46" stroke="#fb7185" strokeWidth="1.4" />
          {/* Treasure chest */}
          <rect x="192" y="96" width="32" height="20" rx="3" fill="#78350f" stroke="#f59e0b" strokeWidth="1.4" />
          <rect x="192" y="103" width="32" height="4" fill="#f59e0b" />
        </svg>
      )}

      {gameId === 'space-survival' && (
        <svg viewBox="0 0 280 140" className="preview-svg">
          <defs>
            <linearGradient id="spaceBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#090814" />
              <stop offset="100%" stopColor="#05050a" />
            </linearGradient>
          </defs>
          <rect width="280" height="140" rx="10" fill="url(#spaceBg)" />
          {/* Warp stars */}
          <circle cx="32" cy="24" r="1.4" fill="#cbd5e1" opacity="0.8" />
          <circle cx="242" cy="22" r="1.4" fill="#a78bfa" opacity="0.85" />
          <circle cx="62" cy="112" r="1.4" fill="#38bdf8" opacity="0.8" />
          <circle cx="220" cy="118" r="1.4" fill="#cbd5e1" opacity="0.75" />
          {/* Orbital shield ring */}
          <circle cx="140" cy="72" r="32" fill="none" stroke="#818cf8" strokeOpacity="0.48" strokeWidth="1.8" strokeDasharray="6 4" className="anim-spin-slow" />
          {/* Starfighter */}
          <polygon points="140,54 154,84 140,78 126,84" fill="#a78bfa" stroke="#ede9fe" strokeWidth="1.3" />
          {/* Faceted Asteroids */}
          <polygon points="48,44 66,34 78,48 70,66 50,62" fill="#161b26" stroke="#64748b" strokeWidth="1.4" className="anim-float-slow" />
          <polygon points="204,42 224,36 234,54 218,68 200,58" fill="#161b26" stroke="#fb7185" strokeWidth="1.4" className="anim-float-fast" />
          {/* Enemy scout */}
          <polygon points="216,102 234,94 228,112" fill="#fb7185" />
          <line x1="154" y1="68" x2="200" y2="54" stroke="#a78bfa" strokeWidth="1.8" className="anim-pulse-line" />
        </svg>
      )}

      {gameId === 'cyber-runner' && (
        <svg viewBox="0 0 280 140" className="preview-svg">
          <defs>
            <linearGradient id="runnerBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#081014" />
              <stop offset="100%" stopColor="#05090c" />
            </linearGradient>
          </defs>
          <rect width="280" height="140" rx="10" fill="url(#runnerBg)" />
          {/* Neon skyline */}
          <rect x="16" y="34" width="26" height="72" fill="#0f1b24" />
          <rect x="50" y="20" width="32" height="86" fill="#13222d" />
          <rect x="196" y="28" width="30" height="78" fill="#0f1b24" />
          <rect x="234" y="42" width="28" height="64" fill="#13222d" />
          {/* Rooftop track */}
          <line x1="12" y1="106" x2="268" y2="106" stroke="#34d399" strokeWidth="2.2" />
          {/* Laser gate */}
          <rect x="206" y="48" width="8" height="58" fill="#38bdf8" opacity="0.7" />
          <rect x="198" y="44" width="24" height="6" rx="2" fill="#7dd3fc" />
          {/* Amber barrier */}
          <rect x="142" y="84" width="16" height="22" rx="2" fill="#f59e0b" stroke="#fde68a" strokeWidth="1" />
          {/* Cyber runner mid-jump */}
          <g className="anim-float-fast">
            <circle cx="96" cy="58" r="7" fill="#34d399" />
            <path d="M 96 65 L 90 82 L 106 86 M 92 72 L 108 68" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          </g>
        </svg>
      )}
    </div>
  );
}
