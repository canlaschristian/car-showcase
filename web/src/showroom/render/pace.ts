/**
 * So many pictures of the hall pass before the time of a new light wall counts, or that of the opening: the first one,
 * and the next, which learns how long the first was on the screen. The first can hold the browser for a while. Counted,
 * that time would light the wall, or open the gate, before anybody sees it.
 */
export const PICTURES_BEFORE_TIME_COUNTS = 2;
/**
 * A frame that comes later than this, in ms, moves things on for no longer: the camera, the gate and the light walls go
 * on from where the visitor saw them last, instead of jumping. Only a single one, amid frames in time: on a computer
 * that needs longer for every picture, a move would never end.
 */
const LATE_FRAME_MS = 100;
/**
 * The first frames of a move bring things on by one frame of a 60 Hz screen at most, in ms, whatever they took. With the
 * place the page changes too, and a phone needs about 0.1 s to build the new one: the camera would make a quarter of its
 * way in the picture after that. A computer that needs longer for every picture shows two more of them.
 */
const FIRST_FRAMES = { count: 2, ms: 17 };

/** How far each frame moves things on: as long as it took, and a late one less far, so that nothing jumps. */
export class Pace {
  /** How long the last frame took that did not follow a rest, in ms. */
  private lastFrameMs = 0;
  /** How many of the next frames still belong to the start of a move. */
  private firstFrames = 0;

  /** A move begins. */
  setOff(): void {
    this.firstFrames = FIRST_FRAMES.count;
  }

  /** How far a frame that took so long moves things on, in ms. */
  stepOf(elapsedMs: number): number {
    // The first frame after a rest only starts the clock.
    if (elapsedMs === 0) {
      return 0;
    }
    const setsOff = this.firstFrames > 0;
    const mostMs = setsOff ? FIRST_FRAMES.ms : Math.max(LATE_FRAME_MS, this.lastFrameMs);
    this.firstFrames -= setsOff ? 1 : 0;
    this.lastFrameMs = elapsedMs;
    return Math.min(elapsedMs, mostMs);
  }
}
