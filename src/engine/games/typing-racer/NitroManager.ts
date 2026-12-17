function sanitizePositive(value: number, fallback: number = 0): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export class NitroManager {
  public static readonly MAX_ENERGY = 100;
  public static readonly MIN_ACTIVATION_ENERGY = 40;
  public static readonly DEFAULT_DURATION_SEC = 4.5;
  public static readonly DEFAULT_COOLDOWN_SEC = 3.0;

  private energy = 25;
  private active = false;
  private activeRemainingSec = 0;
  private activeDurationSec = NitroManager.DEFAULT_DURATION_SEC;
  private cooldownRemainingSec = 0;

  public reset(initialEnergy: number = 25): void {
    this.energy = Math.max(0, Math.min(NitroManager.MAX_ENERGY, sanitizePositive(initialEnergy, 25)));
    this.active = false;
    this.activeRemainingSec = 0;
    this.activeDurationSec = NitroManager.DEFAULT_DURATION_SEC;
    this.cooldownRemainingSec = 0;
  }

  public charge(amount: number): number {
    const safeAmount = sanitizePositive(amount, 0);
    this.energy = Math.min(NitroManager.MAX_ENERGY, this.energy + safeAmount);
    return this.energy;
  }

  public canActivate(): boolean {
    return (
      !this.active &&
      this.cooldownRemainingSec <= 0 &&
      this.energy >= NitroManager.MIN_ACTIVATION_ENERGY
    );
  }

  public activate(durationOverrideSec?: number): boolean {
    if (!this.canActivate()) {
      return false;
    }
    const energyRatio = this.energy / NitroManager.MAX_ENERGY;
    const duration =
      Number.isFinite(durationOverrideSec) && (durationOverrideSec as number) > 0
        ? (durationOverrideSec as number)
        : Math.max(2.0, NitroManager.DEFAULT_DURATION_SEC * energyRatio);

    this.active = true;
    this.activeDurationSec = duration;
    this.activeRemainingSec = duration;
    this.energy = 0;
    return true;
  }

  public activateNitroGate(): boolean {
    // Nitro Gate grants instant surge and resets cooldown
    this.cooldownRemainingSec = 0;
    this.energy = Math.min(NitroManager.MAX_ENERGY, this.energy + 55);
    this.active = true;
    this.activeDurationSec = NitroManager.DEFAULT_DURATION_SEC;
    this.activeRemainingSec = NitroManager.DEFAULT_DURATION_SEC;
    this.energy = Math.max(0, this.energy - 40);
    return true;
  }

  public update(dt: number): { expired: boolean } {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (safeDt <= 0) {
      return { expired: false };
    }

    let expired = false;
    if (this.active) {
      this.activeRemainingSec -= safeDt;
      if (this.activeRemainingSec <= 0) {
        this.active = false;
        this.activeRemainingSec = 0;
        this.cooldownRemainingSec = NitroManager.DEFAULT_COOLDOWN_SEC;
        expired = true;
      }
    } else if (this.cooldownRemainingSec > 0) {
      this.cooldownRemainingSec = Math.max(0, this.cooldownRemainingSec - safeDt);
    }

    return { expired };
  }

  public getEnergy(): number {
    return this.energy;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getActiveRemainingSec(): number {
    return this.activeRemainingSec;
  }

  public getActiveDurationSec(): number {
    return this.activeDurationSec;
  }

  public getCooldownRemainingSec(): number {
    return this.cooldownRemainingSec;
  }

  public getSpeedMultiplier(): number {
    return this.active ? 1.38 : 1.0;
  }

  public getAccelerationMultiplier(): number {
    return this.active ? 1.55 : 1.0;
  }
}
