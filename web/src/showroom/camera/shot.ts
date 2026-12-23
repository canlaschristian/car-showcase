import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

export const UP = new Vector3(0, 1, 0);
/** In the hall and on the street the camera looks at a point this far ahead, in metres. */
const LOOK_AHEAD_M = 30;

/**
 * What the camera shows: where it stands, the point it looks at, and its lens. The lens is the height of the
 * free picture in degrees, the part of the canvas that no panel covers (section 2.4 of PLAN.md).
 */
export interface Shot {
  at: Vector3;
  target: Vector3;
  lensDeg: number;
}

/** The shot of a camera that stands at a point, turned so: it looks at a point LOOK_AHEAD_M ahead. */
export function looking(at: Vector3, quaternion: Quaternion, lensDeg: number): Shot {
  const ahead = new Vector3(0, 0, -LOOK_AHEAD_M).applyQuaternion(quaternion);
  return { at: at.clone(), target: at.clone().add(ahead), lensDeg };
}

/** A shot on the way from one to another: 0 is the first, 1 the other. */
export function blendShots(one: Shot, other: Shot, share: number): Shot {
  return {
    at: one.at.clone().lerp(other.at, share),
    target: one.target.clone().lerp(other.target, share),
    lensDeg: MathUtils.lerp(one.lensDeg, other.lensDeg, share),
  };
}

/** How a Three.js camera is turned for a shot: it looks along its -Z, with its top towards the sky. */
export function quaternionOf(shot: Shot): Quaternion {
  return new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(shot.at, shot.target, UP));
}
