import type { AlloyOption, CarPaint, CarStyle } from '../types';

/** Number of visible NOS cylinders mounted on the rear of the car for a Nitro upgrade level (1..5) */
export function getNitroCylinderCount(nitroLevel: number): number {
  if (nitroLevel <= 1) return 1;
  if (nitroLevel <= 3) return 2;
  if (nitroLevel === 4) return 3;
  return 4;
}

/** Build detailed SVG spokes for a single wheel centered at (cx, cy) with radius r */
export function buildAlloyWheelSvgGroup(
  alloy: AlloyOption,
  cx: number,
  cy: number,
  r: number,
  uid: string
): string {
  const rimR = r * 0.72;
  const hubR = r * 0.18;
  let spokes = '';

  if (alloy.pattern === 'five-spoke') {
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 - 90) * (Math.PI / 180);
      const x2 = cx + Math.cos(a) * (rimR - 1.5);
      const y2 = cy + Math.sin(a) * (rimR - 1.5);
      spokes += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${alloy.spokeColor}" stroke-width="${(r * 0.16).toFixed(1)}" stroke-linecap="round" />`;
    }
  } else if (alloy.pattern === 'turbine') {
    for (let i = 0; i < 7; i++) {
      const a1 = (i * (360 / 7)) * (Math.PI / 180);
      const a2 = a1 + 0.55;
      const mx = cx + Math.cos(a1 + 0.25) * (rimR * 0.55);
      const my = cy + Math.sin(a1 + 0.25) * (rimR * 0.55);
      const ex = cx + Math.cos(a2) * (rimR - 1);
      const ey = cy + Math.sin(a2) * (rimR - 1);
      spokes += `<path d="M ${cx} ${cy} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${alloy.spokeColor}" stroke-width="${(r * 0.12).toFixed(1)}" stroke-linecap="round" />`;
    }
  } else if (alloy.pattern === 'mesh') {
    for (let i = 0; i < 10; i++) {
      const a = (i * 36) * (Math.PI / 180);
      const aL = a - 0.24;
      const aR = a + 0.24;
      const mx = cx + Math.cos(a) * (rimR * 0.42);
      const my = cy + Math.sin(a) * (rimR * 0.42);
      const lx = cx + Math.cos(aL) * (rimR - 1);
      const ly = cy + Math.sin(aL) * (rimR - 1);
      const rx = cx + Math.cos(aR) * (rimR - 1);
      const ry = cy + Math.sin(aR) * (rimR - 1);
      spokes += `<path d="M ${cx} ${cy} L ${mx.toFixed(1)} ${my.toFixed(1)} L ${lx.toFixed(1)} ${ly.toFixed(1)} M ${mx.toFixed(1)} ${my.toFixed(1)} L ${rx.toFixed(1)} ${ry.toFixed(1)}" fill="none" stroke="${alloy.spokeColor}" stroke-width="${(r * 0.08).toFixed(1)}" stroke-linecap="round" />`;
    }
  } else if (alloy.pattern === 'deep-dish') {
    spokes += `<circle cx="${cx}" cy="${cy}" r="${(rimR * 0.78).toFixed(1)}" fill="none" stroke="${alloy.lipColor}" stroke-width="${(r * 0.09).toFixed(1)}" opacity="0.85" />`;
    for (let i = 0; i < 6; i++) {
      const a = (i * 60) * (Math.PI / 180);
      const x2 = cx + Math.cos(a) * (rimR - 1.2);
      const y2 = cy + Math.sin(a) * (rimR - 1.2);
      spokes += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${alloy.spokeColor}" stroke-width="${(r * 0.16).toFixed(1)}" stroke-linecap="round" />`;
    }
  } else if (alloy.pattern === 'split-star') {
    for (let i = 0; i < 5; i++) {
      const base = (i * 72 - 90) * (Math.PI / 180);
      for (const offset of [-0.14, 0.14]) {
        const x1 = cx + Math.cos(base + offset * 0.4) * (hubR * 1.1);
        const y1 = cy + Math.sin(base + offset * 0.4) * (hubR * 1.1);
        const x2 = cx + Math.cos(base + offset) * (rimR - 1);
        const y2 = cy + Math.sin(base + offset) * (rimR - 1);
        spokes += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${alloy.spokeColor}" stroke-width="${(r * 0.1).toFixed(1)}" stroke-linecap="round" />`;
      }
    }
  } else {
    // aero-disc turbofan
    spokes += `<circle cx="${cx}" cy="${cy}" r="${(rimR * 0.85).toFixed(1)}" fill="${alloy.rimColor}" stroke="${alloy.lipColor}" stroke-width="${(r * 0.08).toFixed(1)}" />`;
    for (let i = 0; i < 12; i++) {
      const a = (i * 30) * (Math.PI / 180);
      const x1 = cx + Math.cos(a) * (rimR * 0.38);
      const y1 = cy + Math.sin(a) * (rimR * 0.38);
      const x2 = cx + Math.cos(a + 0.18) * (rimR * 0.78);
      const y2 = cy + Math.sin(a + 0.18) * (rimR * 0.78);
      spokes += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${alloy.spokeColor}" stroke-width="${(r * 0.085).toFixed(1)}" stroke-linecap="round" />`;
    }
  }

  return `
    <g id="${uid}" class="wheel-spin-group">
      <!-- Rubber tire -->
      <circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="#0a0c12" stroke="#1e293b" stroke-width="1.4" />
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.86).toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.65" />
      <!-- Brake disc & caliper behind spokes -->
      <circle cx="${cx}" cy="${cy}" r="${(rimR * 0.84).toFixed(1)}" fill="#1e293b" />
      <circle cx="${cx}" cy="${cy}" r="${(rimR * 0.65).toFixed(1)}" fill="#334155" opacity="0.65" />
      <path d="M ${(cx + rimR * 0.35).toFixed(1)} ${(cy - rimR * 0.32).toFixed(1)} A ${(rimR * 0.55).toFixed(1)} ${(rimR * 0.55).toFixed(1)} 0 0 1 ${(cx + rimR * 0.35).toFixed(1)} ${(cy + rimR * 0.32).toFixed(1)}" fill="none" stroke="#ef4444" stroke-width="${(r * 0.14).toFixed(1)}" stroke-linecap="round" />
      <!-- Outer alloy rim lip -->
      <circle cx="${cx}" cy="${cy}" r="${rimR.toFixed(1)}" fill="none" stroke="${alloy.lipColor}" stroke-width="${(r * 0.12).toFixed(1)}" />
      <!-- Spokes -->
      ${spokes}
      <!-- Center lock hub -->
      <circle cx="${cx}" cy="${cy}" r="${hubR.toFixed(1)}" fill="${alloy.hubColor}" stroke="#0f172a" stroke-width="1" />
      <circle cx="${cx}" cy="${cy}" r="${(hubR * 0.45).toFixed(1)}" fill="#ffffff" opacity="0.8" />
    </g>
  `;
}

/** Standalone wheel card icon SVG */
export function buildAlloyIconSvg(alloy: AlloyOption, size = 48): string {
  return `
    <svg viewBox="0 0 60 60" width="${size}" height="${size}" aria-hidden="true">
      ${buildAlloyWheelSvgGroup(alloy, 30, 30, 26, `icon-${alloy.id}`)}
    </svg>
  `;
}

/**
 * Realistic Side-Profile Showcase SVG of the player's car showing:
 * - Exact custom gradient paint & shape silhouette
 * - Live mounted Front & Rear Alloy Wheels (huge & clear!)
 * - Visible glowing Rear Nitro Cylinder(s) (1 -> 2 -> 3 -> 4 tanks!)
 */
export function buildSideProfileCarSvg(
  car: CarStyle,
  paint: CarPaint,
  alloy: AlloyOption,
  nitroLevel: number,
  uid: string
): string {
  const tankCount = getNitroCylinderCount(nitroLevel);

  // Subtle silhouette variations per car class
  let bodyPath =
    'M 22 68 L 24 54 C 30 44 58 39 84 37 L 116 20 C 138 15 178 16 204 25 L 238 40 L 258 43 L 266 56 L 264 68 Z';
  let glassPath =
    'M 94 37 L 122 23 C 142 19 172 20 194 27 L 208 38 Z';
  let spoilerPath = 'M 244 40 L 264 26 L 270 30 L 256 43 Z';

  if (car.shape === 'phantom' || car.shape === 'hyper') {
    bodyPath =
      'M 16 68 L 20 55 L 48 43 L 88 35 L 126 18 L 190 19 L 236 37 L 264 40 L 270 55 L 266 68 Z';
    glassPath = 'M 95 35 L 130 21 L 184 22 L 206 36 Z';
    spoilerPath = 'M 242 38 L 266 22 L 274 25 L 256 41 Z';
  } else if (car.shape === 'viper') {
    bodyPath =
      'M 18 68 L 20 52 C 32 42 74 38 106 37 L 136 21 C 160 18 192 20 214 29 L 244 41 L 264 45 L 266 68 Z';
    glassPath = 'M 112 37 L 139 24 C 158 21 182 23 202 30 L 214 38 Z';
    spoilerPath = 'M 246 42 L 264 31 L 268 35 L 256 45 Z';
  }

  // Visible Nitro pressure tanks stacked/mounted in rear engine/trunk bay
  let nitroTanksSvg = '';
  for (let i = 0; i < tankCount; i++) {
    const tx = 210 + i * 11;
    const ty = 38 + (i % 2) * 3;
    nitroTanksSvg += `
      <g>
        <rect x="${tx}" y="${ty}" width="8" height="16" rx="3.5" fill="url(#nos-${uid})" stroke="#67e8f9" stroke-width="1" />
        <rect x="${tx + 2}" y="${ty - 2.5}" width="4" height="3" rx="1" fill="#e2e8f0" />
      </g>
    `;
  }

  return `
    <svg viewBox="0 0 290 96" class="side-car-svg" aria-hidden="true">
      <defs>
        <linearGradient id="side-body-${uid}" x1="0%" y1="0%" x2="100%" y2="80%">
          <stop offset="0%" stop-color="${paint.secondary}" />
          <stop offset="48%" stop-color="${paint.primary}" />
          <stop offset="86%" stop-color="${paint.secondary}" />
          <stop offset="100%" stop-color="#0f172a" />
        </linearGradient>
        <linearGradient id="side-sheen-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="rgba(255,255,255,0)" />
          <stop offset="46%" stop-color="rgba(255,255,255,0.28)" />
          <stop offset="56%" stop-color="rgba(255,255,255,0.04)" />
          <stop offset="100%" stop-color="rgba(255,255,255,0)" />
        </linearGradient>
        <linearGradient id="nos-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#0284c7" />
          <stop offset="50%" stop-color="#38bdf8" />
          <stop offset="100%" stop-color="#a855f7" />
        </linearGradient>
        <filter id="glow-${uid}" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <!-- Road ground reflection & neon underglow -->
      <ellipse cx="146" cy="84" rx="124" ry="7" fill="${paint.accent}" opacity="0.28" filter="url(#glow-${uid})" />
      <line x1="12" y1="85" x2="278" y2="85" stroke="rgba(148,163,184,0.25)" stroke-width="1.2" />

      <!-- Rear Wing Spoiler -->
      <path d="${spoilerPath}" fill="#0f172a" stroke="${paint.accent}" stroke-width="1.4" />

      <!-- Main Realistic Sculpted Body -->
      <path d="${bodyPath}" fill="url(#side-body-${uid})" stroke="${paint.accent}" stroke-width="1.8" />
      <path d="${bodyPath}" fill="url(#side-sheen-${uid})" />

      <!-- Side aerodynamic intake & door contour line -->
      <path d="M 106 54 L 194 52 L 204 62 L 114 62 Z" fill="rgba(2, 6, 23, 0.34)" />
      <line x1="88" y1="45" x2="226" y2="44" stroke="rgba(255,255,255,0.22)" stroke-width="1.2" />

      <!-- Tinted Cockpit Window -->
      <path d="${glassPath}" fill="${car.windshield}" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
      <!-- B-Pillar -->
      <line x1="154" y1="21" x2="148" y2="37" stroke="#0b1120" stroke-width="3.5" />
      <!-- Side Mirror -->
      <ellipse cx="105" cy="37" rx="5.5" ry="3" fill="${paint.secondary}" stroke="${paint.accent}" stroke-width="0.9" />

      <!-- Rear Transparent Engine/NOS Bay showing Nitro Cylinders -->
      <rect x="206" y="34" width="${Math.max(24, tankCount * 11 + 8)}" height="23" rx="5" fill="rgba(2, 6, 23, 0.72)" stroke="${paint.accent}" stroke-width="1" opacity="0.95" />
      ${nitroTanksSvg}

      <!-- LED Headlight & Taillight -->
      <path d="M 22 54 L 40 49 L 36 56 Z" fill="#e0f2fe" filter="url(#glow-${uid})" />
      <rect x="255" y="47" width="11" height="5" rx="2" fill="#ff2a6d" filter="url(#glow-${uid})" />

      <!-- Wheel Arches (darkened cutouts) -->
      <path d="M 42 70 A 25 25 0 0 1 92 70 Z" fill="#05070e" />
      <path d="M 190 70 A 25 25 0 0 1 240 70 Z" fill="#05070e" />

      <!-- Front & Rear Alloy Wheels (interactive highlight target!) -->
      ${buildAlloyWheelSvgGroup(alloy, 67, 67, 20.5, `${uid}-front`)}
      ${buildAlloyWheelSvgGroup(alloy, 215, 67, 20.5, `${uid}-rear`)}
    </svg>
  `;
}

/**
 * Realistic Top-Down Car SVG for Garage cards & Top-Down Preview
 * Shows sculpted fenders, mirrors, realistic glass, alloy rim hints, and rear Nitro cylinder(s).
 */
export function buildTopDownCarSvg(
  car: CarStyle,
  paint: CarPaint,
  alloy: AlloyOption,
  nitroLevel: number,
  width: number,
  height: number,
  uid: string
): string {
  const tankCount = getNitroCylinderCount(nitroLevel);

  let bodyPath =
    'M 14 14 C 16 5 40 5 42 14 L 46 32 L 47 72 C 47 83 41 88 36 88 L 20 88 C 15 88 9 83 9 72 L 10 32 Z';
  if (car.shape === 'phantom') {
    bodyPath = 'M 28 3 L 44 16 L 49 44 L 46 79 L 39 89 L 17 89 L 10 79 L 7 44 L 12 16 Z';
  } else if (car.shape === 'hyper') {
    bodyPath = 'M 19 4 L 37 4 L 47 20 L 49 74 L 42 89 L 14 89 L 7 74 L 9 20 Z';
  }

  let stripe = `<rect x="25.5" y="10" width="5" height="25" rx="2" fill="${car.stripeColor}" opacity="0.72" />`;
  if (car.shape === 'viper' || car.shape === 'hyper') {
    stripe = `<rect x="21" y="9" width="4" height="75" fill="${car.stripeColor}" opacity="0.7" />
              <rect x="31" y="9" width="4" height="75" fill="${car.stripeColor}" opacity="0.7" />`;
  } else if (car.shape === 'drift') {
    stripe = `<rect x="15" y="9" width="4.5" height="75" fill="${car.stripeColor}" opacity="0.68" />
              <rect x="21" y="9" width="2" height="75" fill="${car.stripeColor}" opacity="0.54" />`;
  }

  // Rear mounted Nitro cylinders visible on top-down deck
  let cylindersSvg = '';
  const spacing = tankCount >= 4 ? 7.2 : 8.5;
  const startX = 28 - ((tankCount - 1) * spacing) / 2;
  for (let i = 0; i < tankCount; i++) {
    const cx = startX + i * spacing;
    cylindersSvg += `
      <rect x="${(cx - 2.6).toFixed(1)}" y="66" width="5.2" height="12" rx="2.4" fill="#38bdf8" stroke="#e0f2fe" stroke-width="0.8" />
    `;
  }

  const rad = ((paint.gradientAngle - 90) * Math.PI) / 180;
  const x1 = 50 - Math.cos(rad) * 50;
  const y1 = 50 - Math.sin(rad) * 50;
  const x2 = 50 + Math.cos(rad) * 50;
  const y2 = 50 + Math.sin(rad) * 50;

  return `
    <svg viewBox="0 0 56 96" width="${width}" height="${height}" aria-hidden="true">
      <defs>
        <linearGradient id="td-${uid}" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%">
          <stop offset="0%" stop-color="${paint.secondary}" />
          <stop offset="48%" stop-color="${paint.primary}" />
          <stop offset="86%" stop-color="${paint.secondary}" />
          <stop offset="100%" stop-color="#0b1120" />
        </linearGradient>
        <linearGradient id="td-sheen-${uid}" x1="0%" y1="0%" x2="100%" y2="65%">
          <stop offset="36%" stop-color="rgba(255,255,255,0)" />
          <stop offset="50%" stop-color="rgba(255,255,255,0.34)" />
          <stop offset="64%" stop-color="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>

      <!-- Tires with alloy lip peeking out -->
      <rect x="4" y="16" width="6" height="16" rx="2" fill="#070910" stroke="${alloy.lipColor}" stroke-width="0.9" />
      <rect x="46" y="16" width="6" height="16" rx="2" fill="#070910" stroke="${alloy.lipColor}" stroke-width="0.9" />
      <rect x="4" y="61" width="6" height="17" rx="2" fill="#070910" stroke="${alloy.lipColor}" stroke-width="0.9" />
      <rect x="46" y="61" width="6" height="17" rx="2" fill="#070910" stroke="${alloy.lipColor}" stroke-width="0.9" />

      <!-- Side mirrors -->
      <ellipse cx="7.5" cy="36" rx="3.2" ry="2" fill="${paint.secondary}" stroke="${paint.accent}" stroke-width="0.8" />
      <ellipse cx="48.5" cy="36" rx="3.2" ry="2" fill="${paint.secondary}" stroke="${paint.accent}" stroke-width="0.8" />

      <!-- Sculpted body -->
      <path d="${bodyPath}" fill="url(#td-${uid})" stroke="${paint.accent}" stroke-width="1.6" />
      <path d="${bodyPath}" fill="url(#td-sheen-${uid})" />
      ${stripe}

      <!-- Hood crease lines -->
      <line x1="18" y1="12" x2="16" y2="31" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
      <line x1="38" y1="12" x2="40" y2="31" stroke="rgba(255,255,255,0.22)" stroke-width="1" />

      <!-- Panoramic windshield & cockpit -->
      <polygon points="15,31 41,31 38,63 18,63" fill="${car.windshield}" stroke="rgba(255,255,255,0.2)" stroke-width="0.8" />
      <rect x="19" y="42" width="18" height="15" rx="3.5" fill="${paint.primary}" opacity="0.85" />
      <line x1="18" y1="35" x2="38" y2="35" stroke="rgba(255,255,255,0.45)" stroke-width="1.2" />

      <!-- Visible Nitro Cylinder(s) in rear bay -->
      ${cylindersSvg}

      <!-- DRL Headlights -->
      <path d="M 12 11 L 21 8 L 21 12 L 13 14 Z" fill="#f0f9ff" />
      <path d="M 44 11 L 35 8 L 35 12 L 43 14 Z" fill="#f0f9ff" />

      <!-- Carbon Rear Wing & LED Taillights -->
      <rect x="11" y="79" width="34" height="4.5" rx="1.5" fill="#090d1a" stroke="${paint.accent}" stroke-width="0.9" />
      <rect x="13" y="85" width="30" height="3.2" rx="1.5" fill="#ff2a6d" />
    </svg>
  `;
}
