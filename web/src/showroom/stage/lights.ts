import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3 } from 'three';

/**
 * Many lamps as one mesh: all lamps of the hall. One mesh is one order to the graphics card (a draw call) instead
 * of one for each lamp. Every lamp can still be switched alone, because each corner of the mesh carries the
 * brightness of its lamp as its colour.
 *
 * In Three.js a glowing shape lights nothing around it. It only looks bright, and with a brightness above 1
 * the bloom effect draws a glow around it.
 */
export class LightBank {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly count: number;

  private readonly colours: Float32BufferAttribute;
  /** For each lamp its first corner and its number of corners. */
  private readonly corners: Corners[] = [];
  /** Other shapes of these lamps whose colours follow the lamps, as their painted glow does. */
  private readonly followers: { colours: Float32BufferAttribute; corners: readonly Corners[] }[] =
    [];
  private readonly levels: number[];
  /** For each lamp its brightness as a share of the brightest one, which gives the mesh its colour. */
  private readonly shares: number[];

  /**
   * @param lamps The shapes from the hall's file. They are read here and not drawn any more.
   * @param brightness 1 is white. One number for all lamps, or one for each lamp, as the file of the hall gives
   *   them.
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
    const own = { colours: this.colours, corners: this.corners };
    for (const { colours, corners } of [own, ...this.followers]) {
      paint(colours, corners[lamp], level * this.shares[lamp]);
    }
  }

  /** The corners of one lamp's triangles, three after three, where the lamp hangs in the hall. */
  cornersOf(lamp: number): Vector3[] {
    const { first, count } = this.corners[lamp];
    const places = this.mesh.geometry.getAttribute('position');
    return Array.from({ length: count }, (_, corner) =>
      new Vector3().fromBufferAttribute(places, first + corner),
    );
  }

  /**
   * Gives another shape of these lamps, such as their painted glow, the brightness of each lamp, and keeps it:
   * from now on set() changes that shape too.
   *
   * @param corners For each lamp, its first corner in that shape and its number of corners there.
   */
  follow(colours: Float32BufferAttribute, corners: readonly Corners[]): void {
    this.followers.push({ colours, corners });
    corners.forEach((range, lamp) => paint(colours, range, this.levels[lamp] * this.shares[lamp]));
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** The corners of one lamp in a shape: the first, and how many. */
interface Corners {
  first: number;
  count: number;
}

/** Gives the corners of one lamp in a shape one brightness, and sends it to the graphics card. */
function paint(colours: Float32BufferAttribute, { first, count }: Corners, level: number): void {
  (colours.array as Float32Array).fill(level, first * 3, (first + count) * 3);
  colours.needsUpdate = true;
}
