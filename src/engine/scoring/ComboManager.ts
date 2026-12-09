import { ENGINE_CONSTANTS } from '../constants';

export class ComboManager {
  private combo = 0;
  private maxCombo = 0;

  public increment(): number {
    this.combo++;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }
    return this.combo;
  }

  public breakCombo(): void {
    this.combo = 0;
  }

  public getCombo(): number {
    return this.combo;
  }

  public getMaxCombo(): number {
    return this.maxCombo;
  }

  public getComboBonus(): number {
    const steps = Math.floor(this.combo / ENGINE_CONSTANTS.COMBO_STEP);
    return steps * ENGINE_CONSTANTS.COMBO_BONUS_PER_STEP;
  }

  public reset(): void {
    this.combo = 0;
    this.maxCombo = 0;
  }
}
