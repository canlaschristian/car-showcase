/**
 * Work in pieces: each "yield" ends one, which takes a few milliseconds at most. One that hands over a promise waits for
 * it before the next.
 */
export type Work = Generator<void | Promise<unknown>, void, void>;

/** "always": also while the camera moves. "standing": only while it stands. */
export type When = 'always' | 'standing';

interface Chore {
  work: Work;
  when: When;
  signal: AbortSignal | undefined;
  /** Whether it waits for something else than its turn. */
  waits: boolean;
  ended: (done: boolean) => void;
  failed: (reason: unknown) => void;
}

/**
 * Work that would hold a frame if it were done in one go: sending a model to the graphics card, or making the pictures
 * of light again. So it comes in pieces, and each frame does a few of them, in the order in which the work came. Work
 * for a camera that stands lets other work go first while the camera moves.
 */
export class Chores {
  private readonly queue: Chore[] = [];

  /** @param wake Asks for a frame, which then calls `go`. */
  constructor(private readonly wake: () => void) {}

  /** How many pieces of work are not done yet. */
  get waiting(): number {
    return this.queue.length;
  }

  /**
   * Puts work at the end of the queue.
   *
   * @param signal Gives the work up when nobody needs it any more. What a piece has made so far is for the work to free,
   *   in a "finally".
   * @returns Whether it was done to its end, which work that was given up is not. It fails as a piece of it does.
   */
  add(work: Work, when: When, signal?: AbortSignal): Promise<boolean> {
    return new Promise((ended, failed) => {
      this.queue.push({ work, when, signal, waits: false, ended, failed });
      this.wake();
    });
  }

  /**
   * Does so many pieces, and asks for one more frame while work is left that waits for nothing else.
   *
   * @param standing Whether the camera stands.
   */
  go(pieces: number, standing: boolean): void {
    for (let piece = 0; piece < pieces; piece++) {
      const next = this.queue.find(
        ({ when, signal, waits }) => signal?.aborted || (!waits && (standing || when === 'always')),
      );
      if (!next) {
        break;
      }
      this.doPiece(next);
    }
    if (this.queue.some(({ waits }) => !waits)) {
      this.wake();
    }
  }

  /** Gives up everything. */
  stop(): void {
    for (const chore of this.queue.splice(0)) {
      chore.work.return();
      chore.ended(false);
    }
  }

  private doPiece(chore: Chore): void {
    const { work, signal, ended, failed } = chore;
    try {
      if (signal?.aborted) {
        work.return();
        this.end(chore, () => ended(false));
        return;
      }
      const { done, value } = work.next();
      if (done) {
        this.end(chore, () => ended(true));
      } else if (value) {
        this.letWait(chore, value);
      }
    } catch (reason) {
      this.end(chore, () => failed(reason));
    }
  }

  private letWait(chore: Chore, promise: Promise<unknown>): void {
    chore.waits = true;
    promise.then(
      () => {
        chore.waits = false;
        this.wake();
      },
      (reason: unknown) => {
        chore.work.return();
        this.end(chore, () => chore.failed(reason));
      },
    );
  }

  /** Takes work out of the queue, unless it was given up before, and says how it ended. */
  private end(chore: Chore, tell: () => void): void {
    const place = this.queue.indexOf(chore);
    if (place >= 0) {
      this.queue.splice(place, 1);
      tell();
    }
  }
}
