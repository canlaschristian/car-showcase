import { Vector3 } from 'three';
import { CarView } from '../contract';
import { CarPlace } from './car-view';

/** The five views of every car, as the seed files have them. */
export const VIEWS: readonly CarView[] = [
  {
    code: 'three-quarter',
    azimuthDeg: 34,
    elevationDeg: 5,
    distanceM: 7.4,
    targetHeightM: 1,
    fovDeg: 42,
  },
  {
    code: 'front',
    azimuthDeg: 70,
    elevationDeg: 5,
    distanceM: 6.4,
    targetHeightM: 0.85,
    fovDeg: 42,
  },
  { code: 'side', azimuthDeg: 0, elevationDeg: 4, distanceM: 7, targetHeightM: 1.1, fovDeg: 42 },
  { code: 'rear', azimuthDeg: -60, elevationDeg: 7, distanceM: 6.8, targetHeightM: 1, fovDeg: 42 },
  { code: 'top', azimuthDeg: 0, elevationDeg: 80, distanceM: 4.6, targetHeightM: 0.4, fovDeg: 55 },
];

export const view = (code: string): CarView => {
  const found = VIEWS.find((one) => one.code === code);
  if (!found) {
    throw new Error(`No view ${code}`);
  }
  return found;
};

/**
 * The hall that hall.py builds (hall/v3), in the coordinates of the scene: 16 m wide, the doors at z = 0 and the
 * hall towards -z. Five bays from 18 m on, 10 m apart, the first on the right, each car 3.5 m from the middle
 * with its nose towards the doors.
 */
export const HALL = {
  halfWidthM: 8,
  lengthM: 68,
  eyeM: 1.9,
  bays: [18, 28, 38, 48, 58].map((depth, index): CarPlace & { side: 1 | -1 } => {
    const side = index % 2 === 0 ? 1 : -1;
    return {
      side,
      at: new Vector3(side * 3.5, 0, -depth),
      nose: new Vector3(0, 0, 1),
      out: new Vector3(-side, 0, 0),
    };
  }),
  /** The middle of the hall at the height of the eye, and the way into it. */
  middle: { at: new Vector3(0, 1.9, 0), along: new Vector3(0, 0, -1) },
};

/** The first car, on the right, and the second, on the left. */
export const [FIRST, SECOND] = HALL.bays;
