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

/**
 * The hall as the engine uses it. It is made from what the loader read in hall.glb: plain shapes with names,
 * and named points without a shape (anchors). The materials are set here, because the file brings none worth
 * keeping. Whatever the file lacks is reported, and the rest is still shown.
 */
export class Hall {
  /** Everything of the hall that is drawn. */
  readonly root: Object3D;
  /** The light strips of all ribs, numbered from the doors. */
  readonly strips: LightBank;
  /** The hanging light panels. */
  readonly panels: LightBank;
  /** A cheap glow around the strips, for a level without bloom. Hidden until such a level asks for it. */
  readonly glow: Mesh<BufferGeometry, ShaderMaterial>;
  readonly bays: readonly Bay[];
  /** Where the camera stands: in the doorway, 12 m before the first car, and 12 m before the last. */
  readonly camera: { doors: Vector3; first: Vector3; last: Vector3 };
  /** Where the camera stands outside, before the doors, and how it is turned. A camera looks along its -Z. */
  readonly outside: { at: Vector3; quaternion: Quaternion };
  /** The box around walls and roof. The floor is as large as its foot. */
  readonly ground: Box3;

  private readonly materials: Material[] = [];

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
    this.ground = shell ? new Box3().setFromObject(shell) : HALL_OF_THE_PLAN.clone();

    this.strips = this.bank('Strip', STRIP_BRIGHTNESS, 'Strips');
    this.panels = this.bank('Softbox', PANEL_BRIGHTNESS, 'Panels');

    this.camera = {
      doors: this.cameraPoint('Cam_Doors'),
      first: this.cameraPoint('Cam_Hall_Start'),
      last: this.cameraPoint('Cam_Hall_End'),
    };
    this.outside = this.outsidePoint();
    // From the doors to the last car is the direction of the hall, whichever way the file turns it.
    this.glow = paintedGlow(this.strips, this.camera.last.clone().sub(this.camera.doors));
    this.root.add(this.glow);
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

  dispose(): void {
    // The glow has the shape of the strips: the strips free it.
    const freedElsewhere: Object3D[] = [this.strips.mesh, this.panels.mesh, this.glow];
    this.strips.dispose();
    this.panels.dispose();
    this.glow.material.dispose();
    this.root.traverse((thing) => {
      if (thing instanceof Mesh && !freedElsewhere.includes(thing)) {
        thing.geometry.dispose();
      }
    });
    for (const material of this.materials) {
      material.dispose();
    }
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

  private bank(name: string, brightness: number, bankName: string): LightBank {
    const lamps = this.numbered(name).filter((thing) => thing instanceof Mesh);
    const bank = new LightBank(lamps, brightness, bankName);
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
