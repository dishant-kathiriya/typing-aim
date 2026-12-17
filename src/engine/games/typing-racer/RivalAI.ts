import type { RacerRivalEntity } from '../../core/IGameController';
import type { RandomGenerator } from '../../types';
import type { RacingTrack } from './RacingTrack';
import type { RivalPersonality, RivalState, TrackEventItem } from './types';

interface RivalBlueprint {
  name: string;
  accentColor: string;
  personality: RivalPersonality;
  baseSpeedKmh: number;
  startHeadStartMeters: number;
}

const RIVAL_BLUEPRINTS: readonly RivalBlueprint[] = [
  { name: 'VEX-7', accentColor: '#f43f5e', personality: 'AGGRESSIVE', baseSpeedKmh: 215, startHeadStartMeters: 38 },
  { name: 'NOVA-X', accentColor: '#a855f7', personality: 'TACTICAL', baseSpeedKmh: 202, startHeadStartMeters: 26 },
  { name: 'KIRA-9', accentColor: '#4ade80', personality: 'SLIPSTREAMER', baseSpeedKmh: 192, startHeadStartMeters: 16 },
  { name: 'APEX-0', accentColor: '#facc15', personality: 'STEADY', baseSpeedKmh: 180, startHeadStartMeters: 8 },
];

const LANE_CENTERS: readonly number[] = [-0.62, 0, 0.62];

export class RivalAI {
  private rivals: RivalState[] = [];
  private previousPlayerRank = 1;
  private previousRivalAhead = new Map<number, boolean>();

  public reset(rivalCount: number = 4, difficultyMultiplier: number = 1.0): void {
    const safeCount = Math.max(0, Math.min(RIVAL_BLUEPRINTS.length, Math.floor(rivalCount)));
    const safeDiff = Number.isFinite(difficultyMultiplier) ? Math.max(0.6, Math.min(1.5, difficultyMultiplier)) : 1.0;

    this.rivals = [];
    this.previousRivalAhead.clear();
    for (let i = 0; i < safeCount; i++) {
      const bp = RIVAL_BLUEPRINTS[i]!;
      const lane = i % 3;
      this.rivals.push({
        id: i + 1,
        name: bp.name,
        accentColor: bp.accentColor,
        personality: bp.personality,
        lane,
        targetLane: lane,
        lateralOffset: LANE_CENTERS[lane] ?? 0,
        distanceMeters: bp.startHeadStartMeters,
        speedKmh: bp.baseSpeedKmh * 0.55 * safeDiff,
        baseSpeedKmh: bp.baseSpeedKmh * safeDiff,
        nitroActive: false,
        nitroTimerSec: 0,
        nitroCooldownSec: 2 + i * 1.4,
        rank: i + 1,
      });
      this.previousRivalAhead.set(i + 1, true);
    }
    this.previousPlayerRank = safeCount + 1;
  }

  public update(
    dt: number,
    track: RacingTrack,
    obstacles: readonly TrackEventItem[],
    playerDistanceMeters: number,
    rng: RandomGenerator
  ): { playerRank: number; overtakenRivals: string[] } {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    const safePlayerDist = Number.isFinite(playerDistanceMeters) ? playerDistanceMeters : 0;

    if (safeDt > 0) {
      for (let i = 0; i < this.rivals.length; i++) {
        const rival = this.rivals[i]!;
        const section = track.getSectionAt(rival.distanceMeters);

        // Nitro timer / cooldown
        if (rival.nitroActive) {
          rival.nitroTimerSec -= safeDt;
          if (rival.nitroTimerSec <= 0) {
            rival.nitroActive = false;
            rival.nitroTimerSec = 0;
            rival.nitroCooldownSec = rival.personality === 'AGGRESSIVE' ? 5.5 : 7.5;
          }
        } else if (rival.nitroCooldownSec > 0) {
          rival.nitroCooldownSec = Math.max(0, rival.nitroCooldownSec - safeDt);
        } else if (section.type === 'STRAIGHT') {
          const triggerChance =
            rival.personality === 'AGGRESSIVE'
              ? 0.45
              : rival.personality === 'SLIPSTREAMER' && rival.distanceMeters < safePlayerDist
                ? 0.55
                : 0.25;
          if (rng.next() < triggerChance * safeDt * 3) {
            rival.nitroActive = true;
            rival.nitroTimerSec = 2.6;
          }
        }

        // Target speed based on section, personality, and subtle competitive pacing
        let targetSpeed = rival.baseSpeedKmh;
        if (section.recommendedSpeedKmh < targetSpeed) {
          const cornerSkill = rival.personality === 'TACTICAL' ? 0.94 : 0.85;
          targetSpeed = Math.max(section.recommendedSpeedKmh * cornerSkill, targetSpeed * 0.72);
        }

        const gapToPlayer = rival.distanceMeters - safePlayerDist;
        if (rival.personality === 'SLIPSTREAMER' && gapToPlayer < -25) {
          targetSpeed *= 1.12;
        } else if (gapToPlayer > 260) {
          targetSpeed *= 0.92;
        }

        if (rival.nitroActive) {
          targetSpeed *= 1.24;
        }

        const accelRate = rival.speedKmh < targetSpeed ? 45 : 65;
        const diff = targetSpeed - rival.speedKmh;
        rival.speedKmh += Math.sign(diff) * Math.min(Math.abs(diff), accelRate * safeDt);
        rival.speedKmh = Math.max(50, Math.min(350, rival.speedKmh));

        // Obstacle avoidance steering
        let blockedLane = -1;
        for (let j = 0; j < obstacles.length; j++) {
          const obs = obstacles[j]!;
          if (obs.cleared || obs.kind !== 'HAZARD') {
            continue;
          }
          const ahead = obs.distanceMeters - rival.distanceMeters;
          if (ahead > 0 && ahead < 45 && obs.lane === rival.targetLane) {
            blockedLane = obs.lane;
            break;
          }
        }

        if (blockedLane !== -1) {
          rival.targetLane = blockedLane === 1 ? (rng.next() < 0.5 ? 0 : 2) : 1;
        }

        const targetLat = LANE_CENTERS[rival.targetLane] ?? 0;
        rival.lateralOffset += (targetLat - rival.lateralOffset) * Math.min(1, safeDt * 6);
        rival.lane = rival.lateralOffset < -0.32 ? 0 : rival.lateralOffset > 0.32 ? 2 : 1;

        rival.distanceMeters += (rival.speedKmh / 3.6) * safeDt;
      }
    }

    // Compute ranks across player + rivals
    const playerRank = this.computePlayerRank(safePlayerDist);
    const overtakenRivals: string[] = [];

    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i]!;
      const isAhead = r.distanceMeters > safePlayerDist;
      const wasAhead = this.previousRivalAhead.get(r.id) ?? isAhead;
      if (wasAhead && !isAhead && playerRank <= this.previousPlayerRank) {
        overtakenRivals.push(r.name);
      }
      this.previousRivalAhead.set(r.id, isAhead);
    }
    this.previousPlayerRank = playerRank;

    return { playerRank, overtakenRivals };
  }

  public computePlayerRank(playerDistanceMeters: number): number {
    const safeDist = Number.isFinite(playerDistanceMeters) ? playerDistanceMeters : 0;
    const entries: { isPlayer: boolean; index: number; dist: number }[] = [
      { isPlayer: true, index: -1, dist: safeDist },
    ];
    for (let i = 0; i < this.rivals.length; i++) {
      entries.push({ isPlayer: false, index: i, dist: this.rivals[i]!.distanceMeters });
    }
    entries.sort((a, b) => b.dist - a.dist);

    let playerRank = 1;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (entry.isPlayer) {
        playerRank = i + 1;
      } else {
        this.rivals[entry.index]!.rank = i + 1;
      }
    }
    return playerRank;
  }

  public getRivals(): readonly RivalState[] {
    return this.rivals;
  }

  public toRenderEntities(
    playerDistanceMeters: number,
    totalRaceMeters: number
  ): readonly RacerRivalEntity[] {
    const safeTotal = Math.max(1, totalRaceMeters);
    return this.rivals.map((r) => ({
      id: r.id,
      name: r.name,
      lane: r.lane,
      lateralOffset: r.lateralOffset,
      progressPct: Math.min(100, Math.max(0, (r.distanceMeters / safeTotal) * 100)),
      distanceMeters: r.distanceMeters - playerDistanceMeters,
      speedKmh: Math.round(r.speedKmh),
      accentColor: r.accentColor,
      nitroActive: r.nitroActive,
      rank: r.rank,
    }));
  }
}
