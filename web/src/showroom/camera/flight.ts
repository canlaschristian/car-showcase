import { MathUtils, Vector3 } from 'three';
import { CarPlace } from './car-view';
import { blendOrbits, Orbit, orbitShot } from './orbit';
import { blendShots, Shot } from './shot';

/** From one view of a car to another (docs/page.md). */
const VIEW_TO_VIEW_MS = 800;
/** From one car to its neighbour, and down the whole hall (docs/page.md). */
const CAR_TO_CAR_MS = { near: 1000, far: 1200 };
/** The way from a car to its neighbour, and the longest way in the hall, in metres. In between the time grows. */
const WAY_M = { near: 14, far: 50 };
/**
 * How long a new move and the move it interrupts are both flown, while the picture goes over from the one to the
 * other: so nothing jumps, and the speed that the camera had carries over.
 */
const TAKEOVER_MS = 250;
/** How finely the way along the hall is measured, so that the camera keeps the same speed on it. */
const SAMPLES = 64;
/** Closer than this to its end a move has ended, in milliseconds. */
const NEAR_ENOUGH_MS = 0.001;

/** A way from one shot to another: 0 is the start, 1 the end. */
export interface Path {
  /** How long the camera takes for it, in milliseconds. */
  readonly durationMs: number;
  shotAt(progress: number): Shot;
}

/** A path flown in time, frame by frame. */
export interface Course {
  advance(elapsedMs: number): void;
  readonly shot: Shot;
  /** How much of its way the camera has come, from 0 to 1. */
  readonly progress: number;
  /** How long until it arrives, in milliseconds. */
  readonly leftMs: number;
  readonly done: boolean;
}

/** Every move starts fast and lands softly (docs/page.md): its speed falls from three times the average to 0. */
export const startsFastLandsSoftly = (share: number) => 1 - (1 - share) ** 3;

/**
 * Between two views of one car the camera moves around it by blending its numbers (docs/engine.md).
 * A straight line would cut through the bodywork.
 */
export function aroundTheCar(place: CarPlace, from: Orbit, to: Orbit): Path {
  return {
    durationMs: VIEW_TO_VIEW_MS,
    shotAt: (progress) => orbitShot(place, blendOrbits(from, to, progress)),
  };
}

/**
 * Between two cars the camera backs off to the middle of the hall, travels, and turns in (docs/engine.md).
 * It leaves its start towards the middle and arrives from the middle, on one smooth curve, and keeps the
 * same speed all along it. Meanwhile the point it looks at slides from the first car to the second.
 *
 * @param middle A point in the middle of the hall at the height of the eye, and the direction into the hall.
 */
export function alongTheHall(from: Shot, to: Shot, middle: { at: Vector3; along: Vector3 }): Path {
  const along = middle.along.clone().normalize();
  const depthOf = (point: Vector3) => point.clone().sub(middle.at).dot(along);
  const onMiddle = (point: Vector3) => middle.at.clone().addScaledVector(along, depthOf(point));
  const start = from.at.clone();
  const end = to.at.clone();
  const [backedOff, before] = [onMiddle(start), onMiddle(end)];
  const way = depthOf(end) - depthOf(start);
  const ahead = along.clone().multiplyScalar(Math.sign(way) || 1);
  // The camera bends into the middle over twice the distance that it moves across, and out of it again, but
  // together never farther than the way: a longer bend would drift past the cars before the one it goes to.
  const bends = [start.distanceTo(backedOff), end.distanceTo(before)].map((across) => 2 * across);
  const room = Math.min(1, Math.abs(way) / (bends[0] + bends[1] || 1));
  const joins = backedOff.clone().addScaledVector(ahead, bends[0] * room);
  const leaves = before.clone().addScaledVector(ahead, -bends[1] * room);
  const { length, pointAt } = measured([
    (t) => quadratic(start, backedOff, joins, t),
    (t) => joins.clone().lerp(leaves, t),
    (t) => quadratic(leaves, before, end, t),
  ]);

  const far = MathUtils.clamp((length - WAY_M.near) / (WAY_M.far - WAY_M.near), 0, 1);
  return {
    durationMs: Math.round(MathUtils.lerp(CAR_TO_CAR_MS.near, CAR_TO_CAR_MS.far, far)),
    shotAt: (progress) => ({
      at: pointAt(progress),
      target: from.target.clone().lerp(to.target, progress),
      lensDeg: MathUtils.lerp(from.lensDeg, to.lensDeg, progress),
    }),
  };
}

/**
 * Flies a path. A move that is still under way when the next one comes goes on for a moment, while the picture goes
 * over to the new one: so the camera does not jump, and keeps its speed (docs/engine.md: "It starts from
 * where the camera is now, so nothing jumps").
 *
 * @param path A path that starts at the shot that the camera shows now.
 */
export function fly(path: Path, interrupted: Course | null = null): Course {
  const flight = new Flight(path);
  return interrupted && !interrupted.done ? new Takeover(interrupted, flight) : flight;
}

/**
 * A move that arrives at its end as that is then: what has changed since the move was planned grows with the way. The
 * page shows the panel of a car after the move began, and a visitor may turn the phone on the way. A move that takes
 * over from this one lets it go on so, and the picture neither jumps nor turns back.
 *
 * @param planned The end of the path, as the move was planned.
 * @param endNow The shot to arrive at, as it is now.
 */
export function towardsShot(course: Course, planned: Shot, endNow: () => Shot): Course {
  return new TowardsShot(course, planned, endNow);
}

class TowardsShot implements Course {
  constructor(
    private readonly course: Course,
    private readonly planned: Shot,
    private readonly endNow: () => Shot,
  ) {}

  advance(elapsedMs: number): void {
    this.course.advance(elapsedMs);
  }

  get shot(): Shot {
    const { course, planned, progress } = this;
    const { at, target, lensDeg } = course.shot;
    const end = this.endNow();
    return {
      at: at.clone().addScaledVector(end.at.clone().sub(planned.at), progress),
      target: target.clone().addScaledVector(end.target.clone().sub(planned.target), progress),
      lensDeg: lensDeg + (end.lensDeg - planned.lensDeg) * progress,
    };
  }

  get progress(): number {
    return this.course.progress;
  }

  get leftMs(): number {
    return this.course.leftMs;
  }

  get done(): boolean {
    return this.course.done;
  }
}

class Flight implements Course {
  private elapsedMs = 0;

  constructor(private readonly path: Path) {}

  advance(elapsedMs: number): void {
    this.elapsedMs += elapsedMs;
    // Frame times that add up to the duration can fall short of it by a rounding error: such a frame already
    // shows the end, and one more would show it again.
    if (this.elapsedMs > this.path.durationMs - NEAR_ENOUGH_MS) {
      this.elapsedMs = this.path.durationMs;
    }
  }

  get progress(): number {
    return this.done ? 1 : startsFastLandsSoftly(this.elapsedMs / this.path.durationMs);
  }

  get shot(): Shot {
    return this.path.shotAt(this.progress);
  }

  get leftMs(): number {
    return this.path.durationMs - this.elapsedMs;
  }

  get done(): boolean {
    return this.elapsedMs >= this.path.durationMs;
  }
}

/** A move that has taken over from another one, which it lets go after TAKEOVER_MS. */
class Takeover implements Course {
  private elapsedMs = 0;

  constructor(
    private old: Course | null,
    private readonly next: Flight,
  ) {}

  advance(elapsedMs: number): void {
    this.old?.advance(elapsedMs);
    this.next.advance(elapsedMs);
    this.elapsedMs += elapsedMs;
    if (this.elapsedMs >= TAKEOVER_MS) {
      this.old = null;
    }
  }

  get shot(): Shot {
    // The new move begins where the old one is, so a share that starts fast keeps the speed of the old move at
    // first. One that starts slowly would add speed later, while the two moves are far apart: the camera would
    // slow down and then whip round when the visitor turns back.
    const share = startsFastLandsSoftly(Math.min(1, this.elapsedMs / TAKEOVER_MS));
    return this.old ? blendShots(this.old.shot, this.next.shot, share) : this.next.shot;
  }

  get progress(): number {
    return this.next.progress;
  }

  get leftMs(): number {
    return this.next.leftMs;
  }

  get done(): boolean {
    return this.old === null && this.next.done;
  }
}

/**
 * A way made of pieces, one after the other, measured along its length: `pointAt` finds the point that lies a
 * share of the whole length along it, so that equal steps of the share are equal steps of the camera.
 *
 * @param pieces Each gives its points from 0 to 1, and begins where the one before ends.
 */
function measured(pieces: ((t: number) => Vector3)[]) {
  const points = pieces.flatMap((piece, index) =>
    Array.from({ length: SAMPLES + (index === 0 ? 1 : 0) }, (_, k) => ({
      piece,
      t: (k + (index === 0 ? 0 : 1)) / SAMPLES,
    })),
  );
  const lengths = [0];
  for (let k = 1; k < points.length; k++) {
    const [one, other] = [points[k - 1], points[k]];
    lengths.push(lengths[k - 1] + one.piece(one.t).distanceTo(other.piece(other.t)));
  }
  const length = lengths[lengths.length - 1];
  const last = points[points.length - 1];
  const pointAt = (share: number): Vector3 => {
    const wanted = share * length;
    if (share >= 1 || length === 0) {
      return share >= 1 ? last.piece(1) : points[0].piece(0);
    }
    let k = 0;
    while (lengths[k + 1] < wanted) {
      k++;
    }
    const [one, other] = [points[k], points[k + 1]];
    // A piece without length, such as the bend of a camera that stands in the middle already, has steps of none.
    const span = lengths[k + 1] - lengths[k];
    const within = span > 0 ? (wanted - lengths[k]) / span : 0;
    // Within one piece its own curve, and across the joint of two pieces a straight step.
    return one.piece === other.piece
      ? one.piece(MathUtils.lerp(one.t, other.t, within))
      : one.piece(one.t).lerp(other.piece(other.t), within);
  };
  return { length, pointAt };
}

/** A point on a quadratic Bézier curve: it leaves the first point towards the corner and reaches the last from it. */
function quadratic(first: Vector3, corner: Vector3, last: Vector3, t: number): Vector3 {
  const s = 1 - t;
  return first
    .clone()
    .multiplyScalar(s * s)
    .addScaledVector(corner, 2 * s * t)
    .addScaledVector(last, t * t);
}
