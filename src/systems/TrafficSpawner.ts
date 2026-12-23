import type { CollectibleKind, RoadMetrics, TrafficKind } from '../types';
import { TrafficCar } from '../entities/TrafficCar';
import { Collectible } from '../entities/Collectible';
import type { DifficultyState } from './DifficultySystem';

/**
 * Intelligent & Fair Traffic Spawner:
 * 1. Zero-Overlap Traffic Spacing: maintains safe bumper-to-bumper following distance
 *    between all traffic cars — faster cars decelerate or signal to overtake instead
 *    of ever driving through each other.
 * 2. Turn-Indicator Lane Changes: random traffic cars blink amber indicators ahead of
 *    time and glide smoothly into safe open adjacent lanes (never forming full walls).
 * 3. Anti-Center-Camping: tracks the player's current lane(s) so cruising passively in
 *    the center or any single lane gets actively challenged while always keeping at
 *    least one clean navigable path open.
 */
export class TrafficSpawner {
  readonly trafficPool: TrafficCar[] = [];
  readonly collectiblePool: Collectible[] = [];

  private spawnTimer = 0.55;
  private collectibleTimer = 1.5;
  private safeLane = 0;
  private wavesSincePowerup = 0;

  // Anti-camping tracker
  private lastPlayerLane = -1;
  private playerLaneCampTime = 0;
  private wavesPlayerLaneWasSafe = 0;

  constructor(maxTraffic = 30, maxCollectibles = 24) {
    for (let i = 0; i < maxTraffic; i++) {
      this.trafficPool.push(new TrafficCar());
    }
    for (let i = 0; i < maxCollectibles; i++) {
      this.collectiblePool.push(new Collectible());
    }
  }

  reset(road: RoadMetrics): void {
    for (const car of this.trafficPool) car.active = false;
    for (const item of this.collectiblePool) item.active = false;
    this.spawnTimer = 0.5;
    this.collectibleTimer = 1.4;
    this.safeLane = Math.min(road.laneCount - 1, 2);
    this.wavesSincePowerup = 0;
    this.lastPlayerLane = -1;
    this.playerLaneCampTime = 0;
    this.wavesPlayerLaneWasSafe = 0;
  }

  syncResize(road: RoadMetrics): void {
    for (const car of this.trafficPool) car.syncResize(road);
    for (const item of this.collectiblePool) item.syncResize(road);
  }

  update(
    dt: number,
    roadSpeed: number,
    road: RoadMetrics,
    diff: DifficultyState,
    playerHasShield: boolean,
    playerX: number,
    playerY: number
  ): void {
    // Track player lane camping
    const playerLane = this.getLaneAtX(playerX, road);
    if (playerLane === this.lastPlayerLane) {
      this.playerLaneCampTime += dt;
    } else {
      this.lastPlayerLane = playerLane;
      this.playerLaneCampTime = 0;
    }

    // 1. Collect active traffic & sort TOP-TO-BOTTOM (smallest y first = physically furthest AHEAD on highway!)
    const activeCars: TrafficCar[] = [];
    for (const car of this.trafficPool) {
      if (car.active) activeCars.push(car);
    }
    activeCars.sort((a, b) => a.y - b.y);

    const comfortGap = 130 * road.scale;
    const minSafeGap = 48 * road.scale;

    // 2. Real world-speed car-following physics: traffic drives independently at its own speed
    //    even while the player brakes, and slows down only for slower traffic ahead of it!
    for (let i = 0; i < activeCars.length; i++) {
      const car = activeCars[i];
      let targetWorldSpeed = car.desiredWorldSpeed;

      // Check closest car physically AHEAD (smaller y) in the same lane/corridor
      let blockedAhead = false;
      for (let j = i - 1; j >= 0; j--) {
        const ahead = activeCars[j];
        if (!this.carsShareCorridor(car, ahead)) continue;

        const gap = car.y - car.height * 0.5 - (ahead.y + ahead.height * 0.5);
        if (gap < comfortGap) {
          blockedAhead = true;
          if (targetWorldSpeed > ahead.currentWorldSpeed) {
            const blend = Math.max(0, Math.min(1, (gap - minSafeGap) / Math.max(1, comfortGap - minSafeGap)));
            targetWorldSpeed = ahead.currentWorldSpeed + (targetWorldSpeed - ahead.currentWorldSpeed) * blend * 0.6;
          }
          break;
        }
      }

      const accelRate = targetWorldSpeed < car.currentWorldSpeed ? 10 : 5;
      car.currentWorldSpeed += (targetWorldSpeed - car.currentWorldSpeed) * Math.min(1, dt * accelRate);

      // Attempt random or overtake indicator lane change ONLY when well ahead of player
      if (
        car.laneChangeState === 'none' &&
        car.laneChangeCooldown <= 0 &&
        car.y > 10 * road.scale &&
        car.y < playerY - (car.height * 0.5 + 245 * road.scale)
      ) {
        const wantChangeChance = blockedAhead
          ? Math.min(0.8, diff.laneChangeChance + 0.3)
          : car.kind === 'truck'
            ? diff.laneChangeChance * 0.3
            : diff.laneChangeChance;

        if (!car.hasChangedLane && Math.random() < wantChangeChance) {
          const dest = this.pickSafeAdjacentLane(car, road, playerLane, playerY);
          if (dest !== null) {
            car.startSignaling(dest, road);
          } else {
            car.laneChangeCooldown = 0.75;
          }
        } else {
          car.laneChangeCooldown = 0.95 + Math.random() * 0.85;
        }
      }

      // Re-verify safety right before committing to the lane change (abort if too close or trapping player!)
      car.updateLateral(dt, road, () => this.isLaneChangeSafe(car, car.targetLane, road, playerLane, playerY));
    }

    // 3. Advance vertical positions using true relative velocity (roadSpeed - car.currentWorldSpeed * scale)
    for (const car of activeCars) {
      const screenVel = car.computeScreenVelocity(roadSpeed, road.scale);
      car.y += screenVel * dt;
    }

    // 4. Hard separation pass (top-to-bottom: physically ahead cars hold ground, trailing cars never clip!)
    for (let pass = 0; pass < 2; pass++) {
      activeCars.sort((a, b) => a.y - b.y);
      for (let i = 1; i < activeCars.length; i++) {
        const behind = activeCars[i];
        for (let j = i - 1; j >= 0; j--) {
          const ahead = activeCars[j];
          if (!this.carsShareCorridor(behind, ahead)) continue;

          const minAllowedBehindY = ahead.y + ahead.height * 0.5 + behind.height * 0.5 + minSafeGap;
          if (behind.y < minAllowedBehindY) {
            behind.y = minAllowedBehindY;
            behind.currentWorldSpeed = Math.min(behind.currentWorldSpeed, ahead.currentWorldSpeed);
          }
          break;
        }
      }
    }

    // 5. Despawn cars that fell behind the bottom OR pulled far ahead off the top while braking
    for (const car of activeCars) {
      if (car.y - car.height * 0.6 > road.canvasHeight + 130) {
        car.active = false;
      } else if (car.currentScreenVel < -10 && car.y + car.height * 0.6 < -260 * road.scale) {
        car.active = false;
      }
    }

    // 6. Update collectibles (stationary on asphalt -> slow cleanly with roadSpeed)
    for (const item of this.collectiblePool) {
      if (item.active) item.update(dt, roadSpeed, road);
    }

    // 7. Spawn next traffic wave only when player is overtaking traffic (not while braking slower than traffic)
    const playerOvertakingTraffic = roadSpeed > diff.baseRoadSpeed * 0.68 * road.scale;
    if (playerOvertakingTraffic) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnWave(road, diff, playerX);
        const jitter = 0.86 + Math.random() * 0.24;
        this.spawnTimer = Math.max(0.36, diff.spawnInterval * jitter);
      }
    }

    // 8. Spawn coins & power-ups
    this.collectibleTimer -= dt;
    if (this.collectibleTimer <= 0) {
      this.spawnCollectible(road, playerHasShield);
      this.collectibleTimer = 1.45 + Math.random() * 1.25;
    }
  }

  private getLaneAtX(x: number, road: RoadMetrics): number {
    const raw = Math.floor((x - road.roadLeft) / road.laneWidth);
    return Math.max(0, Math.min(road.laneCount - 1, raw));
  }

  private carsShareCorridor(a: TrafficCar, b: TrafficCar): boolean {
    if (
      a.lane === b.lane ||
      a.targetLane === b.lane ||
      a.lane === b.targetLane ||
      a.targetLane === b.targetLane
    ) {
      return true;
    }
    return Math.abs(a.x - b.x) < (a.width + b.width) * 0.62;
  }

  private pickSafeAdjacentLane(
    car: TrafficCar,
    road: RoadMetrics,
    playerLane: number,
    playerY: number
  ): number | null {
    const options: number[] = [];
    if (car.lane > 0) options.push(car.lane - 1);
    if (car.lane < road.laneCount - 1) options.push(car.lane + 1);

    if (options.length === 2 && Math.random() < 0.5) {
      const tmp = options[0];
      options[0] = options[1];
      options[1] = tmp;
    }

    for (const dest of options) {
      if (this.isLaneChangeSafe(car, dest, road, playerLane, playerY)) {
        return dest;
      }
    }
    return null;
  }

  /**
   * Guarantees fair, readable lane changes:
   * 1. Never commits a lane switch close to the player's bumper.
   * 2. Never merges into another traffic car.
   * 3. Never seals off the last open escape lane across a wide 320px vertical band.
   * 4. Never traps the player in an edge lane (lane 0 or lane 3) when their adjacent lane is blocked.
   */
  private isLaneChangeSafe(
    mover: TrafficCar,
    destLane: number,
    road: RoadMetrics,
    playerLane: number,
    playerY: number
  ): boolean {
    if (destLane < 0 || destLane >= road.laneCount) return false;

    // Never swerve once close to the player
    if (mover.y > playerY - (mover.height * 0.5 + 220 * road.scale)) {
      return false;
    }

    const verticalClearance = Math.max(mover.height * 1.55, 165 * road.scale);
    const corridorBand = 320 * road.scale;
    const bandBlockedLanes = new Set<number>([destLane]);

    for (const other of this.trafficPool) {
      if (!other.active || other === mover) continue;
      const dy = Math.abs(other.y - mover.y);
      const minPairClearance = (mover.height + other.height) * 0.5 + 72 * road.scale;

      // Never merge into or near another vehicle in destLane
      if (
        (other.lane === destLane || other.targetLane === destLane) &&
        dy < Math.max(verticalClearance, minPairClearance)
      ) {
        return false;
      }

      // Check wide vertical corridor so at least 1 full open lane ALWAYS remains
      if (dy < corridorBand) {
        bandBlockedLanes.add(other.lane);
        bandBlockedLanes.add(other.targetLane);
      }
    }

    if (bandBlockedLanes.size >= road.laneCount) {
      return false;
    }

    // Extra corner-lane protection: if player is in an edge lane (0 or last) and mover wants
    // to merge into that exact edge lane, make sure the player's ONLY adjacent escape lane is open!
    const isPlayerInEdge = playerLane === 0 || playerLane === road.laneCount - 1;
    if (isPlayerInEdge && destLane === playerLane) {
      const escapeLane = playerLane === 0 ? 1 : road.laneCount - 2;
      if (bandBlockedLanes.has(escapeLane)) {
        return false;
      }
    }

    return true;
  }

  private spawnWave(road: RoadMetrics, diff: DifficultyState, playerX: number): void {
    const laneCount = road.laneCount;
    const playerLane = this.getLaneAtX(playerX, road);

    // Check if player is straddling the exact center divider between lane 1 and lane 2
    const centerLineX = road.roadLeft + road.roadWidth * 0.5;
    const nearCenterLine = Math.abs(playerX - centerLineX) < road.laneWidth * 0.34;

    // Anti-camping: never leave the player's lane as the safeLane wave after wave!
    if (this.safeLane === playerLane) {
      this.wavesPlayerLaneWasSafe++;
    } else {
      this.wavesPlayerLaneWasSafe = 0;
    }

    const mustShiftAwayFromPlayer =
      this.safeLane === playerLane && (this.wavesPlayerLaneWasSafe >= 1 || this.playerLaneCampTime > 1.4);

    if (mustShiftAwayFromPlayer) {
      const choices: number[] = [];
      if (this.safeLane > 0) choices.push(this.safeLane - 1);
      if (this.safeLane < laneCount - 1) choices.push(this.safeLane + 1);
      if (choices.length > 0) {
        this.safeLane = choices[Math.floor(Math.random() * choices.length)];
      }
      this.wavesPlayerLaneWasSafe = 0;
    } else {
      const shiftRoll = Math.random();
      if (shiftRoll < 0.42 && this.safeLane > 0) {
        this.safeLane -= 1;
      } else if (shiftRoll > 0.58 && this.safeLane < laneCount - 1) {
        this.safeLane += 1;
      }
    }

    // Determine wave count (always <= laneCount - 1 so >=1 lane stays open)
    let desiredCount = 1;
    const roll = Math.random();
    if (roll < diff.tripleWaveChance) {
      desiredCount = Math.min(3, laneCount - 1);
    } else if (roll < diff.tripleWaveChance + diff.doubleWaveChance) {
      desiredCount = Math.min(2, laneCount - 1);
    }

    // Collect clear candidate lanes excluding safeLane
    const candidates: number[] = [];
    for (let lane = 0; lane < laneCount; lane++) {
      if (lane !== this.safeLane && this.isLaneClearForSpawn(lane, road)) {
        candidates.push(lane);
      }
    }

    // Shuffle candidates first
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    // Anti-center-camping priority: actively put player's lane (or center lanes 1/2) at the FRONT of spawn priority!
    const priorityLanes: number[] = [];
    if (nearCenterLine) {
      // Challenge both inner lanes when player rides the center!
      const inner = Math.random() < 0.5 ? [1, 2] : [2, 1];
      for (const l of inner) {
        if (candidates.includes(l)) priorityLanes.push(l);
      }
    }
    if (candidates.includes(playerLane) && !priorityLanes.includes(playerLane)) {
      if (this.playerLaneCampTime > 1.0 || Math.random() < 0.72) {
        priorityLanes.unshift(playerLane);
      }
    }

    const orderedCandidates = [
      ...priorityLanes,
      ...candidates.filter((l) => !priorityLanes.includes(l)),
    ];

    const chosenLanes = orderedCandidates.slice(0, desiredCount);

    // Extra fairness check: across a wide top danger band (340 * scale), ALWAYS leave >= 1 lane open!
    const blockedInBand = new Set<number>();
    const bandLimit = 340 * road.scale;
    for (const car of this.trafficPool) {
      if (car.active && car.y < bandLimit) {
        blockedInBand.add(car.lane);
        blockedInBand.add(car.targetLane);
      }
    }

    // Also reserve this.safeLane so it stays guaranteed open in the top band
    let spawnedInWave = 0;
    for (const lane of chosenLanes) {
      if (lane === this.safeLane) continue;
      if (blockedInBand.size + 1 >= laneCount && !blockedInBand.has(lane)) {
        continue;
      }

      const kind = this.pickVehicleKind(diff);
      const yOffset = -110 * road.scale - spawnedInWave * (34 + Math.random() * 26) * road.scale;

      if (this.acquireTraffic(kind, lane, yOffset, road, diff.baseRoadSpeed)) {
        blockedInBand.add(lane);
        spawnedInWave++;
      }
    }

    this.wavesSincePowerup++;
  }

  private isLaneClearForSpawn(lane: number, road: RoadMetrics): boolean {
    const minClearY = 235 * road.scale;
    for (const car of this.trafficPool) {
      if (!car.active) continue;
      if (car.lane !== lane && car.targetLane !== lane) continue;
      if (car.y < minClearY) {
        return false;
      }
    }
    return true;
  }

  private pickVehicleKind(diff: DifficultyState): TrafficKind {
    const r = Math.random();
    if (r < diff.sportsChance) return 'sports';
    if (r < diff.sportsChance + diff.truckChance) return 'truck';
    return 'sedan';
  }

  private acquireTraffic(
    kind: TrafficKind,
    lane: number,
    y: number,
    road: RoadMetrics,
    baseRoadSpeed: number
  ): boolean {
    for (const car of this.trafficPool) {
      if (!car.active) {
        car.spawn(kind, lane, y, road, baseRoadSpeed);
        return true;
      }
    }
    return false;
  }

  private spawnCollectible(road: RoadMetrics, playerHasShield: boolean): void {
    const candidateLanes = [this.safeLane];
    for (let i = 0; i < road.laneCount; i++) {
      if (i !== this.safeLane) candidateLanes.push(i);
    }

    let targetLane = -1;
    for (const lane of candidateLanes) {
      if (this.isLaneClearForCollectible(lane, road)) {
        targetLane = lane;
        break;
      }
    }
    if (targetLane === -1) return;

    let kind: CollectibleKind = 'coin';
    if (this.wavesSincePowerup >= 7) {
      const r = Math.random();
      if (!playerHasShield && r < 0.34) {
        kind = 'shield';
        this.wavesSincePowerup = 0;
      } else if (r < 0.65) {
        kind = 'nitro';
        this.wavesSincePowerup = 0;
      }
    }

    if (kind === 'coin') {
      const burstCount = Math.random() < 0.5 ? 3 : 2;
      for (let i = 0; i < burstCount; i++) {
        this.acquireCollectible('coin', targetLane, -45 * road.scale - i * 44 * road.scale, road);
      }
    } else {
      this.acquireCollectible(kind, targetLane, -55 * road.scale, road);
    }
  }

  private isLaneClearForCollectible(lane: number, road: RoadMetrics): boolean {
    const minClearY = 175 * road.scale;
    for (const car of this.trafficPool) {
      if (car.active && (car.lane === lane || car.targetLane === lane) && car.y < minClearY) {
        return false;
      }
    }
    for (const item of this.collectiblePool) {
      if (item.active && item.lane === lane && item.y < 140 * road.scale) {
        return false;
      }
    }
    return true;
  }

  private acquireCollectible(
    kind: CollectibleKind,
    lane: number,
    y: number,
    road: RoadMetrics
  ): boolean {
    for (const item of this.collectiblePool) {
      if (!item.active) {
        item.spawn(kind, lane, y, road);
        return true;
      }
    }
    return false;
  }
}
