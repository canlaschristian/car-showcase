import { Color } from 'three';

/** How a change reaches the car: at once, or on its way over a few frames. */
export interface Motion {
  /** Takes a colour to a new value. */
  color(color: Color, to: Color): void;
}

/** For a car that has just come: it shows what was chosen for it at once. */
export const atOnce: Motion = {
  color: (color, to) => void color.copy(to),
};

/** How long a colour takes to its new value, in milliseconds (section 2.6 of PLAN.md). */
const GLIDE_MS = 600;

/** Slow at first and at the end, so that nothing jerks when the change begins or ends. */
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Colours on their way to a new value, for the options that a visitor chooses. The engine moves them on frame by
 * frame, while any of them is under way. A colour that is asked to go elsewhere on the way starts from where it
 * is, so nothing jumps.
 */
export class Glides implements Motion {
  private readonly underWay = new Map<Color, { from: Color; to: Color; ms: number }>();

  /** Whether the next frame can change a colour. */
  get moving(): boolean {
    return this.underWay.size > 0;
  }

  color(color: Color, to: Color): void {
    if (this.underWay.get(color)?.to.equals(to)) {
      return;
    }
    if (color.equals(to)) {
      this.underWay.delete(color);
    } else {
      this.underWay.set(color, { from: color.clone(), to: to.clone(), ms: 0 });
    }
  }

  /** Moves every colour on by the time that a frame was on the screen. */
  advance(elapsedMs: number): void {
    for (const [color, glide] of this.underWay) {
      glide.ms += elapsedMs;
      if (glide.ms < GLIDE_MS) {
        color.lerpColors(glide.from, glide.to, ease(glide.ms / GLIDE_MS));
      } else {
        // Exactly the new value: on the way there, rounding would leave it a hair off.
        color.copy(glide.to);
        this.underWay.delete(color);
      }
    }
  }
}
