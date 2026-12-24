import { Quality } from '../contract';

/** What differs between the quality levels (section 2.4 of PLAN.md). Everything else is the same on all. */
export interface StageKit {
  /** Whether very bright things get a glow around them, made from the finished picture. */
  bloom: boolean;
  /** Whether the lamps get a glow of their own instead, which costs far less. */
  paintedGlow: boolean;
  /** The file of a detailed model. */
  car: 'hero' | 'lite';
  /**
   * How often the light on the car is made again while its light wall changes colour or fades: a few times on a
   * computer, and only once, at the end, on a phone (section 2.4 of PLAN.md). Empty: only at the end.
   */
  relightEveryMs: number | null;
}

/**
 * Returns bloom and car detail as one matching set per quality level. One function is enough: the levels differ
 * in numbers, not in what they do.
 *
 * @param touch Whether this is a phone or a tablet, which has less memory than a computer.
 */
export function createStageKit(level: Quality, touch: boolean): StageKit {
  const low = level === 'low';
  const light = low || (touch && level === 'medium');
  return {
    bloom: !low,
    paintedGlow: low,
    car: light ? 'lite' : 'hero',
    relightEveryMs: light ? null : 250,
  };
}
