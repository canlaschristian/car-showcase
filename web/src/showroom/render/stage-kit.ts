import { Quality } from '../contract';
import { FloorKind } from '../stage/floor';
import { HALL, LAMPS, MIRROR_ONLY } from '../stage/layers';

/** What differs between the quality levels (section 2.4 of PLAN.md). Everything else is the same on all. */
export interface StageKit {
  /** Whether very bright things get a glow around them, made from the finished picture. */
  bloom: boolean;
  /** Whether the strips get a glow of their own instead, which costs far less. */
  paintedGlow: boolean;
  /**
   * The floor's mirror image: its width and height as a share of the picture's, and the layers it shows.
   * Each halving of the share leaves a quarter of the pixels. Empty for a floor that mirrors nothing.
   */
  mirror: { share: number; shows: number[] } | null;
  /** The file of the one detailed car. */
  car: 'hero' | 'lite';
}

/**
 * Returns floor, bloom and car detail as one matching set per quality level. One function is enough: the
 * levels differ in numbers, not in what they do.
 *
 * @param floor Temporary, for the design round of milestone 4: the floor to try. Task 7 keeps the one that is
 *   picked, and this parameter goes.
 */
export function createStageKit(level: Quality, floor: FloorKind = 'polished'): StageKit {
  const low = level === 'low';
  // Medium gets its own set in milestone 10, with the phones.
  return {
    bloom: !low,
    paintedGlow: low,
    mirror: mirrorFor(low, floor),
    car: low ? 'lite' : 'hero',
  };
}

/** A matte floor mirrors nothing. The others mirror at half size on High and at a quarter on Low. */
function mirrorFor(low: boolean, floor: FloorKind): StageKit['mirror'] {
  if (floor === 'matte') {
    return null;
  }
  const share = low ? 0.25 : 0.5;
  if (floor === 'cars') {
    // Only the simple copies of the cars: no wall, no roof and no lamp of the room.
    return { share, shows: [MIRROR_ONLY] };
  }
  return { share, shows: low ? [LAMPS] : [HALL, MIRROR_ONLY] };
}
