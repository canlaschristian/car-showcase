import { Quality } from '../contract';

/** The frames are watched for so long, in ms, before they say anything. */
const WATCHED_MS = 2000;
/** A longer frame counts for so long, in ms. So a watch has five frames at least, and a stall takes a fifth of it. */
const LONGEST_MS = 400;
/** A middle frame that takes longer is too slow: fewer than 45 come in a second. */
const TOO_SLOW_MS = 22;
/** From one step down to the next, in ms. */
const BETWEEN_STEPS_MS = 5000;
/** A lower level has helped when its middle frame takes at most this share of the time on the level before. */
const FASTER = 0.9;

const BELOW: Record<Quality, Quality | null> = { high: 'medium', medium: 'low', low: null };

/** The next lower level. Empty below the lowest. */
export const levelBelow = (level: Quality): Quality | null => BELOW[level];

/**
 * Finds the level that a device can draw in time (section 2.4 of PLAN.md): when the frames are too slow, it drops one
 * level. When that does not help, it tries the next one too, because one step can save too little to be seen: on a
 * laptop of 1920 × 1080 Medium draws four fifths of the pixels of High, and a screen of 60 Hz shows a frame after 16.7
 * or 33.3 ms, and nothing in between. When no level helps, the browser itself draws no faster, as one does that saves
 * the battery: then it goes back to the level that it came from, which looks better at the same speed, and leaves it at
 * that for the rest of the visit.
 */
export class StepDown {
  /** The frames watched since the last answer, and how long they count together. */
  private readonly times: number[] = [];
  private total = 0;
  private sinceStepMs = Infinity;
  /** The level that it came from, with its middle frame, until a lower one has helped. */
  private before: { level: Quality; frameMs: number } | null = null;
  private over = false;

  /** @param level The level that the engine starts on. */
  constructor(private level: Quality) {}

  /** The engine is on another level now, which this rule did not choose. */
  startAt(level: Quality): void {
    this.level = level;
    this.before = null;
    this.watchAnew();
  }

  /**
   * A frame has passed.
   *
   * @param steady Whether its time says how fast the level is: it was drawn, right after another, and no model came
   *   meanwhile.
   * @returns The level to go to now, if it has to change.
   */
  add(frameMs: number, steady: boolean): Quality | null {
    this.sinceStepMs += frameMs;
    if (this.over || !steady) {
      return null;
    }
    this.times.push(frameMs);
    this.total += Math.min(frameMs, LONGEST_MS);
    if (this.total < WATCHED_MS) {
      return null;
    }
    const median = this.times.sort((one, other) => one - other)[Math.floor(this.times.length / 2)];
    this.watchAnew();

    const inTime = median <= TOO_SLOW_MS;
    if (this.before && (inTime || median <= FASTER * this.before.frameMs)) {
      this.before = null;
    }
    const below = levelBelow(this.level);
    if (!below && this.before) {
      this.over = true;
      return this.before.level;
    }
    if (!below || inTime || this.sinceStepMs < BETWEEN_STEPS_MS) {
      return null;
    }
    this.before ??= { level: this.level, frameMs: median };
    this.level = below;
    this.sinceStepMs = 0;
    return below;
  }

  private watchAnew(): void {
    this.times.length = 0;
    this.total = 0;
  }
}
