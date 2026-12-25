import { MathUtils } from 'three';
import { CarView, CoveredArea } from '../contract';
import { Bay, Bays } from '../stage/bay';
import { CarPlace, carPlace } from './car-view';
import { HallPath } from './hall-path';
import {
  cornersOf,
  coveredPart,
  eachEdge,
  freeAspect,
  freePicture,
  isSameArea,
  lensToFit,
  NOTHING_COVERED,
  Screen,
} from './lens';
import { Orbit, orbitShot, zoomed } from './orbit';
import { looking, Shot } from './shot';
import { TurnedCar } from './turned-car';
import { closeTo } from './wheels';

/** The lens in the hall and on the street, in degrees (docs/models.md). Every view of a car brings its own. */
export const HALL_LENS = 38;
/**
 * In the hall the camera sees at least this far across, in degrees. On a wide screen 38° high is more, but on an
 * upright phone it would be 23°, and the doorway would show only the front of the first car.
 */
const LEAST_ACROSS_DEG = 45;
/**
 * How fast the picture follows a panel that takes more or less of the canvas, in ms: after this long it has come
 * two thirds of the way, and it never jumps.
 */
const COVER_MS = 120;
/** Closer than this, in CSS pixels, the picture is where the panel wants it. */
const COVER_NEAR_PX = 0.5;

/** The bay of a car, and where the car stands in it. */
export interface CarAt {
  bay: Bay;
  place: CarPlace;
}

/**
 * With which lens the camera sees the hall and the cars. It depends on the shape of the canvas, and on the part of it
 * that the page leaves free.
 */
export class Framing {
  /** Empty while the canvas is hidden. */
  canvasSize: { width: number; height: number } | null = null;
  /** The space that the page takes of the canvas. The picture follows it, a little later. */
  wanted: CoveredArea = NOTHING_COVERED;
  private left: CoveredArea = NOTHING_COVERED;

  constructor(private readonly bays: Bays) {}

  /** The canvas, and the space that the page takes on it. Without a size it counts as a canvas of 16:9. */
  get screen(): Screen {
    return {
      width: this.canvasSize?.width ?? 1280,
      height: this.canvasSize?.height ?? 720,
      covered: this.left,
    };
  }

  /** The space that the picture leaves the page now. */
  get covered(): CoveredArea {
    return this.left;
  }

  /** Whether the picture leaves the page the space that it takes. */
  get fitsThePage(): boolean {
    return isSameArea(this.left, this.wanted);
  }

  /** The picture leaves the page its space at once. */
  settle(): void {
    this.left = { ...this.wanted };
  }

  /** The picture has gone this share of its way, from the space that it left before to the one that the page takes. */
  goFrom(before: CoveredArea, share: number): void {
    this.left = eachEdge(before, this.wanted, (from, to) => MathUtils.lerp(from, to, share));
  }

  /** The picture follows the page for so long. */
  follow(elapsedMs: number): void {
    // The first frame after a rest takes no time, and moves nothing: the glide is still on its way.
    const share = 1 - Math.exp(-elapsedMs / COVER_MS);
    this.left = eachEdge(this.left, this.wanted, (from, to) =>
      Math.abs(to - from) < COVER_NEAR_PX ? to : MathUtils.lerp(from, to, share),
    );
  }

  /** How wide the free part of the picture is for its height. */
  get freeAspect(): number {
    return freeAspect(this.screen);
  }

  /** The part of the canvas that the picture keeps free of the car now, in whole pixels. */
  get coveredNow(): CoveredArea {
    const now = coveredPart(this.screen);
    return eachEdge(now, now, Math.round);
  }

  /** The lens of the hall: 38° high, and wider where that would see less than 45° across. */
  get hallLens(): number {
    const { width, height } = this.screen;
    const across = Math.tan(MathUtils.degToRad(LEAST_ACROSS_DEG) / 2);
    return Math.max(HALL_LENS, 2 * MathUtils.radToDeg(Math.atan((across * height) / width)));
  }

  /** What the camera shows at a hall position. */
  hallShot(path: HallPath, position: number): Shot {
    const pose = path.poseAt(position);
    return looking(pose.at, pose.quaternion, this.hallLens);
  }

  /** What the camera shows at a view of a car, as the visitor turned and zoomed it. */
  carShot(car: TurnedCar, at: CarAt): Shot {
    return orbitShot(at.place, this.carOrbit(car, at));
  }

  /** A view of a car, as the visitor turned and zoomed it, with a lens that fits. */
  carOrbit(car: TurnedCar, at: CarAt): Orbit {
    return zoomed(this.fitted(car.view, car.orbit, at), car.zoom);
  }

  /**
   * A view, as the visitor turned it, that shows what it is for: the whole car, for which the lens is widened, if need
   * be, until every corner of its box is in the free picture, or its wheels.
   */
  fitted(view: CarView, orbit: Orbit, { bay, place }: CarAt): Orbit {
    // As the panel is shown, which follows the page a little later: lens and picture glide together.
    const { screen } = this;
    if (view.alongM > 0) {
      const settled = freePicture({ ...screen, covered: this.wanted });
      return closeTo(view, orbit, place, freePicture(screen), settled);
    }
    if (!bay.box) {
      return orbit;
    }
    const needed = lensToFit(cornersOf(bay.box), orbitShot(place, orbit), freeAspect(screen));
    return { ...orbit, lensDeg: Math.max(orbit.lensDeg, needed) };
  }

  /** The bay of a car, and where the car stands in it. Empty when the car or its points are not in the hall. */
  carAt(slug: string): CarAt | null {
    const car = this.bays.cars.find((asked) => asked.slug === slug);
    const point = car && this.bays.point(car.anchor);
    const wall = car && this.bays.wallPoint(car.anchor);
    return car && point && wall
      ? { bay: this.bays.named(car.anchor), place: carPlace(point, wall) }
      : null;
  }
}
