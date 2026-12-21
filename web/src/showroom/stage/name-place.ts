import { MathUtils, Matrix4, Vector3 } from 'three';
import { Shot, UP } from '../camera/shot';
import { NAME_MIDDLE } from './wall-pattern';

/**
 * Where the name on a light wall stands and how large it is. A scale of 1 is the size that the canvas drew it in,
 * and an offset of 0 the middle of the wall.
 */
export interface NamePlace {
  scale: number;
  /** From the middle of the wall along its width, in metres: positive towards the wall's own +X, as its picture runs. */
  offsetM: number;
}

export const AS_DRAWN: NamePlace = { scale: 1, offsetM: 0 };

/** A light wall, as the name's place needs it. */
export interface NamedWall {
  /** From the wall's own metres into the scene: its foot in the middle at the origin, its face towards +Z. */
  matrixWorld: Matrix4;
  widthM: number;
  heightM: number;
  /** The share of the wall's width and of its height that the letters of its name take, as they were drawn. */
  name: { widthShare: number; heightShare: number };
}

/**
 * A name is never shown smaller than this share of its size, where it would no longer stand for its car. There the
 * picture sees only a sliver of the wall, and the name stays as it was drawn, larger than the picture. Of eight
 * screens from 360 × 640 to 1366 × 768, the front view of a large phone and of a tablet need the least: 23%.
 */
export const SMALLEST_NAME = 0.2;
/** Of the free picture, this share stays free around the name on every side. */
const MARGIN = 0.04;
/** The name stays on the middle 80% of the wall's width, where the canvas draws it (section 2.4 of PLAN.md). */
const WIDEST = 0.8;
/** A point closer to the plane of the camera than this, in metres, counts as behind it. */
const NEAREST_M = 0.05;

/**
 * Where the name of a light wall stands in a picture that shows only part of the wall, as on an upright phone: as
 * large as it can be, up to the size it was drawn in, and as near the middle of the wall as that allows, so that it
 * lies whole in the free picture, with a margin. It shrinks around its middle, which stays at its height above the
 * car's roof, and moves along the wall only where the picture does not show the wall's middle.
 *
 * @param freeAspect The width of the free picture divided by its height.
 */
export function placeName(
  wall: NamedWall,
  shot: Pick<Shot, 'at' | 'target' | 'lensDeg'>,
  freeAspect: number,
  margin = MARGIN,
): NamePlace {
  const across = (spanAt: (y: number) => Span | null) => (scale: number) => {
    const halfHigh = (wall.name.heightShare * wall.heightM * scale) / 2;
    const middle = wall.heightM * (1 - NAME_MIDDLE);
    const top = spanAt(middle + halfHigh);
    const bottom = spanAt(middle - halfHigh);
    if (!top || !bottom) {
      return null;
    }
    // Both edges of a box lie in the picture where its ends do, as the part of the wall in the picture has no dents.
    const room = { from: Math.max(top.from, bottom.from), to: Math.min(top.to, bottom.to) };
    const halfWide = (wall.name.widthShare * wall.widthM * scale) / 2;
    return room.to - room.from >= 2 * halfWide
      ? { from: room.from + halfWide, to: room.to - halfWide }
      : null;
  };
  const middles = across(seenAlong(wall, shot, freeAspect, margin));
  // A smaller name fits wherever a larger one does, so the largest size can be searched by halves.
  let scale = 1;
  if (!middles(1)) {
    let fits = 0;
    let fails = 1;
    for (let step = 0; step < 24; step++) {
      const half = (fits + fails) / 2;
      if (middles(half)) {
        fits = half;
      } else {
        fails = half;
      }
    }
    scale = fits;
  }
  const room = middles(scale);
  if (!room || scale < SMALLEST_NAME) {
    return AS_DRAWN;
  }
  // + 0 turns the -0 that clamping can give into 0.
  return scale === 1 && room.from <= 0 && room.to >= 0
    ? AS_DRAWN
    : { scale, offsetM: MathUtils.clamp(0, room.from, room.to) + 0 };
}

/** A stretch along the width of a wall, in its own metres. */
interface Span {
  from: number;
  to: number;
}

/**
 * Which stretch of a level line across the wall, at a height in its own metres, the free picture shows with its
 * margin, within the middle part of the wall where the name may stand. Empty where it shows none of it.
 */
function seenAlong(
  wall: NamedWall,
  shot: Pick<Shot, 'at' | 'target' | 'lensDeg'>,
  freeAspect: number,
  margin: number,
): (y: number) => Span | null {
  // From the scene into the camera's own directions: x to the right, y up, and ahead along -z.
  const toCamera = new Matrix4().lookAt(shot.at, shot.target, UP).transpose();
  const inCamera = (point: Vector3) => point.sub(shot.at).applyMatrix4(toCamera);
  const foot = inCamera(new Vector3().applyMatrix4(wall.matrixWorld));
  const along = new Vector3().setFromMatrixColumn(wall.matrixWorld, 0).applyMatrix4(toCamera);
  const up = new Vector3().setFromMatrixColumn(wall.matrixWorld, 1).applyMatrix4(toCamera);
  const high = Math.tan(MathUtils.degToRad(shot.lensDeg) / 2) * (1 - margin);
  const wide = high * freeAspect;
  const halfWidest = (wall.widthM * WIDEST) / 2;

  return (y) => {
    // A point x along the line lies at start + x · along in the camera's directions. Each edge of the picture asks
    // a + b · x ≤ 0 of it, and so does its being in front of the camera.
    const start = foot.clone().addScaledVector(up, y);
    const rules: [number, number][] = [
      [start.x + wide * start.z, along.x + wide * along.z],
      [-start.x + wide * start.z, -along.x + wide * along.z],
      [start.y + high * start.z, along.y + high * along.z],
      [-start.y + high * start.z, -along.y + high * along.z],
      [start.z + NEAREST_M, along.z],
    ];
    let from = -halfWidest;
    let to = halfWidest;
    for (const [a, b] of rules) {
      if (b > 1e-12) {
        to = Math.min(to, -a / b);
      } else if (b < -1e-12) {
        from = Math.max(from, -a / b);
      } else if (a > 0) {
        return null;
      }
    }
    return from <= to ? { from, to } : null;
  };
}
