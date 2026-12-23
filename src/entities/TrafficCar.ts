import type { Rect, RoadMetrics, TrafficKind } from '../types';
import { getForgivingRect, getNearMissRect } from '../engine/Collision';

interface Palette {
  body: string;
  trim: string;
  accent: string;
}

const SEDAN_PALETTES: readonly Palette[] = [
  { body: '#334155', trim: '#64748b', accent: '#94a3b8' },
  { body: '#1e3a5f', trim: '#3b82f6', accent: '#60a5fa' },
  { body: '#3f3f46', trim: '#a1a1aa', accent: '#e4e4e7' },
  { body: '#14532d', trim: '#22c55e', accent: '#4ade80' },
  { body: '#3b0764', trim: '#9333ea', accent: '#c084fc' },
];

const TRUCK_PALETTES: readonly Palette[] = [
  { body: '#1e293b', trim: '#475569', accent: '#f59e0b' },
  { body: '#312e81', trim: '#6366f1', accent: '#c084fc' },
  { body: '#3b1d2a', trim: '#9f1239', accent: '#fb7185' },
];

const SPORTS_PALETTES: readonly Palette[] = [
  { body: '#b91c1c', trim: '#ef4444', accent: '#fca5a5' },
  { body: '#c2410c', trim: '#f97316', accent: '#fdba74' },
  { body: '#86198f', trim: '#d946ef', accent: '#f0abfc' },
];

export type LaneChangeState = 'none' | 'signaling' | 'changing';

export class TrafficCar {
  active = false;
  kind: TrafficKind = 'sedan';
  lane = 0;
  targetLane = 0;
  x = 0;
  y = 0;
  width = 58;
  height = 108;

  /** Independent forward highway speed of this traffic car (px/s at scale=1) */
  desiredWorldSpeed = 240;
  /** Current smoothed forward highway speed (px/s at scale=1), matched to slower cars ahead */
  currentWorldSpeed = 240;
  /** Last frame's downward screen velocity (px/s): roadSpeed - currentWorldSpeed * scale */
  currentScreenVel = 0;
  nearMissed = false;
  palette: Palette = SEDAN_PALETTES[0];

  // Turn indicator & lane change state
  laneChangeState: LaneChangeState = 'none';
  indicatorDir: -1 | 0 | 1 = 0;
  signalTimer = 0;
  changeProgress = 0;
  changeDuration = 0.72;
  changeStartX = 0;
  changeEndX = 0;
  laneChangeCooldown = 1.5;
  hasChangedLane = false;
  tilt = 0;
  indicatorPhase = 0;

  private laneMicroOffset = 0;

  spawn(kind: TrafficKind, lane: number, y: number, road: RoadMetrics, baseRoadSpeed: number): void {
    this.active = true;
    this.kind = kind;
    this.lane = lane;
    this.targetLane = lane;
    this.y = y;
    this.nearMissed = false;
    this.laneMicroOffset = (Math.random() - 0.5) * 0.06;
    this.x = this.getLaneCenterX(lane, road);

    this.laneChangeState = 'none';
    this.indicatorDir = 0;
    this.signalTimer = 0;
    this.changeProgress = 0;
    this.changeDuration = kind === 'truck' ? 0.95 : kind === 'sports' ? 0.6 : 0.74;
    this.laneChangeCooldown = 0.75 + Math.random() * 1.45;
    this.hasChangedLane = false;
    this.tilt = 0;
    this.indicatorPhase = Math.random() * Math.PI * 2;

    if (kind === 'truck') {
      this.width = Math.round(Math.max(62 * road.scale, road.laneWidth * 0.7));
      this.height = Math.round(this.width * 2.38);
      // Heavy truck drives steadily at ~44% of base highway speed
      this.desiredWorldSpeed = baseRoadSpeed * (0.42 + Math.random() * 0.05);
      this.palette = TRUCK_PALETTES[Math.floor(Math.random() * TRUCK_PALETTES.length)];
    } else if (kind === 'sports') {
      this.width = Math.round(Math.max(54 * road.scale, road.laneWidth * 0.6));
      this.height = Math.round(this.width * 1.88);
      // Fast sports car cruises at ~68-74% of base highway speed
      this.desiredWorldSpeed = baseRoadSpeed * (0.67 + Math.random() * 0.07);
      this.palette = SPORTS_PALETTES[Math.floor(Math.random() * SPORTS_PALETTES.length)];
    } else {
      this.width = Math.round(Math.max(56 * road.scale, road.laneWidth * 0.62));
      this.height = Math.round(this.width * 1.86);
      // Everyday sedan cruises at ~53-61% of base highway speed
      this.desiredWorldSpeed = baseRoadSpeed * (0.53 + Math.random() * 0.08);
      this.palette = SEDAN_PALETTES[Math.floor(Math.random() * SEDAN_PALETTES.length)];
    }

    this.currentWorldSpeed = this.desiredWorldSpeed;
    this.currentScreenVel = 0;
  }

  getLaneCenterX(lane: number, road: RoadMetrics): number {
    return road.roadLeft + (lane + 0.5 + this.laneMicroOffset) * road.laneWidth;
  }

  startSignaling(destLane: number, road: RoadMetrics): void {
    this.targetLane = destLane;
    this.indicatorDir = destLane > this.lane ? 1 : -1;
    this.laneChangeState = 'signaling';
    this.signalTimer = this.kind === 'sports' ? 0.68 : 0.85;
    this.changeStartX = this.x;
    this.changeEndX = this.getLaneCenterX(destLane, road);
    this.changeProgress = 0;
  }

  cancelSignal(): void {
    this.targetLane = this.lane;
    this.indicatorDir = 0;
    this.laneChangeState = 'none';
    this.signalTimer = 0;
    this.changeProgress = 0;
    this.laneChangeCooldown = 0.8;
  }

  syncResize(road: RoadMetrics): void {
    if (!this.active) return;
    if (this.kind === 'truck') {
      this.width = Math.round(Math.max(62 * road.scale, road.laneWidth * 0.7));
      this.height = Math.round(this.width * 2.38);
    } else if (this.kind === 'sports') {
      this.width = Math.round(Math.max(54 * road.scale, road.laneWidth * 0.6));
      this.height = Math.round(this.width * 1.88);
    } else {
      this.width = Math.round(Math.max(56 * road.scale, road.laneWidth * 0.62));
      this.height = Math.round(this.width * 1.86);
    }

    if (this.laneChangeState === 'changing') {
      this.changeStartX = this.getLaneCenterX(this.lane, road);
      this.changeEndX = this.getLaneCenterX(this.targetLane, road);
      const ease = this.easeInOutCubic(this.changeProgress);
      this.x = this.changeStartX + (this.changeEndX - this.changeStartX) * ease;
    } else {
      this.x = this.getLaneCenterX(this.lane, road);
      this.changeStartX = this.x;
      this.changeEndX = this.getLaneCenterX(this.targetLane, road);
    }
  }

  /**
   * True relative screen velocity:
   * - Positive (+y, downward) when player is faster than this traffic car
   * - Negative (-y, upward!) when player brakes slower than this traffic car,
   *   so traffic keeps cruising at its own independent speed and pulls ahead!
   */
  computeScreenVelocity(roadSpeed: number, scale: number): number {
    this.currentScreenVel = roadSpeed - this.currentWorldSpeed * scale;
    return this.currentScreenVel;
  }

  updateLateral(dt: number, road: RoadMetrics, canCommitChange: () => boolean): void {
    if (!this.active) return;

    this.indicatorPhase += dt * 15;
    if (this.laneChangeCooldown > 0) {
      this.laneChangeCooldown = Math.max(0, this.laneChangeCooldown - dt);
    }

    if (this.laneChangeState === 'signaling') {
      this.signalTimer -= dt;
      if (this.signalTimer <= 0) {
        if (canCommitChange()) {
          this.laneChangeState = 'changing';
          this.changeStartX = this.x;
          this.changeEndX = this.getLaneCenterX(this.targetLane, road);
          this.changeProgress = 0;
        } else {
          this.cancelSignal();
        }
      }
      this.tilt *= Math.exp(-10 * dt);
    } else if (this.laneChangeState === 'changing') {
      this.changeProgress = Math.min(1, this.changeProgress + dt / this.changeDuration);
      const ease = this.easeInOutCubic(this.changeProgress);
      this.x = this.changeStartX + (this.changeEndX - this.changeStartX) * ease;

      const sinCurve = Math.sin(this.changeProgress * Math.PI);
      this.tilt = this.indicatorDir * sinCurve * 0.14;

      if (this.changeProgress >= 1) {
        this.lane = this.targetLane;
        this.x = this.changeEndX;
        this.laneChangeState = 'none';
        this.indicatorDir = 0;
        this.tilt = 0;
        this.hasChangedLane = true;
        this.laneChangeCooldown = 2.4 + Math.random() * 1.8;
      }
    } else {
      this.tilt *= Math.exp(-10 * dt);
    }
  }

  getHitbox(): Rect {
    return getForgivingRect(this.x, this.y, this.width, this.height, 0.13);
  }

  getNearMissBox(scale: number): Rect {
    return getNearMissRect(this.x, this.y, this.width, this.height, 26 * scale, 18 * scale);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (!this.active) return;

    const w = this.width;
    const h = this.height;
    const hw = w * 0.5;
    const hh = h * 0.5;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);

    // Realistic contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    this.roundRect(ctx, -hw + 4, -hh + 6, w, h, w * 0.22);
    ctx.fill();

    if (this.kind === 'truck') {
      this.drawTruck(ctx, w, h, hw, hh);
    } else if (this.kind === 'sports') {
      this.drawSportsCar(ctx, w, h, hw, hh);
    } else {
      this.drawSedan(ctx, w, h, hw, hh);
    }

    if (this.indicatorDir !== 0) {
      this.drawTurnIndicators(ctx, w, hw, hh);
    }

    ctx.restore();
  }

  private drawTurnIndicators(
    ctx: CanvasRenderingContext2D,
    w: number,
    hw: number,
    hh: number
  ): void {
    const blinkOn = Math.sin(this.indicatorPhase) > -0.15;
    if (!blinkOn) return;

    const side = this.indicatorDir;
    const cornerX = side < 0 ? -hw + 1 : hw - 6.5;

    ctx.save();
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fbbf24';

    this.roundRect(ctx, cornerX, -hh + 4, 6, 10, 2);
    ctx.fill();

    this.roundRect(ctx, cornerX, hh - 14, 6, 10, 2);
    ctx.fill();

    const arrowX = side * (hw + 12);
    const s = Math.max(6, w * 0.12);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(arrowX - side * s * 0.55, -s);
    ctx.lineTo(arrowX + side * s * 0.55, 0);
    ctx.lineTo(arrowX - side * s * 0.55, s);
    ctx.stroke();

    ctx.restore();
  }

  private drawSideMirrors(ctx: CanvasRenderingContext2D, w: number, h: number, hw: number, hh: number): void {
    ctx.fillStyle = this.palette.trim;
    ctx.beginPath();
    ctx.ellipse(-hw - w * 0.04, -hh + h * 0.34, w * 0.065, h * 0.025, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(hw + w * 0.04, -hh + h * 0.34, w * 0.065, h * 0.025, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTruck(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    hw: number,
    hh: number
  ): void {
    const cabH = h * 0.25;
    const trailerH = h * 0.72;

    // Truck side mirrors
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-hw - 4, -hh + cabH * 0.36, 5, 3);
    ctx.fillRect(hw - 1, -hh + cabH * 0.36, 5, 3);

    const trailerGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
    trailerGrad.addColorStop(0, '#0b1120');
    trailerGrad.addColorStop(0.22, this.palette.trim);
    trailerGrad.addColorStop(0.5, '#64748b');
    trailerGrad.addColorStop(0.78, this.palette.trim);
    trailerGrad.addColorStop(1, '#0b1120');

    ctx.fillStyle = trailerGrad;
    this.roundRect(ctx, -hw, hh - trailerH, w, trailerH, 6);
    ctx.fill();

    ctx.strokeStyle = `${this.palette.accent}88`;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1.1;
    for (let i = 1; i <= 5; i++) {
      const ly = hh - trailerH + (trailerH / 6) * i;
      ctx.beginPath();
      ctx.moveTo(-hw + 5, ly);
      ctx.lineTo(hw - 5, ly);
      ctx.stroke();
    }

    // Front cab with realistic shading
    const cabGrad = ctx.createLinearGradient(-hw, -hh, hw, -hh + cabH);
    cabGrad.addColorStop(0, this.palette.trim);
    cabGrad.addColorStop(0.55, this.palette.body);
    cabGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = cabGrad;
    this.roundRect(ctx, -hw * 0.88, -hh, w * 0.88, cabH, 7);
    ctx.fill();

    ctx.fillStyle = '#020617';
    this.roundRect(ctx, -hw * 0.72, -hh + cabH * 0.18, w * 0.72, cabH * 0.38, 3.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.56, -hh + cabH * 0.28);
    ctx.lineTo(hw * 0.56, -hh + cabH * 0.28);
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-hw + 3, hh - trailerH + 4, 5, 3);
    ctx.fillRect(hw - 8, hh - trailerH + 4, 5, 3);

    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ff2a55';
    this.roundRect(ctx, -hw + 4, hh - 5.5, w * 0.26, 4.5, 1.5);
    ctx.fill();
    this.roundRect(ctx, hw - 4 - w * 0.26, hh - 5.5, w * 0.26, 4.5, 1.5);
    ctx.fill();
    ctx.restore();
  }

  private drawSportsCar(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    hw: number,
    hh: number
  ): void {
    this.drawSideMirrors(ctx, w, h, hw, hh);

    ctx.save();
    ctx.shadowColor = this.palette.trim;
    ctx.shadowBlur = 14;
    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, this.palette.trim);
    grad.addColorStop(0.5, this.palette.body);
    grad.addColorStop(1, '#111827');
    ctx.fillStyle = grad;
    this.roundRect(ctx, -hw, -hh, w, h, w * 0.3);
    ctx.fill();
    ctx.restore();

    // 3D glossy contour shading
    const sheen = ctx.createLinearGradient(-hw, 0, hw, 0);
    sheen.addColorStop(0, 'rgba(0,0,0,0.34)');
    sheen.addColorStop(0.22, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    sheen.addColorStop(0.8, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.36)');
    ctx.fillStyle = sheen;
    this.roundRect(ctx, -hw, -hh, w, h, w * 0.3);
    ctx.fill();

    ctx.strokeStyle = this.palette.accent;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Center stripe
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-w * 0.075, -hh + 5, w * 0.15, h - 10);

    // Sleek dark cockpit + specular glass glint
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.64, -hh * 0.26);
    ctx.lineTo(hw * 0.64, -hh * 0.26);
    ctx.lineTo(hw * 0.52, hh * 0.42);
    ctx.lineTo(-hw * 0.52, hh * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.36)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.46, -hh * 0.16);
    ctx.lineTo(hw * 0.46, -hh * 0.16);
    ctx.stroke();

    // Rear wing
    ctx.fillStyle = '#090d1a';
    this.roundRect(ctx, -hw * 0.84, hh - h * 0.13, w * 0.84, h * 0.065, 2);
    ctx.fill();

    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-hw * 0.72, -hh + 3, w * 0.23, 4);
    ctx.fillRect(hw * 0.72 - w * 0.23, -hh + 3, w * 0.23, 4);

    ctx.save();
    ctx.shadowColor = '#ff1e56';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ff2a55';
    this.roundRect(ctx, -hw * 0.78, hh - 5.5, w * 0.78, 4.2, 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSedan(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    hw: number,
    hh: number
  ): void {
    this.drawSideMirrors(ctx, w, h, hw, hh);

    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, this.palette.trim);
    grad.addColorStop(0.5, this.palette.body);
    grad.addColorStop(1, '#0f172a');

    ctx.fillStyle = grad;
    this.roundRect(ctx, -hw, -hh, w, h, w * 0.25);
    ctx.fill();

    // 3D side shading
    const sideShade = ctx.createLinearGradient(-hw, 0, hw, 0);
    sideShade.addColorStop(0, 'rgba(0,0,0,0.32)');
    sideShade.addColorStop(0.2, 'rgba(255,255,255,0.14)');
    sideShade.addColorStop(0.8, 'rgba(255,255,255,0.12)');
    sideShade.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = sideShade;
    this.roundRect(ctx, -hw, -hh, w, h, w * 0.25);
    ctx.fill();

    ctx.strokeStyle = `${this.palette.accent}66`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Hood lines
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.45, -hh * 0.85);
    ctx.lineTo(-hw * 0.55, -hh * 0.32);
    ctx.moveTo(hw * 0.45, -hh * 0.85);
    ctx.lineTo(hw * 0.55, -hh * 0.32);
    ctx.stroke();

    // Cabin roof & glass
    ctx.fillStyle = '#0b1120';
    this.roundRect(ctx, -hw * 0.7, -hh * 0.34, w * 0.7, h * 0.56, 7);
    ctx.fill();

    ctx.fillStyle = this.palette.body;
    this.roundRect(ctx, -hw * 0.56, -hh * 0.14, w * 0.56, h * 0.28, 4.5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.48, -hh * 0.24);
    ctx.lineTo(hw * 0.48, -hh * 0.24);
    ctx.stroke();

    // Headlights
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-hw * 0.74, -hh + 3, w * 0.23, 4);
    ctx.fillRect(hw * 0.74 - w * 0.23, -hh + 3, w * 0.23, 4);

    // Taillights
    ctx.save();
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#f43f5e';
    this.roundRect(ctx, -hw * 0.76, hh - 5.5, w * 0.26, 4.5, 1.5);
    ctx.fill();
    this.roundRect(ctx, hw * 0.76 - w * 0.26, hh - 5.5, w * 0.26, 4.5, 1.5);
    ctx.fill();
    ctx.restore();
  }

  private easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
