import {
  ALLOY_OPTIONS,
  AVATAR_OPTIONS,
  CAR_STYLES,
  type AlloyOption,
  type CarStyle,
  type RaceHudState,
  type Rect,
  type RemoteRacerSpec,
  type RoadMetrics,
} from '../types';
import { getForgivingRect, rectsOverlap } from '../engine/Collision';
import { getNitroCylinderCount } from '../ui/CarPreviewSvg';
import type { RemoteRaceStatePacket } from '../net/MultiplayerManager';

/**
 * Live Remote Friend Car rendered on the highway during an Online 2-Player Race.
 * - Interpolates smoothly at 60 FPS from ~25 Hz WebRTC network snapshots.
 * - Renders the friend's exact custom car shape, gradient paint, alloys, and rear NOS cylinders!
 * - NEVER crashes into the local player (passes smoothly with subtle ghost shimmer if overlapping).
 */
export class RemoteRivalCar {
  active = false;
  finishDistanceM = 2000;
  playerDistanceM = 0;

  // Smoothed visual state
  x = 0;
  y = 0;
  width = 60;
  height = 112;
  tilt = 0;
  distanceM = 0;
  nitroActive = false;
  braking = false;
  staggered = false;

  // Target network state for interpolation
  private targetXRatio = 0.625;
  private targetDistanceM = 0;
  private targetTilt = 0;
  private spec: RemoteRacerSpec | null = null;
  private style: CarStyle = CAR_STYLES[0];
  private alloy: AlloyOption = ALLOY_OPTIONS[0];
  private avatarIcon = '🏎';
  private finishGateY: number | null = null;
  private overlappingPlayer = false;

  start(spec: RemoteRacerSpec, finishDistanceM: number, road: RoadMetrics): void {
    this.active = true;
    this.spec = spec;
    this.finishDistanceM = finishDistanceM;
    this.style = CAR_STYLES.find((c) => c.id === spec.carId) ?? CAR_STYLES[0];
    this.alloy = ALLOY_OPTIONS.find((a) => a.id === spec.alloyId) ?? ALLOY_OPTIONS[0];
    this.avatarIcon = AVATAR_OPTIONS.find((a) => a.id === spec.avatarId)?.icon ?? '🏎';

    this.syncDimensions(road);
    this.playerDistanceM = 0;
    this.distanceM = 0;
    this.targetDistanceM = 0;
    this.targetXRatio = 0.625;
    this.targetTilt = 0;
    this.tilt = 0;
    this.nitroActive = false;
    this.braking = false;
    this.staggered = false;
    this.finishGateY = null;
    this.overlappingPlayer = false;

    const minX = road.roadLeft + this.width * 0.55;
    const maxX = road.roadRight - this.width * 0.55;
    this.x = minX + (maxX - minX) * this.targetXRatio;
    this.y = road.canvasHeight * 0.78;
  }

  stop(): void {
    this.active = false;
    this.spec = null;
    this.finishGateY = null;
  }

  getSpec(): RemoteRacerSpec | null {
    return this.spec;
  }

  applyNetworkState(packet: RemoteRaceStatePacket): void {
    if (!this.active) return;
    this.targetXRatio = Math.max(0, Math.min(1, packet.xRatio));
    this.targetDistanceM = Math.max(0, packet.distanceM);
    this.targetTilt = packet.tilt;
    this.nitroActive = packet.nitroActive;
    this.braking = packet.braking;
    this.staggered = packet.staggered;
  }

  syncDimensions(road: RoadMetrics): void {
    this.width = Math.round(Math.max(54 * road.scale, road.laneWidth * 0.6));
    this.height = Math.round(this.width * 1.88);
  }

  /**
   * Advances local player race distance and smoothly interpolates remote friend car.
   * Returns true if the LOCAL player just crossed the Finish Line.
   */
  update(
    dt: number,
    playerSpeedKmh: number,
    roadSpeedPxPerSec: number,
    playerX: number,
    playerY: number,
    playerBox: Rect,
    road: RoadMetrics
  ): boolean {
    if (!this.active) return false;

    const playerMps = Math.max(0, playerSpeedKmh / 3.6);
    this.playerDistanceM += playerMps * dt;

    // Silky smooth interpolation toward friend's latest network snapshot
    const lerp = Math.min(1, dt * 14);
    this.distanceM += (this.targetDistanceM - this.distanceM) * lerp;
    this.tilt += (this.targetTilt - this.tilt) * lerp;

    const minX = road.roadLeft + this.width * 0.55;
    const maxX = road.roadRight - this.width * 0.55;
    const targetX = minX + (maxX - minX) * this.targetXRatio;
    this.x += (targetX - this.x) * lerp;

    const pxPerMeter = 11.5 * road.scale;
    this.y = playerY - (this.distanceM - this.playerDistanceM) * pxPerMeter;

    // Ghost shimmer check (never collides!)
    const remoteBox = getForgivingRect(this.x, this.y, this.width, this.height, 0.14);
    this.overlappingPlayer =
      Math.abs(this.x - playerX) < this.width &&
      Math.abs(this.y - playerY) < this.height &&
      rectsOverlap(remoteBox, playerBox);

    // Spawn Finish Line Arch Gate near finishDistanceM
    if (this.finishGateY === null && this.playerDistanceM >= this.finishDistanceM - 65) {
      this.finishGateY = -40 * road.scale;
    }
    if (this.finishGateY !== null) {
      this.finishGateY += roadSpeedPxPerSec * dt;
    }

    return this.playerDistanceM >= this.finishDistanceM;
  }

  getHudState(): RaceHudState | null {
    if (!this.active || !this.spec) return null;
    const gap = Math.round(this.playerDistanceM - this.distanceM);
    return {
      playerDistanceM: Math.min(this.finishDistanceM, Math.round(this.playerDistanceM)),
      rivalDistanceM: Math.min(this.finishDistanceM, Math.round(this.distanceM)),
      finishDistanceM: this.finishDistanceM,
      playerRank: this.playerDistanceM >= this.distanceM ? 1 : 2,
      gapMeters: gap,
      rivalLabel: this.spec.name,
      rivalIcon: this.avatarIcon,
    };
  }

  drawFinishGate(ctx: CanvasRenderingContext2D, road: RoadMetrics): void {
    if (!this.active || this.finishGateY === null) return;

    const y = this.finishGateY;
    const tileSize = 14 * road.scale;
    const cols = Math.ceil(road.roadWidth / tileSize);

    ctx.save();
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.92)';
        const tx = road.roadLeft + col * tileSize;
        const tw = Math.min(tileSize, road.roadRight - tx);
        ctx.fillRect(tx, y + row * tileSize * 0.65, tw, tileSize * 0.65);
      }
    }

    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(road.roadLeft - 8, y - 8 * road.scale, road.roadWidth + 16, 6 * road.scale);

    const pillW = Math.min(road.roadWidth * 0.74, 240 * road.scale);
    const pillH = 26 * road.scale;
    const cx = road.roadLeft + road.roadWidth * 0.5;
    ctx.fillStyle = 'rgba(5, 8, 22, 0.94)';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, y - pillH - 8 * road.scale, pillW, pillH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ecfeff';
    ctx.font = `900 ${Math.round(13 * road.scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏆 2P FINISH LINE', cx, y - pillH * 0.5 - 8 * road.scale);
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, road: RoadMetrics): void {
    if (!this.active || !this.spec) return;

    const friendLabel = `${this.avatarIcon} ${this.spec.name}`;

    // Off-screen ahead pointer
    if (this.y < -this.height * 0.6) {
      const leadM = Math.max(1, Math.round(this.distanceM - this.playerDistanceM));
      this.drawEdgePointer(ctx, road, true, `${friendLabel} +${leadM}m ▲`);
      return;
    }

    // Off-screen behind pointer
    if (this.y > road.canvasHeight + this.height * 0.6) {
      const trailM = Math.max(1, Math.round(this.playerDistanceM - this.distanceM));
      this.drawEdgePointer(ctx, road, false, `${friendLabel} -${trailM}m ▼`);
      return;
    }

    const w = this.width;
    const h = this.height;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const p = this.spec.paint;
    const s = this.style;

    ctx.save();
    if (this.overlappingPlayer || this.staggered) {
      ctx.globalAlpha = this.staggered ? 0.5 : 0.68;
    }
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);

    // Underglow
    ctx.save();
    ctx.shadowColor = p.accent;
    ctx.shadowBlur = this.nitroActive ? 28 : 18;
    ctx.fillStyle = `${p.accent}33`;
    this.roundRect(ctx, -hw - 3, -hh - 2, w + 6, h + 4, w * 0.28);
    ctx.fill();
    ctx.restore();

    // Tires with friend's alloy rim lip
    const tireW = w * 0.16;
    const tireH = h * 0.19;
    const tirePos: [number, number, boolean][] = [
      [-hw - tireW * 0.3, -hh + h * 0.14, true],
      [hw - tireW * 0.7, -hh + h * 0.14, false],
      [-hw - tireW * 0.3, hh - h * 0.33, true],
      [hw - tireW * 0.7, hh - h * 0.33, false],
    ];
    for (const [tx, ty, isLeft] of tirePos) {
      ctx.fillStyle = '#070910';
      this.roundRect(ctx, tx, ty, tireW, tireH, 3);
      ctx.fill();
      ctx.fillStyle = this.alloy.lipColor;
      ctx.fillRect(isLeft ? tx + 0.8 : tx + tireW - 2.6, ty + tireH * 0.18, 1.8, tireH * 0.64);
    }

    // Friend's custom gradient body
    const rad = ((p.gradientAngle - 90) * Math.PI) / 180;
    const gx = Math.cos(rad) * hw * 1.15;
    const gy = Math.sin(rad) * hh * 1.15;
    const grad = ctx.createLinearGradient(-gx, -gy, gx, gy);
    grad.addColorStop(0, p.secondary);
    grad.addColorStop(0.45, p.primary);
    grad.addColorStop(0.85, p.secondary);
    grad.addColorStop(1, '#0b1120');

    ctx.fillStyle = grad;
    this.roundRect(ctx, -hw, -hh, w, h, w * 0.28);
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.7;
    ctx.stroke();

    // Cabin glass
    ctx.fillStyle = s.windshield;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.62, -hh * 0.24);
    ctx.lineTo(hw * 0.62, -hh * 0.24);
    ctx.lineTo(hw * 0.52, hh * 0.38);
    ctx.lineTo(-hw * 0.52, hh * 0.38);
    ctx.closePath();
    ctx.fill();

    // Friend's visible rear Nitro cylinders
    const tankCount = getNitroCylinderCount(this.spec.nitroLevel);
    const tankW = Math.max(4.5, w * 0.115);
    const tankH = h * 0.12;
    const spacing = tankCount >= 4 ? tankW * 1.25 : tankW * 1.45;
    const startX = -((tankCount - 1) * spacing) * 0.5;
    ctx.fillStyle = '#38bdf8';
    for (let i = 0; i < tankCount; i++) {
      this.roundRect(ctx, startX + i * spacing - tankW * 0.5, hh * 0.43, tankW, tankH, 2.2);
      ctx.fill();
    }

    // Spoiler & taillights
    ctx.fillStyle = '#090d1a';
    this.roundRect(ctx, -hw * 0.9, hh - h * 0.13, w * 0.9, h * 0.075, 2.5);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = '#ff1744';
    ctx.shadowBlur = this.braking ? 26 : 12;
    ctx.fillStyle = this.braking ? '#ff1744' : '#ff2a6d';
    this.roundRect(ctx, -hw * 0.76, hh - h * 0.05, w * 0.76, h * 0.042, 2);
    ctx.fill();
    ctx.restore();

    // Nitro flames
    if (this.nitroActive) {
      const flameLen = h * (0.4 + Math.random() * 0.2);
      const fg = ctx.createLinearGradient(0, hh, 0, hh + flameLen);
      fg.addColorStop(0, '#ffffff');
      fg.addColorStop(0.35, '#38bdf8');
      fg.addColorStop(1, 'rgba(168,85,247,0)');
      ctx.fillStyle = fg;
      for (const ox of [-hw * 0.32, hw * 0.32]) {
        ctx.beginPath();
        ctx.moveTo(ox - w * 0.09, hh);
        ctx.lineTo(ox, hh + flameLen);
        ctx.lineTo(ox + w * 0.09, hh);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();

    // Floating Friend Name + Avatar badge above their car
    ctx.save();
    const tagY = this.y - hh - 17 * road.scale;
    ctx.font = `900 ${Math.round(10.5 * road.scale)}px "Segoe UI", system-ui, sans-serif`;
    const textW = ctx.measureText(friendLabel).width;
    const tagW = Math.max(54 * road.scale, textW + 18 * road.scale);
    const tagH = 19 * road.scale;

    ctx.fillStyle = 'rgba(10, 15, 34, 0.92)';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(this.x - tagW * 0.5, tagY - tagH * 0.5, tagW, tagH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(friendLabel, this.x, tagY);
    ctx.restore();
  }

  private drawEdgePointer(
    ctx: CanvasRenderingContext2D,
    road: RoadMetrics,
    isTop: boolean,
    label: string
  ): void {
    ctx.save();
    ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
    const w = Math.max(108, ctx.measureText(label).width + 20);
    const h = 23;
    const px = Math.max(road.roadLeft + w * 0.5 + 6, Math.min(road.roadRight - w * 0.5 - 6, this.x));
    const py = isTop ? 108 : road.canvasHeight - 86;

    ctx.fillStyle = 'rgba(10, 15, 34, 0.92)';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(px - w * 0.5, py - h * 0.5, w, h, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px, py);
    ctx.restore();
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
