// Finds where a part lies on another like a skin, as the black stone guards of the Porsche do, 1.3 mm above the paint.
// There the simplifier has to leave both as they are: it may move each of them by more than lies between the two, and
// the lower one would show through in spots.

/**
 * The name of the mark: 1 at a point that has to stay, else 0. It is an attribute of the points, like their normals, so
 * that it stays with them when the car is copied or loses points. The finished file has none.
 */
export const KEEP = '_KEEP';

/** The side of the cubes in which a point looks for triangles close to it, in metres. */
const CUBE = 0.03;
/** What lies closer than this is no layer of its own, in metres. So a point does not find the triangles around itself. */
const SAME = 0.0002;

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const cubeOf = (point) => point.map((value) => Math.floor(value / CUBE)).join();

/** A piece of a mesh as plain numbers, with room for the points that touch a skin. */
const read = (primitive) => {
  const [points, normals] = ['POSITION', 'NORMAL'].map((name) =>
    primitive.getAttribute(name).getArray(),
  );
  return {
    primitive,
    points,
    normals,
    corners: primitive.getIndices().getArray(),
    touches: new Uint8Array(points.length / 3),
  };
};
const at = (numbers, index) => [numbers[3 * index], numbers[3 * index + 1], numbers[3 * index + 2]];

/** The triangles of some pieces by the cubes that they reach into, each triangle grown by "reach" on every side. */
function triangles(pieces, reach) {
  const cubes = new Map();
  for (const piece of pieces) {
    for (let t = 0; t < piece.corners.length; t += 3) {
      const triangle = { piece, corners: piece.corners.subarray(t, t + 3) };
      const [a, b, c] = Array.from(triangle.corners, (corner) => at(piece.points, corner));
      const from = a.map((value, k) => Math.floor((Math.min(value, b[k], c[k]) - reach) / CUBE));
      const to = a.map((value, k) => Math.floor((Math.max(value, b[k], c[k]) + reach) / CUBE));
      for (let x = from[0]; x <= to[0]; x++) {
        for (let y = from[1]; y <= to[1]; y++) {
          for (let z = from[2]; z <= to[2]; z++) {
            const cube = [x, y, z].join();
            if (!cubes.has(cube)) cubes.set(cube, []);
            cubes.get(cube).push(triangle);
          }
        }
      }
    }
  }
  return cubes;
}

/** How far a triangle lies from a point in a direction (Möller and Trumbore), or NaN when the way leads past it. */
function distanceTo([a, b, c], point, direction) {
  const [ab, ac, ap] = [minus(b, a), minus(c, a), minus(point, a)];
  const p = cross(direction, ac);
  const q = cross(ap, ab);
  const across = dot(ab, p);
  const [u, v] = [dot(ap, p) / across, dot(direction, q) / across];
  return u >= 0 && v >= 0 && u + v <= 1 ? dot(ac, q) / across : NaN;
}

/**
 * Notes each point of some pieces that has a triangle of the others straight above it, or straight below it with
 * "way" -1, no further than "skin" and facing the same way, and the corners of that triangle.
 */
function findTouching(pieces, others, way, skin) {
  const cubes = triangles(others, skin);
  for (const { points, normals, touches } of pieces) {
    for (let i = 0; i < touches.length; i++) {
      const point = at(points, i);
      const normal = at(normals, i);
      const direction = normal.map((value) => way * value);
      for (const { piece, corners } of cubes.get(cubeOf(point)) ?? []) {
        const [a, b, c] = Array.from(corners, (corner) => at(piece.points, corner));
        const distance = distanceTo([a, b, c], point, direction);
        const isLayer = distance > SAME && distance <= skin;
        if (isLayer && dot(cross(minus(b, a), minus(c, a)), normal) > 0) {
          touches[i] = 1;
          for (const corner of corners) piece.touches[corner] = 1;
        }
      }
    }
  }
}

/**
 * Marks the points of two layers that have to stay.
 *
 * @param {import('@gltf-transform/core').Document} doc
 * @param {import('@gltf-transform/core').Primitive[][][]} pairs What may have a skin on it, and what may be that skin.
 *   A piece can be both: then it is looked at for two layers of its own.
 * @param {number} skin How close above the other a part lies at most to count as a skin, in metres.
 */
export function markSkins(doc, pairs, skin) {
  const pieces = new Map(pairs.flat(2).map((primitive) => [primitive, read(primitive)]));
  for (const pair of pairs) {
    const [below, above] = pair.map((some) => some.map((primitive) => pieces.get(primitive)));
    // Both ways, because the points of the finer one also find the wide triangles of the other.
    findTouching(below, above, 1, skin);
    findTouching(above, below, -1, skin);
  }
  for (const { primitive, corners, touches } of pieces.values()) {
    // With the whole of each triangle that touches: a corner that moves takes the triangle along.
    const keep = new Uint8Array(touches.length);
    for (let t = 0; t < corners.length; t += 3) {
      const triangle = corners.subarray(t, t + 3);
      if (triangle.some((corner) => touches[corner]))
        for (const corner of triangle) keep[corner] = 1;
    }
    primitive.setAttribute(
      KEEP,
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(keep)
        .setBuffer(doc.getRoot().listBuffers()[0]),
    );
  }
}
