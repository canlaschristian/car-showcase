import { FrameClock } from './frame-loop';

/** A clock for tests. It stands still until the test turns it by hand. */
export class HandClock implements FrameClock {
  private readonly frames = new Map<number, (now: number) => void>();
  private handles = 0;
  private now = 1000;

  /** How many frames wait for the next tick. A loop at rest has none. */
  get waiting(): number {
    return this.frames.size;
  }

  request(frame: (now: number) => void): number {
    this.frames.set(++this.handles, frame);
    return this.handles;
  }

  cancel(handle: number): void {
    this.frames.delete(handle);
  }

  /** Lets time pass and runs the frames that waited for it. */
  tick(ms = 16): void {
    this.now += ms;
    const due = [...this.frames.values()];
    this.frames.clear();
    for (const frame of due) {
      frame(this.now);
    }
  }
}
