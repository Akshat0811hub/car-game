import type { RoadMetrics } from '../types';

interface SpeedLine {
  xRatio: number; // 0..1 across canvas
  y: number;
  length: number;
  speedMult: number;
  alpha: number;
}

/**
 * Renders the Midnight Neon Highway:
 * - Atmospheric dark city horizon flanks with subtle neon synth grid
 * - Textured asphalt surface with radial sheen
 * - Glowing cyan/magenta highway guardrails
 * - Scrolling dashed lane dividers
 * - Dynamic high-speed motion lines (intensified during Nitro)
 */
export class HighwayRenderer {
  private scrollOffset = 0;
  private gridOffset = 0;
  private readonly speedLines: SpeedLine[] = [];

  constructor() {
    for (let i = 0; i < 28; i++) {
      this.speedLines.push({
        xRatio: Math.random(),
        y: Math.random() * 1000,
        length: 36 + Math.random() * 75,
        speedMult: 1.15 + Math.random() * 0.75,
        alpha: 0.14 + Math.random() * 0.24,
      });
    }
  }

  update(dt: number, roadSpeed: number, road: RoadMetrics): void {
    const dashPeriod = 72 * road.scale;
    this.scrollOffset = (this.scrollOffset + roadSpeed * dt) % dashPeriod;
    const gridPeriod = 54 * road.scale;
    this.gridOffset = (this.gridOffset + roadSpeed * 0.65 * dt) % gridPeriod;

    for (const line of this.speedLines) {
      line.y += roadSpeed * line.speedMult * dt;
      if (line.y - line.length > road.canvasHeight) {
        line.y = -line.length - Math.random() * 140;
        line.xRatio = Math.random();
      }
    }
  }

  draw(
    ctx: CanvasRenderingContext2D,
    road: RoadMetrics,
    speedIntensity: number, // 0..1
    nitroActive: boolean
  ): void {
    const { canvasWidth: cw, canvasHeight: ch, roadLeft, roadRight, roadWidth, laneCount, laneWidth, scale } = road;

    // 1. Midnight skyline backdrop flanks
    const bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
    bgGrad.addColorStop(0, '#050611');
    bgGrad.addColorStop(0.5, '#090b1d');
    bgGrad.addColorStop(1, '#060814');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    // Subtle synthwave horizontal grid lines on side flanks (desktop/wide viewports)
    if (roadLeft > 16) {
      ctx.save();
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.11)';
      ctx.lineWidth = 1;
      const gridPeriod = 54 * scale;
      for (let y = this.gridOffset; y < ch; y += gridPeriod) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(roadLeft - 8, y);
        ctx.moveTo(roadRight + 8, y);
        ctx.lineTo(cw, y);
        ctx.stroke();
      }

      // Vertical ambient light strips along outer shoulders
      const leftGlow = ctx.createLinearGradient(roadLeft - 90, 0, roadLeft, 0);
      leftGlow.addColorStop(0, 'rgba(6, 182, 212, 0)');
      leftGlow.addColorStop(1, 'rgba(6, 182, 212, 0.13)');
      ctx.fillStyle = leftGlow;
      ctx.fillRect(Math.max(0, roadLeft - 90), 0, Math.min(90, roadLeft), ch);

      const rightGlow = ctx.createLinearGradient(roadRight, 0, roadRight + 90, 0);
      rightGlow.addColorStop(0, 'rgba(232, 121, 249, 0.13)');
      rightGlow.addColorStop(1, 'rgba(232, 121, 249, 0)');
      ctx.fillStyle = rightGlow;
      ctx.fillRect(roadRight, 0, Math.min(90, cw - roadRight), ch);
      ctx.restore();
    }

    // 2. Dark midnight asphalt surface
    const asphaltGrad = ctx.createLinearGradient(roadLeft, 0, roadRight, 0);
    asphaltGrad.addColorStop(0, '#0d101f');
    asphaltGrad.addColorStop(0.18, '#13172b');
    asphaltGrad.addColorStop(0.5, '#171c33');
    asphaltGrad.addColorStop(0.82, '#13172b');
    asphaltGrad.addColorStop(1, '#0d101f');
    ctx.fillStyle = asphaltGrad;
    ctx.fillRect(roadLeft, 0, roadWidth, ch);

    // Subtle alternating lane sheen bands
    ctx.fillStyle = 'rgba(255, 255, 255, 0.014)';
    for (let i = 0; i < laneCount; i += 2) {
      ctx.fillRect(roadLeft + i * laneWidth, 0, laneWidth, ch);
    }

    // 3. Scrolling dashed neon lane dividers
    const dashLen = 34 * scale;
    const dashPeriod = 72 * scale;
    ctx.save();
    for (let i = 1; i < laneCount; i++) {
      const lx = roadLeft + i * laneWidth;
      const isCenter = i === laneCount / 2;
      ctx.strokeStyle = isCenter ? 'rgba(56, 189, 248, 0.55)' : 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = isCenter ? 2.6 * scale : 2 * scale;
      if (isCenter) {
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 8;
      } else {
        ctx.shadowBlur = 0;
      }

      ctx.beginPath();
      for (let y = this.scrollOffset - dashPeriod; y < ch + dashPeriod; y += dashPeriod) {
        ctx.moveTo(lx, y);
        ctx.lineTo(lx, y + dashLen);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 4. Glowing Neon Guardrails (Cyan left, Magenta right)
    ctx.save();
    const railW = 4 * scale;
    ctx.shadowBlur = nitroActive ? 22 : 14;

    ctx.shadowColor = '#22d3ee';
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(roadLeft - railW * 0.5, 0, railW, ch);

    ctx.shadowColor = '#e879f9';
    ctx.fillStyle = '#e879f9';
    ctx.fillRect(roadRight - railW * 0.5, 0, railW, ch);
    ctx.restore();

    // 5. High-speed motion lines (subtle normally, dramatic during Nitro / high difficulty)
    const lineVisibility = nitroActive ? 0.95 : Math.max(0, (speedIntensity - 0.2) * 0.75);
    if (lineVisibility > 0.02) {
      ctx.save();
      ctx.lineWidth = nitroActive ? 2 : 1.3;
      for (const line of this.speedLines) {
        const x = line.xRatio * cw;
        const onRoad = x > roadLeft + 12 && x < roadRight - 12;
        const alpha = line.alpha * lineVisibility * (onRoad ? 0.55 : 1);
        ctx.strokeStyle = nitroActive
          ? `rgba(56, 189, 248, ${alpha})`
          : `rgba(226, 232, 240, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(x, line.y);
        ctx.lineTo(x, line.y + line.length * (nitroActive ? 1.55 : 1));
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
