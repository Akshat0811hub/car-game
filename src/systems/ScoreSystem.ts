export class ScoreSystem {
  score = 0;
  combo = 1;
  maxCombo = 1;
  nearMisses = 0;
  runCoins = 0;

  private comboTimer = 0;
  private readonly comboDuration = 4.4; // Seconds before combo resets
  private readonly maxMultiplier = 10;

  reset(): void {
    this.score = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.nearMisses = 0;
    this.runCoins = 0;
    this.comboTimer = 0;
  }

  update(dt: number, roadSpeed: number, nitroActive: boolean): void {
    const nitroBonus = nitroActive ? 1.6 : 1.0;
    const distancePoints = (roadSpeed / 100) * 6.5 * nitroBonus * this.combo * dt;
    this.score += distancePoints;

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }
  }

  /**
   * Registers a thrilling close call / near-miss:
   * boosts combo multiplier, awards score points, AND awards bonus coins!
   */
  registerNearMiss(): { points: number; combo: number; coinsBonus: number } {
    this.nearMisses += 1;
    this.combo = Math.min(this.maxMultiplier, this.combo + 1);
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }
    this.comboTimer = this.comboDuration;

    const points = 60 * this.combo;
    const coinsBonus = Math.min(10, 1 + Math.floor(this.combo * 0.85)); // +2 at x2, +3 at x3 ... up to +10!
    this.score += points;
    this.runCoins += coinsBonus;
    return { points, combo: this.combo, coinsBonus };
  }

  addCoin(amount = 1): void {
    this.runCoins += amount;
    this.score += 15 * this.combo;
  }

  getDisplayScore(): number {
    return Math.floor(this.score);
  }

  getComboTimerRatio(): number {
    if (this.combo <= 1) return 0;
    return Math.max(0, Math.min(1, this.comboTimer / this.comboDuration));
  }
}
