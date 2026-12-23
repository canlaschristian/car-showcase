import { Box3, MathUtils, Quaternion, Vector3 } from 'three';
import { cornersOf, coveredPart, freeAspect, lensToFit, Screen } from './lens';
import { looking, Shot, UP } from './shot';

/** So far the camera goes to each side, and up and down, while the visitor looks around, in metres. */
const LOOKS_AROUND_M = { across: 1.5, up: 0.3 };
/** How fast the camera follows the visitor, in ms: after this long it has come two thirds of the way. */
const FOLLOWS_MS = 250;
/** Closer than this to where the visitor wants it, the camera is there. */
const NEAR = 0.001;
/** This share of the picture stays free around the front on every side. */
const MARGIN = 0.03;

/**
 * The camera on the street, before the front of the hall. Its lens shows the whole front on every screen: on an upright
 * phone it widens until the front fits. The visitor can look around a little: the camera goes with the mouse, or
 * against a finger, while it keeps looking at the same point of the front, so the hall moves behind its gate.
 */
export class StreetView {
  private readonly front: readonly Vector3[];
  /** Where the visitor wants to look from: from -1 on the left to 1 on the right, and from -1 below to 1 above. */
  private readonly wanted = { x: 0, y: 0 };
  private readonly shown = { x: 0, y: 0 };

  /**
   * @param at Where the file puts the camera, and how it is turned.
   * @param front The box of the front, which the picture shows as a whole.
   * @param lensDeg The lens of a picture of which no panel takes a part, where the front fits.
   */
  constructor(
    private readonly at: Vector3,
    private readonly turned: Quaternion,
    front: Box3,
    private readonly lensDeg: number,
  ) {
    this.front = cornersOf(front);
  }

  /** The visitor looks from here now: from -1 on the left to 1 on the right, and from -1 below to 1 above. */
  lookFrom(x: number, y: number): void {
    this.wanted.x = MathUtils.clamp(x, -1, 1);
    this.wanted.y = MathUtils.clamp(y, -1, 1);
  }

  /** The visitor looks from so much farther to the right, and farther up. */
  lookBy(x: number, y: number): void {
    this.lookFrom(this.wanted.x + x, this.wanted.y + y);
  }

  /** The camera stands where the visitor looks from, without a way there. */
  settle(): void {
    Object.assign(this.shown, this.wanted);
  }

  /** @returns Whether the camera has moved. */
  advance(elapsedMs: number): boolean {
    const { wanted, shown } = this;
    if (shown.x === wanted.x && shown.y === wanted.y) {
      return false;
    }
    const share = 1 - Math.exp(-elapsedMs / FOLLOWS_MS);
    const near = (from: number, to: number) =>
      Math.abs(to - from) < NEAR ? to : MathUtils.lerp(from, to, share);
    shown.x = near(shown.x, wanted.x);
    shown.y = near(shown.y, wanted.y);
    return true;
  }

  /**
   * What the camera shows. A panel along the bottom moves the front up and leaves it as large as it is, as long as it
   * still fits there.
   */
  shot(screen: Screen): Shot {
    const straight = looking(this.at, this.turned, this.lensDeg);
    const right = new Vector3(1, 0, 0).applyQuaternion(this.turned);
    const free = 1 - coveredPart(screen).bottom / screen.height;
    const asLarge = Math.tan(MathUtils.degToRad(this.lensDeg) / 2) * free;
    return {
      at: straight.at
        .clone()
        .addScaledVector(right, this.shown.x * LOOKS_AROUND_M.across)
        .addScaledVector(UP, this.shown.y * LOOKS_AROUND_M.up),
      target: straight.target,
      lensDeg: Math.max(
        2 * MathUtils.radToDeg(Math.atan(asLarge)),
        lensToFit(this.front, straight, freeAspect(screen), MARGIN),
      ),
    };
  }
}
