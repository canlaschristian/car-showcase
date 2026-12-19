import { Quality } from '../contract';

/** What differs between the quality levels (section 2.4 of PLAN.md). Everything else is the same on all. */
export interface StageKit {
  /** Whether very bright things get a glow around them, made from the finished picture. */
  bloom: boolean;
  /** Whether the lamps get a glow of their own instead, which costs far less. */
  paintedGlow: boolean;
  /** The file of the one detailed car. */
  car: 'hero' | 'lite';
}

/**
 * Returns bloom and car detail as one matching set per quality level. One function is enough: the levels differ
 * in numbers, not in what they do.
 */
export function createStageKit(level: Quality): StageKit {
  const low = level === 'low';
  // Medium gets its own set in milestone 10, with the phones.
  return {
    bloom: !low,
    paintedGlow: low,
    car: low ? 'lite' : 'hero',
  };
}
