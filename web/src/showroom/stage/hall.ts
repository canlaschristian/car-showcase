import {
  Box3,
  BufferGeometry,
  LinearFilter,
  Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three';
import { paintedGlow } from './glow';
import { LAMPS } from './layers';
import { LightBank } from './lights';

/** A place for one car. */
export interface Bay {
  /** The name of its point in the hall's file, for example "Bay_01". */
  anchor: string;
  /** The middle of the car, on the floor. */
  at: Vector3;
  /** 1 is to the right of somebody who walks in, -1 to the left. */
  side: 1 | -1;
}

/** Brightness of the lamps (section 2.4 of PLAN.md). Above 1 the bloom effect makes them glow. */
const STRIP_BRIGHTNESS = 3.2;
const PANEL_BRIGHTNESS = 2.2;
/** A lamp of a hall with baked light whose file gives no brightness: white, so that it does not glow. */
const LAMP_BRIGHTNESS = 1;

/** The parts that every hall with baked light has, besides its lamps and its floor (docs/hall-brief.md). */
const BAKED_PARTS = ['Hall_Shell', 'Hall_Ceiling', 'Hall_Outside', 'Ground'] as const;

/** The name of a picture of light: a plain file next to hall.glb, so that the engine fetches nothing else. */
const PICTURE_NAME = /^[a-z0-9-]+\.webp$/;

/** Where the camera stands when the file does not say it: the numbers of section 3.3 of PLAN.md. */
const CAMERA_OF_THE_PLAN = {
  Cam_Doors: [0, 1.9, 0],
  Cam_Hall_Start: [0, 1.9, -6],
  Cam_Hall_End: [0, 1.9, -46],
} as const;

/** Outside when the file does not say it: 18 m before the doors, 1.7 m high, looking up 5° at the hall. */
const OUTSIDE_OF_THE_PLAN = { at: [0, 1.7, 18], upDeg: 5 } as const;

const HALL_OF_THE_PLAN = new Box3(new Vector3(-8, 0, -68.2), new Vector3(8, 8.6, 0));

const byName = (a: Object3D, b: Object3D) => a.name.localeCompare(b.name);

/** A number that the file wrote into the custom properties of a part, or nothing. */
const numberIn = (written: Record<string, unknown>, key: string): number | null => {
  const value = written[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

/** The materials of a mesh: one, or one for each part of its shape. */
const materialsOf = (mesh: Mesh): Material[] => [mesh.material].flat();

/**
 * Whether a part of the file has a shape: a mesh, or a group of meshes, which is what the loader makes of a part
 * with several materials.
 */
const hasShape = (part: Object3D | undefined): part is Object3D => {
  let found = false;
  part?.traverse((thing) => (found ||= thing instanceof Mesh));
  return found;
};

/**
 * The picture of light that the custom properties of a file's scene name, and the number that bake.py divided
 * the light by. Empty when they name none, or not in a way that the engine can use.
 */
function bakedLightOf(written: Record<string, unknown>): Hall['baked'] {
  const picture = written['light_map'];
  const scale = numberIn(written, 'light_scale');
  return typeof picture === 'string' && PICTURE_NAME.test(picture) && scale !== null && scale > 0
    ? { picture, scale }
    : null;
}

/**
 * The hall as the engine uses it. It is made from what the loader read in hall.glb: plain shapes with names,
 * and named points without a shape (anchors). Whatever the file lacks is reported, and the rest is still shown.
 *
 * A file comes in one of two kinds. The hall of milestone 3 brings no materials worth keeping, so they are set
 * here. A hall of milestone 4 (docs/hall-brief.md) is known by the picture of light that its scene names: Blender
 * worked out the light of its lamps and stored it in that picture, next to the file. Its file brings the colours
 * and the photos of its design as its materials, which stay, and its own floor. useBakedLight() adds the light.
 */
export class Hall {
  /** Everything of the hall that is drawn. */
  readonly root: Object3D;
  /**
   * The lamps, each kind as one mesh: in the hall of milestone 3 its light strips and then its hanging light
   * panels, in a hall with baked light all its lamps together.
   */
  readonly lamps: readonly LightBank[];
  /**
   * A cheap glow around the strips, for a level without bloom. Hidden until such a level asks for it. A hall with
   * baked light has none yet: this glow would draw each of its lamps a second time, a little lower.
   */
  readonly glow: Mesh<BufferGeometry, ShaderMaterial> | null;
  readonly bays: readonly Bay[];
  /** Where the camera stands: in the doorway, 12 m before the first car, and 12 m before the last. */
  readonly camera: { doors: Vector3; first: Vector3; last: Vector3 };
  /** Where the camera stands outside, before the doors, and how it is turned. A camera looks along its -Z. */
  readonly outside: { at: Vector3; quaternion: Quaternion };
  /**
   * The box of the floor. The engine's floor covers its foot, and the picture that lights the hall is taken
   * from its middle. In the hall of milestone 3 it is the box around walls and roof.
   */
  readonly ground: Box3;
  /**
   * The picture of light that the file names, next to hall.glb, and the number that bake.py divided the light
   * by, so that the picture could hold it. Empty for the hall of milestone 3.
   */
  readonly baked: { picture: string; scale: number } | null;
  /** The floor that a hall with baked light brings. Empty for the hall of milestone 3, and when the file lacks it. */
  readonly ownFloor: Object3D | null;

  /** The materials that the hall made itself. The file's own are freed with the parts that keep them. */
  private readonly materials: Material[] = [];
  /** The parts that show their baked light, once its picture has come. */
  private readonly lit: Mesh[] = [];
  /** The picture of light, once it has come. */
  private light: Texture | null = null;

  /**
   * @param file What the loader made of hall.glb. It becomes part of this hall.
   * @param missing Is told the name of everything that should be in the file and is not.
   */
  constructor(
    file: Object3D,
    private readonly missing: (name: string) => void,
  ) {
    this.root = file;
    file.updateWorldMatrix(true, true);
    this.baked = bakedLightOf(file.userData);

    if (this.baked) {
      for (const name of BAKED_PARTS) {
        if (!hasShape(file.getObjectByName(name))) {
          this.missing(name);
        }
      }
      const floor = file.getObjectByName('Floor');
      this.ownFloor = hasShape(floor) ? floor : null;
      if (!this.ownFloor) {
        this.missing('Floor');
      }
      this.ground = this.boxOf('Floor') ?? this.boxOf('Hall_Shell') ?? HALL_OF_THE_PLAN.clone();
      this.lamps = [
        this.bank(
          'Light',
          (lamp) => numberIn(lamp.userData, 'brightness') ?? LAMP_BRIGHTNESS,
          'Lamps',
        ),
      ];
    } else {
      this.ground = this.paintParts() ?? HALL_OF_THE_PLAN.clone();
      this.ownFloor = null;
      this.lamps = [
        this.bank('Strip', () => STRIP_BRIGHTNESS, 'Strips'),
        this.bank('Softbox', () => PANEL_BRIGHTNESS, 'Panels'),
      ];
    }

    this.camera = {
      doors: this.cameraPoint('Cam_Doors'),
      first: this.cameraPoint('Cam_Hall_Start'),
      last: this.cameraPoint('Cam_Hall_End'),
    };
    this.outside = this.outsidePoint();
    if (this.baked) {
      this.glow = null;
    } else {
      // From the doors to the last car is the direction of the hall, whichever way the file turns it.
      this.glow = paintedGlow(this.lamps[0], this.camera.last.clone().sub(this.camera.doors));
      this.root.add(this.glow);
    }
    this.bays = this.numbered('Bay').map((point) => {
      const at = point.getWorldPosition(new Vector3());
      return { anchor: point.name, at, side: at.x >= this.camera.doors.x ? 1 : -1 };
    });
  }

  /** The named point, for example to put a car there. A name that the file does not have is reported. */
  anchor(name: string): Object3D | null {
    const found = this.root.getObjectByName(name) ?? null;
    if (!found) {
      this.missing(name);
    }
    return found;
  }

  /** The parts that show their baked light. Empty until its picture has come. */
  get bakedParts(): readonly Mesh[] {
    return this.lit;
  }

  /**
   * Shows every part that has baked light in its colour and photo times that light, as Blender worked it out:
   * such a part needs no lamp and no picture of the hall to be lit. Steel, shades and glass have none, and keep
   * the materials of the file.
   *
   * @param light The picture of light, as bake.py writes it: its parts lie on the second coordinates of the
   *   shapes, "uv1", its first row is at the top, it stores colours as a screen shows them, and its light is
   *   divided by the scale of the file.
   */
  useBakedLight(light: Texture): void {
    if (!this.baked) {
      return;
    }
    light.flipY = false;
    light.colorSpace = SRGBColorSpace;
    light.channel = 1;
    // Without smaller copies, the parts that lie side by side in the picture do not bleed into each other.
    light.generateMipmaps = false;
    light.minFilter = LinearFilter;
    this.light = light;
    // Three.js divides the light of such a picture by π, as it does with all light that comes from around.
    const intensity = Math.PI * this.baked.scale;
    const made = new Map<Material, MeshBasicMaterial>();
    const inTheLight = (was: Material) => {
      const { name, side, color, map, aoMap, aoMapIntensity } = was as MeshStandardMaterial;
      return new MeshBasicMaterial({
        name,
        side,
        color,
        map,
        aoMap,
        aoMapIntensity,
        lightMap: light,
        lightMapIntensity: intensity,
      });
    };
    this.root.traverse((part) => {
      if (!(part instanceof Mesh) || !part.geometry.getAttribute('uv1')) {
        return;
      }
      // Parts that share a material go on sharing one.
      const shown = materialsOf(part).map((was) => {
        const material = made.get(was) ?? inTheLight(was);
        made.set(was, material);
        return material;
      });
      part.material = Array.isArray(part.material) ? shown : shown[0];
      this.lit.push(part);
    });
    // The photos stay: the new materials show them.
    for (const was of made.keys()) {
      was.dispose();
    }
  }

  dispose(): void {
    // The glow has the shape of the strips: the strips free it.
    const freedElsewhere = new Set<Object3D>(this.lamps.map((lamps) => lamps.mesh));
    for (const lamps of this.lamps) {
      lamps.dispose();
    }
    if (this.glow) {
      freedElsewhere.add(this.glow);
      this.glow.material.dispose();
    }
    // Several parts may share a shape, a material or a picture, which is freed once.
    const shapes = new Set<BufferGeometry>();
    const materials = new Set<Material>(this.materials);
    this.root.traverse((thing) => {
      if (thing instanceof Mesh && !freedElsewhere.has(thing)) {
        shapes.add(thing.geometry);
        for (const material of materialsOf(thing)) {
          materials.add(material);
        }
      }
    });
    // A material holds its pictures under many names: map, aoMap, lightMap and more.
    const pictures = new Set<Texture>(this.light ? [this.light] : []);
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) {
          pictures.add(value);
        }
      }
    }
    for (const thing of [...shapes, ...materials, ...pictures]) {
      thing.dispose();
    }
  }

  /**
   * Gives the parts of the hall of milestone 3 the materials of the plan.
   *
   * @returns The box around walls and roof, which the floor covers. Empty when the file has no walls.
   */
  private paintParts(): Box3 | null {
    // That looks too light as a number, but the tone mapping makes dark colours much darker.
    const walls = new MeshStandardMaterial({
      name: 'Hall_Wall',
      color: '#6A6F78',
      roughness: 0.75,
      metalness: 0.2,
    });
    const dark = new MeshStandardMaterial({
      name: 'Hall_Dark',
      color: '#16181C',
      roughness: 0.9,
      metalness: 0,
    });
    this.materials.push(walls, dark);
    const shell = this.paint('Hall_Shell', walls);
    this.paint('Hall_Ribs', walls);
    this.paint('Gable_Front', dark);
    this.paint('Gable_End', dark);
    return shell ? new Box3().setFromObject(shell) : null;
  }

  private paint(name: string, material: Material): Mesh | null {
    const found = this.root.getObjectByName(name);
    if (!(found instanceof Mesh)) {
      this.missing(name);
      return null;
    }
    found.material = material;
    return found;
  }

  /** The box around a part, or nothing when the file has no such part. */
  private boxOf(name: string): Box3 | null {
    const found = this.root.getObjectByName(name);
    return found ? new Box3().setFromObject(found) : null;
  }

  /** Everything called "Name_01", "Name_02" and so on, in that order. */
  private numbered(name: string): Object3D[] {
    const pattern = new RegExp(`^${name}_\\d+$`);
    const found: Object3D[] = [];
    this.root.traverse((thing) => {
      if (pattern.test(thing.name)) {
        found.push(thing);
      }
    });
    if (found.length === 0) {
      this.missing(`${name}_01`);
    }
    return found.sort(byName);
  }

  /**
   * All lamps of one kind as one mesh, on the layer of the lamps.
   *
   * @param brightness The brightness of one lamp of the file.
   */
  private bank(name: string, brightness: (lamp: Mesh) => number, bankName: string): LightBank {
    const lamps = this.numbered(name).filter((thing) => thing instanceof Mesh);
    const bank = new LightBank(lamps, lamps.map(brightness), bankName);
    for (const lamp of lamps) {
      lamp.removeFromParent();
    }
    bank.mesh.layers.enable(LAMPS);
    this.root.add(bank.mesh);
    return bank;
  }

  private cameraPoint(name: keyof typeof CAMERA_OF_THE_PLAN): Vector3 {
    const point = this.root.getObjectByName(name);
    if (!point) {
      this.missing(name);
      return new Vector3(...CAMERA_OF_THE_PLAN[name]);
    }
    return point.getWorldPosition(new Vector3());
  }

  /**
   * The point outside, with its direction. Blender turns it to look along its +Y, which the export makes -Z:
   * so a camera that takes its turn looks where the point looks.
   */
  private outsidePoint(): { at: Vector3; quaternion: Quaternion } {
    const point = this.root.getObjectByName('Cam_Outside');
    if (!point) {
      this.missing('Cam_Outside');
      const { at, upDeg } = OUTSIDE_OF_THE_PLAN;
      return {
        at: new Vector3(...at),
        quaternion: new Quaternion().setFromAxisAngle(
          new Vector3(1, 0, 0),
          MathUtils.degToRad(upDeg),
        ),
      };
    }
    return {
      at: point.getWorldPosition(new Vector3()),
      quaternion: point.getWorldQuaternion(new Quaternion()),
    };
  }
}
