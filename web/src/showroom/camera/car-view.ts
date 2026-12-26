import { Object3D, Vector3 } from 'three';

/** Where a car stands, as its views measure it. All three are in the coordinates of the scene. */
export interface CarPlace {
  /** The middle of the car, on the floor. */
  at: Vector3;
  /** Where its nose points. */
  nose: Vector3;
  /** From the light wall behind the car towards the car. A camera on this side looks straight at the wall. */
  out: Vector3;
}

/**
 * Measures a car's place from two named points of the hall: its bay and the light wall behind it. A car stands
 * in its bay as the bay is turned, so its nose points where the bay's +Z points.
 */
export function carPlace(bay: Object3D, wall: Object3D): CarPlace {
  const at = bay.getWorldPosition(new Vector3());
  return {
    at,
    nose: flat(bay.getWorldDirection(new Vector3())),
    out: flat(at.clone().sub(wall.getWorldPosition(new Vector3()))),
  };
}

/** The same direction along the floor, one long. */
const flat = (direction: Vector3) => direction.clone().setY(0).normalize();
