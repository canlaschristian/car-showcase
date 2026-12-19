import { MeshStandardMaterial } from 'three';

/** The steps of Three.js' shaders after which the share is passed on, and after which it dims the light. */
const PASSED_ON = '#include <begin_vertex>';
const DIMMED = '#include <aomap_fragment>';

/**
 * Dims the light that comes from around, from the picture of the hall, by the share of it that reaches the corner,
 * as three.js does with a picture of occlusion. The light of lamps stays: a lamp that reaches the face reaches it.
 * The mirror images dim by Three.js' own rule for them, which lets a smooth face that is seen flat keep more.
 */
const DIM = /* glsl */ `
{
	reflectedLight.indirectDiffuse *= vOcclusion;
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float occlusionNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( occlusionNV, vOcclusion, material.roughness );
	#endif
}
`;

/**
 * A copy of a material for shapes that say for each corner how much of the light around reaches it, as hall.py
 * writes it for the steel ("_OCCLUSION", which the loader names "_occlusion"): little between the flanges of a
 * beam, all of it on the outer faces. A picture of the hall lights the steel from one point in the middle of the
 * hall, which sees all of it, so without this a face deep in a channel would be as bright as an open one. Only
 * shapes with these shares may have the copy: for any other, the share would be 0, and the steel black.
 */
export function withOcclusion(material: MeshStandardMaterial): MeshStandardMaterial {
  const shaded = material.clone();
  shaded.onBeforeCompile = (shader) => {
    for (const [step, text] of [
      [PASSED_ON, shader.vertexShader],
      [DIMMED, shader.fragmentShader],
    ]) {
      if (!text.includes(step)) {
        throw new Error(
          `The shader of Three.js has no ${step} any more, after which the steel's occlusion goes.`,
        );
      }
    }
    shader.vertexShader =
      'attribute float _occlusion;\nvarying float vOcclusion;\n' +
      shader.vertexShader.replace(PASSED_ON, `${PASSED_ON}\n\tvOcclusion = _occlusion;`);
    shader.fragmentShader =
      'varying float vOcclusion;\n' + shader.fragmentShader.replace(DIMMED, `${DIMMED}\n${DIM}`);
  };
  // Not the program of the material that it copies, which has no shares.
  shaded.customProgramCacheKey = () => 'occlusion';
  return shaded;
}
