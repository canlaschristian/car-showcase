/** Where the next frame comes from. In the browser it is requestAnimationFrame, in tests a clock turned by hand. */
export interface FrameClock {
  request(frame: (now: number) => void): number;
  cancel(handle: number): void;
  /**
   * Calls back each time the page is hidden, as behind another tab, and each time it shows again: no frame comes in
   * between. The answer stops that.
   */
  onHidden(callBack: () => void): () => void;
}

/** The browser calls a frame just before it shows the next picture, 60 times a second or more. */
export const browserClock: FrameClock = {
  request: (frame) => requestAnimationFrame(frame),
  cancel: (handle) => cancelAnimationFrame(handle),
  onHidden: (callBack) => {
    document.addEventListener('visibilitychange', callBack);
    return () => document.removeEventListener('visibilitychange', callBack);
  },
};

/**
 * The one drawing loop of the engine. It draws only when something has changed: a new size, a finished download,
 * a camera that moves. A hall that stands still then costs nothing, which saves the battery of a phone. Work that
 * changes no picture yet can ask for a frame too, in which nothing is drawn.
 */
export class FrameLoop {
  private handle: number | null = null;
  /** When the frame before was drawn. Empty after a rest. */
  private before: number | null = null;
  private moves = 0;
  /** Whether something has changed since the last frame. */
  private changed = false;
  private stopped = false;
  private readonly stopWatching: () => void;

  /**
   * @param frame One frame. It learns how long the one before was on the screen, in milliseconds, and whether there is
   *   a picture to draw: when nothing has changed and nothing moves, it was only woken for its work.
   */
  constructor(
    private readonly frame: (elapsedMs: number, draws: boolean) => void,
    private readonly clock: FrameClock = browserClock,
  ) {
    // The time in a hidden tab does not count either: a move goes on from where it was.
    this.stopWatching = clock.onHidden(() => (this.before = null));
  }

  /** Something has changed: draw one frame. */
  invalidate(): void {
    this.changed = true;
    this.request();
  }

  /** Work waits: call the next frame, which draws only when something has changed too. */
  wake(): void {
    this.request();
  }

  /** Something moves: draw frame after frame, until the function in the answer is called. */
  keepRunning(): () => void {
    this.moves++;
    this.request();

    let ended = false;
    return () => {
      if (!ended) {
        ended = true;
        this.moves--;
      }
    };
  }

  /** For good. The frame that waits is dropped too. */
  stop(): void {
    this.stopped = true;
    this.stopWatching();
    if (this.handle !== null) {
      this.clock.cancel(this.handle);
      this.handle = null;
    }
  }

  private request(): void {
    if (!this.stopped && this.handle === null) {
      this.handle = this.clock.request((now) => this.run(now));
    }
  }

  private run(now: number): void {
    this.handle = null;
    const elapsedMs = this.before === null ? 0 : now - this.before;
    this.before = now;
    const draws = this.changed || this.moves > 0;
    this.changed = false;

    this.frame(elapsedMs, draws);

    if (this.moves > 0) {
      this.request();
    }
    if (this.handle === null) {
      // A rest begins. Its length must not count, or the next move would start with a jump.
      this.before = null;
    }
  }
}
