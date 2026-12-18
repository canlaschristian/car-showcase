import {
  Box3,
  BufferGeometry,
  Material,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  ShaderMaterial,
  Texture,
  Vector3,
} from 'three';
import { darkConcrete, FloorLook } from './floor';
import { paintedGlow } from './glow';
import { LAMPS } from './layers';
import { LightBank } from './lights';
import { layPools } from './pools';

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
/** A lamp of a gallery whose file gives no brightness: white, so that it does not glow. */
const LAMP_BRIGHTNESS = 1;
/** Pools of light whose file gives no brightness: they add as much light as the floor has colour. */
const POOL_BRIGHTNESS = 1;

/** The parts that every gallery has, besides its lamps and its floor (docs/hall-brief.md). */
const GALLERY_PARTS = ['Hall_Shell', 'Hall_Ceiling', 'Hall_Outside', 'Ground'] as const;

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
 * The hall as the engine uses it. It is made from what the loader read in hall.glb: plain shapes with names,
 * and named points without a shape (anchors). Whatever the file lacks is reported, and the rest is still shown.
 *
 * A file comes in one of two kinds. The hall of milestone 3 brings no materials worth keeping, so they are set
 * here. A gallery of milestone 4 (docs/hall-brief.md) is known by its lamps, `Light_01` and up: its file brings
 * the colours and the roughness of its design as its materials, which stay.
 */
export class Hall {
  /** Everything of the hall that is drawn. */
  readonly root: Object3D;
  /**
   * The lamps, each kind as one mesh: in the hall of milestone 3 its light strips and then its hanging light
   * panels, in a gallery all its lamps together.
   */
  readonly lamps: readonly LightBank[];
  /**
   * A cheap glow around the strips, for a level without bloom. Hidden until such a level asks for it. A gallery
   * has none yet: this glow would draw each of its flat lamps a second time, a little lower.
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
  /** The floor's colour and roughness from a gallery's file. Empty for the hall of milestone 3. */
  readonly floorLook: FloorLook | null;
  /** Whether the file is a gallery of milestone 4, which brings its own materials. */
  readonly gallery: boolean;

  /** The materials that the hall made itself. The file's own are freed with the parts that keep them. */
  private readonly materials: Material[] = [];
  /** The pictures that the hall made itself: the soft patch of the pools of light. */
  private readonly textures: Texture[] = [];
  /** The materials that the light of the hall reaches only in part, with the share that the file gives them. */
  private readonly dimmed: { material: MeshStandardMaterial; share: number }[] = [];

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
    this.gallery = file.getObjectByName('Light_01') !== undefined;

    if (this.gallery) {
      for (const name of GALLERY_PARTS) {
        if (!(file.getObjectByName(name) instanceof Mesh)) {
          this.missing(name);
        }
      }
      const floor = this.takeFloor();
      this.ground = floor?.box ?? this.boxOf('Hall_Shell') ?? HALL_OF_THE_PLAN.clone();
      this.floorLook = floor?.look ?? null;
      this.lamps = [
        this.bank(
          'Light',
          (lamp) => numberIn(lamp.userData, 'brightness') ?? LAMP_BRIGHTNESS,
          'Lamps',
        ),
      ];
      this.layPools(this.floorLook ?? darkConcrete());
      this.dimmed = this.dimmedParts();
    } else {
      this.ground = this.paintParts() ?? HALL_OF_THE_PLAN.clone();
      this.floorLook = null;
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
    if (this.gallery) {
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

  /**
   * Lights the parts that the light of the hall reaches only in part, the outside of a gallery: with the same
   * picture, but only with the share of its strength that the file gives them. Three.js lights a material with
   * the scene's picture and the scene's strength only while the material has no picture of its own, so each
   * of these gets one.
   *
   * @param light The picture that lights the hall.
   * @param strength The strength with which it lights the inside.
   */
  useLight(light: Texture, strength: number): void {
    for (const { material, share } of this.dimmed) {
      material.envMap = light;
      material.envMapIntensity = strength * share;
      material.needsUpdate = true;
    }
  }

  dispose(): void {
    // The glow has the shape of the strips: the strips free it.
    const freedElsewhere: Object3D[] = this.lamps.map((lamps) => lamps.mesh);
    for (const lamps of this.lamps) {
      lamps.dispose();
    }
    if (this.glow) {
      freedElsewhere.push(this.glow);
      this.glow.material.dispose();
    }
    // Several parts may share a material, which is freed once.
    const materials = new Set<Material>(this.materials);
    this.root.traverse((thing) => {
      if (thing instanceof Mesh && !freedElsewhere.includes(thing)) {
        thing.geometry.dispose();
        for (const material of materialsOf(thing)) {
          materials.add(material);
        }
      }
    });
    for (const material of materials) {
      material.dispose();
    }
    for (const texture of this.textures) {
      texture.dispose();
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

  /**
   * Reads the floor of a gallery's file, where it lies and what it looks like, and takes it away: the engine
   * lays its own floor there, matte or with a mirror image.
   */
  private takeFloor(): { box: Box3; look: FloorLook } | null {
    const floor = this.root.getObjectByName('Floor');
    if (!(floor instanceof Mesh)) {
      this.missing('Floor');
      return null;
    }
    const box = new Box3().setFromObject(floor);
    const [material] = materialsOf(floor);
    const fallback = darkConcrete();
    const look =
      material instanceof MeshStandardMaterial
        ? { colour: material.color.clone(), roughness: material.roughness }
        : fallback;
    floor.removeFromParent();
    floor.geometry.dispose();
    for (const used of materialsOf(floor)) {
      used.dispose();
    }
    return { box, look };
  }

  /** Gives the pools of light of a gallery, if it has any, the light that they add to the floor. */
  private layPools(floor: FloorLook): void {
    const pools = this.root.getObjectByName('Pools');
    if (!(pools instanceof Mesh)) {
      return;
    }
    const brightness = numberIn(pools.userData, 'brightness') ?? POOL_BRIGHTNESS;
    const material = layPools(pools, floor.colour, brightness);
    this.materials.push(material);
    if (material.map) {
      this.textures.push(material.map);
    }
  }

  /** The materials of every part that the file gives a share of the light, with that share. */
  private dimmedParts(): { material: MeshStandardMaterial; share: number }[] {
    const found: { material: MeshStandardMaterial; share: number }[] = [];
    this.root.traverse((part) => {
      const share = numberIn(part.userData, 'light');
      if (share === null) {
        return;
      }
      part.traverse((thing) => {
        if (thing instanceof Mesh) {
          for (const material of materialsOf(thing)) {
            if (material instanceof MeshStandardMaterial) {
              found.push({ material, share });
            }
          }
        }
      });
    });
    return found;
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
