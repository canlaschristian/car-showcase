/** After this long without scrolling a movement of the wheel has ended, and the walk heads for a car, in milliseconds. */
const PAUSE_MS = 160;
/** A movement shorter than this leads nowhere, in positions: a hand that only rests on a touchpad moves a little. */
const RESTING = 0.05;
/**
 * How strongly the spring pulls the camera to where the visitor wants to be, per second. The camera is at
 * full speed after 1 / SPRING seconds, a seventh of a second, and needs about a second from one car to the next.
 */
const SPRING = 7.5;
/**
 * Closer than this to its goal the camera is there, and its frame takes it the rest of the way. In the hall that
 * is 0.4 mm, so that the last frame moves it less than half a millimetre, less than a pixel even for a car 3 m
 * away: a larger last step would show as a jolt.
 */
const NEAR_ENOUGH = 0.00004;
/**
 * Closer than this to its goal the camera is almost there, in positions. It still glides, so a key that is held down
 * leads on from here and does not stop at each car.
 */
const ALMOST_THERE = 0.1;
/** Slower than this the camera stands still, in positions per second: it would need 1 / SPRING s for that. */
const SLOW_ENOUGH = NEAR_ENOUGH * SPRING;

/**
 * Where the visitor is in the hall, and how scrolling, dragging and the arrow keys move them. It knows nothing
 * of Three.js: it only keeps one number, the hall position. The wheel and the finger move the goal, and the
 * camera follows it like a weight on a spring: it starts gently, is soon at full speed and lands softly. When the
 * visitor stops between two positions, the goal becomes a whole one, at least one on from where the movement began:
 * so a single notch of the wheel leads to the next car. An arrow key does too.
 */
export class HallWalk {
  private at = 0;
  /** How fast the camera moves, in positions per second. */
  private speed = 0;
  /** Where the camera is heading. */
  private goal = 0;
  /** Where it was heading when the visitor began to scroll or drag. */
  private began = 0;
  /** Milliseconds since the visitor last scrolled or dragged. Empty when no rounding of the goal waits for it. */
  private quietFor: number | null = null;

  /** @param last The position before the last car. */
  constructor(private readonly last: number) {}

  /**
   * Whether the camera glides to where the visitor wants to be. For a visitor who asked for less motion it does
   * not: it stays where it is until the visitor has chosen a whole position, and `jump` names it.
   */
  glides = true;

  get position(): number {
    return this.at;
  }

  /** Where the visitor wants to be. The camera is on its way there. */
  get heading(): number {
    return this.goal;
  }

  /**
   * Where the camera goes at once, behind a short fade, when it does not glide: the whole position that the
   * visitor chose. Empty while they still scroll, and once the camera is there.
   */
  get jump(): number | null {
    return !this.glides && this.quietFor === null && this.goal !== this.at ? this.goal : null;
  }

  /** Whether the next frame can change the position. A hall that stands still draws nothing. */
  get moving(): boolean {
    return this.quietFor !== null || this.at !== this.goal || this.speed !== 0;
  }

  /** Whether the camera still passes by what it shows, and is not almost there. */
  get passes(): boolean {
    return Math.abs(this.goal - this.at) > ALMOST_THERE;
  }

  /** The wheel or the finger moved: the goal moves as far, and the camera follows. */
  push(by: number): void {
    if (this.quietFor === null) {
      this.began = this.goal;
    }
    this.goal = this.clamp(this.goal + by);
    this.quietFor = 0;
  }

  /** The finger or the button let go, which ends a movement at once: the next one may follow within the pause. */
  letGo(): void {
    if (this.quietFor !== null) {
      this.endMovement();
    }
  }

  /**
   * An arrow key: head for the next whole position in that direction. A keyboard repeats a key that is held down about
   * 30 times a second. It leads from car to car all the same, because the camera would else rush past all of them at
   * once, and each lit wall would be a flash (docs/performance.md, "Flashes").
   */
  step(direction: 1 | -1, held = false): void {
    if (held && this.passes) {
      return;
    }
    const from = direction > 0 ? Math.floor(this.goal) : Math.ceil(this.goal);
    this.goal = this.clamp(from + direction);
    this.quietFor = null;
  }

  /** Be there at once, and stay. */
  cutTo(position: number): void {
    this.at = this.clamp(position);
    this.goal = this.at;
    this.speed = 0;
    this.quietFor = null;
  }

  /**
   * The camera is there now, behind a cut. A scroll that came on the way, while the picture faded down, still
   * counts, from there.
   */
  landAt(position: number): void {
    this.at = this.clamp(position);
    this.speed = 0;
    if (this.quietFor === null) {
      this.goal = this.at;
    }
  }

  /**
   * One frame later.
   *
   * @param held Whether the visitor still holds the picture, with a button or a finger: then a pause ends nothing.
   * @returns Whether the visitor has moved.
   */
  advance(elapsedMs: number, held = false): boolean {
    if (this.quietFor !== null && !held) {
      this.quietFor += elapsedMs;
      if (this.quietFor >= PAUSE_MS) {
        this.endMovement();
      }
    }
    if (!this.glides || (this.at === this.goal && this.speed === 0)) {
      return false;
    }
    // The exact course of a spring that is just strong enough never to swing past its goal ("critically
    // damped"). So a long frame ends where many short ones would, and a slow screen is as fast as a fast one.
    const seconds = elapsedMs / 1000;
    const off = this.at - this.goal;
    const pull = this.speed + SPRING * off;
    const fade = Math.exp(-SPRING * seconds);
    this.at = this.goal + (off + pull * seconds) * fade;
    this.speed = (this.speed - SPRING * pull * seconds) * fade;
    if (Math.abs(this.goal - this.at) < NEAR_ENOUGH && Math.abs(this.speed) < SLOW_ENOUGH) {
      this.at = this.goal;
      this.speed = 0;
    }
    return true;
  }

  private endMovement(): void {
    this.quietFor = null;
    this.goal = this.whereItLeads();
  }

  /**
   * The whole position that a movement leads to once it has ended: the next one in its direction, or one further on
   * where it went further. It counts from where the movement began and not from where the camera is by now: a long
   * swing on a touchpad has taken the camera past the middle when it ends, and would lead back or a car too far.
   */
  private whereItLeads(): number {
    const by = this.goal - this.began;
    if (Math.abs(by) < RESTING) {
      return this.began;
    }
    const direction = Math.sign(by);
    const next = direction > 0 ? Math.floor(this.began) + 1 : Math.ceil(this.began) - 1;
    const beyond = Math.max(0, Math.round((this.goal - next) * direction));
    return this.clamp(next + direction * beyond);
  }

  private clamp(position: number): number {
    return Math.min(Math.max(position, 0), this.last);
  }
}
