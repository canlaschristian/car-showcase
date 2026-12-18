import { Quality } from '../contract';
import { HALL, LAMPS, MIRROR_ONLY } from '../stage/layers';

/** What differs between the quality levels (section 2.4 of PLAN.md). Everything else is the same on all. */
export interface StageKit {
  /** Whether very bright things get a glow around them, made from the finished picture. */
  bloom: boolean;
  /** Whether the strips get a glow of their own instead, which costs far less. */
  paintedGlow: boolean;
  /**
   * The floor's mirror image: its width and height as a share of the picture's, and the layers it shows.
   * Each halving of the share leaves a quarter of the pixels.
   */
  mirror: { share: number; shows: number[] };
  /** The file of the one detailed car. */
  car: 'hero' | 'lite';
}

/**
 * Returns floor, bloom and car detail as one matching set per quality level. One function is enough: the
 * levels differ in numbers, not in what they do.
 */
export function createStageKit(level: Quality): StageKit {
  if (level === 'low') {
    return {
      bloom: false,
      paintedGlow: true,
      mirror: { share: 0.25, shows: [LAMPS] },
      car: 'lite',
    };
  }
  // Medium gets its own set in milestone 10, with the phones.
  return {
    bloom: true,
    paintedGlow: false,
    mirror: { share: 0.5, shows: [HALL, MIRROR_ONLY] },
    car: 'hero',
  };
}
