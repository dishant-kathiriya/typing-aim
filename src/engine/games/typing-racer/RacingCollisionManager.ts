import type { PowerUpId } from '../../combat/types';
import type { CollisionCheckResult, TrackEventItem } from './types';

const LANE_CENTERS: readonly number[] = [-0.62, 0, 0.62];

export class RacingCollisionManager {
  public checkCollisions(
    playerDistanceMeters: number,
    playerLateralOffset: number,
    obstacles: TrackEventItem[],
    nitroActive: boolean,
    hasHoloShield: boolean
  ): CollisionCheckResult {
    const safeDist = Number.isFinite(playerDistanceMeters) ? playerDistanceMeters : 0;
    const safeLat = Number.isFinite(playerLateralOffset) ? playerLateralOffset : 0;

    const hitObstacleIds: number[] = [];
    const collectedPowerUps: { obstacleId: number; powerUpId: PowerUpId }[] = [];
    const missedObstacleIds: number[] = [];
    let totalDamage = 0;
    let shieldedHit = false;
    let shieldRemaining = hasHoloShield;
    let smashedWithNitroCount = 0;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i]!;
      if (obs.cleared || obs.collided) {
        continue;
      }

      const deltaDist = obs.distanceMeters - safeDist;

      // Passed well behind player without hitting
      if (deltaDist < -8) {
        obs.cleared = true;
        missedObstacleIds.push(obs.id);
        continue;
      }

      // Collision window: [-4m, +6m]
      if (deltaDist <= 6 && deltaDist >= -4) {
        const laneCenter = LANE_CENTERS[obs.lane] ?? 0;
        const laneMatch = Math.abs(safeLat - laneCenter) < 0.44;

        if (obs.kind === 'POWER_UP' && obs.powerUpId) {
          if (laneMatch) {
            obs.cleared = true;
            collectedPowerUps.push({ obstacleId: obs.id, powerUpId: obs.powerUpId });
          }
          continue;
        }

        if (obs.kind === 'HAZARD' && laneMatch) {
          obs.collided = true;
          if (nitroActive) {
            // Nitro Surge smashes through road hazards cleanly
            smashedWithNitroCount++;
          } else if (shieldRemaining) {
            shieldRemaining = false;
            shieldedHit = true;
            hitObstacleIds.push(obs.id);
          } else {
            const dmg = obs.hazardType === 'OIL_SLICK' ? 14 : obs.hazardType === 'DRONE' ? 22 : 20;
            totalDamage += dmg;
            hitObstacleIds.push(obs.id);
          }
          continue;
        }

        if ((obs.kind === 'BRAKE_ZONE' || obs.kind === 'DRIFT_ZONE') && laneMatch) {
          // Passing through a brake/drift zone without completing its prompt causes minor wall graze
          obs.collided = true;
          if (!nitroActive) {
            if (shieldRemaining) {
              shieldRemaining = false;
              shieldedHit = true;
            } else {
              totalDamage += 10;
            }
            hitObstacleIds.push(obs.id);
          }
        }
      }
    }

    return {
      hitObstacleIds,
      collectedPowerUps,
      missedObstacleIds,
      totalDamage,
      shieldedHit,
      smashedWithNitroCount,
    };
  }
}
