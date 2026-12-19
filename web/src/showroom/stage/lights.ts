import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3 } from 'three';

/** A colour as red, green and blue. */
export type Tint = readonly [number, number, number];

const WHITE: Tint = [1, 1, 1];

/** Where a lamp sends its light, in the coordinates of its corners. */
export interface Beam {
  /** The direction it faces. */
  axis: Vector3;
  /** For a lens, the cosine of half its cone. */
  cosHalf: number;
  /**
   * For a lens, how soft the edge of its beam is, from just above 0 to 1, as a spot of Blender has it. 0 marks a
   * diffuser, such as opal glass, which glows the same to every side that it faces.
   */
  blend: number;
}

/** The step of Three.js' vertex shader after which a corner has its colour. */
const COLOURED = '#include <color_vertex>';

/**
 * How bright a lamp looks from the camera of the picture, as a share of its own brightness: a lens sends its light
 * into its cone, and its edge fades with the curve of a spot of Blender (smoothstep), and a diffuser shows only to
 * the side that it faces. A lamp without an axis looks the same from everywhere. The picture of the hall's light
 * is drawn from a point of its own, which is then the camera, so its lamps follow the same rule.
 */
export const LAMP_BEAM = /* glsl */ `
attribute vec3 lampCentre;
attribute vec3 lampAxis;
attribute vec2 lampCone;

float lampBeam() {
  float beam = 1.0;
  if ( dot( lampAxis, lampAxis ) > 0.0 ) {
    vec3 lampMiddle = ( modelMatrix * vec4( lampCentre, 1.0 ) ).xyz;
    vec3 lampFaces = normalize( mat3( modelMatrix ) * lampAxis );
    float facing = dot( normalize( cameraPosition - lampMiddle ), lampFaces );
    beam = step( 0.0, facing );
    if ( lampCone.y > 0.0 ) {
      float edge = clamp( ( facing - lampCone.x ) / ( ( 1.0 - lampCone.x ) * lampCone.y ), 0.0, 1.0 );
      beam = edge * edge * ( 3.0 - 2.0 * edge );
    }
  }
  return beam;
}
`;

/** Where a lamp is and sends its light, as each corner of a shape of the lamps carries it for LAMP_BEAM. */
export interface LampBeam {
  centre: Vector3;
  axis: Vector3;
  /** The cosine of half its cone, and how soft its edge is: 0 for a diffuser. */
  cone: readonly [number, number];
}

/**
 * Many lamps as one mesh: all lamps of the hall. One mesh is one order to the graphics card (a draw call) instead
 * of one for each lamp. Every lamp can still be switched alone, because each corner of the mesh carries the
 * colour and the brightness of its lamp.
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
  /** For each lamp the colour of its light, as bright as white light. */
  private readonly tints: Tint[];

  /**
   * @param lamps The shapes from the hall's file. They are read here and not drawn any more.
   * @param brightness 1 is white. One number for all lamps, or one for each lamp, as the file of the hall gives
   *   them.
   * @param tints The colour of each lamp's light, as bright as white light: warm lamps are a little red. White
   *   when it is not given.
   * @param beams Where each lamp sends its light, in the coordinates of the hall. A lamp without one looks the
   *   same from everywhere.
   */
  constructor(
    lamps: readonly Mesh[],
    brightness: number | readonly number[],
    name: string,
    tints: readonly Tint[] = [],
    beams: readonly (Beam | null)[] = [],
  ) {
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
    this.tints = lamps.map((_, lamp) => tints[lamp] ?? WHITE);
    this.colours = new Float32BufferAttribute(new Float32Array(places.length), 3);
    this.corners.forEach((range, lamp) =>
      paint(this.colours, range, this.shares[lamp], this.tints[lamp]),
    );

    // Each corner carries the middle, the axis and the cone of its lamp, for the beam of BEAM.
    const centres = new Float32Array(places.length);
    const axes = new Float32Array(places.length);
    const cones = new Float32Array((places.length / 3) * 2);
    this.corners.forEach(({ first, count }, lamp) => {
      const middle = new Vector3();
      for (let index = first; index < first + count; index++) {
        middle.add(corner.fromArray(places, index * 3));
      }
      middle.divideScalar(Math.max(count, 1));
      const beam = beams[lamp];
      for (let index = first; index < first + count; index++) {
        middle.toArray(centres, index * 3);
        beam?.axis.toArray(axes, index * 3);
        cones.set(beam ? [beam.cosHalf, beam.blend] : [0, 0], index * 2);
      }
    });

    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(places, 3))
      .setAttribute('color', this.colours)
      .setAttribute('lampCentre', new Float32BufferAttribute(centres, 3))
      .setAttribute('lampAxis', new Float32BufferAttribute(axes, 3))
      .setAttribute('lampCone', new Float32BufferAttribute(cones, 2));
    const material = new MeshBasicMaterial({ name, vertexColors: true });
    material.color.setRGB(brightest, brightest, brightest);
    material.onBeforeCompile = (shader) => {
      if (!shader.vertexShader.includes(COLOURED)) {
        throw new Error(
          `The shader of Three.js has no ${COLOURED} any more, after which the beam of a lamp goes.`,
        );
      }
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `${LAMP_BEAM}\nvoid main() {`)
        .replace(COLOURED, `${COLOURED}\n\tvColor *= lampBeam();`);
    };
    // Not the program of a plain material of this kind, which has no beams.
    material.customProgramCacheKey = () => 'lamp-beams';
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
    paint(this.colours, this.corners[lamp], level * this.shares[lamp], this.tints[lamp]);
    for (const { colours, corners } of this.followers) {
      paint(colours, corners[lamp], level * this.shares[lamp]);
    }
  }

  /** Where one lamp is and sends its light, for another shape of the lamps, such as their glow. */
  beamOf(lamp: number): LampBeam {
    const geometry = this.mesh.geometry;
    const first = this.corners[lamp].first;
    const cone = geometry.getAttribute('lampCone');
    return {
      centre: new Vector3().fromBufferAttribute(geometry.getAttribute('lampCentre'), first),
      axis: new Vector3().fromBufferAttribute(geometry.getAttribute('lampAxis'), first),
      cone: [cone.getX(first), cone.getY(first)],
    };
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
   * from now on set() changes that shape too. It gets the brightness alone, as the same number in red, green and
   * blue.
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

/** Gives the corners of one lamp in a shape one colour, at a brightness, and sends it to the graphics card. */
function paint(
  colours: Float32BufferAttribute,
  { first, count }: Corners,
  level: number,
  [red, green, blue]: Tint = WHITE,
): void {
  for (let corner = first; corner < first + count; corner++) {
    colours.setXYZ(corner, red * level, green * level, blue * level);
  }
  colours.needsUpdate = true;
}
