import { Color, Mesh, MeshStandardMaterial, Object3D, Texture } from 'three';
import { OptionEffect } from '../contract';
import { Motion } from '../effects/glides';
import { handlerFor, Targets } from '../effects/handlers';
import { dimLamp } from '../effects/intensity-handler';
import { freeModel } from '../stage/free-model';
import { usePaint } from './paint';
import { PartIndex } from './part-index';
import { OWN_RIMS, RimSupply, WheelSlots } from './wheel-slots';

/** What an effect changes, for a report: "Body_Paint.roughness", or "Body_Paint.texture". */
export const settingOf = ({ targetName, property, action }: OptionEffect) =>
  `${targetName}.${property ?? action}`;

/** A model of a car, dressed in the paint of the app, with its parts by name. */
export class CarModel {
  /** The light model shows the car from afar, the detailed one close up (section 2.4 of PLAN.md). */
  readonly detailed: boolean;
  /** The wheels of the detailed model, which put on the rims of other cars. The light model has none of its own. */
  readonly wheels: WheelSlots | null;
  private readonly parts: PartIndex;
  /** What its options change: its parts, and its wheels. */
  private readonly targets: Targets;

  /**
   * @param file Its file below /models/, for example "stand-in/v1/hero.glb".
   * @param root The model, as it came.
   */
  constructor(
    readonly file: string,
    readonly root: Object3D,
    rims: RimSupply,
  ) {
    usePaint(root);
    this.detailed = !file.endsWith('/far.glb');
    const parts = new PartIndex(root);
    // Measured before any rim of another car is put on.
    const wheels = this.detailed ? new WheelSlots(root, rims) : null;
    this.parts = parts;
    this.wheels = wheels;
    this.targets = {
      materials: (name) => parts.materials(name),
      objects: (name) => parts.objects(name),
      wheels,
    };
  }

  /** Its file, and that of the rims of another car that it wears. */
  get files(): string[] {
    const rims = this.wheels?.shown ?? OWN_RIMS;
    return rims === OWN_RIMS ? [this.file] : [this.file, rims];
  }

  /** The colour of a material as a screen shows it, such as "#c1121f". Empty when it has none of this name. */
  colorOf(name: string): string | null {
    const [material] = this.parts.materials(name);
    const color = (material as { color?: unknown } | undefined)?.color;
    return color instanceof Color ? `#${color.getHexString()}` : null;
  }

  /**
   * Changes it as the options of its car say (section 2.6 of PLAN.md).
   *
   * @param lacks Hears what the options look for in vain. Only the detailed model says so: the light model may lack
   *   wheels and parts of its own, because it is one shape.
   */
  dress(
    effects: readonly OptionEffect[],
    motion: Motion,
    lacks: (target: string, place: string) => void,
  ): void {
    for (const effect of effects) {
      const { targetKind, targetName } = effect;
      if (targetKind === 'wall' || targetName === 'Accent_Glow') {
        // They stand in the bay and not in the model.
        continue;
      }
      const found = handlerFor(effect.action).apply(effect, this.targets, motion);
      if (!found && this.detailed) {
        const there = this.parts.has(targetKind, targetName);
        lacks(there ? settingOf(effect) : targetName, this.file);
      }
    }
  }

  /**
   * Lights it for the place where the camera is (stage/car-light.ts).
   *
   * @param onCars How strongly it mirrors its picture of light.
   * @param onLamps Which share of the light of their option its lamps give.
   */
  light({ onCars, onLamps }: { onCars: number; onLamps: number }): void {
    this.eachMaterial((material) => {
      material.envMapIntensity = onCars;
      dimLamp(material, onLamps);
    });
  }

  /** Lets it mirror a picture of light. It shows every one with the same shader, so a new one only needs to be bound. */
  mirror(picture: Texture | null): void {
    this.eachMaterial((material) => (material.envMap = picture));
  }

  /** Gives back what it holds on the graphics card, with the rims it wears, and those still coming. */
  dispose(): void {
    this.wheels?.dispose();
    freeModel(this.root);
  }

  private eachMaterial(change: (material: MeshStandardMaterial) => void): void {
    this.root.traverse((part) => {
      for (const material of part instanceof Mesh ? [part.material].flat() : []) {
        if (material instanceof MeshStandardMaterial) {
          change(material);
        }
      }
    });
  }
}
