import { Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D } from 'three';

/** The material of the bodywork, by the names of section 3.3 of PLAN.md. */
const PAINT = 'Body_Paint';

/** How rough the clear coat is: a fresh lacquer, as smooth as the coat that Blender starts with. */
const COAT_ROUGHNESS = 0.03;

/**
 * Dresses the bodywork in the app's own paint (section 2.6 of PLAN.md): a colour under a clear coat, which Three.js
 * works out by itself, as real car paint has one. So every car has the same paint, whatever its file brought. It
 * keeps the colour and the roughness of the file until an option sets them, and the pictures of the file. It
 * starts without metal, as the default finish has it: a glTF file that gives a material no metal value means all
 * metal, and white paint would look like chrome. The loader makes a copy of a material for parts that need it a
 * little different, so each copy gets a paint of its own.
 */
export function usePaint(model: Object3D): void {
  const paints = new Map<Material, MeshPhysicalMaterial>();
  model.traverse((part) => {
    if (part instanceof Mesh && (part.material as Material).name === PAINT) {
      const old = part.material as MeshStandardMaterial;
      let paint = paints.get(old);
      if (!paint) {
        paint = paintLike(old);
        paints.set(old, paint);
      }
      part.material = paint;
    }
  });
  // The pictures now belong to the paint, which gives them back with the car.
  for (const old of paints.keys()) {
    old.dispose();
  }
}

function paintLike(old: MeshStandardMaterial): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    name: PAINT,
    color: old.color.clone(),
    roughness: old.roughness,
    // Solid paint. The finish option makes it metallic, from milestone 7 on.
    metalness: 0,
    map: old.map,
    roughnessMap: old.roughnessMap,
    metalnessMap: old.metalnessMap,
    normalMap: old.normalMap,
    normalMapType: old.normalMapType,
    normalScale: old.normalScale.clone(),
    aoMap: old.aoMap,
    aoMapIntensity: old.aoMapIntensity,
    vertexColors: old.vertexColors,
    flatShading: old.flatShading,
    side: old.side,
    clearcoat: 1,
    clearcoatRoughness: COAT_ROUGHNESS,
  });
}
