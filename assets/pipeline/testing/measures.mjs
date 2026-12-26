// Measures for the checks of the hall's files, in the directions of the website: seen from the doors, the hall
// runs towards -Z, +X is to the right and +Y is up.
import { expect } from 'vitest';

export const numbered = (name, count) =>
  Array.from({ length: count }, (_, index) => `${name}_${String(index + 1).padStart(2, '0')}`);

/** Compression moves a point by up to 2 mm, so a measure counts as right within 5 mm. */
export const expectAt = (actual, expected, what) =>
  expected.forEach((value, axis) =>
    expect(actual[axis], `${what}, axis ${'xyz'[axis]}`).toBeCloseTo(value, 2),
  );

/** Where an arrow along one axis of an anchor points in the hall. */
export function direction(anchor, [x, y, z]) {
  const [qx, qy, qz, qw] = anchor.getRotation();
  // v + 2 q × (q × v + w v), the usual way to turn a vector by a quaternion.
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const q = [qx, qy, qz];
  const inner = cross(q, [x, y, z]).map((value, axis) => value + qw * [x, y, z][axis]);
  return cross(q, inner).map((value, axis) => [x, y, z][axis] + 2 * value);
}

/** Every corner of a mesh object, in the hall's own measures. */
export function corners(object) {
  const m = object.getWorldMatrix();
  const found = [];
  for (const piece of object.getMesh().listPrimitives()) {
    const positions = piece.getAttribute('POSITION');
    for (let i = 0; i < positions.getCount(); i++) {
      const [x, y, z] = positions.getElement(i, []);
      found.push([
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      ]);
    }
  }
  return found;
}

/** The five places for cars (docs/models.md). */
export const bays = [
  { x: 3.5, z: -18 },
  { x: -3.5, z: -28 },
  { x: 3.5, z: -38 },
  { x: -3.5, z: -48 },
  { x: 3.5, z: -58 },
];
