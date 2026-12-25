import { MathUtils } from 'three';
import { CarView, Turn, Turned } from '../contract';
import { LIMITS, Orbit, orbitOf, turned } from './orbit';

/** After this long the camera has gone two thirds of the way on which a button sent it, in ms. */
const FOLLOW_MS = 90;
/** Closer than this to its end, in degrees, a glide is over. For the zoom it is a share of the whole way. */
const NEAR_DEG = 0.02;
const NEAR_ZOOM = 0.001;
/** Less than this left to a limit, in degrees and of the whole zoom, is nothing that a visitor would see. */
const AT_THE_END_DEG = 1;
const AT_THE_END_ZOOM = 0.02;

/**
 * The car at which the camera stands, and how the visitor has turned and zoomed it, within the limits of section 2.4
 * of PLAN.md. A finger moves it at once. A button sends it on a short way, on which it glides.
 */
export class TurnedCar {
  /** How it stands now, and how it will stand. The same while nothing glides. */
  private now: Turned;
  private end: Turned;
  /** Whether it stands otherwise than its view says. */
  byHand: boolean;

  /** @param left How the visitor had left it. Without that it stands as the view says, also outside the limits. */
  constructor(
    readonly slug: string,
    readonly view: CarView,
    left: Turned | null,
  ) {
    const { azimuthDeg, elevationDeg } = view;
    this.now = left ?? { azimuthDeg, elevationDeg, zoom: 0 };
    this.end = this.now;
    this.byHand = left !== null;
  }

  get azimuthDeg(): number {
    return this.now.azimuthDeg;
  }

  get elevationDeg(): number {
    return this.now.elevationDeg;
  }

  /** From 0, the lens of the view, to 1, the narrowest. */
  get zoom(): number {
    return this.now.zoom;
  }

  /** How it stands once it has come to rest. */
  get goal(): Turned {
    return this.end;
  }

  /** The view as it is turned now, with the lens that it brings: that one may be widened, and then zoomed. */
  get orbit(): Orbit {
    return { ...orbitOf(this.view), ...only(this.now) };
  }

  turn(azimuthDeg: number, elevationDeg: number, how: 'at once' | 'glide'): void {
    const from = how === 'glide' ? this.end : this.now;
    const to = turned(
      orbitOf(this.view),
      from.azimuthDeg + azimuthDeg,
      from.elevationDeg + elevationDeg,
    );
    this.move({ ...from, ...only(to) }, how);
  }

  /** @param share Of the whole way from the lens of the view to the narrowest. */
  zoomIn(share: number, how: 'at once' | 'glide'): void {
    const from = how === 'glide' ? this.end : this.now;
    this.move({ ...from, zoom: MathUtils.clamp(from.zoom + share, 0, 1) }, how);
  }

  /** @returns Whether it glides on. */
  advance(elapsedMs: number): boolean {
    const { now, end } = this;
    if (now === end) {
      return false;
    }
    const share = 1 - Math.exp(-elapsedMs / FOLLOW_MS);
    const next = {
      azimuthDeg: MathUtils.lerp(now.azimuthDeg, end.azimuthDeg, share),
      elevationDeg: MathUtils.lerp(now.elevationDeg, end.elevationDeg, share),
      zoom: MathUtils.lerp(now.zoom, end.zoom, share),
    };
    const there =
      Math.abs(next.azimuthDeg - end.azimuthDeg) < NEAR_DEG &&
      Math.abs(next.elevationDeg - end.elevationDeg) < NEAR_DEG &&
      Math.abs(next.zoom - end.zoom) < NEAR_ZOOM;
    this.now = there ? end : next;
    return true;
  }

  /**
   * The directions in which it goes no further, or so little that nobody would see it: the three-quarter view of every
   * car stands only half a degree above the lowest one.
   *
   * @param noseToTheRight 1 when the nose of the car points to the right for a camera that looks straight at its light
   * wall, and -1 when it points to the left.
   */
  ends(noseToTheRight: 1 | -1): Turn[] {
    const { azimuthDeg, elevationDeg, zoom } = this.end;
    // A finger that goes to the right sends the camera to its left: away from a nose on the right.
    const right = -noseToTheRight * azimuthDeg;
    const reached: [Turn, boolean][] = [
      ['left', right < AT_THE_END_DEG - LIMITS.aroundDeg],
      ['right', right > LIMITS.aroundDeg - AT_THE_END_DEG],
      ['higher', elevationDeg > LIMITS.highestDeg - AT_THE_END_DEG],
      ['lower', elevationDeg < LIMITS.lowestDeg + AT_THE_END_DEG],
      ['closer', zoom > 1 - AT_THE_END_ZOOM],
      ['farther', zoom < AT_THE_END_ZOOM],
    ];
    return reached.filter(([, end]) => end).map(([turn]) => turn);
  }

  private move(to: Turned, how: 'at once' | 'glide'): void {
    this.end = to;
    if (how === 'at once') {
      this.now = to;
    }
    this.byHand = true;
  }
}

/** The two angles alone. */
const only = ({ azimuthDeg, elevationDeg }: { azimuthDeg: number; elevationDeg: number }) => ({
  azimuthDeg,
  elevationDeg,
});
