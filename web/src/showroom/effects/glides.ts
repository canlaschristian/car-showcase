import { Color } from 'three';

/** Something that holds numbers under names, such as a material with its roughness. */
export type Holder = object;

/** How a change reaches the car: at once, or on its way over a few frames. */
export interface Motion {
  /** Takes a colour to a new value. */
  color(color: Color, to: Color): void;
  /** Takes the number that a thing holds under a name to a new value, such as the roughness of a paint. */
  number(holder: Holder, key: string, to: number): void;
}

const write = (holder: Holder, key: string, value: number) =>
  void ((holder as Record<string, number>)[key] = value);
const read = (holder: Holder, key: string) => (holder as Record<string, number>)[key];

/** For a car that has just come: it shows what was chosen for it at once. */
export const atOnce: Motion = {
  color: (color, to) => void color.copy(to),
  number: write,
};

/** How long a colour or a number takes to its new value, in milliseconds (section 2.6 of PLAN.md). */
const GLIDE_MS = 600;

/** Slow at first and at the end, so that nothing jerks when the change begins or ends. */
const ease = (t: number) => t * t * (3 - 2 * t);

interface Glide<T> {
  from: T;
  to: T;
  ms: number;
}

/**
 * Colours and numbers on their way to a new value, for the options that a visitor chooses. The engine moves them on
 * frame by frame, while any of them is under way. One that is asked to go elsewhere on the way starts from where it
 * is, so nothing jumps.
 */
export class Glides implements Motion {
  private readonly colors = new Map<Color, Glide<Color>>();
  /** By the thing that holds them, and then by their name. */
  private readonly numbers = new Map<Holder, Map<string, Glide<number>>>();

  /** Whether the next frame can change a colour or a number. */
  get moving(): boolean {
    return this.colors.size > 0 || this.numbers.size > 0;
  }

  color(color: Color, to: Color): void {
    if (this.colors.get(color)?.to.equals(to)) {
      return;
    }
    if (color.equals(to)) {
      this.colors.delete(color);
    } else {
      this.colors.set(color, { from: color.clone(), to: to.clone(), ms: 0 });
    }
  }

  number(holder: Holder, key: string, to: number): void {
    const glides = this.numbers.get(holder) ?? new Map<string, Glide<number>>();
    if (glides.get(key)?.to === to) {
      return;
    }
    if (read(holder, key) === to) {
      glides.delete(key);
    } else {
      glides.set(key, { from: read(holder, key), to, ms: 0 });
    }
    if (glides.size > 0) {
      this.numbers.set(holder, glides);
    } else {
      this.numbers.delete(holder);
    }
  }

  /** Moves every colour and number on by the time that a frame was on the screen. */
  advance(elapsedMs: number): void {
    for (const [color, glide] of this.colors) {
      glide.ms += elapsedMs;
      if (glide.ms < GLIDE_MS) {
        color.lerpColors(glide.from, glide.to, ease(glide.ms / GLIDE_MS));
      } else {
        // Exactly the new value: on the way there, rounding would leave it a hair off.
        color.copy(glide.to);
        this.colors.delete(color);
      }
    }
    for (const [holder, glides] of this.numbers) {
      for (const [key, glide] of glides) {
        glide.ms += elapsedMs;
        if (glide.ms < GLIDE_MS) {
          write(holder, key, glide.from + (glide.to - glide.from) * ease(glide.ms / GLIDE_MS));
        } else {
          write(holder, key, glide.to);
          glides.delete(key);
        }
      }
      if (glides.size === 0) {
        this.numbers.delete(holder);
      }
    }
  }
}
