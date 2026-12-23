import { ALL_GAME_IDS, type ContentCategory, type GameId, type GameMode } from '../../shared/types';

export interface GameMetadata {
  readonly id: GameId;
  readonly title: string;
  readonly tagline: string;
  readonly description: string;
  readonly accentColor: string;
  readonly supportedModes: readonly GameMode[];
  readonly defaultMode: GameMode;
  readonly recommendedContent: readonly ContentCategory[];
  readonly controlsSummary: string;
  readonly supportsProjectiles: boolean;
}

export const GAME_METADATA_CATALOG: Record<GameId, GameMetadata> = {
  'typing-arena': {
    id: 'typing-arena',
    title: 'Typing Arena',
    tagline: 'Orbital Laser Defense',
    description:
      'Defend the perimeter from descending targets with precision lock-on, evolving cannon tiers, and tactical power-ups.',
    accentColor: '#22d3ee',
    supportedModes: ['QUICK_PLAY', 'ENDLESS', 'TIME_ATTACK', 'WAVE_CHALLENGE', 'NEVER_STOP'],
    defaultMode: 'QUICK_PLAY',
    recommendedContent: ['general-vocab', 'pro-vocab', 'prog-terminology', 'mixed'],
    controlsSummary: 'Type target letters to lock on and fire. Backspace corrects mistakes. Esc pauses.',
    supportsProjectiles: true,
  },
  'typing-racer': {
    id: 'typing-racer',
    title: 'Typing Racer',
    tagline: 'Neon Street Velocity',
    description:
      'Accelerate down cybernetic highways, overtake rival racers, and clear Nitro Boost Gates with full-sentence bursts.',
    accentColor: '#fb923c',
    supportedModes: ['QUICK_PLAY', 'WAVE_CHALLENGE', 'TIME_ATTACK', 'ENDLESS'],
    defaultMode: 'QUICK_PLAY',
    recommendedContent: ['pro-sentences', 'office-comm', 'business-comm', 'mixed'],
    controlsSummary: 'Type road prompts to accelerate; complete Nitro Gate sentences for surge boosts.',
    supportsProjectiles: false,
  },
  'deep-dive': {
    id: 'deep-dive',
    title: 'Deep Dive',
    tagline: 'Abyssal Sonar Expedition',
    description:
      'Pilot a bathysphere into the abyss, defuse sea mines with sonar pings, and unlock sunken treasure to replenish oxygen.',
    accentColor: '#38bdf8',
    supportedModes: ['ENDLESS', 'QUICK_PLAY', 'WAVE_CHALLENGE', 'NEVER_STOP'],
    defaultMode: 'ENDLESS',
    recommendedContent: ['pro-vocab', 'interview-sentences', 'prog-terminology', 'mixed'],
    controlsSummary: 'Type sonar tags to neutralize mines and crack treasure chests for O2.',
    supportsProjectiles: true,
  },
  'space-survival': {
    id: 'space-survival',
    title: 'Space Survival',
    tagline: 'Deep-Space Interceptor',
    description:
      'Shatter incoming asteroid fields and enemy scouts while charging shield overdrives and EMP pulses.',
    accentColor: '#a855f7',
    supportedModes: ['WAVE_CHALLENGE', 'ENDLESS', 'QUICK_PLAY', 'NEVER_STOP'],
    defaultMode: 'WAVE_CHALLENGE',
    recommendedContent: ['prog-syntax', 'prog-terminology', 'pro-sentences', 'mixed'],
    controlsSummary: 'Type asteroid tags to fire; complete ability prompts to trigger EMP & shields.',
    supportsProjectiles: true,
  },
  'cyber-runner': {
    id: 'cyber-runner',
    title: 'Cyber Runner',
    tagline: 'Synthwave Rooftop Dash',
    description:
      'Sprint across neon skylines, chain jump/slide/dash commands on reaction cues, and ride Hyper-Rail bonus zones.',
    accentColor: '#4ade80',
    supportedModes: ['ENDLESS', 'QUICK_PLAY', 'TIME_ATTACK', 'NEVER_STOP'],
    defaultMode: 'ENDLESS',
    recommendedContent: ['general-vocab', 'office-comm', 'prog-terminology', 'mixed'],
    controlsSummary: 'Type obstacle prompts to jump, slide, or dash before impact.',
    supportsProjectiles: false,
  },
};

export { ALL_GAME_IDS };
