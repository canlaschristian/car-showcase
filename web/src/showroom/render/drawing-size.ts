import { Quality } from '../contract';

/** How large the picture is that the graphics card draws. */
export interface DrawingSize {
  /** The size of the canvas on the page, in CSS pixels. */
  width: number;
  height: number;
  /** Pixels drawn per CSS pixel. Ratio 2 means four times the work of ratio 1. */
  pixelRatio: number;
}

/** The table "Quality levels" in section 2.4 of PLAN.md. */
const LIMITS: Record<Quality, { pixelRatio: number; pixels: number }> = {
  high: { pixelRatio: 2, pixels: 4_000_000 },
  medium: { pixelRatio: 1.5, pixels: 1_500_000 },
  low: { pixelRatio: 1, pixels: 900_000 },
};

/**
 * A sharp screen has two or three pixels for every CSS pixel, and drawing all of them is the most expensive thing
 * the engine can do. So each level has a highest ratio and a highest number of pixels in total. On a very large
 * canvas the ratio goes below 1: the picture is then drawn smaller and stretched.
 */
export function pixelRatioFor(
  width: number,
  height: number,
  deviceRatio: number,
  level: Quality,
): number {
  const limits = LIMITS[level];
  return Math.min(deviceRatio, limits.pixelRatio, Math.sqrt(limits.pixels / (width * height)));
}
