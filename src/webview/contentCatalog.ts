import {
  ALL_CONTENT_CATEGORIES,
  type ContentCategory,
  type GameMode,
  type SessionOutcome,
} from '../shared/types';

export interface ContentCategoryMeta {
  id: ContentCategory;
  label: string;
  shortLabel: string;
  group: 'English' | 'Workplace' | 'Code' | 'Blend';
  description: string;
}

export const CONTENT_CATEGORY_META: Record<ContentCategory, ContentCategoryMeta> = {
  'general-vocab': {
    id: 'general-vocab',
    label: 'General English Vocabulary',
    shortLabel: 'General Vocab',
    group: 'English',
    description: 'Core everyday English words for warm-up and speed flow.',
  },
  'pro-vocab': {
    id: 'pro-vocab',
    label: 'Professional English Vocabulary',
    shortLabel: 'Pro Vocab',
    group: 'English',
    description: 'Analytical, executive, and technical-adjacent vocabulary.',
  },
  'pro-sentences': {
    id: 'pro-sentences',
    label: 'Professional English Sentences',
    shortLabel: 'Pro Sentences',
    group: 'English',
    description: 'Full crisp sentences for rhythm, punctuation, and pacing.',
  },
  'office-comm': {
    id: 'office-comm',
    label: 'Office Communication',
    shortLabel: 'Office Comm',
    group: 'Workplace',
    description: 'Standup updates, Slack replies, and team coordination.',
  },
  'business-comm': {
    id: 'business-comm',
    label: 'Business Communication',
    shortLabel: 'Business Comm',
    group: 'Workplace',
    description: 'Client proposals, executive summaries, and stakeholder notes.',
  },
  'interview-sentences': {
    id: 'interview-sentences',
    label: 'Interview Sentences',
    shortLabel: 'Interviews',
    group: 'Workplace',
    description: 'Behavioral and technical interview phrasing under pressure.',
  },
  'prog-terminology': {
    id: 'prog-terminology',
    label: 'Programming Terminology',
    shortLabel: 'Dev Terms',
    group: 'Code',
    description: 'Compilers, runtimes, async patterns, and architecture terms.',
  },
  'prog-syntax': {
    id: 'prog-syntax',
    label: 'Programming Syntax',
    shortLabel: 'Code Syntax',
    group: 'Code',
    description: 'Real TypeScript, Python, and shell snippets with symbols.',
  },
  mixed: {
    id: 'mixed',
    label: 'Mixed Practice',
    shortLabel: 'Mixed',
    group: 'Blend',
    description: 'Balanced blend across vocabulary, workplace, and code.',
  },
};

export const CONTENT_GROUPS: readonly {
  group: ContentCategoryMeta['group'];
  categories: readonly ContentCategory[];
}[] = [
  { group: 'English', categories: ['general-vocab', 'pro-vocab', 'pro-sentences'] },
  { group: 'Workplace', categories: ['office-comm', 'business-comm', 'interview-sentences'] },
  { group: 'Code', categories: ['prog-terminology', 'prog-syntax'] },
  { group: 'Blend', categories: ['mixed'] },
];

export const MODE_LABELS: Record<GameMode, { title: string; subtitle: string }> = {
  QUICK_PLAY: { title: 'Quick Play', subtitle: 'Balanced timed arcade sprint' },
  ENDLESS: { title: 'Endless', subtitle: 'Escalate until shields/hull fail' },
  TIME_ATTACK: { title: 'Time Attack', subtitle: 'Short high-intensity WPM blitz' },
  WAVE_CHALLENGE: { title: 'Wave Challenge', subtitle: 'Clear target waves/stages to win' },
  NEVER_STOP: { title: 'Never Stop', subtitle: 'Zero game-over zen endless flow' },
};

export function formatOutcomeLabel(outcome: SessionOutcome): string {
  switch (outcome) {
    case 'COMPLETED':
      return 'MISSION COMPLETE';
    case 'RACE_FINISHED':
      return 'RACE FINISHED';
    case 'OXYGEN_DEPLETED':
      return 'OXYGEN DEPLETED';
    case 'HULL_DESTROYED':
      return 'HULL DESTROYED';
    case 'SHIELD_DEPLETED':
    default:
      return 'SHIELDS DEPLETED';
  }
}

export function getXpProgressInLevel(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelThreshold: number;
  pct: number;
} {
  let remaining = Math.max(0, Math.floor(xp));
  let level = 1;
  let threshold = 100;
  while (remaining >= threshold) {
    remaining -= threshold;
    level++;
    threshold += 50;
  }
  const pct = Math.min(100, Math.round((remaining / threshold) * 100));
  return {
    level,
    currentLevelXp: remaining,
    nextLevelThreshold: threshold,
    pct,
  };
}

export interface SmartMissionPreset {
  id: string;
  label: string;
  description: string;
  mode: GameMode;
  contentCategory: ContentCategory;
  durationSec: number;
  targetWave: number;
  difficulty: 'BEGINNER' | 'EASY' | 'NORMAL' | 'HARD' | 'EXPERT' | 'ADAPTIVE';
}

export const SMART_MISSION_PRESETS: readonly SmartMissionPreset[] = [
  {
    id: 'warm-up',
    label: 'Warm-Up',
    description: '60s · Easy · General Vocab',
    mode: 'QUICK_PLAY',
    contentCategory: 'general-vocab',
    durationSec: 60,
    targetWave: 3,
    difficulty: 'EASY',
  },
  {
    id: 'dev-sprint',
    label: 'Dev Sprint',
    description: '90s · Normal · Code Syntax',
    mode: 'QUICK_PLAY',
    contentCategory: 'prog-syntax',
    durationSec: 90,
    targetWave: 5,
    difficulty: 'NORMAL',
  },
  {
    id: 'blitz-60',
    label: 'Syntax Blitz',
    description: '60s Time Attack · Hard · Dev Terms',
    mode: 'TIME_ATTACK',
    contentCategory: 'prog-terminology',
    durationSec: 60,
    targetWave: 5,
    difficulty: 'HARD',
  },
  {
    id: 'endurance',
    label: 'Endurance',
    description: 'Endless · Adaptive · Mixed',
    mode: 'ENDLESS',
    contentCategory: 'mixed',
    durationSec: 90,
    targetWave: 5,
    difficulty: 'ADAPTIVE',
  },
];

export { ALL_CONTENT_CATEGORIES };
