import { MathUtils, Quaternion, Vector3 } from 'three';

/** How far the camera turns towards the car it stands before (section 2.4 of PLAN.md). */
const TURN_TO_CAR_DEG = 16;

const UP = new Vector3(0, 1, 0);

/** Where the camera stands and where it looks. */
export interface HallPose {
  at: Vector3;
  /** Degrees to the left of the hall's direction. Negative is to the right. */
  turnDeg: number;
  /** The same turn in the form that a Three.js camera takes. */
  quaternion: Quaternion;
}

/**
 * The way of the camera through the hall. A place on it is one number, the hall position: 0 is the doorway,
 * 1 is 12 m before the first car, 2 before the second, and 1.5 lies halfway between them. The camera stays
 * in the middle of the hall. Before a car it turns 16° towards it, so that car and name are in the picture.
 */
export class HallPath {
  /** The position before the last car. */
  readonly last: number;

  private readonly doors: Vector3;
  private readonly first: Vector3;
  private readonly final: Vector3;
  /** The turn of a camera that looks along the hall, in radians. */
  private readonly heading: number;

  /**
   * @param points The camera points of the hall's file: in the doorway, before the first car, before the last.
   * @param sides For each bay 1 if it lies to the right of somebody who walks in, -1 if to the left.
   */
  constructor(
    points: { doors: Vector3; first: Vector3; last: Vector3 },
    private readonly sides: readonly (1 | -1)[],
  ) {
    this.last = sides.length;
    this.doors = points.doors.clone();
    this.first = points.first.clone();
    this.final = points.last.clone();
    const along = this.final.clone().sub(this.doors);
    // A camera without a turn looks along -Z.
    this.heading = Math.atan2(-along.x, -along.z);
  }

  clamp(position: number): number {
    return MathUtils.clamp(position, 0, this.last);
  }

  poseAt(position: number): HallPose {
    const p = this.clamp(position);
    const at =
      p <= 1
        ? this.doors.clone().lerp(this.first, p)
        : this.first.clone().lerp(this.final, (p - 1) / (this.last - 1));
    const before = Math.floor(p);
    const after = Math.min(before + 1, this.last);
    const turnDeg = MathUtils.lerp(this.turnAt(before), this.turnAt(after), p - before);
    const quaternion = new Quaternion().setFromAxisAngle(
      UP,
      this.heading + MathUtils.degToRad(turnDeg),
    );
    return { at, turnDeg, quaternion };
  }

  /** The hall position of the point on the way that is nearest to a place. */
  positionOf(place: Vector3): number {
    const toFirst = this.nearestOn(this.doors, this.first, place);
    const entry = { position: toFirst.share * Math.min(1, this.last), distance: toFirst.distance };
    if (this.last <= 1) {
      return entry.position;
    }
    const toLast = this.nearestOn(this.first, this.final, place);
    return toLast.distance <= entry.distance ? 1 + toLast.share * (this.last - 1) : entry.position;
  }

  private turnAt(wholePosition: number): number {
    // A turn to the left is positive, so a bay on the right gets a negative one. In the doorway: none.
    return wholePosition === 0 ? 0 : -this.sides[wholePosition - 1] * TURN_TO_CAR_DEG;
  }

  /** How far along the line from one point to another the nearest point to a place lies, from 0 to 1. */
  private nearestOn(from: Vector3, to: Vector3, place: Vector3) {
    const line = to.clone().sub(from);
    const length = line.lengthSq();
    const share =
      length === 0 ? 0 : MathUtils.clamp(place.clone().sub(from).dot(line) / length, 0, 1);
    return { share, distance: from.clone().addScaledVector(line, share).distanceTo(place) };
  }
}
