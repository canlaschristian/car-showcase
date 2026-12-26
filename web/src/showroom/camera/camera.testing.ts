import { PerspectiveCamera, Vector3 } from 'three';
import audi from '../../../../api/src/Showroom.Api/Data/Seed/cars/audi-r8-2015.json';
import bmw from '../../../../api/src/Showroom.Api/Data/Seed/cars/bmw-m3-1986.json';
import lancia from '../../../../api/src/Showroom.Api/Data/Seed/cars/lancia-delta-integrale-1993.json';
import mazda from '../../../../api/src/Showroom.Api/Data/Seed/cars/mazda-rx7-1992.json';
import porsche from '../../../../api/src/Showroom.Api/Data/Seed/cars/porsche-911-turbo-1975.json';
import { CarView } from '../contract';
import { CarPlace } from './car-view';
import { quaternionOf, Shot } from './shot';

/** The views of the car in each bay, from the first bay on, as the seed files have them. */
export const VIEWS_IN_BAYS: readonly (readonly CarView[])[] = [
  porsche,
  bmw,
  mazda,
  audi,
  lancia,
].map((car) => car.views.map((view) => ({ ...view, alongM: view.alongM ?? 0 })));

/** Views as those of a car, for the tests of moves and lenses, which stay when a seed file changes. */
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
].map((view) => ({ ...view, alongM: 0 }));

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

/** A close view of the wheels, as each car has one. */
export const WHEELS: CarView = {
  code: 'detail',
  azimuthDeg: 12,
  elevationDeg: 3,
  distanceM: 6,
  targetHeightM: 0.6,
  fovDeg: 26,
  alongM: 1.14,
};

/** Where the corners of a box land on the canvas, in pixels from its top left corner. */
export function onCanvas(
  corners: Vector3[],
  shot: Shot,
  camera: PerspectiveCamera,
  width: number,
  height: number,
) {
  camera.position.copy(shot.at);
  camera.quaternion.copy(quaternionOf(shot));
  camera.updateMatrixWorld();
  return corners.map((corner) => {
    const ndc = corner.clone().project(camera);
    return { x: ((ndc.x + 1) / 2) * width, y: ((1 - ndc.y) / 2) * height };
  });
}
