import type {
  RacerEnvironmentId,
  TrackEnvironmentTheme,
  TrackSection,
  TrackSectionType,
} from './types';

export const ENVIRONMENT_THEMES: Record<RacerEnvironmentId, TrackEnvironmentTheme> = {
  'neon-city': {
    id: 'neon-city',
    name: 'Neon City',
    skyTop: '#050816',
    skyBottom: '#13123a',
    horizonGlow: '#22d3ee',
    groundColor: '#090d1f',
    roadColor: '#111827',
    roadShoulderA: '#22d3ee',
    roadShoulderB: '#a855f7',
    laneDividerColor: 'rgba(34, 211, 238, 0.55)',
    accentColor: '#22d3ee',
    landmarkColor: '#1e1b4b',
  },
  'desert-highway': {
    id: 'desert-highway',
    name: 'Desert Highway',
    skyTop: '#1c0f13',
    skyBottom: '#7c2d12',
    horizonGlow: '#fb923c',
    groundColor: '#451a03',
    roadColor: '#1c1917',
    roadShoulderA: '#fb923c',
    roadShoulderB: '#fde047',
    laneDividerColor: 'rgba(251, 191, 36, 0.65)',
    accentColor: '#fb923c',
    landmarkColor: '#7c2d12',
  },
  'alpine-circuit': {
    id: 'alpine-circuit',
    name: 'Alpine Circuit',
    skyTop: '#061523',
    skyBottom: '#0c4a6e',
    horizonGlow: '#38bdf8',
    groundColor: '#0f2942',
    roadColor: '#1e293b',
    roadShoulderA: '#38bdf8',
    roadShoulderB: '#f8fafc',
    laneDividerColor: 'rgba(224, 242, 254, 0.6)',
    accentColor: '#38bdf8',
    landmarkColor: '#164e63',
  },
};

const ENVIRONMENT_ROTATION: readonly RacerEnvironmentId[] = [
  'neon-city',
  'desert-highway',
  'alpine-circuit',
];

interface SectionTemplate {
  type: TrackSectionType;
  lengthMeters: number;
  curvature: number;
  recommendedSpeedKmh: number;
  hasDriftZone: boolean;
  hasBrakingZone: boolean;
}

const TRACK_TEMPLATES: Record<RacerEnvironmentId, readonly SectionTemplate[]> = {
  'neon-city': [
    { type: 'STRAIGHT', lengthMeters: 220, curvature: 0, recommendedSpeedKmh: 300, hasDriftZone: false, hasBrakingZone: false },
    { type: 'CURVE_RIGHT', lengthMeters: 180, curvature: 0.55, recommendedSpeedKmh: 220, hasDriftZone: true, hasBrakingZone: false },
    { type: 'STRAIGHT', lengthMeters: 180, curvature: 0, recommendedSpeedKmh: 300, hasDriftZone: false, hasBrakingZone: false },
    { type: 'CHICANE', lengthMeters: 160, curvature: -0.45, recommendedSpeedKmh: 195, hasDriftZone: false, hasBrakingZone: true },
    { type: 'CURVE_LEFT', lengthMeters: 200, curvature: -0.65, recommendedSpeedKmh: 210, hasDriftZone: true, hasBrakingZone: false },
    { type: 'HAIRPIN', lengthMeters: 120, curvature: 0.85, recommendedSpeedKmh: 150, hasDriftZone: true, hasBrakingZone: true },
    { type: 'STRAIGHT', lengthMeters: 140, curvature: 0, recommendedSpeedKmh: 310, hasDriftZone: false, hasBrakingZone: false },
  ],
  'desert-highway': [
    { type: 'STRAIGHT', lengthMeters: 280, curvature: 0, recommendedSpeedKmh: 320, hasDriftZone: false, hasBrakingZone: false },
    { type: 'CURVE_LEFT', lengthMeters: 200, curvature: -0.45, recommendedSpeedKmh: 245, hasDriftZone: true, hasBrakingZone: false },
    { type: 'STRAIGHT', lengthMeters: 220, curvature: 0, recommendedSpeedKmh: 320, hasDriftZone: false, hasBrakingZone: false },
    { type: 'CURVE_RIGHT', lengthMeters: 180, curvature: 0.6, recommendedSpeedKmh: 220, hasDriftZone: true, hasBrakingZone: false },
    { type: 'CHICANE', lengthMeters: 160, curvature: 0.5, recommendedSpeedKmh: 200, hasDriftZone: false, hasBrakingZone: true },
    { type: 'STRAIGHT', lengthMeters: 160, curvature: 0, recommendedSpeedKmh: 320, hasDriftZone: false, hasBrakingZone: false },
  ],
  'alpine-circuit': [
    { type: 'STRAIGHT', lengthMeters: 180, curvature: 0, recommendedSpeedKmh: 290, hasDriftZone: false, hasBrakingZone: false },
    { type: 'HAIRPIN', lengthMeters: 140, curvature: -0.9, recommendedSpeedKmh: 140, hasDriftZone: true, hasBrakingZone: true },
    { type: 'CURVE_RIGHT', lengthMeters: 180, curvature: 0.7, recommendedSpeedKmh: 195, hasDriftZone: true, hasBrakingZone: false },
    { type: 'CHICANE', lengthMeters: 170, curvature: -0.55, recommendedSpeedKmh: 185, hasDriftZone: false, hasBrakingZone: true },
    { type: 'STRAIGHT', lengthMeters: 190, curvature: 0, recommendedSpeedKmh: 300, hasDriftZone: false, hasBrakingZone: false },
    { type: 'HAIRPIN', lengthMeters: 150, curvature: 0.88, recommendedSpeedKmh: 145, hasDriftZone: true, hasBrakingZone: true },
    { type: 'CURVE_LEFT', lengthMeters: 190, curvature: -0.5, recommendedSpeedKmh: 230, hasDriftZone: true, hasBrakingZone: false },
  ],
};

export class RacingTrack {
  private environmentId: RacerEnvironmentId;
  private sections: TrackSection[] = [];
  private lapLengthMeters = 1200;

  constructor(environmentId: RacerEnvironmentId = 'neon-city') {
    this.environmentId = environmentId;
    this.buildTrack(environmentId);
  }

  public static resolveEnvironment(trackOrEnvId?: string): RacerEnvironmentId {
    if (
      trackOrEnvId === 'neon-city' ||
      trackOrEnvId === 'desert-highway' ||
      trackOrEnvId === 'alpine-circuit'
    ) {
      return trackOrEnvId;
    }
    return 'neon-city';
  }

  public static getEnvironmentForStage(stageIndex: number): RacerEnvironmentId {
    const idx = Math.abs(Math.floor(stageIndex)) % ENVIRONMENT_ROTATION.length;
    return ENVIRONMENT_ROTATION[idx] ?? 'neon-city';
  }

  public setEnvironment(environmentId: RacerEnvironmentId): void {
    this.environmentId = environmentId;
    this.buildTrack(environmentId);
  }

  public getEnvironmentId(): RacerEnvironmentId {
    return this.environmentId;
  }

  public getTheme(): TrackEnvironmentTheme {
    return ENVIRONMENT_THEMES[this.environmentId];
  }

  public getLapLengthMeters(): number {
    return this.lapLengthMeters;
  }

  public getSections(): readonly TrackSection[] {
    return this.sections;
  }

  public getSectionAt(distanceMeters: number): TrackSection {
    const safeDist = Number.isFinite(distanceMeters) && distanceMeters >= 0 ? distanceMeters : 0;
    const modDist = safeDist % this.lapLengthMeters;

    for (let i = 0; i < this.sections.length; i++) {
      const sec = this.sections[i]!;
      if (modDist >= sec.startMeter && modDist < sec.startMeter + sec.lengthMeters) {
        return sec;
      }
    }
    return this.sections[0]!;
  }

  public getUpcomingSection(distanceMeters: number, lookAheadMeters: number = 90): TrackSection {
    const safeDist = Number.isFinite(distanceMeters) && distanceMeters >= 0 ? distanceMeters : 0;
    const safeAhead = Number.isFinite(lookAheadMeters) && lookAheadMeters >= 0 ? lookAheadMeters : 90;
    return this.getSectionAt(safeDist + safeAhead);
  }

  public getCurvatureAt(distanceMeters: number): number {
    const safeDist = Number.isFinite(distanceMeters) && distanceMeters >= 0 ? distanceMeters : 0;
    const modDist = safeDist % this.lapLengthMeters;
    const current = this.getSectionAt(modDist);
    const next = this.sections[(current.index + 1) % this.sections.length]!;

    const localPos = modDist - current.startMeter;
    const blendZone = Math.min(35, current.lengthMeters * 0.25);

    if (localPos > current.lengthMeters - blendZone) {
      const t = (localPos - (current.lengthMeters - blendZone)) / blendZone;
      return current.curvature + (next.curvature - current.curvature) * t;
    }
    return current.curvature;
  }

  public getLapInfo(
    distanceMeters: number,
    totalLaps: number
  ): { lap: number; lapDistanceMeters: number; lapProgressPct: number; raceProgressPct: number } {
    const safeDist = Number.isFinite(distanceMeters) && distanceMeters >= 0 ? distanceMeters : 0;
    const safeTotalLaps = Math.max(1, Math.floor(totalLaps));
    const totalRaceMeters = this.lapLengthMeters * safeTotalLaps;

    const rawLap = Math.floor(safeDist / this.lapLengthMeters) + 1;
    const lap = Math.min(safeTotalLaps, rawLap);
    const lapDistanceMeters = safeDist % this.lapLengthMeters;
    const lapProgressPct = Math.min(100, (lapDistanceMeters / this.lapLengthMeters) * 100);
    const raceProgressPct = Math.min(100, (safeDist / totalRaceMeters) * 100);

    return {
      lap,
      lapDistanceMeters,
      lapProgressPct,
      raceProgressPct,
    };
  }

  private buildTrack(environmentId: RacerEnvironmentId): void {
    const templates = TRACK_TEMPLATES[environmentId];
    const built: TrackSection[] = [];
    let cursor = 0;

    for (let i = 0; i < templates.length; i++) {
      const tpl = templates[i]!;
      built.push({
        index: i,
        type: tpl.type,
        startMeter: cursor,
        lengthMeters: tpl.lengthMeters,
        curvature: tpl.curvature,
        recommendedSpeedKmh: tpl.recommendedSpeedKmh,
        hasDriftZone: tpl.hasDriftZone,
        hasBrakingZone: tpl.hasBrakingZone,
      });
      cursor += tpl.lengthMeters;
    }

    this.sections = built;
    this.lapLengthMeters = Math.max(400, cursor);
  }
}
