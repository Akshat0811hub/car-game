interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  glow: boolean;
}

interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

/**
 * Pre-allocated pooled particle & floating text system for zero-GC-stutter 60 FPS gameplay.
 */
export class ParticleSystem {
  private readonly particles: Particle[] = [];
  private readonly texts: FloatingText[] = [];
  private readonly maxParticles = 240;
  private readonly maxTexts = 24;

  constructor() {
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#22d3ee',
        glow: false,
      });
    }

    for (let i = 0; i < this.maxTexts; i++) {
      this.texts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -70,
        text: '',
        subtext: '',
        color: '#22d3ee',
        life: 0,
        maxLife: 1,
        scale: 1,
      });
    }
  }

  clear(): void {
    for (const p of this.particles) p.active = false;
    for (const t of this.texts) t.active = false;
  }

  emitExhaust(x: number, y: number, nitro: boolean, scale: number): void {
    const count = nitro ? 3 : 1;
    for (let i = 0; i < count; i++) {
      this.spawnParticle(
        x + (Math.random() - 0.5) * 14 * scale,
        y + (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 35,
        (nitro ? 240 : 110) + Math.random() * 110,
        (nitro ? 4.4 : 2.6) * scale,
        nitro ? 0.24 : 0.2,
        nitro ? (Math.random() > 0.45 ? '#38bdf8' : '#e879f9') : 'rgba(148, 163, 184, 0.45)',
        nitro
      );
    }
  }

  emitNearMissSparks(x: number, y: number, sideDir: number, scale: number): void {
    for (let i = 0; i < 18; i++) {
      const spreadAngle = (Math.random() - 0.5) * 1.4;
      const speed = (140 + Math.random() * 240) * scale;
      this.spawnParticle(
        x,
        y + (Math.random() - 0.5) * 28,
        Math.cos(spreadAngle) * speed * sideDir,
        Math.sin(spreadAngle) * speed + 90,
        (2.4 + Math.random() * 2.4) * scale,
        0.28 + Math.random() * 0.24,
        i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#22d3ee' : '#fde047',
        true
      );
    }
  }

  emitPickup(x: number, y: number, color: string, scale: number): void {
    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const speed = (80 + Math.random() * 140) * scale;
      this.spawnParticle(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        (2.6 + Math.random() * 2) * scale,
        0.3 + Math.random() * 0.22,
        color,
        true
      );
    }
  }

  emitShieldBreak(x: number, y: number, scale: number): void {
    for (let i = 0; i < 36; i++) {
      const angle = (Math.PI * 2 * i) / 36 + Math.random() * 0.2;
      const speed = (130 + Math.random() * 250) * scale;
      this.spawnParticle(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        (3 + Math.random() * 3) * scale,
        0.4 + Math.random() * 0.3,
        i % 2 === 0 ? '#22d3ee' : '#ecfeff',
        true
      );
    }
  }

  emitCrash(x: number, y: number, scale: number): void {
    const colors = ['#ff2a6d', '#fb923c', '#fde047', '#ffffff', '#e879f9'];
    for (let i = 0; i < 55; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (90 + Math.random() * 360) * scale;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 20,
        y + (Math.random() - 0.5) * 20,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        (3 + Math.random() * 4.5) * scale,
        0.45 + Math.random() * 0.45,
        colors[i % colors.length],
        true
      );
    }
  }

  spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    subtext = '',
    scale = 1
  ): void {
    for (const t of this.texts) {
      if (!t.active) {
        t.active = true;
        t.x = x;
        t.y = y;
        t.vy = -78 * scale;
        t.text = text;
        t.subtext = subtext;
        t.color = color;
        t.life = 0.95;
        t.maxLife = 0.95;
        t.scale = scale;
        return;
      }
    }
  }

  update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-3.2 * dt);
      p.vy *= Math.exp(-1.8 * dt);
    }

    for (const t of this.texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.exp(-2.6 * dt);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.glow) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const t of this.texts) {
      if (!t.active) continue;
      const progress = 1 - t.life / t.maxLife;
      const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      const pop = progress < 0.14 ? 0.75 + (progress / 0.14) * 0.35 : 1.0;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = `900 ${Math.round(16 * t.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.shadowColor = t.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t.text, 0, 0);

      if (t.subtext) {
        ctx.font = `800 ${Math.round(11 * t.scale)}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = t.color;
        ctx.fillText(t.subtext, 0, Math.round(15 * t.scale));
      }
      ctx.restore();
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    life: number,
    color: string,
    glow: boolean
  ): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.life = life;
        p.maxLife = life;
        p.color = color;
        p.glow = glow;
        return;
      }
    }
  }
}
