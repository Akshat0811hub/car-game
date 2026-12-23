import { CAREER_LEVELS, type LevelDefinition, type MissionHudState, type RoadMetrics } from '../types';

export interface MissionUpdateResult {
  checkpointCrossed: { index: number; total: number } | null;
  completed: boolean;
  failedReason: string | null;
}

/**
 * Tracks active Career Level mission objectives (Checkpoints, Timed Coins,
 * Close Calls, High-Speed Checkpoints, and Hybrid Boss Runs) and renders
 * glowing physical Checkpoint Gates directly onto the highway.
 */
export class MissionSystem {
  private level: LevelDefinition | null = null;
  private distanceM = 0;
  private checkpointsCrossed = 0;
  private coinsCollected = 0;
  private nearMisses = 0;
  private speedTargetHit = false;
  private timeLeftSec: number | null = null;
  private completed = false;
  private failed = false;

  // Visual checkpoint gate Y position on screen (null when not visible yet)
  private activeGateY: number | null = null;
  private activeGateNumber = 0;
  private gatePassedFlash = 0;

  startLevel(levelId: number | null): void {
    this.distanceM = 0;
    this.checkpointsCrossed = 0;
    this.coinsCollected = 0;
    this.nearMisses = 0;
    this.speedTargetHit = false;
    this.completed = false;
    this.failed = false;
    this.activeGateY = null;
    this.activeGateNumber = 0;
    this.gatePassedFlash = 0;

    if (levelId === null) {
      this.level = null;
      this.timeLeftSec = null;
      return;
    }

    const def = CAREER_LEVELS.find((l) => l.id === levelId) ?? CAREER_LEVELS[0];
    this.level = def;
    this.timeLeftSec = typeof def.timeLimitSec === 'number' ? def.timeLimitSec : null;
  }

  getActiveLevel(): LevelDefinition | null {
    return this.level;
  }

  recordCoins(count: number): void {
    if (!this.level || this.completed || this.failed) return;
    this.coinsCollected += count;
  }

  recordNearMiss(): void {
    if (!this.level || this.completed || this.failed) return;
    this.nearMisses += 1;
  }

  update(
    dt: number,
    roadSpeedPxPerSec: number,
    speedKmh: number,
    playerY: number,
    road: RoadMetrics
  ): MissionUpdateResult {
    const res: MissionUpdateResult = {
      checkpointCrossed: null,
      completed: false,
      failedReason: null,
    };

    if (!this.level || this.completed || this.failed) {
      return res;
    }

    if (this.gatePassedFlash > 0) {
      this.gatePassedFlash = Math.max(0, this.gatePassedFlash - dt * 2.5);
    }

    // Track speed target if required
    if (this.level.targetSpeedKmh && speedKmh >= this.level.targetSpeedKmh) {
      this.speedTargetHit = true;
    }

    // Advance distance in meters (calibrated so ~180 km/h ≈ 50 m/s)
    const metersPerSec = Math.max(12, speedKmh / 3.6);
    this.distanceM += metersPerSec * dt;

    // Checkpoint gate logic
    const targetCp = this.level.targetCheckpoints ?? 0;
    const spacingM = this.level.checkpointSpacingM ?? 450;
    if (targetCp > 0 && this.checkpointsCrossed < targetCp) {
      const nextCpIndex = this.checkpointsCrossed + 1;
      const nextCpDistance = nextCpIndex * spacingM;

      // Spawn the visible checkpoint gate at top of screen shortly before reaching it
      if (this.activeGateY === null && this.distanceM >= nextCpDistance - 55) {
        this.activeGateY = -40 * road.scale;
        this.activeGateNumber = nextCpIndex;
      }

      if (this.activeGateY !== null) {
        this.activeGateY += roadSpeedPxPerSec * dt;
        if (this.activeGateY >= playerY - 12 * road.scale) {
          this.checkpointsCrossed = nextCpIndex;
          this.activeGateY = null;
          this.gatePassedFlash = 1;
          res.checkpointCrossed = { index: this.checkpointsCrossed, total: targetCp };
        }
      }
    }

    // Countdown timer check
    if (this.timeLeftSec !== null) {
      this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    }

    // Evaluate completion
    if (this.isObjectiveMet()) {
      this.completed = true;
      res.completed = true;
      return res;
    }

    // Evaluate timeout failure
    if (this.timeLeftSec !== null && this.timeLeftSec <= 0) {
      this.failed = true;
      res.failedReason = 'TIME UP! MISSION FAILED';
      return res;
    }

    return res;
  }

  getHudState(): MissionHudState | null {
    if (!this.level) return null;
    const lvl = this.level;
    let progressText = '';
    let progressRatio = 0;

    if (lvl.kind === 'checkpoints' && lvl.targetCheckpoints) {
      const spacing = lvl.checkpointSpacingM ?? 450;
      const totalM = lvl.targetCheckpoints * spacing;
      progressRatio = Math.min(1, this.distanceM / Math.max(1, totalM));
      progressText = `🏁 CHECKPOINTS: ${this.checkpointsCrossed} / ${lvl.targetCheckpoints}`;
    } else if (lvl.kind === 'coins_timed' && lvl.targetCoins) {
      progressRatio = Math.min(1, this.coinsCollected / lvl.targetCoins);
      progressText = `● COINS: ${Math.min(this.coinsCollected, lvl.targetCoins)} / ${lvl.targetCoins}`;
    } else if (lvl.kind === 'near_misses' && lvl.targetNearMisses) {
      progressRatio = Math.min(1, this.nearMisses / lvl.targetNearMisses);
      progressText = `⚡ CLOSE CALLS: ${Math.min(this.nearMisses, lvl.targetNearMisses)} / ${lvl.targetNearMisses}`;
    } else if (lvl.kind === 'speed_checkpoints' && lvl.targetCheckpoints && lvl.targetSpeedKmh) {
      const cpRatio = this.checkpointsCrossed / lvl.targetCheckpoints;
      progressRatio = Math.min(1, cpRatio * 0.75 + (this.speedTargetHit ? 0.25 : 0));
      const spdMark = this.speedTargetHit ? '✓' : '○';
      progressText = `🏁 CP ${this.checkpointsCrossed}/${lvl.targetCheckpoints} • ${spdMark} ${lvl.targetSpeedKmh} KM/H`;
    } else if (lvl.kind === 'hybrid' && lvl.targetNearMisses && lvl.targetCoins) {
      const r1 = Math.min(1, this.nearMisses / lvl.targetNearMisses);
      const r2 = Math.min(1, this.coinsCollected / lvl.targetCoins);
      progressRatio = (r1 + r2) * 0.5;
      progressText = `⚡ ${Math.min(this.nearMisses, lvl.targetNearMisses)}/${lvl.targetNearMisses} CALLS • ● ${Math.min(this.coinsCollected, lvl.targetCoins)}/${lvl.targetCoins} COINS`;
    }

    return {
      active: true,
      levelId: lvl.id,
      title: `LVL ${lvl.id}: ${lvl.title}`,
      progressText,
      progressRatio,
      timeLeftSec: this.timeLeftSec,
      urgent: this.timeLeftSec !== null && this.timeLeftSec <= 10,
    };
  }

  drawCheckpointGate(ctx: CanvasRenderingContext2D, road: RoadMetrics): void {
    if (!this.level) return;

    // Subtle green flash across screen when crossing a checkpoint
    if (this.gatePassedFlash > 0.02) {
      ctx.save();
      ctx.fillStyle = `rgba(52, 211, 153, ${(this.gatePassedFlash * 0.16).toFixed(3)})`;
      ctx.fillRect(road.roadLeft, 0, road.roadWidth, road.canvasHeight);
      ctx.restore();
    }

    if (this.activeGateY === null) return;

    const y = this.activeGateY;
    const isFinal = this.activeGateNumber === (this.level.targetCheckpoints ?? 1);
    const mainColor = isFinal ? '#fbbf24' : '#34d399';
    const label = isFinal
      ? '🏆 FINISH LINE'
      : `🏁 CHECKPOINT ${this.activeGateNumber} / ${this.level.targetCheckpoints}`;

    ctx.save();

    // Checkered road paint strip
    const tileSize = 14 * road.scale;
    const cols = Math.ceil(road.roadWidth / tileSize);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        const isLight = (row + col) % 2 === 0;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.85)' : 'rgba(15, 23, 42, 0.85)';
        const tx = road.roadLeft + col * tileSize;
        const tw = Math.min(tileSize, road.roadRight - tx);
        ctx.fillRect(tx, y + row * tileSize * 0.65, tw, tileSize * 0.65);
      }
    }

    // Glowing overhead neon checkpoint arch bar
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 22;
    ctx.fillStyle = mainColor;
    ctx.fillRect(road.roadLeft - 8, y - 8 * road.scale, road.roadWidth + 16, 6 * road.scale);

    // Side pylons
    ctx.fillRect(road.roadLeft - 10, y - 16 * road.scale, 8, 28 * road.scale);
    ctx.fillRect(road.roadRight + 2, y - 16 * road.scale, 8, 28 * road.scale);

    // Center holographic banner pill
    const pillW = Math.min(road.roadWidth * 0.72, 240 * road.scale);
    const pillH = 26 * road.scale;
    const cx = road.roadLeft + road.roadWidth * 0.5;
    ctx.fillStyle = 'rgba(5, 8, 22, 0.92)';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, y - pillH - 8 * road.scale, pillW, pillH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(13 * road.scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, y - pillH * 0.5 - 8 * road.scale);

    ctx.restore();
  }

  private isObjectiveMet(): boolean {
    if (!this.level) return false;
    const lvl = this.level;
    if (lvl.kind === 'checkpoints') {
      return this.checkpointsCrossed >= (lvl.targetCheckpoints ?? 1);
    }
    if (lvl.kind === 'coins_timed') {
      return this.coinsCollected >= (lvl.targetCoins ?? 1);
    }
    if (lvl.kind === 'near_misses') {
      return this.nearMisses >= (lvl.targetNearMisses ?? 1);
    }
    if (lvl.kind === 'speed_checkpoints') {
      return this.speedTargetHit && this.checkpointsCrossed >= (lvl.targetCheckpoints ?? 1);
    }
    if (lvl.kind === 'hybrid') {
      return (
        this.nearMisses >= (lvl.targetNearMisses ?? 1) &&
        this.coinsCollected >= (lvl.targetCoins ?? 1)
      );
    }
    return false;
  }
}
