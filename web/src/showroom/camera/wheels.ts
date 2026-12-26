import { MathUtils, Vector3 } from 'three';
import { CarView } from '../contract';
import { CarPlace } from './car-view';
import { lensToFit } from './lens';
import { Orbit, orbitOf, orbitShot } from './orbit';
import { UP } from './shot';

/** What a picture of a wheel shows, with some air: so far along the car from its axle, and from the floor up. */
const AROUND_M = 0.36;
const HIGH_M = 0.72;
/** Beside the middle of a car: from where to where its wheels stand, and the side of them that one sees. */
const OUT_M = [0.6, 0.95];
const FACE_M = 0.85;
/** This share of the free picture stays free beside them. The ends of the car are cut off anyway. */
const MARGIN = 0.02;
/**
 * Both wheels are a close view as long as they need no wider lens than this, through which they would be hardly larger
 * than in the view of the side, and stand this high on the screen, in CSS pixels, so that one sees what is behind a rim.
 */
const WIDEST_FOR_BOTH_DEG = 34;
const LEAST_FOR_BOTH_PX = 130;
const WHEEL_M = 0.65;
/** On a very wide screen both would fit through a narrower one, but nobody sees a car as close as that. */
const NARROWEST_FOR_BOTH_DEG = 21;

/**
 * A view of the wheels (CarView.alongM), as the visitor has turned it, in a free picture of this size. It shows both
 * wheels of the near side as large as they fit, and where they would come out small, as on a phone, the front one through
 * the lens of the view. Which of the two hangs on the picture alone: while the visitor turns the car nothing jumps.
 *
 * @param free The free picture now, for the lens.
 * @param settled The free picture once it has followed the panel of the page. It says which wheels show, so that the
 *   camera does not change its mind while the panel comes.
 */
export function closeTo(
  view: CarView,
  orbit: Orbit,
  place: CarPlace,
  free: { width: number; height: number },
  settled = free,
): Orbit {
  const lens = (axles: number[], seen: Orbit, { width, height } = free) =>
    lensToFit(
      axles.flatMap((axle) => aroundAxle(place, axle)),
      orbitShot(place, seen),
      width / height,
      MARGIN,
    );
  const both = [-view.alongM, view.alongM];
  const stored = lens(both, orbitOf(view), settled);
  const half = Math.tan(MathUtils.degToRad(stored) / 2) * (view.distanceM - FACE_M);
  const wheelPx = (settled.height * WHEEL_M) / (2 * half);
  if (stored <= WIDEST_FOR_BOTH_DEG && wheelPx >= LEAST_FOR_BOTH_PX) {
    return { ...orbit, lensDeg: Math.max(NARROWEST_FOR_BOTH_DEG, lens(both, orbit)) };
  }
  // The camera turns around the middle of the car, and the wheel stands beside it.
  const beside = FACE_M * Math.tan(MathUtils.degToRad(view.azimuthDeg));
  const front = { ...orbit, alongM: view.alongM - beside };
  return { ...front, lensDeg: Math.max(orbit.lensDeg, lens([view.alongM], front)) };
}

/** The corners of the space around a wheel of the near side. The car stands in the middle of its axles. */
function aroundAxle({ at, nose, out }: CarPlace, axleM: number): Vector3[] {
  return [axleM - AROUND_M, axleM + AROUND_M].flatMap((along) =>
    OUT_M.flatMap((aside) =>
      [0, HIGH_M].map((up) =>
        at.clone().addScaledVector(nose, along).addScaledVector(out, aside).addScaledVector(UP, up),
      ),
    ),
  );
}
