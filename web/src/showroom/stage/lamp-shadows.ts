import {
  AddEquation,
  BufferAttribute,
  Camera,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LessDepth,
  Material,
  Matrix4,
  Mesh,
  Object3D,
  OneFactor,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { FloorArea } from './car-footprint';
import { insert, patchShader } from './shader-patch';

/**
 * The shadows that a car casts on the floor under its bay's two spotlights and the pendant over it (docs/engine.md).
 * The baked light of the floor holds the light of those lamps as if no car stood there. So the
 * graphics card works out once, when the car arrives, how much of each lamp the car hides from each point of the
 * floor around it, and the floor's shader takes that share of the lamp's light away again, worked out as bake.py
 * worked it out. All other light stays baked. It costs a few sums per pixel of the floor near a car.
 *
 * For the picture, the car is cast onto the floor from points across each lamp: each point adds its share where
 * the car hides it, so the shadows grow soft where the lamp is wide, as the pendant's disc is. Close to the floor the
 * points of a small lens all hide the same texels, and the edge would run in steps. So each cast lies a fraction of a
 * texel beside the others.
 *
 * Each bay keeps the picture of the car that came to it last, beside those of the other bays: the floor's shader finds
 * the patch of floor of each bay. A part that an option shows or hides needs the shadows cast again.
 */

/**
 * A lamp whose shadow a car casts on the floor of its bay: one of the bay's two spotlights or the pendant over it,
 * as hall.glb describes it and as bake.py lit the hall with it. In the coordinates of the website.
 */
export interface BayLamp {
  /** Where its light comes from: the middle of a pendant's disc, or the ball just before a spotlight's lens. */
  readonly at: Vector3;
  /** Where it shines. */
  readonly axis: Vector3;
  /**
   * For a lens, the cosine of half its cone and how much of the cone fades at its edge, as Blender's blend.
   * Nothing for a diffuser, which sends the most light along its axis and less and less to the sides.
   */
  readonly cone: readonly [number, number] | null;
  /** Its light in red, green and blue: its watts times its colour, which is as bright as white light. */
  readonly power: readonly [number, number, number];
  /** Half the width of its lens or disc. Its shadows are as soft as it is wide. */
  readonly radius: number;
}

/** What the painter draws once into a picture of its own, as large as it says. */
export interface ShadowDrawing {
  readonly scene: Scene;
  readonly camera: Camera;
  readonly width: number;
  readonly height: number;
}

/** A picture on the graphics card. It holds memory there until it is disposed. */
export interface ShadowPicture {
  readonly texture: Texture;
  dispose(): void;
}

/** One lamp in each channel of the picture: red, green and blue. */
const LAMPS = 3;
/** The bays whose floor takes shadows, each with a picture of its own: the hall has five (docs/models.md). */
const BAYS = 5;
/** Points of light across each lamp. Their shares make the soft edge of its shadow. */
const POINTS = 16;
/**
 * The casts of a lamp lie apart over a square as wide as this, in texels. Over a single one the steps would still show in
 * the closest view of a car, where a texel is 9 pixels wide.
 */
const SPREAD_TEXELS = 2;
/** The side of one texel, in metres: the spotlights' shadows are sharp, a centimetre or two at their edge. */
const TEXEL_M = 0.02;
/** At most this many texels along a side of the picture. */
const MOST_TEXELS = 1024;
/** Empty texels around the shadows, so that the picture's edge never shows. The spread takes half of them. */
const EDGE_TEXELS = 2;
/** The turn between two points of light on the disc, in radians: the golden angle spreads them evenly. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Programs whose floor takes the shadows are kept apart from the others. */
const PROGRAM = 'lamp-shadows';
const NEEDS = "The lamps' shadows";

/**
 * Casts each corner of the car onto the floor of its bay, along the line from a point of light, and lays the
 * floor patch of the picture over the whole drawing. Each point of light lies a little in front of the last.
 */
const CAST_VERTEX = /* glsl */ `
attribute vec3 lampPoint;
attribute vec2 aside;
attribute vec4 lampShare;
attribute float sampleDepth;
uniform vec4 area;
varying vec4 vShare;

void main() {
	vShare = lampShare;
	float down = max( lampPoint.y - position.y, 0.01 );
	vec2 onFloor = lampPoint.xz + ( position.xz - lampPoint.xz ) * ( lampPoint.y / down ) + aside;
	gl_Position = vec4( ( onFloor - area.xy ) * area.zw * 2.0 - 1.0, sampleDepth, 1.0 );
}`;

const CAST_FRAGMENT = /* glsl */ `
varying vec4 vShare;

void main() {
	gl_FragColor = vShare;
}`;

/** The point of the floor in the coordinates of the hall: the fragment shader takes it into those of each bay. */
const VERTEX_PARTS = /* glsl */ `
varying vec3 vLampShadowsAt;`;

const VERTEX_MAIN = /* glsl */ `
vLampShadowsAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`;

const FRAGMENT_PARTS = /* glsl */ `
uniform sampler2D lampShadows[ ${BAYS} ];
uniform vec4 lampShadowsArea[ ${BAYS} ];
uniform mat4 lampShadowsFrom[ ${BAYS} ];
uniform vec3 shadowLampAt[ ${BAYS * LAMPS} ];
uniform vec3 shadowLampAxis[ ${BAYS * LAMPS} ];
uniform vec2 shadowLampCone[ ${BAYS * LAMPS} ];
uniform vec3 shadowLampPower[ ${BAYS * LAMPS} ];
varying vec3 vLampShadowsAt;

// The light straight from one lamp at a point of the floor, as bake.py works it out: I × cos(incidence) / (π d²).
// A lens sends its watts / 4π into each steradian of its cone, which fades at its edge, as Cycles has it. A
// diffuser sends its watts / π along its axis, and less to the sides, by the cosine.
vec3 lampOnFloor( vec3 lamp, vec3 axis, vec2 cone, vec3 power, vec3 point ) {
	vec3 towards = point - lamp;
	float distanceSq = max( dot( towards, towards ), 1e-4 );
	vec3 direction = towards * inversesqrt( distanceSq );
	float facing = dot( direction, axis );
	float strength = cone.y > 0.0
		? smoothstep( 0.0, 1.0, ( facing - cone.x ) / ( ( 1.0 - cone.x ) * cone.y ) ) / ( 4.0 * PI )
		: max( facing, 0.0 ) / PI;
	return power * strength * max( -direction.y, 0.0 ) / ( PI * distanceSq );
}

// The light that the cars hide from a point of the floor, in the coordinates of the hall: in the patch of each bay
// that has shadows, each lamp's share, which the bay's picture holds in its own colour, of that lamp's light. A
// place without a bay has no width, and is passed by. three.js unrolls the loop, so that each bay's picture is read
// at a fixed place in the list, as the graphics card needs it.
vec3 hiddenLight( vec3 onFloor ) {
	vec3 hidden = vec3( 0.0 );
	vec3 point;
	vec2 uv;
	vec3 shares;
	#pragma unroll_loop_start
	for ( int i = 0; i < ${BAYS}; i ++ ) {
		if ( lampShadowsArea[ i ].z > 0.0 ) {
			point = ( lampShadowsFrom[ i ] * vec4( onFloor, 1.0 ) ).xyz;
			uv = ( point.xz - lampShadowsArea[ i ].xy ) * lampShadowsArea[ i ].zw;
			if ( uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0 ) {
				shares = texture2D( lampShadows[ i ], uv ).rgb;
				hidden +=
					shares.r * lampOnFloor( shadowLampAt[ UNROLLED_LOOP_INDEX * 3 ], shadowLampAxis[ UNROLLED_LOOP_INDEX * 3 ], shadowLampCone[ UNROLLED_LOOP_INDEX * 3 ], shadowLampPower[ UNROLLED_LOOP_INDEX * 3 ], point ) +
					shares.g * lampOnFloor( shadowLampAt[ UNROLLED_LOOP_INDEX * 3 + 1 ], shadowLampAxis[ UNROLLED_LOOP_INDEX * 3 + 1 ], shadowLampCone[ UNROLLED_LOOP_INDEX * 3 + 1 ], shadowLampPower[ UNROLLED_LOOP_INDEX * 3 + 1 ], point ) +
					shares.b * lampOnFloor( shadowLampAt[ UNROLLED_LOOP_INDEX * 3 + 2 ], shadowLampAxis[ UNROLLED_LOOP_INDEX * 3 + 2 ], shadowLampCone[ UNROLLED_LOOP_INDEX * 3 + 2 ], shadowLampPower[ UNROLLED_LOOP_INDEX * 3 + 2 ], point );
			}
		}
	}
	#pragma unroll_loop_end
	return hidden;
}`;

const FRAGMENT_MAIN = /* glsl */ `
#ifdef USE_LIGHTMAP
	reflectedLight.indirectDiffuse = max( reflectedLight.indirectDiffuse - hiddenLight( vLampShadowsAt ), vec3( 0.0 ) );
#endif
`;

const NO_CORNERS = { positions: new Float32Array(0), indices: new Uint32Array(0) };

/** The corners of a car's triangles in the coordinates of its bay, all parts as one shape, and their box. */
interface Corners {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly min: Vector3;
  readonly max: Vector3;
}

export class LampShadows {
  /**
   * Shared by every material that it patched, so that one change reaches them all. Each bay has a place in the
   * lists: its picture, its patch of floor and the way into its coordinates, and its three lamps one after another.
   */
  private readonly uniforms = {
    lampShadows: { value: Array.from({ length: BAYS }, () => null as Texture | null) },
    lampShadowsArea: { value: Array.from({ length: BAYS }, () => new Vector4(0, 0, 0, 0)) },
    lampShadowsFrom: { value: Array.from({ length: BAYS }, () => new Matrix4()) },
    shadowLampAt: { value: Array.from({ length: BAYS * LAMPS }, () => new Vector3()) },
    shadowLampAxis: { value: Array.from({ length: BAYS * LAMPS }, () => new Vector3()) },
    shadowLampCone: { value: Array.from({ length: BAYS * LAMPS }, () => new Vector2()) },
    shadowLampPower: { value: Array.from({ length: BAYS * LAMPS }, () => new Vector3()) },
  };
  /** The shadows of each bay that has had a car, by the bay's point, in the place that the bay has in the lists. */
  private readonly bays = new Map<Object3D, BayShadows>();
  /** Draws each car into its picture. One for all of them, so that its shader is made only once. */
  private readonly caster = castMaterial();
  /** The cast of nothing, with which its shader can be made before the first car comes. */
  readonly sample = named(new Mesh(castShape(NO_CORNERS, []), this.caster));

  /** The patch of floor that the picture of a bay covers, in the coordinates of the bay. Empty without shadows. */
  areaIn(bay: Object3D): FloorArea | null {
    return this.bays.get(bay)?.area ?? null;
  }

  /**
   * Works out where a car hides the lamps of its bay from the floor around it, in place of the shadows of the last
   * car in that bay. The other bays keep theirs. Its glass, and whatever else lets light through, hides nothing.
   * There are places for five bays, as many as the hall has: a sixth casts none.
   *
   * @param car The model that casts them, in its bay: the light one, whose outline is that of the detailed one.
   * @param bay The point of the bay. Its floor is the floor.
   * @param lamps The bay's lamps. The first three cast shadows.
   * @param paint Draws a drawing once into a picture of the size that it says, and hands over that picture.
   */
  cast(
    car: Object3D,
    bay: Object3D,
    lamps: readonly BayLamp[],
    paint: (drawing: ShadowDrawing) => ShadowPicture,
  ): void {
    const own = this.shadowsOf(bay);
    if (!own) {
      return;
    }
    this.clear(own);
    bay.updateWorldMatrix(true, false);
    const fromWorld = bay.matrixWorld.clone().invert();
    const corners = lamps.length > 0 ? cornersOf(car, fromWorld) : null;
    if (!corners) {
      return;
    }
    const shown = lamps.slice(0, LAMPS).map((lamp) => ({
      lamp,
      at: lamp.at.clone().applyMatrix4(fromWorld),
      axis: lamp.axis.clone().transformDirection(fromWorld),
    }));
    const points = shown.map(({ lamp, at, axis }) => pointsAcross(at, axis, lamp.radius));
    const area = areaOf(corners, points.flat());
    const width = Math.min(MOST_TEXELS, Math.ceil((area.maxX - area.minX) / TEXEL_M));
    const height = Math.min(MOST_TEXELS, Math.ceil((area.maxZ - area.minZ) / TEXEL_M));
    const onFloor = new Vector4(
      area.minX,
      area.minZ,
      1 / (area.maxX - area.minX),
      1 / (area.maxZ - area.minZ),
    );

    this.caster.uniforms['area'].value = onFloor;
    const shape = new Mesh(castShape(corners, points), this.caster);
    // Its corners lie elsewhere than where the shader casts them.
    shape.frustumCulled = false;
    const scene = new Scene().add(shape);
    let picture: ShadowPicture;
    try {
      picture = paint({ scene, camera: new OrthographicCamera(), width, height });
    } finally {
      scene.remove(shape);
      shape.geometry.dispose();
    }
    own.picture = picture;
    own.area = area;
    const { uniforms } = this;
    const { place } = own;
    uniforms.lampShadows.value[place] = picture.texture;
    uniforms.lampShadowsArea.value[place].copy(onFloor);
    uniforms.lampShadowsFrom.value[place].copy(fromWorld);
    shown.forEach(({ lamp, at, axis }, index) => {
      const each = place * LAMPS + index;
      uniforms.shadowLampAt.value[each].copy(at);
      uniforms.shadowLampAxis.value[each].copy(axis);
      uniforms.shadowLampCone.value[each].set(...(lamp.cone ?? [0, 0]));
      uniforms.shadowLampPower.value[each].set(...lamp.power);
    });
  }

  /** Lets the floor take the shadows. It shows them from the next cast on. */
  patch(material: Material): void {
    patchShader(material, {
      name: PROGRAM,
      change: (shader) => {
        Object.assign(shader.uniforms, this.uniforms);
        shader.vertexShader = insert(
          shader.vertexShader,
          '#include <common>',
          VERTEX_PARTS,
          'after',
          NEEDS,
        );
        shader.vertexShader = insert(
          shader.vertexShader,
          '#include <project_vertex>',
          VERTEX_MAIN,
          'after',
          NEEDS,
        );
        shader.fragmentShader = insert(
          shader.fragmentShader,
          '#include <lightmap_pars_fragment>',
          FRAGMENT_PARTS,
          'after',
          NEEDS,
        );
        shader.fragmentShader = insert(
          shader.fragmentShader,
          '#include <aomap_fragment>',
          FRAGMENT_MAIN,
          'before',
          NEEDS,
        );
      },
    });
  }

  dispose(): void {
    for (const own of this.bays.values()) {
      this.clear(own);
    }
    this.sample.geometry.dispose();
    this.caster.dispose();
  }

  /** The shadows of a bay, with the next free place in the lists for a bay that has had none. Null once all are taken. */
  private shadowsOf(bay: Object3D): BayShadows | null {
    let own = this.bays.get(bay);
    if (!own && this.bays.size < BAYS) {
      own = { place: this.bays.size, picture: null, area: null };
      this.bays.set(bay, own);
    }
    return own ?? null;
  }

  /** No shadows in a bay: its floor shows its baked light alone. */
  private clear(own: BayShadows): void {
    own.picture?.dispose();
    own.picture = null;
    own.area = null;
    const { uniforms } = this;
    const { place } = own;
    uniforms.lampShadows.value[place] = null;
    uniforms.lampShadowsArea.value[place].set(0, 0, 0, 0);
    for (let lamp = 0; lamp < LAMPS; lamp++) {
      uniforms.shadowLampPower.value[place * LAMPS + lamp].set(0, 0, 0);
    }
  }
}

/** The shadows of one bay: its place in the floor's lists, its picture, and the patch of floor that it covers. */
interface BayShadows {
  readonly place: number;
  picture: ShadowPicture | null;
  area: FloorArea | null;
}

/**
 * Points of light across a lamp: on a disc of its radius across its axis, as many towards the edge as towards
 * the middle, as the seeds of a sunflower lie (Vogel's spiral).
 */
function pointsAcross(at: Vector3, axis: Vector3, radius: number): Vector3[] {
  const side = new Vector3(axis.y, -axis.x, 0);
  if (side.lengthSq() < 1e-8) {
    side.set(1, 0, 0);
  }
  side.normalize();
  const other = new Vector3().crossVectors(axis, side).normalize();
  return Array.from({ length: POINTS }, (_, point) => {
    const out = radius * Math.sqrt((point + 0.5) / POINTS);
    const turn = point * GOLDEN_ANGLE;
    return at
      .clone()
      .addScaledVector(side, out * Math.cos(turn))
      .addScaledVector(other, out * Math.sin(turn));
  });
}

/**
 * How far the cast of a point of light lies beside its place on the floor, in metres. The 16 of a lamp stand 4 by 4 in a
 * square that is turned a little, so that each has a row and a column of its own.
 */
function asideOf(point: number): [number, number] {
  const side = Math.sqrt(POINTS);
  const across = Math.floor(point / side);
  const along = point % side;
  const place = (step: number) => ((step + 0.5) / POINTS - 0.5) * SPREAD_TEXELS * TEXEL_M;
  return [place(side * across + along), place(side * along + side - 1 - across)];
}

/**
 * The patch of floor where the car can cast a shadow: its own box, and where each corner of that box falls from
 * each point of light. A box cast from a point is the hull of its cast corners, so nothing falls outside.
 */
function areaOf({ min, max }: Corners, points: readonly Vector3[]): FloorArea {
  let [minX, maxX, minZ, maxZ] = [min.x, max.x, min.z, max.z];
  for (const point of points) {
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          const along = point.y / Math.max(point.y - y, 0.01);
          const onX = point.x + (x - point.x) * along;
          const onZ = point.z + (z - point.z) * along;
          minX = Math.min(minX, onX);
          maxX = Math.max(maxX, onX);
          minZ = Math.min(minZ, onZ);
          maxZ = Math.max(maxZ, onZ);
        }
      }
    }
  }
  const edge = EDGE_TEXELS * TEXEL_M;
  return {
    minX: minX - edge,
    maxX: maxX + edge,
    minZ: minZ - edge,
    maxZ: maxZ + edge,
    texelM: TEXEL_M,
  };
}

/** The car as one shape, drawn once for each point of light into the picture: each lamp in its own colour. */
function castShape(
  { positions, indices }: Pick<Corners, 'positions' | 'indices'>,
  points: readonly (readonly Vector3[])[],
): InstancedBufferGeometry {
  const count = points.reduce((sum, own) => sum + own.length, 0);
  const at = new Float32Array(count * 3);
  const aside = new Float32Array(count * 2);
  const shares = new Float32Array(count * 4);
  const depths = new Float32Array(count);
  let sample = 0;
  points.forEach((own, lamp) => {
    for (const [index, point] of own.entries()) {
      point.toArray(at, sample * 3);
      aside.set(asideOf(index), sample * 2);
      shares[sample * 4 + lamp] = 1 / own.length;
      // From the back of the picture's depth to its front, each point in front of the last.
      depths[sample] = 1 - (2 * (sample + 1)) / (count + 1);
      sample++;
    }
  });
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.setAttribute('lampPoint', new InstancedBufferAttribute(at, 3));
  geometry.setAttribute('aside', new InstancedBufferAttribute(aside, 2));
  geometry.setAttribute('lampShare', new InstancedBufferAttribute(shares, 4));
  geometry.setAttribute('sampleDepth', new InstancedBufferAttribute(depths, 1));
  geometry.instanceCount = count;
  return geometry;
}

const named = <T extends Mesh>(shape: T): T => {
  shape.name = 'Lamp_Shadows';
  return shape;
};

const castMaterial = () =>
  new ShaderMaterial({
    name: 'Lamp_Shadows',
    vertexShader: CAST_VERTEX,
    fragmentShader: CAST_FRAGMENT,
    uniforms: { area: { value: new Vector4() } },
    // Added up, and each point of light only once on a texel: a second triangle of the car on that texel lies
    // at the same depth as the first, and the depth test turns it away.
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    depthTest: true,
    depthWrite: true,
    depthFunc: LessDepth,
    side: DoubleSide,
  });

/**
 * Whether a material hides no light: whatever is see-through, and glass by its name (docs/models.md), because
 * the light model of a car shows its glass as opaque.
 */
const letsLightThrough = (material: Material | undefined): boolean =>
  !!material && (material.transparent || material.name === 'Glass');

/**
 * The corners of every triangle of the car that is shown and hides light, in the coordinates of its bay, as one
 * list. Nothing when the car has none.
 */
function cornersOf(car: Object3D, fromWorld: Matrix4): Corners | null {
  car.updateWorldMatrix(true, true);
  const parts: { mesh: Mesh; ranges: [number, number][] }[] = [];
  let cornerCount = 0;
  let indexCount = 0;
  car.traverseVisible((part) => {
    if (!(part instanceof Mesh) || !part.geometry.getAttribute('position')) {
      return;
    }
    const geometry = part.geometry;
    const all = geometry.getIndex()?.count ?? geometry.getAttribute('position').count;
    const materials: Material[] = Array.isArray(part.material) ? part.material : [part.material];
    const groups: readonly { start: number; count: number; materialIndex?: number }[] =
      Array.isArray(part.material) && geometry.groups.length > 0
        ? geometry.groups
        : [{ start: 0, count: all, materialIndex: 0 }];
    const ranges = groups
      .filter(({ materialIndex }) => !letsLightThrough(materials[materialIndex ?? 0]))
      .map(({ start, count }): [number, number] => [start, Math.min(start + count, all)]);
    if (ranges.length === 0) {
      return;
    }
    parts.push({ mesh: part, ranges });
    cornerCount += geometry.getAttribute('position').count;
    indexCount += ranges.reduce((sum, [start, end]) => sum + end - start, 0);
  });
  if (indexCount === 0) {
    return null;
  }
  const positions = new Float32Array(cornerCount * 3);
  const indices = new Uint32Array(indexCount);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const corner = new Vector3();
  const toBay = new Matrix4();
  let firstCorner = 0;
  let nextIndex = 0;
  for (const { mesh, ranges } of parts) {
    toBay.multiplyMatrices(fromWorld, mesh.matrixWorld);
    const places = mesh.geometry.getAttribute('position');
    // Read one by one: a compressed file stores whole numbers, and only its object's scale makes them metres.
    for (let at = 0; at < places.count; at++) {
      corner.fromBufferAttribute(places, at).applyMatrix4(toBay);
      corner.toArray(positions, (firstCorner + at) * 3);
      min.min(corner);
      max.max(corner);
    }
    const order = mesh.geometry.getIndex();
    for (const [start, end] of ranges) {
      for (let k = start; k < end; k++) {
        indices[nextIndex++] = firstCorner + (order ? order.getX(k) : k);
      }
    }
    firstCorner += places.count;
  }
  return { positions, indices, min, max };
}
