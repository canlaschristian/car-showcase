import { CarView, Turned } from '../../showroom/contract';
import { CarDto, CarViewDto } from './api/models';

/**
 * Turned by less than this, in degrees, a close view still shows what it is for. From further round a spoke of the rim
 * can hide the brake behind it.
 */
const STILL_CLOSE_DEG = 10;

/** A view of a car as the engine takes it. Empty when the car has no view of that name. */
export function viewOf(car: CarDto, code: string): CarView | undefined {
  const view = car.views.find((candidate) => candidate.code === code);
  return view && toEngine(view);
}

/**
 * The view in which a visitor arrives at a car: the first in the order of the database, which is the order of the
 * view buttons and of the number keys. In the seed files that is the three-quarter view (section 2.3 of PLAN.md).
 */
export function firstViewOf(car: CarDto): CarView | undefined {
  const [first] = car.views;
  return first && toEngine(first);
}

/**
 * The view that shows what a visitor sees: that of the camera, or once they have turned the car the one nearest to where
 * they look from. No other view comes as close to a wheel as a close one, so that counts only where they stand in it.
 */
export function seenView(
  views: readonly CarViewDto[],
  camera: CarViewDto,
  turned?: Turned,
): CarViewDto {
  if (!turned || (camera.alongM > 0 && angleBetween(camera, turned) < STILL_CLOSE_DEG)) {
    return camera;
  }
  const whole = views.filter(({ alongM }) => alongM === 0);
  return whole.reduce(
    (nearest, view) =>
      angleBetween(view, turned) < angleBetween(nearest, turned) ? view : nearest,
    whole[0] ?? camera,
  );
}

type Direction = Pick<Turned, 'azimuthDeg' | 'elevationDeg'>;

/** Between two directions from which one can look at a car, in degrees. */
function angleBetween(one: Direction, other: Direction): number {
  const rad = Math.PI / 180;
  const [up, otherUp] = [one.elevationDeg * rad, other.elevationDeg * rad];
  const around = (one.azimuthDeg - other.azimuthDeg) * rad;
  const cos =
    Math.sin(up) * Math.sin(otherUp) + Math.cos(up) * Math.cos(otherUp) * Math.cos(around);
  return Math.acos(Math.min(1, cos)) / rad;
}

function toEngine({
  code,
  azimuthDeg,
  elevationDeg,
  distanceM,
  targetHeightM,
  fovDeg,
  alongM,
}: CarDto['views'][number]): CarView {
  return { code, azimuthDeg, elevationDeg, distanceM, targetHeightM, fovDeg, alongM };
}
