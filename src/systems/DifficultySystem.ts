export interface DifficultyState {
  /** Normalized 0..1+ difficulty progression (keeps growing gently past 1.0 in endless tiers) */
  level: number;
  /** Discrete escalating tier (1, 2, 3, 4, 5, 6...) */
  tier: number;
  /** Human-readable highway threat zone name */
  tierName: string;
  /** Base highway scroll speed in px/s (before scale, engine, nitro, brake) */
  baseRoadSpeed: number;
  /** Seconds between traffic waves */
  spawnInterval: number;
  /** Probability of spawning 2 cars in a wave */
  doubleWaveChance: number;
  /** Probability of spawning 3 cars in a 4-lane wave (still leaving >=1 guaranteed safe lane) */
  tripleWaveChance: number;
  /** Probability a spawned vehicle is a fast sports car */
  sportsChance: number;
  /** Probability a spawned vehicle is a heavy truck */
  truckChance: number;
  /** Speed multiplier for traffic offset speeds */
  trafficSpeedMult: number;
  /** Probability per check that an eligible traffic car signals & changes lanes */
  laneChangeChance: number;
}

const TIER_NAMES = [
  'NIGHT CRUISE',
  'RUSH HOUR',
  'NEON OVERDRIVE',
  'HYPER HIGHWAY',
  'APEX CHAOS',
  'ENDLESS FURY',
] as const;

/**
 * Continuously escalating difficulty system:
 * Starts approachable for the first 15 seconds, then progressively ramps speed,
 * traffic density, multi-lane waves, and indicator lane-changes the further you drive.
 */
export class DifficultySystem {
  private elapsed = 0;

  reset(startOffsetSec = 0): void {
    this.elapsed = Math.max(0, startOffsetSec);
  }

  update(dt: number): void {
    this.elapsed += dt;
  }

  getElapsed(): number {
    return this.elapsed;
  }

  getState(): DifficultyState {
    const t = this.elapsed;

    // Tier escalation every ~22-35 seconds, continuing endlessly
    let tier = 1;
    if (t >= 18) tier = 2;
    if (t >= 42) tier = 3;
    if (t >= 70) tier = 4;
    if (t >= 102) tier = 5;
    if (t >= 138) {
      tier = 6 + Math.floor((t - 138) / 38);
    }

    const baseTierName = TIER_NAMES[Math.min(TIER_NAMES.length - 1, tier - 1)];
    const tierName = tier > 6 ? `${baseTierName} +${tier - 5}` : baseTierName;

    // Smooth core ramp 0..1 over ~120s plus continuous endless creep beyond 1.0
    const core = 1 - Math.exp(-t / 58);
    const endlessExtra = Math.max(0, (t - 110) * 0.0022);
    const level = core + endlessExtra;

    // Speed continues climbing (420 -> 920+ px/s) so late runs feel genuinely intense
    const baseRoadSpeed = Math.min(1060, 420 + core * 450 + endlessExtra * 240);
    // Wave spacing tightens while preserving fair maneuver windows
    const spawnInterval = Math.max(0.36, 1.02 - core * 0.56 - Math.min(0.1, endlessExtra * 0.12));
    const doubleWaveChance = Math.min(0.86, 0.28 + core * 0.54);
    const tripleWaveChance = Math.min(0.48, Math.max(0, (core - 0.22) * 0.48 + endlessExtra * 0.15));
    const sportsChance = Math.min(0.46, 0.12 + core * 0.3 + endlessExtra * 0.08);
    const truckChance = Math.max(0.14, 0.22 - core * 0.06);
    const trafficSpeedMult = 0.92 + core * 0.62 + Math.min(0.35, endlessExtra * 0.3);
    // Traffic lane-change probability grows with highway chaos
    const laneChangeChance = Math.min(0.68, 0.22 + core * 0.36 + endlessExtra * 0.12);

    return {
      level,
      tier,
      tierName,
      baseRoadSpeed,
      spawnInterval,
      doubleWaveChance,
      tripleWaveChance,
      sportsChance,
      truckChance,
      trafficSpeedMult,
      laneChangeChance,
    };
  }
}
