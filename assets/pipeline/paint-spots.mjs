// Finds the spots where the paint of a light model shows through a part that lies on it in the detailed one, as the
// Porsche's black stone guards do. It draws both straight from five sides, in points 4 mm apart and without light: at
// each point it only counts whether the nearest thing is paint.

/** The axis along which one looks at a side, and the end of it where one stands. The car's left is +X, its front +Z. */
const SIDES = { front: [2, 1], left: [0, 1], right: [0, -1], rear: [2, -1], top: [1, 1] };
/** The distance between two points of a drawing, in metres. */
const STEP = 0.004;
/** So many points the outline of a part may lie beside its place, because a light model moves it by up to 8 mm. */
const BESIDE = 2;

const NOTHING = 0;
const PAINT = 1;
const OTHER = 2;

/** The pieces of a car, with their points in metres. Without the glass, because one looks through it. */
function piecesOf(doc) {
  const pieces = [];
  for (const node of doc.getRoot().listNodes()) {
    const m = node.getWorldMatrix();
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const material = primitive.getMaterial()?.getName();
      if (material === 'Glass') continue;
      const position = primitive.getAttribute('POSITION');
      const points = new Float32Array(position.getCount() * 3);
      const local = [0, 0, 0];
      for (let i = 0; i < position.getCount(); i++) {
        const [x, y, z] = position.getElement(i, local);
        for (let k = 0; k < 3; k++) {
          points[3 * i + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
        }
      }
      const corners =
        primitive.getIndices()?.getArray() ??
        Uint32Array.from({ length: position.getCount() }, (_, i) => i);
      pieces.push({ shows: material === 'Body_Paint' ? PAINT : OTHER, points, corners });
    }
  }
  return pieces;
}

/** The box around all pieces: its smallest and its largest x, y and z. */
function boxAround(pieces) {
  const from = [Infinity, Infinity, Infinity];
  const to = [-Infinity, -Infinity, -Infinity];
  for (const { points } of pieces) {
    for (let i = 0; i < points.length; i++) {
      from[i % 3] = Math.min(from[i % 3], points[i]);
      to[i % 3] = Math.max(to[i % 3], points[i]);
    }
  }
  return { from, to };
}

/** What is nearest at each point of a side: paint, something else or nothing. */
function draw(pieces, [axis, end], { from, to }) {
  const [across, up] = [0, 1, 2].filter((k) => k !== axis);
  const width = Math.ceil((to[across] - from[across]) / STEP) + 1;
  const height = Math.ceil((to[up] - from[up]) / STEP) + 1;
  const shows = new Uint8Array(width * height);
  const nearest = new Float32Array(width * height).fill(-Infinity);
  for (const piece of pieces) {
    for (let t = 0; t < piece.corners.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const at = 3 * piece.corners[t + k];
        return [
          (piece.points[at + across] - from[across]) / STEP,
          (piece.points[at + up] - from[up]) / STEP,
          end * piece.points[at + axis],
        ];
      });
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (area === 0) continue;
      const lastX = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0])));
      const lastY = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1])));
      for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= lastY; y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= lastX; x++) {
          // How much of each corner is in this point. One of them is negative beside the triangle.
          const ofA = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
          const ofB = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
          const ofC = 1 - ofA - ofB;
          if (ofA < 0 || ofB < 0 || ofC < 0) continue;
          const near = ofA * a[2] + ofB * b[2] + ofC * c[2];
          const point = y * width + x;
          if (near > nearest[point]) {
            nearest[point] = near;
            shows[point] = piece.shows;
          }
        }
      }
    }
  }
  return { width, height, shows };
}

/** Whether a drawing shows paint at this point or beside it. */
function paintNear({ width, height, shows }, x, y) {
  for (let v = Math.max(0, y - BESIDE); v <= Math.min(height - 1, y + BESIDE); v++) {
    for (let u = Math.max(0, x - BESIDE); u <= Math.min(width - 1, x + BESIDE); u++) {
      if (shows[v * width + u] === PAINT) return true;
    }
  }
  return false;
}

/**
 * For each side of a car, on how many square centimetres the light model shows paint where the detailed one shows
 * another part.
 *
 * @param {import('@gltf-transform/core').Document} detailed
 * @param {import('@gltf-transform/core').Document} light
 * @returns {Record<keyof SIDES, number>}
 */
export function paintSpots(detailed, light) {
  const [before, after] = [piecesOf(detailed), piecesOf(light)];
  const box = boxAround(before);
  return Object.fromEntries(
    Object.entries(SIDES).map(([side, look]) => {
      const [wanted, found] = [draw(before, look, box), draw(after, look, box)];
      let points = 0;
      for (let y = 0; y < found.height; y++) {
        for (let x = 0; x < found.width; x++) {
          const point = y * found.width + x;
          if (
            found.shows[point] === PAINT &&
            wanted.shows[point] !== NOTHING &&
            !paintNear(wanted, x, y)
          ) {
            points++;
          }
        }
      }
      return [side, points * (STEP * 100) ** 2];
    }),
  );
}
