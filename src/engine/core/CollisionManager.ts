import { ENGINE_CONSTANTS } from '../constants';
import type { TargetEntity } from '../types';

export class CollisionManager {
  private readonly defenseLineY: number;

  constructor(defenseLineY: number = ENGINE_CONSTANTS.DEFENSE_LINE_Y) {
    this.defenseLineY = defenseLineY;
  }

  public extractBreached(targets: TargetEntity[]): TargetEntity[] {
    const breached: TargetEntity[] = [];
    for (let i = targets.length - 1; i >= 0; i--) {
      const target = targets[i];
      if (target && target.y >= this.defenseLineY) {
        breached.push(target);
        targets.splice(i, 1);
      }
    }
    return breached;
  }

  public getShieldDamage(target: TargetEntity): number {
    switch (target.kind) {
      case 'BONUS':
        return ENGINE_CONSTANTS.SHIELD_DAMAGE_BONUS;
      case 'FAST':
        return ENGINE_CONSTANTS.SHIELD_DAMAGE_FAST;
      case 'STANDARD':
      default:
        return ENGINE_CONSTANTS.SHIELD_DAMAGE_STANDARD;
    }
  }
}
