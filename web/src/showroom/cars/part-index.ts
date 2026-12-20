import { Material, Mesh, Object3D } from 'three';
import { TargetKind } from '../contract';

/**
 * Finds the parts of one loaded car by the names of section 3.3 of PLAN.md: its materials and its objects. The
 * options of the car name what they change, and the effect handlers look it up here.
 */
export class PartIndex {
  private readonly materialsByName = new Map<string, Material[]>();
  private readonly objectsByName = new Map<string, Object3D>();

  constructor(model: Object3D) {
    model.traverse((part) => {
      if (part.name && !this.objectsByName.has(part.name)) {
        this.objectsByName.set(part.name, part);
      }
      if (part instanceof Mesh) {
        for (const material of [part.material as Material | Material[]].flat()) {
          const all = this.materialsByName.get(material.name) ?? [];
          if (!all.includes(material)) {
            all.push(material);
          }
          this.materialsByName.set(material.name, all);
        }
      }
    });
  }

  /**
   * Every material of this name. The loader of Three.js copies a material of the file for parts that need it a
   * little different, such as parts with colours of their own, and each copy keeps the name.
   */
  materials(name: string): readonly Material[] {
    return this.materialsByName.get(name) ?? [];
  }

  /** The first object of this name, in the order of the file. */
  object(name: string): Object3D | undefined {
    return this.objectsByName.get(name);
  }

  /** Whether the car has what an option names: an object for a node, and a material for everything else. */
  has(kind: TargetKind, name: string): boolean {
    return kind === 'node' ? this.objectsByName.has(name) : this.materials(name).length > 0;
  }
}
