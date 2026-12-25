/** A cut fades the picture down, and up again, in this long each, in ms: "a short fade" (section 2.5 of PLAN.md). */
const FADE_MS = 150;

/** What a cut asks for while it is under way. */
export interface Cut {
  /** Whether the camera may move now. Until then the picture stays dark. */
  mayMove(): boolean;
  /** Moves the camera, once the picture is dark. */
  move(): void;
}

/** The short fade of a cut: the picture fades down, the camera moves in the dark, and the picture fades up again. */
export class Fade {
  /** How long it has faded, and whether the camera has moved. Empty without a cut. */
  private now: { elapsedMs: number; moved: boolean } | null = null;

  /** Whether a cut is under way. */
  get runs(): boolean {
    return this.now !== null;
  }

  /** Whether the picture still fades down, or is dark: the camera has not moved yet. */
  get isDown(): boolean {
    return this.now !== null && !this.now.moved;
  }

  /** Whether the picture is dark, and the camera has not moved yet. */
  get isDark(): boolean {
    return this.isDown && this.now!.elapsedMs >= FADE_MS;
  }

  /** How bright the picture is: during a cut it goes down to 0 and up again. */
  get brightness(): number {
    if (!this.now) {
      return 1;
    }
    const share = this.now.elapsedMs / FADE_MS;
    return share < 1 ? 1 - share : Math.min(1, share - 1);
  }

  /**
   * Begins a cut. One that comes while the picture still fades down needs no other. One that comes while it fades up
   * fades it down again from as bright as it is.
   */
  begin(): void {
    if (!this.isDown) {
      this.now = { elapsedMs: FADE_MS * (1 - this.brightness), moved: false };
    }
  }

  /** @returns Whether the cut is over now. */
  advance(elapsedMs: number, cut: Cut): boolean {
    const { now } = this;
    if (!now) {
      return false;
    }
    now.elapsedMs += elapsedMs;
    if (!now.moved && now.elapsedMs >= FADE_MS) {
      if (cut.mayMove()) {
        now.moved = true;
        cut.move();
      } else {
        now.elapsedMs = FADE_MS;
      }
    }
    const over = now.elapsedMs >= 2 * FADE_MS;
    if (over) {
      this.now = null;
    }
    return over;
  }
}
