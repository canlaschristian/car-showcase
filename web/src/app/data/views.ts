import { CarView } from '../../showroom/contract';
import { CarDto } from './api/models';

/** A view of a car as the engine takes it. Empty when the car has no view of that name. */
export function viewOf(car: CarDto, code: string): CarView | undefined {
  const view = car.views.find((candidate) => candidate.code === code);
  return view && toEngine(view);
}

/**
 * The view in which a visitor arrives at a car: the first in the order of the database, which is the order of the
 * view buttons and of the keys 1 to 5. In the seed files that is the three-quarter view (section 2.3 of PLAN.md).
 */
export function firstViewOf(car: CarDto): CarView | undefined {
  const [first] = car.views;
  return first && toEngine(first);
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
