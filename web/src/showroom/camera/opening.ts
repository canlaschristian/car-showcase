/** From when to when a part of the opening lasts, in ms from the moment that it was asked for. */
interface Span {
  from: number;
  to: number;
}

/**
 * The opening on one timeline of 8 seconds (section 2.3 of PLAN.md, and docs/hall-brief.md): the gate opens, the camera
 * glides in, the dial appears, and last the light walls light up one after another. Whoever makes the glide shorter
 * counts the flashes again, with e2e/measure-flashes.mjs: in 4 s the brick and the windows swept past too fast.
 */
export const OPENING = {
  gate: { from: 0, to: 1800 } satisfies Span,
  /** From the street into the doorway. When the camera has landed, the visitor may walk, and the dial appears. */
  glide: { from: 500, to: 5500 } satisfies Span,
  /** The first wall begins to light up, and each next one so much later. A wall takes 1.1 s (light-wall.ts). */
  walls: { from: 5700, every: 300 },
};

/** For this share of the glide the camera gathers speed: from rest to full speed at once would jerk. */
const GATHERS_SPEED = 0.2;

/** How much of a part has passed, from 0 to 1. */
const shareOf = ({ from, to }: Span, ms: number) =>
  Math.min(1, Math.max(0, (ms - from) / (to - from)));

/** Starts slowly and lands softly, as a heavy gate moves. */
const heavy = (t: number) => t * t * (3 - 2 * t);

/**
 * Starts fast, once it has gathered speed, and lands softly: it brakes evenly, as a car that rolls to a stop. The other
 * moves of the camera brake harder at first and creep to their end, which on this long way would take a second and a
 * half.
 */
function gliding(t: number): number {
  const even = t < GATHERS_SPEED ? (t * t) / (2 * GATHERS_SPEED) : t - GATHERS_SPEED / 2;
  return 1 - (1 - even / (1 - GATHERS_SPEED / 2)) ** 2;
}

/** The opening under way. It knows the times, and the engine moves the things. */
export class Opening {
  private elapsedMs = 0;

  advance(elapsedMs: number): void {
    this.elapsedMs += elapsedMs;
  }

  /** How far the gate is open, from 0 to 1. */
  get gate(): number {
    return heavy(shareOf(OPENING.gate, this.elapsedMs));
  }

  /** How much of its way into the doorway the camera has come, from 0 to 1. */
  get glide(): number {
    return gliding(shareOf(OPENING.glide, this.elapsedMs));
  }

  /** Whether the camera has landed. Then the visitor is in the hall, and only the light walls are still to come. */
  get landed(): boolean {
    return this.elapsedMs >= OPENING.glide.to;
  }

  /** How long it still takes until a light wall lights up, in ms. 0 is the wall nearest to the doors. */
  untilWall(wall: number): number {
    return Math.max(0, OPENING.walls.from + wall * OPENING.walls.every - this.elapsedMs);
  }
}
