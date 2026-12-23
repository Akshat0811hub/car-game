import type { Rect } from '../types';

/**
 * Returns a forgiving hitbox shrunk by `shrinkRatio` (default 15% smaller than visual sprite).
 * Center position is preserved so near-misses feel fair and thrilling.
 */
export function getForgivingRect(
  centerX: number,
  centerY: number,
  width: number,
  height: number,
  shrinkRatio = 0.15
): Rect {
  const scale = 1 - shrinkRatio;
  const w = width * scale;
  const h = height * scale;
  return {
    x: centerX - w * 0.5,
    y: centerY - h * 0.5,
    width: w,
    height: h,
  };
}

/**
 * Returns an expanded envelope used to detect thrilling near-misses around traffic cars.
 */
export function getNearMissRect(
  centerX: number,
  centerY: number,
  width: number,
  height: number,
  marginX: number,
  marginY: number
): Rect {
  const w = width + marginX * 2;
  const h = height + marginY * 2;
  return {
    x: centerX - w * 0.5,
    y: centerY - h * 0.5,
    width: w,
    height: h,
  };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
