import {
  ALLOY_OPTIONS,
  CAR_STYLES,
  type AlloyOption,
  type AlloyStyleId,
  type CarPaint,
  type CarStyle,
  type Rect,
  type RoadMetrics,
  type UpgradeLevels,
} from '../types';
import { getForgivingRect } from '../engine/Collision';
import { getNitroCylinderCount } from '../ui/CarPreviewSvg';

export class PlayerCar {
  x = 0;
  y = 0;
  vx = 0;
  width = 60;
  height = 112;
  tilt = 0;

  nitro = 1; // 0..1
  nitroActive = false;
  braking = false;
  brakeIntensity = 0;
  hasShield = false;
  invulnTimer = 0;
  shieldPulse = 0;

  private style: CarStyle = CAR_STYLES[0];
  private paint: CarPaint = {
    primary: CAR_STYLES[0].bodyPrimary,
    secondary: CAR_STYLES[0].bodySecondary,
    accent: CAR_STYLES[0].accentGlow,
    gradientAngle: 135,
  };
  private alloy: AlloyOption = ALLOY_OPTIONS[0];
  private upgrades: UpgradeLevels = { nitro: 1, tyres: 1, engine: 1 };
  private normalizedLaneX = 0.375;
  private baseY = 480;
  private yShift = 0;

  setConfig(styleId: string, paint: CarPaint, alloyId: AlloyStyleId, upgrades: UpgradeLevels): void {
    this.style = CAR_STYLES.find((s) => s.id === styleId) ?? CAR_STYLES[0];
    this.paint = { ...paint };
    this.alloy = ALLOY_OPTIONS.find((a) => a.id === alloyId) ?? ALLOY_OPTIONS[0];
    this.upgrades = { ...upgrades };
  }

  getStyle(): CarStyle {
    return this.style;
  }

  getPaint(): CarPaint {
    return this.paint;
  }

  getEngineSpeedMultiplier(): number {
    const engineBonus = 1 + (this.upgrades.engine - 1) * 0.065;
    return this.style.baseSpeedBonus * engineBonus;
  }

  getNitroSpeedMultiplier(): number {
    return 1.48 + (this.upgrades.nitro - 1) * 0.06 + (this.upgrades.engine - 1) * 0.02;
  }

  /**
   * Deep, responsive braking multiplier: slows car down significantly (to a smooth crawl,
   * never a full dead stop) so players can time tight gaps cleanly.
   */
  getBrakeSpeedMultiplier(): number {
    // Lv1 -> 0.25x speed (~38-55 km/h), Lv5 -> 0.16x speed (~28-40 km/h)
    return Math.max(0.15, 0.25 - (this.upgrades.tyres - 1) * 0.022);
  }

  getNitroDurationSeconds(): number {
    const durations = [2.6, 3.6, 4.8, 6.1, 7.5];
    return durations[Math.min(durations.length - 1, Math.max(0, this.upgrades.nitro - 1))];
  }

  reset(road: RoadMetrics): void {
    this.syncDimensions(road);
    this.normalizedLaneX = 0.375;
    const minX = road.roadLeft + this.width * 0.56;
    const maxX = road.roadRight - this.width * 0.56;
    this.x = minX + (maxX - minX) * this.normalizedLaneX;
    this.y = this.baseY;
    this.yShift = 0;
    this.vx = 0;
    this.tilt = 0;
    this.nitro = 1;
    this.nitroActive = false;
    this.braking = false;
    this.brakeIntensity = 0;
    this.hasShield = false;
    this.invulnTimer = 0;
    this.shieldPulse = 0;
  }

  syncDimensions(road: RoadMetrics): void {
    // Bigger, bolder realistic street-racer proportions!
    this.width = Math.round(Math.max(54 * road.scale, road.laneWidth * 0.6));
    this.height = Math.round(this.width * 1.88);
    const minX = road.roadLeft + this.width * 0.55;
    const maxX = road.roadRight - this.width * 0.55;
    this.x = minX + (maxX - minX) * this.normalizedLaneX;
    this.baseY = Math.min(road.canvasHeight - this.height * 0.85, road.canvasHeight * 0.78);
    this.y = this.baseY + this.yShift;
  }

  update(
    dt: number,
    steerAxis: number,
    dragTargetX: number | null,
    wantsNitro: boolean,
    wantsBrake: boolean,
    road: RoadMetrics
  ): void {
    this.shieldPulse += dt * 4.5;
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    const drainRate = 1 / this.getNitroDurationSeconds();
    const rechargeRate = 0.075 + (this.upgrades.nitro - 1) * 0.018;

    const canEngageNitro = this.nitroActive ? this.nitro > 0.015 : this.nitro >= 0.1;
    this.nitroActive = wantsNitro && !wantsBrake && canEngageNitro;
    this.braking = wantsBrake && !this.nitroActive;

    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - dt * drainRate);
      if (this.nitro <= 0.008) {
        this.nitroActive = false;
      }
    } else {
      this.nitro = Math.min(1, this.nitro + dt * rechargeRate);
    }

    const targetBrake = this.braking ? 1 : 0;
    const brakeResponse = 9 + (this.upgrades.tyres - 1) * 2.2;
    this.brakeIntensity += (targetBrake - this.brakeIntensity) * Math.min(1, dt * brakeResponse);

    const targetYShift = this.nitroActive
      ? -18 * road.scale
      : this.braking
        ? 16 * road.scale
        : 0;
    this.yShift += (targetYShift - this.yShift) * Math.min(1, dt * 8);
    this.y = this.baseY + this.yShift;

    const handlingMult = this.style.baseHandlingBonus * (1 + (this.upgrades.tyres - 1) * 0.09);
    const maxSpeedX = (this.nitroActive ? 640 : this.braking ? 460 : 535) * handlingMult * road.scale;
    const accel = (3400 + (this.upgrades.tyres - 1) * 440) * road.scale;
    const friction = 11.4 + (this.upgrades.tyres - 1) * 1.4;

    if (dragTargetX !== null) {
      const delta = dragTargetX - this.x;
      const desiredVx = Math.max(-maxSpeedX * 1.25, Math.min(maxSpeedX * 1.25, delta * 14.5));
      this.vx += (desiredVx - this.vx) * Math.min(1, dt * 18);
    } else if (steerAxis !== 0) {
      this.vx += steerAxis * accel * dt;
      if (Math.abs(this.vx) > maxSpeedX) {
        this.vx = Math.sign(this.vx) * maxSpeedX;
      }
    } else {
      this.vx *= Math.exp(-friction * dt);
      if (Math.abs(this.vx) < 2) {
        this.vx = 0;
      }
    }

    this.x += this.vx * dt;

    const minX = road.roadLeft + this.width * 0.55;
    const maxX = road.roadRight - this.width * 0.55;
    if (this.x < minX) {
      this.x = minX;
      if (this.vx < 0) this.vx *= -0.15;
    } else if (this.x > maxX) {
      this.x = maxX;
      if (this.vx > 0) this.vx *= -0.15;
    }

    const span = Math.max(1, maxX - minX);
    this.normalizedLaneX = (this.x - minX) / span;

    const targetTilt = (this.vx / Math.max(1, maxSpeedX)) * 0.16;
    this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 15);
  }

  addNitro(amount: number): void {
    this.nitro = Math.min(1, this.nitro + amount);
  }

  getHitbox(): Rect {
    // 13% forgiving hitbox gives crisp weaving with bigger cars while still blocking center-line exploits
    return getForgivingRect(this.x, this.y, this.width, this.height, 0.13);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      this.drawBody(ctx);
      ctx.restore();
      return;
    }
    this.drawBody(ctx);
  }

  private drawBody(ctx: CanvasRenderingContext2D): void {
    const w = this.width;
    const h = this.height;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const s = this.style;
    const p = this.paint;
    const alloy = this.alloy;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);

    // 1. Realistic dual volumetric LED headlight cones
    const beamLen = h * (this.nitroActive ? 2.75 : this.braking ? 1.6 : 2.15);
    const beamGrad = ctx.createLinearGradient(0, -hh, 0, -hh - beamLen);
    beamGrad.addColorStop(0, 'rgba(224, 248, 255, 0.4)');
    beamGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.12)');
    beamGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.72, -hh + 6);
    ctx.lineTo(-hw * 2.1, -hh - beamLen);
    ctx.lineTo(hw * 2.1, -hh - beamLen);
    ctx.lineTo(hw * 0.72, -hh + 6);
    ctx.closePath();
    ctx.fill();

    // 2. Ground drop shadow + Neon underglow aura
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    this.roundRect(ctx, -hw + 4, -hh + 6, w, h, w * 0.28);
    ctx.fill();

    ctx.shadowColor = this.nitroActive ? '#38bdf8' : this.braking ? '#ff2a6d' : p.accent;
    ctx.shadowBlur = this.nitroActive ? 34 : this.braking ? 26 : 20;
    ctx.fillStyle = this.nitroActive
      ? 'rgba(56, 189, 248, 0.28)'
      : this.braking
        ? 'rgba(255, 42, 109, 0.26)'
        : `${p.accent}36`;
    this.roundRect(ctx, -hw - 3, -hh - 2, w + 6, h + 4, w * 0.3);
    ctx.fill();
    ctx.restore();

    // 3. Tires + Selected Alloy Rim Lip accents peeking out from wheel arches
    const tyreScale = 1 + (this.upgrades.tyres - 1) * 0.06;
    const tireW = w * 0.16 * tyreScale;
    const tireH = h * 0.19;
    const tirePositions: [number, number, boolean][] = [
      [-hw - tireW * 0.32, -hh + h * 0.14, true],
      [hw - tireW * 0.68, -hh + h * 0.14, false],
      [-hw - tireW * 0.32, hh - h * 0.33, true],
      [hw - tireW * 0.68, hh - h * 0.33, false],
    ];
    for (const [tx, ty, isLeft] of tirePositions) {
      ctx.fillStyle = '#070910';
      this.roundRect(ctx, tx, ty, tireW, tireH, 3);
      ctx.fill();
      // Visible alloy outer lip stripe reflecting the chosen Alloy Wheel!
      ctx.fillStyle = alloy.lipColor;
      const lipX = isLeft ? tx + 0.8 : tx + tireW - 2.6;
      ctx.fillRect(lipX, ty + tireH * 0.18, 1.8, tireH * 0.64);
    }

    // 4. Realistic Side Mirrors (wing mirrors)
    ctx.fillStyle = p.secondary;
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(-hw - w * 0.05, -hh + h * 0.34, w * 0.075, h * 0.028, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(hw + w * 0.05, -hh + h * 0.34, w * 0.075, h * 0.028, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 5. Realistic Sculpted Multi-Stop Gradient Chassis
    const rad = ((p.gradientAngle - 90) * Math.PI) / 180;
    const gx = Math.cos(rad) * hw * 1.15;
    const gy = Math.sin(rad) * hh * 1.15;
    const bodyGrad = ctx.createLinearGradient(-gx, -gy, gx, gy);
    bodyGrad.addColorStop(0, p.secondary);
    bodyGrad.addColorStop(0.42, p.primary);
    bodyGrad.addColorStop(0.84, p.secondary);
    bodyGrad.addColorStop(1, '#090e1c');

    ctx.save();
    ctx.fillStyle = bodyGrad;
    this.drawRealisticChassisPath(ctx, w, h, s.shape);
    ctx.fill();

    ctx.clip();

    // 3D fender & side bevel shading
    const sideShade = ctx.createLinearGradient(-hw, 0, hw, 0);
    sideShade.addColorStop(0, 'rgba(0, 0, 0, 0.44)');
    sideShade.addColorStop(0.16, 'rgba(255, 255, 255, 0.18)');
    sideShade.addColorStop(0.32, 'rgba(0, 0, 0, 0.06)');
    sideShade.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
    sideShade.addColorStop(0.68, 'rgba(0, 0, 0, 0.06)');
    sideShade.addColorStop(0.84, 'rgba(255, 255, 255, 0.18)');
    sideShade.addColorStop(1, 'rgba(0, 0, 0, 0.46)');
    ctx.fillStyle = sideShade;
    ctx.fillRect(-hw, -hh, w, h);

    // Glossy diagonal clearcoat reflection
    const sheenGrad = ctx.createLinearGradient(-hw, -hh * 0.65, hw, hh * 0.28);
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheenGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.05)');
    sheenGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.3)');
    sheenGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(-hw, -hh, w, h);

    // Racing stripes
    ctx.fillStyle = `${s.stripeColor}aa`;
    if (s.shape === 'viper' || s.shape === 'hyper') {
      ctx.fillRect(-w * 0.145, -hh + h * 0.04, w * 0.085, h * 0.9);
      ctx.fillRect(w * 0.06, -hh + h * 0.04, w * 0.085, h * 0.9);
    } else if (s.shape === 'phantom') {
      ctx.beginPath();
      ctx.moveTo(0, -hh + h * 0.04);
      ctx.lineTo(w * 0.16, -hh + h * 0.34);
      ctx.lineTo(0, -hh + h * 0.26);
      ctx.lineTo(-w * 0.16, -hh + h * 0.34);
      ctx.closePath();
      ctx.fill();
    } else if (s.shape === 'drift') {
      ctx.fillRect(-w * 0.27, -hh + h * 0.05, w * 0.075, h * 0.88);
      ctx.fillRect(-w * 0.16, -hh + h * 0.05, w * 0.032, h * 0.88);
    } else {
      ctx.fillRect(-w * 0.055, -hh + h * 0.05, w * 0.11, h * 0.28);
    }

    // Hood sculpted crease lines & front intake vents
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.45, -hh * 0.84);
    ctx.lineTo(-hw * 0.56, -hh * 0.28);
    ctx.moveTo(hw * 0.45, -hh * 0.84);
    ctx.lineTo(hw * 0.56, -hh * 0.28);
    ctx.stroke();

    ctx.fillStyle = this.upgrades.engine >= 4 ? `${p.accent}99` : 'rgba(2, 6, 23, 0.6)';
    this.roundRect(ctx, -hw * 0.48, -hh * 0.64, w * 0.16, h * 0.09, 2);
    ctx.fill();
    this.roundRect(ctx, hw * 0.48 - w * 0.16, -hh * 0.64, w * 0.16, h * 0.09, 2);
    ctx.fill();

    // Front dark grille lip
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    this.roundRect(ctx, -hw * 0.52, -hh + 1, w * 0.52, h * 0.04, 2);
    ctx.fill();

    ctx.restore();

    // 6. Crisp Chassis Rim Contour
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.6;
    this.drawRealisticChassisPath(ctx, w, h, s.shape);
    ctx.stroke();

    // 7. Realistic Cabin: Tinted Windshield, Roof Panel, A/C Pillars & Rear Glass
    const glassGrad = ctx.createLinearGradient(0, -hh * 0.34, 0, hh * 0.42);
    glassGrad.addColorStop(0, `${p.accent}55`);
    glassGrad.addColorStop(0.28, s.windshield);
    glassGrad.addColorStop(1, '#020617');
    ctx.fillStyle = glassGrad;

    ctx.beginPath();
    ctx.moveTo(-hw * 0.64, -hh * 0.24);
    ctx.lineTo(hw * 0.64, -hh * 0.24);
    ctx.lineTo(hw * 0.54, hh * 0.38);
    ctx.lineTo(-hw * 0.54, hh * 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Sculpted metallic roof panel
    const roofGrad = ctx.createLinearGradient(-hw * 0.4, 0, hw * 0.4, 0);
    roofGrad.addColorStop(0, p.primary);
    roofGrad.addColorStop(0.5, p.secondary);
    roofGrad.addColorStop(1, p.primary);
    ctx.fillStyle = roofGrad;
    this.roundRect(ctx, -hw * 0.46, -hh * 0.04, w * 0.46, h * 0.24, 5);
    ctx.fill();

    // Windshield glare streak
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.46)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.48, -hh * 0.16);
    ctx.lineTo(hw * 0.48, -hh * 0.16);
    ctx.stroke();

    // 8. VISIBLE NITRO CYLINDERS ON REAR DECK (1 at Lv1 -> 2 at Lv2-3 -> 3 at Lv4 -> 4 at Lv5!)
    const tankCount = getNitroCylinderCount(this.upgrades.nitro);
    const tankW = Math.max(4.5, w * 0.115);
    const tankH = h * 0.13;
    const tankSpacing = tankCount >= 4 ? tankW * 1.25 : tankW * 1.45;
    const tankStartX = -((tankCount - 1) * tankSpacing) * 0.5;
    const tankY = hh * 0.42;

    // Recessed dark rear NOS bay
    ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
    this.roundRect(ctx, -hw * 0.64, tankY - 2, w * 0.64, tankH + 4, 4);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = this.nitroActive ? '#38bdf8' : '#0ea5e9';
    ctx.shadowBlur = this.nitroActive ? 16 : 7;
    for (let i = 0; i < tankCount; i++) {
      const cx = tankStartX + i * tankSpacing;
      const tankGrad = ctx.createLinearGradient(cx - tankW * 0.5, tankY, cx + tankW * 0.5, tankY);
      tankGrad.addColorStop(0, '#0284c7');
      tankGrad.addColorStop(0.5, this.nitroActive ? '#e0f2fe' : '#38bdf8');
      tankGrad.addColorStop(1, '#7c3aed');
      ctx.fillStyle = tankGrad;
      this.roundRect(ctx, cx - tankW * 0.5, tankY, tankW, tankH, tankW * 0.45);
      ctx.fill();

      // Metallic valve cap on top of each cylinder
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(cx - tankW * 0.25, tankY - 1.5, tankW * 0.5, 2.2);
    }
    ctx.restore();

    // 9. Carbon Rear Wing Spoiler
    ctx.fillStyle = '#090d1a';
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.3;
    this.roundRect(ctx, -hw * 0.92, hh - h * 0.135, w * 0.92, h * 0.08, 2.5);
    ctx.fill();
    ctx.stroke();

    // 10. Aggressive Angular DRL LED Headlights
    ctx.save();
    ctx.fillStyle = '#f0f9ff';
    ctx.shadowColor = '#7dd3fc';
    ctx.shadowBlur = 11;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.82, -hh + h * 0.075);
    ctx.lineTo(-hw * 0.44, -hh + h * 0.025);
    ctx.lineTo(-hw * 0.42, -hh + h * 0.075);
    ctx.lineTo(-hw * 0.78, -hh + h * 0.105);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(hw * 0.82, -hh + h * 0.075);
    ctx.lineTo(hw * 0.44, -hh + h * 0.025);
    ctx.lineTo(hw * 0.42, -hh + h * 0.075);
    ctx.lineTo(hw * 0.78, -hh + h * 0.105);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 11. Realistic LED Tail-Light Bar + Intense Brake Flare
    ctx.save();
    const brakeGlow = this.brakeIntensity;
    ctx.fillStyle = brakeGlow > 0.2 ? '#ff1744' : '#ff2a6d';
    ctx.shadowColor = '#ff1744';
    ctx.shadowBlur = 12 + brakeGlow * 26;
    this.roundRect(ctx, -hw * 0.78, hh - h * 0.052, w * 0.78, h * (0.04 + brakeGlow * 0.018), 2);
    ctx.fill();

    if (brakeGlow > 0.08) {
      const flareGrad = ctx.createLinearGradient(0, hh, 0, hh + h * 0.36);
      flareGrad.addColorStop(0, `rgba(255, 23, 68, ${(0.58 * brakeGlow).toFixed(3)})`);
      flareGrad.addColorStop(1, 'rgba(255, 23, 68, 0)');
      ctx.fillStyle = flareGrad;
      ctx.fillRect(-hw * 0.84, hh, w * 0.84, h * 0.36);
    }
    ctx.restore();

    // 12. Thruster Nitro Flames matching cylinder / engine tier
    if (this.nitroActive) {
      ctx.save();
      const flicker = 0.82 + Math.random() * 0.46;
      const upgradeLenBonus = 1 + (this.upgrades.nitro - 1) * 0.12;
      const flameLen = h * 0.44 * upgradeLenBonus * flicker;
      const flameGrad = ctx.createLinearGradient(0, hh, 0, hh + flameLen);
      flameGrad.addColorStop(0, '#ffffff');
      flameGrad.addColorStop(0.28, '#38bdf8');
      flameGrad.addColorStop(0.7, p.accent);
      flameGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');

      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 18;
      ctx.fillStyle = flameGrad;

      const flameOffsets =
        tankCount >= 4 || this.upgrades.engine >= 4
          ? [-hw * 0.46, -hw * 0.2, hw * 0.2, hw * 0.46]
          : tankCount >= 2
            ? [-hw * 0.34, hw * 0.34]
            : [0];

      for (const offset of flameOffsets) {
        ctx.beginPath();
        ctx.moveTo(offset - w * 0.09, hh);
        ctx.lineTo(offset, hh + flameLen);
        ctx.lineTo(offset + w * 0.09, hh);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 13. Shield Energy Bubble
    if (this.hasShield) {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(this.shieldPulse);
      const rx = hw + 11 + pulse * 2.5;
      const ry = hh + 12 + pulse * 2.5;

      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = `rgba(34, 211, 238, ${0.65 + pulse * 0.3})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(34, 211, 238, ${0.08 + pulse * 0.06})`;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawRealisticChassisPath(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    shape: CarStyle['shape']
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    if (shape === 'phantom') {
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
      return;
    }

    if (shape === 'hyper') {
      ctx.beginPath();
      ctx.moveTo(-hw * 0.46, -hh);
      ctx.lineTo(hw * 0.46, -hh);
      ctx.lineTo(hw * 0.96, -hh * 0.62);
      ctx.lineTo(hw, hh * 0.74);
      ctx.lineTo(hw * 0.78, hh);
      ctx.lineTo(-hw * 0.78, hh);
      ctx.lineTo(-hw, hh * 0.74);
      ctx.lineTo(-hw * 0.96, -hh * 0.62);
      ctx.closePath();
      return;
    }

    // Realistic tapered nose + flared rear haunches silhouette
    ctx.beginPath();
    ctx.moveTo(-hw * 0.68, -hh + h * 0.04);
    ctx.quadraticCurveTo(0, -hh - h * 0.015, hw * 0.68, -hh + h * 0.04);
    ctx.quadraticCurveTo(hw * 0.96, -hh + h * 0.14, hw * 0.96, -hh * 0.25);
    ctx.lineTo(hw, hh * 0.42);
    ctx.quadraticCurveTo(hw, hh * 0.92, hw * 0.74, hh);
    ctx.lineTo(-hw * 0.74, hh);
    ctx.quadraticCurveTo(-hw, hh * 0.92, -hw, hh * 0.42);
    ctx.lineTo(-hw * 0.96, -hh * 0.25);
    ctx.quadraticCurveTo(-hw * 0.96, -hh + h * 0.14, -hw * 0.68, -hh + h * 0.04);
    ctx.closePath();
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
