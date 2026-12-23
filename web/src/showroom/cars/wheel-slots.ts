import { Box3, Material, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { WheelTarget } from '../effects/handlers';
import { freeModel } from '../stage/free-model';

/** What an option names the car's own rims. */
export const OWN_RIMS = 'self';

/** What the wheels need from the engine to put on the rim of a file. */
export interface RimSupply {
  /** Fetches the file of a rim below /models/. Empty when it did not come: the engine has reported that. */
  fetch(file: string): Promise<Object3D | null>;
  /** Gets a rim ready for the graphics card, so that its first picture does not stop a move. */
  prepare(rim: Object3D): Promise<void>;
  /** The wheels show other rims: the next picture should too. */
  changed(): void;
}

/** One wheel: its own rims, the box they fill, seen from the wheel, and whether it is on the right-hand side. */
interface Wheel {
  wheel: Object3D;
  own: Mesh[];
  box: Box3;
  right: boolean;
}

/** The wheels by the names of section 3.3 of PLAN.md. L and R are as seen from the driver's seat. */
const WHEELS = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];

/** A part of a rim: its material's name starts with Rim_ (section 3.3 of PLAN.md). */
const isRim = (part: Object3D): part is Mesh =>
  part instanceof Mesh &&
  [part.material as Material | Material[]].flat().some(({ name }) => name.startsWith('Rim_'));

/** The box of a mesh, seen from an object that holds it. Both must know where they are. */
function boxOf(mesh: Mesh, frame: Object3D): Box3 {
  if (!mesh.geometry.boundingBox) {
    mesh.geometry.computeBoundingBox();
  }
  const seen = frame.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  return new Box3().copy(mesh.geometry.boundingBox ?? new Box3()).applyMatrix4(seen);
}

/** The box of all rims in an object, seen from it. */
function rimBoxOf(holder: Object3D): Box3 {
  holder.updateWorldMatrix(true, true);
  const box = new Box3();
  holder.traverse((part) => {
    if (isRim(part)) {
      box.union(boxOf(part, holder));
    }
  });
  return box;
}

/**
 * The four wheels of a detailed model, which put on the rims that an option names (section 2.6 of PLAN.md). The rim
 * of another car comes in a file of its own, around its hub, with its outer face along +X (section 3.4). Each wheel
 * gives it the diameter and the width of the car's own rim, puts it where that rim is, turns it round on the
 * right-hand side and hides its own. A file is fetched once for the model and stays in its wheels, hidden while
 * another rim is chosen: a rim seen before comes back at once, and is freed with the model.
 */
export class WheelSlots implements WheelTarget {
  private readonly supply: RimSupply;
  private readonly wheels: Wheel[];
  /** The rims of each file, one in each wheel. */
  private readonly worn = new Map<string, Object3D[]>();
  /** The files on their way: done when they are in the wheels, or did not come. */
  private readonly coming = new Map<string, Promise<void>>();
  /** The files that did not come. Each wait for "Try again", which the engine reported them for. */
  private readonly failed = new Set<string>();
  private wanted = OWN_RIMS;
  private showing = OWN_RIMS;
  private disposed = false;

  constructor(model: Object3D, supply: RimSupply) {
    this.supply = supply;
    model.updateWorldMatrix(true, true);
    // A wheel without rims of its own cannot be measured, and takes none.
    this.wheels = WHEELS.flatMap((name) => {
      const wheel = model.getObjectByName(name);
      const own: Mesh[] = [];
      wheel?.traverse((part) => {
        if (isRim(part)) own.push(part);
      });
      if (!wheel || own.length === 0) {
        return [];
      }
      const box = new Box3();
      for (const mesh of own) {
        box.union(boxOf(mesh, wheel));
      }
      return [{ wheel, own, box, right: name.endsWith('R') }];
    });
  }

  /** The rims that the wheels show: a file, or "self". */
  get shown(): string {
    return this.showing;
  }

  /**
   * Shows the rims of a file, once it has come and is ready, or the car's own for "self".
   *
   * @returns Whether all four wheels have rims of their own, whose place another rim can take. A wheel without keeps
   *   what it has.
   */
  fit(rim: string): boolean {
    this.wanted = rim;
    if (rim === OWN_RIMS || this.worn.has(rim)) {
      this.show(rim);
    } else if (
      !this.coming.has(rim) &&
      !this.failed.has(rim) &&
      this.wheels.length > 0 &&
      !this.disposed
    ) {
      this.coming.set(rim, this.bring(rim));
    }
    return this.wheels.length === WHEELS.length;
  }

  /**
   * Lets every rim that did not come be fetched once more, as "Try again" asks for all that failed: the chosen one at
   * once, the others when they are chosen again.
   */
  retry(): void {
    this.failed.clear();
    this.fit(this.wanted);
  }

  /** When the chosen rim is shown, or did not come. */
  settled(): Promise<void> {
    return this.coming.get(this.wanted) ?? Promise.resolve();
  }

  /** The model is freed. A rim that is still on its way is freed when it comes. */
  dispose(): void {
    this.disposed = true;
  }

  private async bring(file: string): Promise<void> {
    const rim = await this.supply.fetch(file);
    if (rim && !this.disposed) {
      // One that cannot be got ready is shown all the same, and its first picture waits.
      await this.supply.prepare(rim).catch(() => undefined);
    }
    this.coming.delete(file);
    if (!rim) {
      this.failed.add(file);
      return;
    }
    if (this.disposed) {
      freeModel(rim);
      return;
    }
    this.wear(file, rim);
    if (this.wanted === file) {
      this.show(file);
    }
  }

  /** Puts a rim into each wheel, hidden, as large as the wheel's own rim and where it is. */
  private wear(file: string, rim: Object3D): void {
    // Until the bay lends the model its picture of light again, the new rim mirrors what the car's own rims do.
    const mine = this.wheels[0].own[0].material;
    rim.traverse((part) => {
      if (part instanceof Mesh) {
        for (const material of [part.material as Material | Material[]].flat()) {
          if (material instanceof MeshStandardMaterial && mine instanceof MeshStandardMaterial) {
            material.envMap = mine.envMap;
            material.envMapIntensity = mine.envMapIntensity;
          }
        }
      }
    });
    const box = rimBoxOf(rim);
    const size = box.getSize(new Vector3());
    const middle = box.getCenter(new Vector3());
    const rims = this.wheels.map(({ wheel, box: own, right }) => {
      const ownSize = own.getSize(new Vector3());
      const across = Math.max(ownSize.y, ownSize.z) / Math.max(size.y, size.z);
      const copy = rim.clone();
      copy.name = file;
      copy.visible = false;
      copy.scale.set(ownSize.x / size.x, across, across);
      // Turned round, its outer face looks along -X: out, on the right-hand side.
      copy.rotation.set(0, right ? Math.PI : 0, 0);
      // The middle of its box comes to the middle of the car's own rim.
      const moved = middle.clone().multiply(copy.scale).applyEuler(copy.rotation);
      copy.position.copy(own.getCenter(new Vector3())).sub(moved);
      wheel.add(copy);
      return copy;
    });
    this.worn.set(file, rims);
  }

  private show(rim: string): void {
    if (rim === this.showing) {
      return;
    }
    for (const { own } of this.wheels) {
      for (const mesh of own) {
        mesh.visible = rim === OWN_RIMS;
      }
    }
    for (const [file, rims] of this.worn) {
      for (const copy of rims) {
        copy.visible = file === rim;
      }
    }
    this.showing = rim;
    this.supply.changed();
  }
}
