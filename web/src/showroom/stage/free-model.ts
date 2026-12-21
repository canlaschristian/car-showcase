import { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';

/**
 * Gives back what a loaded model holds on the graphics card: its shapes, its materials and their pictures. The
 * garbage collector of JavaScript does not do that. Parts of a model often share a material, and materials share
 * pictures, so each is freed once. The picture of light that the materials mirror, their envMap, stays: it is the
 * picture of the model's bay, which the engine lends every model in the bay, and no model file has one.
 */
export function freeModel(model: Object3D): void {
  const shapes = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  model.traverse((part) => {
    if (part instanceof Mesh) {
      shapes.add(part.geometry as BufferGeometry);
      for (const material of [part.material as Material | Material[]].flat()) {
        materials.add(material);
      }
    }
  });
  // A material holds its pictures under many names: map, normalMap, roughnessMap, emissiveMap and more.
  const pictures = new Set(
    [...materials].flatMap((material) =>
      Object.entries(material).flatMap(([name, value]) =>
        name !== 'envMap' && value instanceof Texture ? [value] : [],
      ),
    ),
  );
  for (const thing of [...shapes, ...materials, ...pictures]) {
    thing.dispose();
  }
}
