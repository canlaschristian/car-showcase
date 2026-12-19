import { Mesh, Object3D, Vector3 } from 'three';

/** A patch of floor, in metres, and the side of one texel of it. */
export interface FloorArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  texelM: number;
}

/** What lies over each texel of a patch of floor. */
export interface Footprint {
  /** Texels along X. */
  width: number;
  /** Texels along Z. */
  height: number;
  /** For each texel, row by row: the height of the lowest part of the car over it in metres, or Infinity. */
  heights: Float32Array;
}

/**
 * How high above the floor the lowest part of a car is, for each texel of a patch of floor: what a camera under
 * the floor would see, looking straight up. 0 where a tyre stands, more under the body, and nothing (Infinity)
 * beside the car. The shadow under the car is made from it, once, when the car arrives: no picture is drawn for
 * it, so it costs the graphics card nothing.
 *
 * Columns run from minX to maxX and rows from maxZ to minZ, as a picture lies on a plane that faces up.
 *
 * @param car In the directions in which it will stand: its box is measured the same way.
 * @param reach Parts higher than this are left out. They would cast no shadow worth drawing.
 */
export function heightsBelow(car: Object3D, area: FloorArea, reach: number): Footprint {
  const width = Math.max(1, Math.round((area.maxX - area.minX) / area.texelM));
  const height = Math.max(1, Math.round((area.maxZ - area.minZ) / area.texelM));
  const heights = new Float32Array(width * height).fill(Infinity);
  // Texels per metre. Rounded to whole texels, the grid still covers the area exactly.
  const acrossX = width / (area.maxX - area.minX);
  const acrossZ = height / (area.maxZ - area.minZ);

  car.updateWorldMatrix(true, true);
  const point = new Vector3();
  car.traverseVisible((part) => {
    if (!(part instanceof Mesh)) {
      return;
    }
    const positions = part.geometry.getAttribute('position');
    if (!positions) {
      return;
    }
    // Each corner in texels, with the middle of a texel at a whole number, and its height in metres.
    const corners = new Float32Array(positions.count * 3);
    for (let corner = 0; corner < positions.count; corner++) {
      point.fromBufferAttribute(positions, corner).applyMatrix4(part.matrixWorld);
      corners[corner * 3] = (point.x - area.minX) * acrossX - 0.5;
      corners[corner * 3 + 1] = (area.maxZ - point.z) * acrossZ - 0.5;
      corners[corner * 3 + 2] = point.y;
    }
    const index = part.geometry.getIndex();
    const count = index ? index.count : positions.count;
    for (let first = 0; first + 2 < count; first += 3) {
      const a = index ? index.getX(first) : first;
      const b = index ? index.getX(first + 1) : first + 1;
      const c = index ? index.getX(first + 2) : first + 2;
      cover(heights, width, height, corners, a * 3, b * 3, c * 3, reach);
    }
  });
  return { width, height, heights };
}

/** Writes the height of one triangle into every texel whose middle it covers, where it is the lowest yet. */
function cover(
  heights: Float32Array,
  width: number,
  height: number,
  corners: Float32Array,
  a: number,
  b: number,
  c: number,
  reach: number,
): void {
  // Plain numbers rather than small lists: a car has over a hundred thousand triangles, and this runs for each.
  const ah = corners[a + 2];
  const bh = corners[b + 2];
  const ch = corners[c + 2];
  if (ah >= reach && bh >= reach && ch >= reach) {
    return;
  }
  const ax = corners[a];
  const ay = corners[a + 1];
  const bx = corners[b];
  const by = corners[b + 1];
  const cx = corners[c];
  const cy = corners[c + 1];
  // Twice the area of the triangle as seen from below. A side that stands upright covers nothing.
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) {
    return;
  }
  const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
  const right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
  const top = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
  const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
  // A middle that lies exactly on the edge between two triangles belongs to both, so no texel falls between.
  const edge = -1e-6;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      // How much each corner counts at the middle of this texel. All three are positive inside the triangle.
      const shareA = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
      const shareB = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
      const shareC = 1 - shareA - shareB;
      if (shareA < edge || shareB < edge || shareC < edge) {
        continue;
      }
      // A tyre may sink into the floor by a millimetre. It still stands on it.
      const over = Math.max(0, shareA * ah + shareB * bh + shareC * ch);
      const texel = y * width + x;
      if (over < heights[texel]) {
        heights[texel] = over;
      }
    }
  }
}
