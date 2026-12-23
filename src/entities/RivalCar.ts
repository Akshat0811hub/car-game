import type { RaceHudState, Rect, RoadMetrics } from '../types';
import { getForgivingRect, rectsOverlap } from '../engine/Collision';
import type { TrafficCar } from './TrafficCar';

export const AI_RACE_FINISH_M = 2000;

/**
 * Autonomous AI Rival Racer for "VS COMPUTER" mode.
 * - Races the player to a 2,000m Finish Line through live highway traffic.
 * - Actively scans lanes and steers cleanly around traffic cars.
 * - NEVER crashes into the player car (passes smoothly with subtle ghost shimmer if overlapping).
 * - Renders visibly on the highway with a clear "🤖 AI" badge and off-screen distance pointers.
 */
export class RivalCar {
  active = false;
  x = 0;
  y = 0;
  vx = 0;
  width = 60;
  height = 112;
  tilt = 0;

  distanceM = 0;
  playerDistanceM = 0;
  speedKmh = 150;
  nitroActive = false;
  staggerTimer = 0;

  private targetLane = 2;
  private nitroTimer = 0;
  private nitroCooldown = 4.5;
  private laneDecisionTimer = 0;
  private finishGateY: number | null = null;
  private overlappingPlayer = false;

  reset(road: RoadMetrics, enabled: boolean): void {
    this.active = enabled;
    this.syncDimensions(road);
    this.targetLane = 2;
    this.x = road.roadLeft + (this.targetLane + 0.5) * road.laneWidth;
    this.y = road.canvasHeight * 0.78;
    this.vx = 0;
    this.tilt = 0;
    this.distanceM = 0;
    this.playerDistanceM = 0;
    this.speedKmh = 148;
    this.nitroActive = false;
    this.staggerTimer = 0;
    this.nitroTimer = 0;
    this.nitroCooldown = 4.2 + Math.random() * 2.5;
    this.laneDecisionTimer = 0.2;
    this.finishGateY = null;
    this.overlappingPlayer = false;
  }

  syncDimensions(road: RoadMetrics): void {
    this.width = Math.round(Math.max(54 * road.scale, road.laneWidth * 0.6));
    this.height = Math.round(this.width * 1.88);
    if (!this.active) return;
    const minX = road.roadLeft + this.width * 0.55;
    const maxX = road.roadRight - this.width * 0.55;
    this.x = Math.max(minX, Math.min(maxX, this.x));
  }

  /**
   * Advances both player & AI race distances, AI traffic-dodging steering,
   * and returns race winner ('player' | 'ai' | null).
   */
  update(
    dt: number,
    baseCruisingKmh: number,
    playerSpeedKmh: number,
    roadSpeedPxPerSec: number,
    playerX: number,
    playerY: number,
    playerBox: Rect,
    trafficPool: readonly TrafficCar[],
    road: RoadMetrics
  ): 'player' | 'ai' | null {
    if (!this.active) return null;

    // 1. Advance player's distance in meters
    const playerMps = Math.max(10, playerSpeedKmh / 3.6);
    this.playerDistanceM += playerMps * dt;

    // 2. AI Nitro burst logic
    if (this.staggerTimer > 0) {
      this.staggerTimer = Math.max(0, this.staggerTimer - dt);
      this.nitroActive = false;
    } else if (this.nitroTimer > 0) {
      this.nitroTimer = Math.max(0, this.nitroTimer - dt);
      this.nitroActive = this.nitroTimer > 0;
    } else {
      this.nitroCooldown -= dt;
      if (this.nitroCooldown <= 0) {
        this.nitroTimer = 1.9 + Math.random() * 1.1;
        this.nitroActive = true;
        this.nitroCooldown = 5.5 + Math.random() * 3.5;
      }
    }

    // 3. Fair, exciting AI speed pacing (competitive but very beatable with smart Nitro & clean weaving!)
    const gap = this.playerDistanceM - this.distanceM; // >0 means player is ahead
    const rubberBandKmh = Math.max(-18, Math.min(26, gap * 0.32));
    let targetKmh = baseCruisingKmh * 1.04 + rubberBandKmh + (this.nitroActive ? 42 : 0);
    if (this.staggerTimer > 0) {
      targetKmh *= 0.58;
    }
    this.speedKmh += (targetKmh - this.speedKmh) * Math.min(1, dt * 4.5);

    const rivalMps = Math.max(12, this.speedKmh / 3.6);
    this.distanceM += rivalMps * dt;

    // 4. Compute on-screen Y relative to the player car!
    const pxPerMeter = 11.5 * road.scale;
    const targetY = playerY - (this.distanceM - this.playerDistanceM) * pxPerMeter;
    this.y = targetY;

    // 5. AI Traffic-Dodging Brain: scan upcoming traffic & choose cleanest lane
    this.laneDecisionTimer -= dt;
    if (this.laneDecisionTimer <= 0) {
      this.laneDecisionTimer = 0.14;
      this.targetLane = this.chooseBestLane(trafficPool, road);
    }

    const desiredX = road.roadLeft + (this.targetLane + 0.5) * road.laneWidth;
    const dx = desiredX - this.x;
    const maxVx = 460 * road.scale;
    const desiredVx = Math.max(-maxVx, Math.min(maxVx, dx * 7.5));
    this.vx += (desiredVx - this.vx) * Math.min(1, dt * 12);
    this.x += this.vx * dt;

    const minX = road.roadLeft + this.width * 0.55;
    const maxX = road.roadRight - this.width * 0.55;
    this.x = Math.max(minX, Math.min(maxX, this.x));

    const targetTilt = (this.vx / Math.max(1, maxVx)) * 0.15;
    this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 14);

    // 6. Check if AI clipped traffic (only when on screen — brief realistic slowdown, never kills player!)
    const aiBox = this.getHitbox();
    if (this.y > -this.height && this.y < road.canvasHeight + this.height && this.staggerTimer <= 0) {
      for (const car of trafficPool) {
        if (!car.active) continue;
        if (rectsOverlap(aiBox, car.getHitbox())) {
          this.staggerTimer = 0.65;
          // Nudge away from traffic car laterally so AI recovers cleanly
          this.targetLane = this.chooseBestLane(trafficPool, road);
          break;
        }
      }
    }

    // 7. Check overlap with player strictly for visual ghost shimmer (ZERO collision damage!)
    this.overlappingPlayer =
      Math.abs(this.x - playerX) < this.width * 0.95 &&
      Math.abs(this.y - playerY) < this.height * 0.95 &&
      rectsOverlap(aiBox, playerBox);

    // 8. Spawn visible Finish Line Arch Gate near 2,000m
    if (this.finishGateY === null && this.playerDistanceM >= AI_RACE_FINISH_M - 65) {
      this.finishGateY = -40 * road.scale;
    }
    if (this.finishGateY !== null) {
      this.finishGateY += roadSpeedPxPerSec * dt;
    }

    // 9. Determine winner!
    if (this.playerDistanceM >= AI_RACE_FINISH_M) {
      return 'player';
    }
    if (this.distanceM >= AI_RACE_FINISH_M) {
      return 'ai';
    }
    return null;
  }

  getHudState(): RaceHudState | null {
    if (!this.active) return null;
    const gap = Math.round(this.playerDistanceM - this.distanceM);
    return {
      playerDistanceM: Math.min(AI_RACE_FINISH_M, Math.round(this.playerDistanceM)),
      rivalDistanceM: Math.min(AI_RACE_FINISH_M, Math.round(this.distanceM)),
      finishDistanceM: AI_RACE_FINISH_M,
      playerRank: this.playerDistanceM >= this.distanceM ? 1 : 2,
      gapMeters: gap,
    };
  }

  getHitbox(): Rect {
    return getForgivingRect(this.x, this.y, this.width, this.height, 0.14);
  }

  drawFinishGate(ctx: CanvasRenderingContext2D, road: RoadMetrics): void {
    if (!this.active || this.finishGateY === null) return;

    const y = this.finishGateY;
    const tileSize = 14 * road.scale;
    const cols = Math.ceil(road.roadWidth / tileSize);

    ctx.save();
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(15,23,42,0.9)';
        const tx = road.roadLeft + col * tileSize;
        const tw = Math.min(tileSize, road.roadRight - tx);
        ctx.fillRect(tx, y + row * tileSize * 0.65, tw, tileSize * 0.65);
      }
    }

    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(road.roadLeft - 8, y - 8 * road.scale, road.roadWidth + 16, 6 * road.scale);

    const pillW = Math.min(road.roadWidth * 0.72, 230 * road.scale);
    const pillH = 26 * road.scale;
    const cx = road.roadLeft + road.roadWidth * 0.5;
    ctx.fillStyle = 'rgba(5, 8, 22, 0.94)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, y - pillH - 8 * road.scale, pillW, pillH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fef08a';
    ctx.font = `900 ${Math.round(13 * road.scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏆 RACE FINISH LINE', cx, y - pillH * 0.5 - 8 * road.scale);
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, road: RoadMetrics): void {
    if (!this.active) return;

    // Off-screen ahead pointer
    if (this.y < -this.height * 0.6) {
      const leadM = Math.max(1, Math.round(this.distanceM - this.playerDistanceM));
      this.drawEdgePointer(ctx, road, true, `🤖 AI +${leadM}m ▲`);
      return;
    }

    // Off-screen behind pointer
    if (this.y > road.canvasHeight + this.height * 0.6) {
      const trailM = Math.max(1, Math.round(this.playerDistanceM - this.distanceM));
      this.drawEdgePointer(ctx, road, false, `🤖 AI -${trailM}m ▼`);
      return;
    }

    const w = this.width;
    const h = this.height;
    const hw = w * 0.5;
    const hh = h * 0.5;

    ctx.save();
    if (this.overlappingPlayer) {
      // Clear visual cue that AI & Player safely phase without crashing
      ctx.globalAlpha = 0.68;
    }

    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);

    // Headlight cone
    const beamLen = h * 1.9;
    const beamGrad = ctx.createLinearGradient(0, -hh, 0, -hh - beamLen);
    beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
    beamGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.65, -hh + 6);
    ctx.lineTo(-hw * 1.85, -hh - beamLen);
    ctx.lineTo(hw * 1.85, -hh - beamLen);
    ctx.lineTo(hw * 0.65, -hh + 6);
    ctx.closePath();
    ctx.fill();

    // Neon orange/amber underglow aura
    ctx.save();
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = this.nitroActive ? 30 : 18;
    ctx.fillStyle = 'rgba(249, 115, 22, 0.25)';
    this.roundRect(ctx, -hw - 3, -hh - 2, w + 6, h + 4, w * 0.3);
    ctx.fill();
    ctx.restore();

    // Tires
    const tireW = w * 0.16;
    const tireH = h * 0.19;
    ctx.fillStyle = '#070910';
    this.roundRect(ctx, -hw - tireW * 0.3, -hh + h * 0.14, tireW, tireH, 3);
    ctx.fill();
    this.roundRect(ctx, hw - tireW * 0.7, -hh + h * 0.14, tireW, tireH, 3);
    ctx.fill();
    this.roundRect(ctx, -hw - tireW * 0.3, hh - h * 0.33, tireW, tireH, 3);
    ctx.fill();
    this.roundRect(ctx, hw - tireW * 0.7, hh - h * 0.33, tireW, tireH, 3);
    ctx.fill();

    // Side mirrors
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.ellipse(-hw - w * 0.05, -hh + h * 0.34, w * 0.07, h * 0.025, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(hw + w * 0.05, -hh + h * 0.34, w * 0.07, h * 0.025, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Sleek cyber-orange / crimson metallic rival chassis
    const bodyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    bodyGrad.addColorStop(0, '#fde047');
    bodyGrad.addColorStop(0.35, '#f97316');
    bodyGrad.addColorStop(0.75, '#dc2626');
    bodyGrad.addColorStop(1, '#1e1b4b');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw * 0.84, -hh * 0.72);
    ctx.lineTo(hw, -hh * 0.08);
    ctx.lineTo(hw * 0.94, hh * 0.82);
    ctx.lineTo(hw * 0.65, hh);
    ctx.lineTo(-hw * 0.65, hh);
    ctx.lineTo(-hw * 0.94, hh * 0.82);
    ctx.lineTo(-hw, -hh * 0.08);
    ctx.lineTo(-hw * 0.84, -hh * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Dark tinted cockpit
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.6, -hh * 0.24);
    ctx.lineTo(hw * 0.6, -hh * 0.24);
    ctx.lineTo(hw * 0.5, hh * 0.38);
    ctx.lineTo(-hw * 0.5, hh * 0.38);
    ctx.closePath();
    ctx.fill();

    // Twin AI Nitro tanks on rear deck
    ctx.fillStyle = '#fb923c';
    this.roundRect(ctx, -w * 0.17, hh * 0.44, w * 0.12, h * 0.12, 3);
    ctx.fill();
    this.roundRect(ctx, w * 0.05, hh * 0.44, w * 0.12, h * 0.12, 3);
    ctx.fill();

    // Rear spoiler & glowing LED taillights
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.2;
    this.roundRect(ctx, -hw * 0.9, hh - h * 0.135, w * 0.9, h * 0.075, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#fb923c';
    this.roundRect(ctx, -hw * 0.76, hh - h * 0.05, w * 0.76, h * 0.04, 2);
    ctx.fill();
    ctx.restore();

    // AI Nitro Flames
    if (this.nitroActive) {
      const flicker = 0.8 + Math.random() * 0.45;
      const flameLen = h * 0.42 * flicker;
      const flameGrad = ctx.createLinearGradient(0, hh, 0, hh + flameLen);
      flameGrad.addColorStop(0, '#ffffff');
      flameGrad.addColorStop(0.35, '#fde047');
      flameGrad.addColorStop(0.75, '#f97316');
      flameGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = flameGrad;
      for (const offset of [-hw * 0.3, hw * 0.3]) {
        ctx.beginPath();
        ctx.moveTo(offset - w * 0.09, hh);
        ctx.lineTo(offset, hh + flameLen);
        ctx.lineTo(offset + w * 0.09, hh);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();

    // Floating crisp "🤖 AI" tag above the rival car so it never looks like normal traffic
    ctx.save();
    const tagY = this.y - hh - 16 * road.scale;
    const tagW = 46 * road.scale;
    const tagH = 18 * road.scale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(this.x - tagW * 0.5, tagY - tagH * 0.5, tagW, tagH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.round(10 * road.scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🤖 AI', this.x, tagY);
    ctx.restore();
  }

  private drawEdgePointer(
    ctx: CanvasRenderingContext2D,
    road: RoadMetrics,
    isTop: boolean,
    label: string
  ): void {
    ctx.save();
    const px = Math.max(road.roadLeft + 52, Math.min(road.roadRight - 52, this.x));
    const py = isTop ? 108 : road.canvasHeight - 86;
    const w = 96;
    const h = 22;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(px - w * 0.5, py - h * 0.5, w, h, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px, py);
    ctx.restore();
  }

  private chooseBestLane(trafficPool: readonly TrafficCar[], road: RoadMetrics): number {
    let bestLane = this.targetLane;
    let bestScore = -Infinity;

    for (let lane = 0; lane < road.laneCount; lane++) {
      let minClearance = 900 * road.scale;

      for (const car of trafficPool) {
        if (!car.active) continue;
        if (car.lane !== lane && car.targetLane !== lane) continue;
        // Distance ahead of AI car (car.y < this.y means ahead on screen)
        const dyAhead = this.y - car.y;
        if (dyAhead > -this.height * 0.9 && dyAhead < minClearance) {
          minClearance = dyAhead;
        }
      }

      // Slightly prefer staying in current lane or adjacent lane to avoid jittery zig-zagging
      const laneMovePenalty = Math.abs(lane - this.targetLane) * 35 * road.scale;
      const score = minClearance - laneMovePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestLane = lane;
      }
    }

    return bestLane;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
