import { Material } from 'three';
import { insert, patchShader } from './shader-patch';

const PROGRAM = 'glass';
const NEEDS = "Glass's mirror image";
/** The line of Three.js's shader that hands the colour and the share of it that covers what lies behind. */
const HANDED_ON = '#include <opaque_fragment>';

/**
 * Light that glass mirrors is light that it does not let through. Three.js works out how much a face mirrors at
 * each angle: about 4% where it is seen straight on, and almost all at a glancing angle. A see-through material
 * of Three.js covers what lies behind it by its share alone, the opacity of the file, and dims its own mirror
 * image by the same share. Here the mirror image keeps its strength and covers the light behind by as much as it
 * mirrors, while the share of the file still holds back the rest and shows the glass's colour.
 */
const GLANCING = /* glsl */ `
	{
		vec3 mirrorsShare = material.specularColor * material.dfg.x + material.specularF90 * material.dfg.y;
		float mirrored = ( mirrorsShare.r + mirrorsShare.g + mirrorsShare.b ) / 3.0;
		float shown = diffuseColor.a + ( 1.0 - diffuseColor.a ) * mirrored;
		outgoingLight = ( ( outgoingLight - totalSpecular ) * diffuseColor.a + totalSpecular ) / shown;
		diffuseColor.a = shown;
	}
`;

/** Lets a see-through material mirror as glass does: more where it is seen at a glancing angle. */
export function asGlass(material: Material): void {
  patchShader(material, {
    name: PROGRAM,
    change: (shader) => {
      shader.fragmentShader = insert(shader.fragmentShader, HANDED_ON, GLANCING, 'before', NEEDS);
    },
  });
}
