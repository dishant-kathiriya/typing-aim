import { ENGINE_CONSTANTS } from '../constants';
import type { EngineLifecycleState } from '../types';

export class GameStateManager {
  private state: EngineLifecycleState = 'IDLE';
  private readonly maxShield: number;
  private readonly maxLives: number;
  private shield: number;
  private lives: number;

  constructor(
    maxShield: number = ENGINE_CONSTANTS.DEFAULT_MAX_SHIELD,
    maxLives: number = ENGINE_CONSTANTS.DEFAULT_LIVES
  ) {
    this.maxShield = Math.max(1, maxShield);
    this.maxLives = Math.max(1, maxLives);
    this.shield = this.maxShield;
    this.lives = this.maxLives;
  }

  public getState(): EngineLifecycleState {
    return this.state;
  }

  public getShield(): number {
    return this.shield;
  }

  public getMaxShield(): number {
    return this.maxShield;
  }

  public getLives(): number {
    return this.lives;
  }

  public getMaxLives(): number {
    return this.maxLives;
  }

  public isRunning(): boolean {
    return this.state === 'RUNNING';
  }

  public isEnded(): boolean {
    return this.state === 'GAME_OVER' || this.state === 'COMPLETED';
  }

  public start(): boolean {
    if (this.state === 'RUNNING') {
      return false;
    }
    this.shield = this.maxShield;
    this.lives = this.maxLives;
    this.state = 'RUNNING';
    return true;
  }

  public pause(): boolean {
    if (this.state !== 'RUNNING') {
      return false;
    }
    this.state = 'PAUSED';
    return true;
  }

  public resume(): boolean {
    if (this.state !== 'PAUSED') {
      return false;
    }
    this.state = 'RUNNING';
    return true;
  }

  public complete(): boolean {
    if (this.state !== 'RUNNING' && this.state !== 'PAUSED') {
      return false;
    }
    this.state = 'COMPLETED';
    return true;
  }

  public applyShieldDamage(amount: number): {
    shield: number;
    lives: number;
    gameOver: boolean;
  } {
    if (this.state !== 'RUNNING' || amount <= 0) {
      return { shield: this.shield, lives: this.lives, gameOver: false };
    }

    this.shield = Math.max(0, this.shield - amount);
    if (this.shield === 0) {
      this.lives = Math.max(0, this.lives - 1);
      if (this.lives > 0) {
        this.shield = this.maxShield;
      } else {
        this.state = 'GAME_OVER';
        return { shield: 0, lives: 0, gameOver: true };
      }
    }

    return { shield: this.shield, lives: this.lives, gameOver: false };
  }

  public restoreShield(amount: number): number {
    if (amount > 0 && this.state === 'RUNNING') {
      this.shield = Math.min(this.maxShield, this.shield + amount);
    }
    return this.shield;
  }

  public reset(): void {
    this.state = 'IDLE';
    this.shield = this.maxShield;
    this.lives = this.maxLives;
  }
}
