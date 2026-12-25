import { Box3, MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { CoveredArea } from '../contract';
import { Shot, UP } from './shot';

/** The widest lens, for a box that no lens can show, in degrees. */
export const WIDEST_LENS_DEG = 120;
/** Of the free picture, this share stays free around a car on every side. */
const MARGIN = 0.06;
/**
 * The page takes at most this share of the canvas's width, and of its height with the top and the bottom together: the
 * rest stays free for the car. On an upright phone its options take most of the height, and a car needs little of it.
 */
const MOST_COVERED = { width: 0.6, height: 0.75 };

/** The canvas in CSS pixels, and the space that the page takes of it. */
export interface Screen {
  width: number;
  height: number;
  covered: CoveredArea;
}

/** The eight corners of a box. */
export function cornersOf(box: Box3): Vector3[] {
  const { min, max } = box;
  return [0, 1, 2, 3, 4, 5, 6, 7].map(
    (k) => new Vector3(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z),
  );
}

/**
 * The narrowest lens at which every corner lies in the free picture, with a margin: in degrees of the free
 * picture's height (section 2.4 of PLAN.md). A corner behind the camera cannot be shown: then the widest lens.
 *
 * @param freeAspect The free picture's width divided by its height.
 */
export function lensToFit(
  corners: readonly Vector3[],
  shot: Pick<Shot, 'at' | 'target'>,
  freeAspect: number,
  margin = MARGIN,
): number {
  // From the scene into the camera's own directions: x to the right, y up, and ahead along -z.
  const toCamera = new Matrix4().lookAt(shot.at, shot.target, UP).transpose();
  let need = 0;
  for (const corner of corners) {
    const seen = corner.clone().sub(shot.at).applyMatrix4(toCamera);
    const ahead = -seen.z;
    if (ahead <= 0.01) {
      return WIDEST_LENS_DEG;
    }
    need = Math.max(need, Math.abs(seen.x / ahead) / freeAspect, Math.abs(seen.y / ahead));
  }
  const lens = 2 * MathUtils.radToDeg(Math.atan(need / (1 - margin)));
  return Math.min(lens, WIDEST_LENS_DEG);
}

/** The free picture, in CSS pixels. */
export function freePicture(screen: Screen): { width: number; height: number } {
  const { top, right, bottom } = coveredPart(screen);
  return { width: screen.width - right, height: screen.height - top - bottom };
}

/** The width of the free picture divided by its height. */
export function freeAspect(screen: Screen): number {
  const { width, height } = freePicture(screen);
  return width / height;
}

/**
 * Sets a camera to a lens in the free picture, and shifts its picture so that its middle is the middle of the
 * free part of the canvas (`camera.setViewOffset`). Three.js takes the lens of the whole, larger picture whose
 * window the canvas shows. That one reaches beyond the canvas on the left, and above or below it, on the side that is
 * covered less.
 */
export function applyLens(camera: PerspectiveCamera, lensDeg: number, screen: Screen): void {
  const { width, height } = screen;
  const { top, right, bottom } = coveredPart(screen);
  const whole = { width: width + right, height: height + Math.abs(bottom - top) };
  const half = Math.tan(MathUtils.degToRad(lensDeg) / 2);
  camera.fov =
    2 * MathUtils.radToDeg(Math.atan((half * whole.height) / freePicture(screen).height));
  camera.aspect = whole.width / whole.height;
  if (right > 0 || top !== bottom) {
    const above = Math.max(0, bottom - top);
    camera.setViewOffset(whole.width, whole.height, right, above, width, height);
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}

/**
 * The part of the canvas that the page leaves free, in the coordinates of its picture: from -1 to `right` across, and
 * from `bottom` to `top` up.
 */
export function freeInPicture(screen: Screen): CoveredArea {
  const { top, right, bottom } = coveredPart(screen);
  return {
    top: 1 - (2 * top) / screen.height,
    right: 1 - (2 * right) / screen.width,
    bottom: -1 + (2 * bottom) / screen.height,
  };
}

/** The covered part, never more than MOST_COVERED of the canvas. */
export function coveredPart({ width, height, covered }: Screen): CoveredArea {
  const most = height * MOST_COVERED.height;
  const top = MathUtils.clamp(covered.top, 0, most);
  return {
    top,
    right: MathUtils.clamp(covered.right, 0, width * MOST_COVERED.width),
    bottom: MathUtils.clamp(covered.bottom, 0, most - top),
  };
}

export const NOTHING_COVERED: CoveredArea = { top: 0, right: 0, bottom: 0 };

export const isSameArea = (one: CoveredArea, other: CoveredArea): boolean =>
  one.top === other.top && one.right === other.right && one.bottom === other.bottom;

/** An area with each of its edges worked out from that edge of two others, such as one between them. */
export function eachEdge(
  from: CoveredArea,
  to: CoveredArea,
  between: (from: number, to: number) => number,
): CoveredArea {
  return {
    top: between(from.top, to.top),
    right: between(from.right, to.right),
    bottom: between(from.bottom, to.bottom),
  };
}
