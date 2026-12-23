import type { CollectibleKind, Rect, RoadMetrics } from '../types';

export class Collectible {
  active = false;
  kind: CollectibleKind = 'coin';
  lane = 0;
  x = 0;
  y = 0;
  radius = 15;
  phase = 0;

  spawn(kind: CollectibleKind, lane: number, y: number, road: RoadMetrics): void {
    this.active = true;
    this.kind = kind;
    this.lane = lane;
    this.x = road.roadLeft + (lane + 0.5) * road.laneWidth;
    this.y = y;
    this.radius = (kind === 'coin' ? 14 : 18) * road.scale;
    this.phase = Math.random() * Math.PI * 2;
  }

  syncResize(road: RoadMetrics): void {
    if (!this.active) return;
    this.x = road.roadLeft + (this.lane + 0.5) * road.laneWidth;
    this.radius = (this.kind === 'coin' ? 14 : 18) * road.scale;
  }

  update(dt: number, roadSpeed: number, road: RoadMetrics): void {
    if (!this.active) return;
    this.phase += dt * 5.2;
    this.y += roadSpeed * 0.72 * dt;
    if (this.y - this.radius > road.canvasHeight + 50) {
      this.active = false;
    }
  }

  getHitbox(): Rect {
    const r = this.radius * 1.1; // Slightly generous pickup radius
    return {
      x: this.x - r,
      y: this.y - r,
      width: r * 2,
      height: r * 2,
    };
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (!this.active) return;

    const pulse = 1 + Math.sin(this.phase) * 0.1;
    const r = this.radius * pulse;

    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.kind === 'coin') {
      const spinX = Math.max(0.28, Math.abs(Math.cos(this.phase * 0.85)));
      ctx.scale(spinX, 1);

      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.kind === 'shield') {
      // Glowing cyan hex shield orb
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(8, 145, 178, 0.35)';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;

      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner shield emblem
      ctx.fillStyle = '#ecfeff';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.48);
      ctx.lineTo(r * 0.36, -r * 0.2);
      ctx.lineTo(r * 0.26, r * 0.32);
      ctx.lineTo(0, r * 0.5);
      ctx.lineTo(-r * 0.26, r * 0.32);
      ctx.lineTo(-r * 0.36, -r * 0.2);
      ctx.closePath();
      ctx.fill();
    } else {
      // Nitro bolt power-up (magenta/violet energy cell)
      ctx.shadowColor = '#e879f9';
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(168, 85, 247, 0.34)';
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Lightning bolt icon
      ctx.fillStyle = '#fdf4ff';
      ctx.beginPath();
      ctx.moveTo(r * 0.14, -r * 0.56);
      ctx.lineTo(-r * 0.34, r * 0.06);
      ctx.lineTo(r * 0.04, r * 0.06);
      ctx.lineTo(-r * 0.14, r * 0.56);
      ctx.lineTo(r * 0.36, -r * 0.08);
      ctx.lineTo(-r * 0.02, -r * 0.08);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }
}
