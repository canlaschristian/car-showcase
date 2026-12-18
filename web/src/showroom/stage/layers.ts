/**
 * Layers decide which camera sees which object (section 2.4 of PLAN.md). The visitor's camera sees the hall, the
 * one detailed car and the shadows under the cars. The camera of the floor's mirror image sees the hall and a
 * simple copy of that car, because drawing the detailed car twice would double its triangles.
 */

/** The hall and the cars far away. Every object is on this layer unless something moves it. */
export const HALL = 0;
/** The one car that is drawn in detail. */
export const DETAILED_CAR = 1;
/** The simple copy of that same car, which only the mirror image shows. */
export const MIRROR_ONLY = 2;
/** Strips and hanging light panels. The picture that lights the hall is made of them alone. */
export const LAMPS = 3;
/** The soft shadows under the cars. The mirror image leaves them out: it would show each one a second time. */
export const SHADOWS = 4;

/** What the layers are called in window.__showroom, where a test reads what the floor mirrors. */
export const LAYER_NAMES: Readonly<Record<number, string>> = {
  [HALL]: 'hall',
  [DETAILED_CAR]: 'detailed car',
  [MIRROR_ONLY]: 'cars',
  [LAMPS]: 'lamps',
  [SHADOWS]: 'shadows',
};
