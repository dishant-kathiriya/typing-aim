export const STORAGE_KEYS = {
  ROOT_V3: 'typingAim.storage.v3',
  ROOT_V2: 'typingAim.storage.v2',
  LEGACY_V1: 'typingAim.storage.v1',
} as const;

export const STORAGE_SCHEMA_VERSION = 3;

export const STORAGE_LIMITS = {
  MAX_SESSION_HISTORY: 50,
  MAX_REWARDED_IDS: 100,
} as const;

export const XP_CONFIG = {
  BASE_SESSION_XP: 25,
  XP_PER_WORD: 2,
  XP_PER_MINUTE: 10,
  NEW_RECORD_BONUS_XP: 30,
  COMPLETION_BONUS_XP: 20,
  LEVEL_BASE_XP: 100,
  LEVEL_STEP_XP: 50,
} as const;
