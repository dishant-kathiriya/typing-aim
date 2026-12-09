import type { TargetEntity } from '../types';

export class TargetMovement {
  public advanceAll(targets: TargetEntity[], dt: number): void {
    if (dt <= 0) {
      return;
    }
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (target) {
        target.y += target.speed * dt;
      }
    }
  }
}
