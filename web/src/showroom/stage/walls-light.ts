import {
  Color,
  LinearFilter,
  Material,
  Matrix4,
  NoColorSpace,
  RedFormat,
  Texture,
  Vector3,
  Vector4,
} from 'three';

/**
 * The light that the light walls throw on the floor, the brick and the boards (milestone 5 of PLAN.md). bake.py
 * baked it with each wall white at radiance 1, without the sky and the other lamps, into a grey picture of three
 * layers, one below the other, on the coordinates of the hall's picture of light. Two walls share a layer only
 * when they stand at least 30 m apart, and a surface between them takes the colour of the nearer one. Each wall's
 * colour, brightness and fade scale its light here, in a few lines added to the shader of the hall's inside, so
 * the light follows its wall without a new picture.
 */

/** A light wall as hall.glb marks it: its point, the layer that holds its light, and how far into the hall it stands. */
export interface WallInLayer {
  readonly point: string;
  readonly layer: number;
  readonly along: number;
}

/** The layers of the picture, one below the other, as bake.py lays them. */
export const LAYERS = 3;

/** Metres along the hall over which a surface between the two walls of a layer turns from one's colour to the other's. */
const BLEND_M = 4;

/** Programs with the walls' light are kept apart from those without it. */
const PROGRAM = 'walls-light';

const VERTEX_PARTS = /* glsl */ `
uniform vec4 wallsAlong;
varying float vWallsAlong;`;

const VERTEX_MAIN = /* glsl */ `
vWallsAlong = dot( wallsAlong, modelMatrix * vec4( transformed, 1.0 ) );`;

const FRAGMENT_PARTS = /* glsl */ `
uniform sampler2D wallsMap;
uniform float wallsScale;
uniform vec3 wallTints[ ${2 * LAYERS} ];
uniform float wallSplits[ ${LAYERS} ];
varying float vWallsAlong;

// The colour of a layer at a place along the hall: that of its nearer wall, then that of its farther one.
vec3 layerTint( vec3 nearer, vec3 farther, float split, float along ) {
	return mix( nearer, farther, clamp( ( along - split ) / ${BLEND_M.toFixed(1)} + 0.5, 0.0, 1.0 ) );
}

// The picture holds the square root of the light, which keeps more shades in the dark.
float layerLight( vec2 uv, float layer ) {
	float stored = texture2D( wallsMap, vec2( uv.x, ( uv.y + layer ) / ${LAYERS.toFixed(1)} ) ).r;
	return stored * stored;
}

vec3 wallsLight( vec2 uv, float along ) {
	return wallsScale * (
		layerLight( uv, 0.0 ) * layerTint( wallTints[ 0 ], wallTints[ 1 ], wallSplits[ 0 ], along ) +
		layerLight( uv, 1.0 ) * layerTint( wallTints[ 2 ], wallTints[ 3 ], wallSplits[ 1 ], along ) +
		layerLight( uv, 2.0 ) * layerTint( wallTints[ 4 ], wallTints[ 5 ], wallSplits[ 2 ], along ) );
}`;

const FRAGMENT_MAIN = /* glsl */ `
#ifdef USE_LIGHTMAP
	reflectedLight.indirectDiffuse += wallsLight( vLightMapUv, vWallsAlong );
#endif
`;

/** The shader with lines put next to a line of three.js. It fails when three.js no longer has that line. */
function insert(source: string, line: string, lines: string, where: 'before' | 'after'): string {
  const at = source.indexOf(line);
  if (at < 0) {
    throw new Error(`The light walls' light needs the line "${line}" in three.js's shader.`);
  }
  return where === 'after'
    ? source.slice(0, at + line.length) + lines + source.slice(at + line.length)
    : source.slice(0, at) + lines + source.slice(at);
}

export class WallsLight {
  /** Shared by every material that it patched, so that one change reaches them all. */
  private readonly uniforms = {
    wallsMap: { value: null as Texture | null },
    wallsScale: { value: 0 },
    wallsAlong: { value: new Vector4() },
    wallTints: { value: Array.from({ length: 2 * LAYERS }, () => new Vector3()) },
    wallSplits: { value: new Array<number>(LAYERS).fill(0) },
  };
  /** Where each wall's colour goes: the nearer wall of a layer takes its first colour, the farther its second. */
  private readonly slots = new Map<string, number[]>();

  /**
   * @param walls The walls and the layers of their light. A third wall in one layer gets no light.
   * @param scale The number that bake.py divided the light by, so that the picture could hold it.
   * @param hall Where the hall lies in the world. The shader measures how far into the hall a surface lies.
   */
  constructor(walls: readonly WallInLayer[], scale: number, hall: Matrix4) {
    this.uniforms.wallsScale.value = scale;
    // How far into the hall a point lies: -z in the hall itself.
    const inHall = hall.clone().invert().elements;
    this.uniforms.wallsAlong.value.set(-inHall[2], -inHall[6], -inHall[10], -inHall[14]);
    for (let layer = 0; layer < LAYERS; layer++) {
      const [nearer, farther] = walls
        .filter((wall) => wall.layer === layer)
        .sort((one, other) => one.along - other.along);
      if (!nearer) {
        continue;
      }
      if (farther) {
        this.slots.set(nearer.point, [2 * layer]);
        this.slots.set(farther.point, [2 * layer + 1]);
        this.uniforms.wallSplits.value[layer] = (nearer.along + farther.along) / 2;
      } else {
        this.slots.set(nearer.point, [2 * layer, 2 * layer + 1]);
        this.uniforms.wallSplits.value[layer] = nearer.along;
      }
    }
  }

  /** Takes the picture of the walls' light, as bake.py wrote it: grey, the top row first, plain numbers. */
  use(picture: Texture): void {
    picture.flipY = false;
    picture.colorSpace = NoColorSpace;
    // One channel instead of four: a quarter of the memory on the graphics card.
    picture.format = RedFormat;
    // Without smaller copies, the pieces that lie side by side in the picture do not bleed into each other.
    picture.generateMipmaps = false;
    picture.minFilter = LinearFilter;
    picture.needsUpdate = true;
    this.uniforms.wallsMap.value = picture;
  }

  /** Lets a material of the hall's inside add the walls' light to its baked light. */
  patch(material: Material): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = insert(shader.vertexShader, '#include <common>', VERTEX_PARTS, 'after');
      shader.vertexShader = insert(
        shader.vertexShader,
        '#include <project_vertex>',
        VERTEX_MAIN,
        'after',
      );
      shader.fragmentShader = insert(
        shader.fragmentShader,
        '#include <lightmap_pars_fragment>',
        FRAGMENT_PARTS,
        'after',
      );
      shader.fragmentShader = insert(
        shader.fragmentShader,
        '#include <aomap_fragment>',
        FRAGMENT_MAIN,
        'before',
      );
    };
    material.customProgramCacheKey = () => PROGRAM;
    material.needsUpdate = true;
  }

  /**
   * Lights the surfaces around a wall in its colour.
   *
   * @param radiance How bright the wall glows, as the radiance of the white wall that bake.py baked: its brightness
   *   times how far it has faded up.
   */
  glow(point: string, color: Color, radiance: number): void {
    for (const slot of this.slots.get(point) ?? []) {
      this.uniforms.wallTints.value[slot].set(color.r, color.g, color.b).multiplyScalar(radiance);
    }
  }

  dispose(): void {
    this.uniforms.wallsMap.value?.dispose();
    this.uniforms.wallsMap.value = null;
  }
}
