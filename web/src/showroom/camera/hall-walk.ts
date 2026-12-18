/** After this long without scrolling the camera glides to the nearer whole position, in milliseconds. */
const PAUSE_MS = 160;
/** A glide covers about two thirds of what is left in this time. */
const GLIDE_MS = 220;
/** Closer than this to its goal the camera is there. In the hall that is 2 cm. */
const NEAR_ENOUGH = 0.002;

/**
 * Where the visitor is in the hall, and how scrolling, dragging and the arrow keys move them. It knows nothing
 * of Three.js: it only keeps one number, the hall position. The wheel and the finger move it at once. When
 * they stop between two positions, the camera glides on to the nearer one. An arrow key glides to the next.
 */
export class HallWalk {
  private at = 0;
  /** Where the glide ends. Empty while nothing glides. */
  private goal: number | null = null;
  /** Milliseconds since the visitor last scrolled or dragged. Empty when no glide waits for it. */
  private quietFor: number | null = null;

  /** @param last The position before the last car. */
  constructor(private readonly last: number) {}

  get position(): number {
    return this.at;
  }

  /** Whether the next frame can change the position. A hall that stands still draws nothing. */
  get moving(): boolean {
    return this.goal !== null || this.quietFor !== null;
  }

  /** The wheel or the finger moved: go there at once. A glide that is under way ends. */
  push(by: number): void {
    this.at = this.clamp(this.at + by);
    this.goal = null;
    this.quietFor = 0;
  }

  /** An arrow key: glide to the next whole position in that direction. */
  step(direction: 1 | -1): void {
    const from = this.goal ?? (direction > 0 ? Math.floor(this.at) : Math.ceil(this.at));
    const goal = this.clamp(from + direction);
    this.quietFor = null;
    this.goal = goal === this.at ? null : goal;
  }

  /** Be there at once, and stay. */
  cutTo(position: number): void {
    this.at = this.clamp(position);
    this.goal = null;
    this.quietFor = null;
  }

  /**
   * One frame later.
   *
   * @returns Whether the visitor has moved.
   */
  advance(elapsedMs: number): boolean {
    if (this.quietFor !== null) {
      this.quietFor += elapsedMs;
      if (this.quietFor < PAUSE_MS) {
        return false;
      }
      this.quietFor = null;
      const nearer = Math.round(this.at);
      this.goal = nearer === this.at ? null : nearer;
    }
    if (this.goal === null) {
      return false;
    }
    // The same share of the rest in the same time, however long a frame is. So a slow screen is as fast as
    // a fast one, and a move that is interrupted never jumps.
    this.at += (this.goal - this.at) * (1 - Math.exp(-elapsedMs / GLIDE_MS));
    if (Math.abs(this.goal - this.at) < NEAR_ENOUGH) {
      this.at = this.goal;
      this.goal = null;
    }
    return true;
  }

  private clamp(position: number): number {
    return Math.min(Math.max(position, 0), this.last);
  }
}
