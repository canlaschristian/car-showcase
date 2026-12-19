import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3 } from 'three';

/**
 * Many lamps as one mesh: the light strips of all ribs, all hanging light panels, or all lamps of a factory. One
 * mesh is one order to the graphics card (a draw call) instead of one for each lamp. Every lamp can still be
 * switched alone, because each corner of the mesh carries the brightness of its lamp as its colour.
 *
 * In Three.js a glowing shape lights nothing around it. It only looks bright, and with a brightness above 1
 * the bloom effect draws a glow around it.
 */
export class LightBank {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly count: number;

  private readonly colours: Float32BufferAttribute;
  /** For each lamp its first corner and its number of corners. */
  private readonly corners: { first: number; count: number }[] = [];
  private readonly levels: number[];
  /** For each lamp its brightness as a share of the brightest one, which gives the mesh its colour. */
  private readonly shares: number[];

  /**
   * @param lamps The shapes from the hall's file. They are read here and not drawn any more.
   * @param brightness 1 is white. One number for all lamps, as the strips have 3.2 (section 2.4 of PLAN.md), or
   *   one for each lamp, as the file of a factory gives them.
   */
  constructor(lamps: readonly Mesh[], brightness: number | readonly number[], name: string) {
    const places: number[] = [];
    const corner = new Vector3();
    for (const lamp of lamps) {
      lamp.updateWorldMatrix(true, false);
      const own = lamp.geometry.getAttribute('position');
      const order = lamp.geometry.getIndex();
      const count = order ? order.count : own.count;
      this.corners.push({ first: places.length / 3, count });
      for (let i = 0; i < count; i++) {
        // Read one by one: a compressed file stores whole numbers, and its object holds the scale. Only the
        // two together give metres, and the whole-number list of the file could not hold those.
        corner.fromBufferAttribute(own, order ? order.getX(i) : i).applyMatrix4(lamp.matrixWorld);
        places.push(corner.x, corner.y, corner.z);
      }
    }
    this.count = lamps.length;
    this.levels = lamps.map(() => 1);
    // The brightest lamp gives the mesh its colour, and every corner carries the share of its own lamp.
    const own = typeof brightness === 'number' ? null : brightness;
    const brightest = own ? Math.max(0, ...own) : (brightness as number);
    this.shares = lamps.map((_, lamp) =>
      own && brightest > 0 ? (own[lamp] ?? brightest) / brightest : 1,
    );
    const colours = new Float32Array(places.length);
    this.corners.forEach(({ first, count }, lamp) =>
      colours.fill(this.shares[lamp], first * 3, (first + count) * 3),
    );
    this.colours = new Float32BufferAttribute(colours, 3);

    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(places, 3))
      .setAttribute('normal', new Float32BufferAttribute(directionsOf(places, this.corners), 3))
      .setAttribute('color', this.colours);
    const material = new MeshBasicMaterial({ name, vertexColors: true });
    material.color.setRGB(brightest, brightest, brightest);
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
  }

  /** 0 is off, 1 is the lamp's own brightness. */
  level(lamp: number): number {
    return this.levels[lamp];
  }

  set(lamp: number, level: number): void {
    if (this.levels[lamp] === level) {
      return;
    }
    this.levels[lamp] = level;
    const { first, count } = this.corners[lamp];
    (this.colours.array as Float32Array).fill(
      level * this.shares[lamp],
      first * 3,
      (first + count) * 3,
    );
    this.colours.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * For each corner the direction away from its lamp: the middle of the directions of the flat sides that meet
 * there. The painted glow widens each lamp along these directions. All triangles that share a corner get the
 * same direction, so the widened lamp has no cracks. A side counts once, however many triangles it has, or a
 * long side with many triangles would pull the direction towards itself.
 *
 * The lamps of the bank are kept apart: two lamps that touch must not bend each other's directions.
 */
function directionsOf(
  places: readonly number[],
  lamps: readonly { first: number; count: number }[],
) {
  const directions = new Float32Array(places.length);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const corner = (index: number, into: Vector3) =>
    into.set(places[index * 3], places[index * 3 + 1], places[index * 3 + 2]);
  // Rounded to a tenth of a millimetre: a corner is written several times, and not always with the same digits.
  const keyOf = (place: Vector3) =>
    `${place.x.toFixed(4)} ${place.y.toFixed(4)} ${place.z.toFixed(4)}`;

  for (const { first, count } of lamps) {
    /** For each place, the directions of the sides that meet there, each once. */
    const sides = new Map<string, Map<string, Vector3>>();
    for (let triangle = first; triangle < first + count; triangle += 3) {
      corner(triangle, a);
      corner(triangle + 1, b);
      corner(triangle + 2, c);
      const side = c.clone().sub(b).cross(a.clone().sub(b)).normalize();
      if (side.lengthSq() === 0) {
        continue; // a triangle without area has no direction
      }
      for (const place of [a, b, c]) {
        const key = keyOf(place);
        const here = sides.get(key) ?? new Map<string, Vector3>();
        here.set(keyOf(side), side);
        sides.set(key, here);
      }
    }
    for (let index = first; index < first + count; index++) {
      const sum = new Vector3();
      for (const side of sides.get(keyOf(corner(index, a)))?.values() ?? []) {
        sum.add(side);
      }
      sum.normalize().toArray(directions, index * 3);
    }
  }
  return directions;
}
