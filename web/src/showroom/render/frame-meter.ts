/** What the frames of about one second took, in ms. */
export interface FrameSecond {
  /** The middle frame: half of the frames took less, half took more. */
  frameMs: number;
  slowestFrameMs: number;
}

/**
 * Sums up the frames of each second for the ?perf panel. The goal of section 3.6 of PLAN.md is "no frame longer
 * than 16.7 ms", so the slowest frame matters as much as the middle one.
 */
export class FrameMeter {
  private readonly times: number[] = [];
  private total = 0;

  /**
   * @param frameMs The time since the frame before.
   * @returns The summary when the frames fill a second, otherwise nothing.
   */
  add(frameMs: number): FrameSecond | null {
    if (frameMs <= 0) {
      // The first frame after a start has no frame before it.
      return null;
    }
    this.times.push(frameMs);
    this.total += frameMs;
    if (this.total < 1000) {
      return null;
    }
    const sorted = this.times.sort((a, b) => a - b);
    const second = {
      frameMs: sorted[Math.floor(sorted.length / 2)],
      slowestFrameMs: sorted[sorted.length - 1],
    };
    this.times.length = 0;
    this.total = 0;
    return second;
  }
}
