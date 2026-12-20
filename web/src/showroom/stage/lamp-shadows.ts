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
 * The shadows that a car casts on the floor under its bay's two spotlights and the pendant over it (section 2.4
 * of PLAN.md). The baked light of the floor holds the light of those lamps as if no car stood there. So the
 * graphics card works out once, when the car arrives, how much of each lamp the car hides from each point of the
 * floor around it, and the floor's shader takes that share of the lamp's light away again, worked out as bake.py
 * worked it out. All other light stays baked. It costs a few sums per pixel of the floor near the car.
 *
 * For the picture, the car is cast onto the floor from points across each lamp: each point adds its share where
 * the car hides it, so the shadows grow soft where the lamp is wide, as the pendant's disc is. Only the car that
 * came last casts them, as only it mirrors its own bay (three-showroom.ts). A part that an option shows or hides
 * (milestone 7) needs the shadows cast again.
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
/** Points of light across each lamp. Their shares make the soft edge of its shadow. */
const POINTS = 16;
/** The side of one texel, in metres: the spotlights' shadows are sharp, a centimetre or two at their edge. */
const TEXEL_M = 0.02;
/** At most this many texels along a side of the picture. */
const MOST_TEXELS = 1024;
/** Empty texels around the shadows, so that the picture's edge never shows. */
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
attribute vec4 lampShare;
attribute float sampleDepth;
uniform vec4 area;
varying vec4 vShare;

void main() {
	vShare = lampShare;
	float down = max( lampPoint.y - position.y, 0.01 );
	vec2 onFloor = lampPoint.xz + ( position.xz - lampPoint.xz ) * ( lampPoint.y / down );
	gl_Position = vec4( ( onFloor - area.xy ) * area.zw * 2.0 - 1.0, sampleDepth, 1.0 );
}`;

const CAST_FRAGMENT = /* glsl */ `
varying vec4 vShare;

void main() {
	gl_FragColor = vShare;
}`;

const VERTEX_PARTS = /* glsl */ `
uniform mat4 lampShadowsFrom;
varying vec3 vLampShadowsAt;`;

const VERTEX_MAIN = /* glsl */ `
vLampShadowsAt = ( lampShadowsFrom * modelMatrix * vec4( transformed, 1.0 ) ).xyz;`;

const FRAGMENT_PARTS = /* glsl */ `
uniform sampler2D lampShadows;
uniform vec4 lampShadowsArea;
uniform vec3 shadowLampAt[ ${LAMPS} ];
uniform vec3 shadowLampAxis[ ${LAMPS} ];
uniform vec2 shadowLampCone[ ${LAMPS} ];
uniform vec3 shadowLampPower[ ${LAMPS} ];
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

// The light that the car hides from a point of the floor: each lamp's share, which the picture holds in its own
// colour, of that lamp's light.
vec3 hiddenLight( vec3 point ) {
	vec2 uv = ( point.xz - lampShadowsArea.xy ) * lampShadowsArea.zw;
	if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) {
		return vec3( 0.0 );
	}
	vec3 hidden = texture2D( lampShadows, uv ).rgb;
	return
		hidden.r * lampOnFloor( shadowLampAt[ 0 ], shadowLampAxis[ 0 ], shadowLampCone[ 0 ], shadowLampPower[ 0 ], point ) +
		hidden.g * lampOnFloor( shadowLampAt[ 1 ], shadowLampAxis[ 1 ], shadowLampCone[ 1 ], shadowLampPower[ 1 ], point ) +
		hidden.b * lampOnFloor( shadowLampAt[ 2 ], shadowLampAxis[ 2 ], shadowLampCone[ 2 ], shadowLampPower[ 2 ], point );
}`;

const FRAGMENT_MAIN = /* glsl */ `
#ifdef USE_LIGHTMAP
	reflectedLight.indirectDiffuse = max( reflectedLight.indirectDiffuse - hiddenLight( vLampShadowsAt ), vec3( 0.0 ) );
#endif
`;

/** The corners of a car's triangles in the coordinates of its bay, all parts as one shape, and their box. */
interface Corners {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly min: Vector3;
  readonly max: Vector3;
}

export class LampShadows {
  /** Shared by every material that it patched, so that one change reaches them all. */
  private readonly uniforms = {
    lampShadows: { value: null as Texture | null },
    lampShadowsArea: { value: new Vector4() },
    lampShadowsFrom: { value: new Matrix4() },
    shadowLampAt: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
    shadowLampAxis: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
    shadowLampCone: { value: Array.from({ length: LAMPS }, () => new Vector2()) },
    shadowLampPower: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
  };
  private picture: ShadowPicture | null = null;
  private patch_: FloorArea | null = null;

  /** The patch of floor that the picture covers, in the coordinates of the bay. Empty without shadows. */
  get area(): FloorArea | null {
    return this.patch_;
  }

  /**
   * Works out where a car hides the lamps of its bay from the floor around it, in place of the last car's
   * shadows. Its glass, and whatever else lets light through, hides nothing.
   *
   * @param car In its bay, as it is shown.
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
    this.clear();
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

    const shape = castShape(corners, points, onFloor);
    const scene = new Scene().add(shape);
    try {
      this.picture = paint({ scene, camera: new OrthographicCamera(), width, height });
    } finally {
      scene.remove(shape);
      shape.geometry.dispose();
      shape.material.dispose();
    }
    this.patch_ = area;
    const { uniforms } = this;
    uniforms.lampShadows.value = this.picture.texture;
    uniforms.lampShadowsArea.value.copy(onFloor);
    uniforms.lampShadowsFrom.value.copy(fromWorld);
    shown.forEach(({ lamp, at, axis }, index) => {
      uniforms.shadowLampAt.value[index].copy(at);
      uniforms.shadowLampAxis.value[index].copy(axis);
      uniforms.shadowLampCone.value[index].set(...(lamp.cone ?? [0, 0]));
      uniforms.shadowLampPower.value[index].set(...lamp.power);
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
    this.clear();
  }

  /** No shadows: the floor shows its baked light alone. */
  private clear(): void {
    this.picture?.dispose();
    this.picture = null;
    this.patch_ = null;
    const { uniforms } = this;
    uniforms.lampShadows.value = null;
    uniforms.lampShadowsArea.value.set(0, 0, 0, 0);
    for (const power of uniforms.shadowLampPower.value) {
      power.set(0, 0, 0);
    }
  }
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
  { positions, indices }: Corners,
  points: readonly (readonly Vector3[])[],
  area: Vector4,
): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const count = points.reduce((sum, own) => sum + own.length, 0);
  const at = new Float32Array(count * 3);
  const shares = new Float32Array(count * 4);
  const depths = new Float32Array(count);
  let sample = 0;
  points.forEach((own, lamp) => {
    for (const point of own) {
      point.toArray(at, sample * 3);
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
  geometry.setAttribute('lampShare', new InstancedBufferAttribute(shares, 4));
  geometry.setAttribute('sampleDepth', new InstancedBufferAttribute(depths, 1));
  geometry.instanceCount = count;
  const material = new ShaderMaterial({
    name: 'Lamp_Shadows',
    vertexShader: CAST_VERTEX,
    fragmentShader: CAST_FRAGMENT,
    uniforms: { area: { value: area } },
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
  const shape = new Mesh(geometry, material);
  shape.frustumCulled = false;
  return shape;
}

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
      .filter(({ materialIndex }) => !materials[materialIndex ?? 0]?.transparent)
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
