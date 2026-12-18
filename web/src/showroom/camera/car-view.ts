import { MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { CarView } from '../contract';

const UP = new Vector3(0, 1, 0);

/** Where a car stands, as its views measure it. All three are in the coordinates of the scene. */
export interface CarPlace {
  /** The middle of the car, on the floor. */
  at: Vector3;
  /** Where its nose points. */
  nose: Vector3;
  /** From the light wall behind the car towards the car. A camera on this side looks straight at the wall. */
  out: Vector3;
}

/** Where the camera stands, where it looks, and its lens. */
export interface CarPose {
  at: Vector3;
  quaternion: Quaternion;
  fovDeg: number;
}

/**
 * The camera for a view of a car (section 2.4 of PLAN.md). A view is five numbers: the angle around the car,
 * the angle up, the distance, the height it looks at, and the lens. An angle of 0° looks straight at the light
 * wall, and positive angles turn towards the car's nose, on both sides of the hall.
 */
export function carPose(place: CarPlace, view: CarView): CarPose {
  const out = flat(place.out);
  // Along the car towards its nose, exactly square to "out", so that the distance comes out right.
  const nose = flat(place.nose);
  const along = nose.addScaledVector(out, -nose.dot(out)).normalize();

  const around = MathUtils.degToRad(view.azimuthDeg);
  const up = MathUtils.degToRad(view.elevationDeg);
  const direction = out
    .multiplyScalar(Math.cos(around))
    .addScaledVector(along, Math.sin(around))
    .multiplyScalar(Math.cos(up))
    .addScaledVector(UP, Math.sin(up));

  const target = place.at.clone().addScaledVector(UP, view.targetHeightM);
  const at = target.clone().addScaledVector(direction, view.distanceM);
  // For a camera, Three.js turns the view direction (-Z) from the eye to the target.
  const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(at, target, UP));
  return { at, quaternion, fovDeg: view.fovDeg };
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
