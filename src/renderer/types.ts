import type { EngineLifecycleState, TargetEntity } from '../engine/types';

export interface RendererOptions {
  visualEffects: boolean;
  screenShake: boolean;
  reducedMotion: boolean;
  personalBestScore: number;
  showComboPopups?: boolean;
  calmEffectsMode?: boolean;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LaserBeam {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface Star {
  x: number;
  y: number;
  size: number;
  layer: number; // 1 = far, 2 = mid, 3 = near
  alpha: number;
  twinklePhase: number;
}

export interface RenderFrameState {
  targets: readonly TargetEntity[];
  lockedTargetId: number | null;
  shield: number;
  maxShield: number;
  lifecycleState: EngineLifecycleState;
  mistakeTargetId: number | null;
  mistakeFlashTimer: number;
  shieldWarningTimer: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
  turretAngleRad: number;
  celebrationBanner: string | null;
  celebrationTimer: number;
}
