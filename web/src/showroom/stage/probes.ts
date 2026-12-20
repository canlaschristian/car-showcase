import { Box3, Material, Matrix4, ShaderChunk, Texture, Vector3 } from 'three';
import { patchShader, swap } from './shader-patch';

/**
 * A point of the hall's file where a picture of light is made, with the box that the picture stands for: the
 * walls, floor and ceiling around the point, as far as its mirror images reach. In the coordinates of the hall.
 */
export interface Probe {
  readonly at: Vector3;
  readonly box: Box3;
}

const PROGRAM = 'probes';
const NEEDS = 'The mirror images of the hall and the street';
/** The part of Three.js's shader that reads its picture of light. */
const PART = '#include <envmap_physical_pars_fragment>';
/** Where that part reads the picture: for the light that reaches a face from around, and for its mirror image. */
const AROUND =
  'vec4 envMapColor = textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD );';
const MIRRORED =
  'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );';

/**
 * The light that reaches a point of a face from one direction, as two pictures show it: that of the hall, the
 * material's own, and that of the street. A ray from the point into that direction counts for the box that it goes
 * into first: the hall's when the point is in the hall, the street's when it is on the street, and in the gate
 * between them the box that the ray faces. The picture of that box is read where the ray meets the box's walls, as
 * the picture's point sees them (a box-projected environment map). So steel near the doors mirrors the doors,
 * and not the far end of the hall, as it would in a picture read only by direction.
 */
const PROBE_LIGHT = /* glsl */ `
#ifdef USE_ENVMAP

	uniform samplerCube probeStreet;
	uniform bool probeStreetShown;
	uniform mat4 probeFromWorld;
	uniform vec3 probeHallAt;
	uniform vec3 probeHallLow;
	uniform vec3 probeHallHigh;
	uniform vec3 probeStreetAt;
	uniform vec3 probeStreetLow;
	uniform vec3 probeStreetHigh;

	// How far along a ray it goes into a box, and how far until it leaves it. It misses the box when the first is
	// the larger, and the box lies behind it when the second is below 0.
	vec2 probeSpan( const in vec3 low, const in vec3 high, const in vec3 from, const in vec3 towards ) {

		vec3 a = ( low - from ) / towards;
		vec3 b = ( high - from ) / towards;
		vec3 near = min( a, b );
		vec3 far = max( a, b );

		return vec2( max( max( near.x, near.y ), near.z ), min( min( far.x, far.y ), far.z ) );

	}

	vec4 probeLight( const in vec3 direction, const in float level ) {

		vec3 world = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition;
		vec3 from = ( probeFromWorld * vec4( world, 1.0 ) ).xyz;
		vec3 towards = mat3( probeFromWorld ) * direction;
		// Never exactly along a wall, so that nothing is divided by 0.
		towards += vec3( 1e-6 ) * step( abs( towards ), vec3( 1e-6 ) );

		vec2 hall = probeSpan( probeHallLow, probeHallHigh, from, towards );
		vec2 street = probeSpan( probeStreetLow, probeStreetHigh, from, towards );
		bool intoHall = hall.y >= max( hall.x, 0.0 );
		bool intoStreet = probeStreetShown && street.y >= max( street.x, 0.0 );

		// One way out of the function, or the shader compiler of Windows warns that the light may stay unset.
		vec4 light = vec4( 0.0 );
		if ( intoStreet && ( ! intoHall || street.x < hall.x ) ) {

			vec3 onStreet = ( from + towards * street.y - probeStreetAt ) * mat3( probeFromWorld );
			light = textureLod( probeStreet, envMapRotation * onStreet, level );

		} else {

			vec3 inHall = intoHall ? ( from + towards * hall.y - probeHallAt ) * mat3( probeFromWorld ) : direction;
			light = textureLod( envMap, envMapRotation * inHall, level );

		}
		return light;

	}

#endif
`;

/**
 * The mirror images of the hall's steel, shades and glass: of the hall from `Probe_Hall`, and of the street from
 * `Probe_Outside`, each fitted to its box. The light from around such a face comes from the same picture. A car
 * mirrors the picture of its bay instead, and keeps its own material.
 */
export class Probes {
  /** Shared by every material that it changes, so that one change reaches all of them. */
  private readonly uniforms = {
    probeStreet: { value: null as Texture | null },
    probeStreetShown: { value: false },
    probeFromWorld: { value: new Matrix4() },
    probeHallAt: { value: new Vector3() },
    probeHallLow: { value: new Vector3() },
    probeHallHigh: { value: new Vector3() },
    probeStreetAt: { value: new Vector3() },
    probeStreetLow: { value: new Vector3() },
    probeStreetHigh: { value: new Vector3() },
  };

  /**
   * @param hall The point of the hall's picture, which the materials have as their own picture of light.
   * @param street The point of the street's picture, or nothing when the file has none: then all mirror the hall.
   */
  constructor(
    readonly hall: Probe,
    readonly street: Probe | null,
  ) {
    const { uniforms } = this;
    uniforms.probeHallAt.value.copy(hall.at);
    uniforms.probeHallLow.value.copy(hall.box.min);
    uniforms.probeHallHigh.value.copy(hall.box.max);
    if (street) {
      uniforms.probeStreetAt.value.copy(street.at);
      uniforms.probeStreetLow.value.copy(street.box.min);
      uniforms.probeStreetHigh.value.copy(street.box.max);
    }
  }

  /** Lets a material mirror the two pictures. Its own picture of light, its envMap, is to be that of the hall. */
  patch(material: Material): void {
    patchShader(material, {
      name: PROGRAM,
      change: (shader) => {
        Object.assign(shader.uniforms, this.uniforms);
        const part = [
          [AROUND, 'vec4 envMapColor = probeLight( worldNormal, ENVMAP_MAX_LOD );'],
          [MIRRORED, 'vec4 envMapColor = probeLight( reflectVec, roughnessToMip( roughness ) );'],
        ].reduce(
          (text, [line, lines]) => swap(text, line, lines, NEEDS),
          ShaderChunk.envmap_physical_pars_fragment,
        );
        shader.fragmentShader = swap(shader.fragmentShader, PART, PROBE_LIGHT + part, NEEDS);
      },
    });
  }

  /**
   * @param street The street's picture, or nothing while there is none.
   * @param hallInWorld Where the hall stands in the world, and how it is turned: its matrixWorld.
   */
  show(street: Texture | null, hallInWorld: Matrix4): void {
    this.uniforms.probeStreet.value = street;
    this.uniforms.probeStreetShown.value = street !== null && this.street !== null;
    this.uniforms.probeFromWorld.value.copy(hallInWorld).invert();
  }
}
