import {
  Box3,
  BufferGeometry,
  CircleGeometry,
  Color,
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
import { Exposure, exposureAt, exposureOf } from './exposure';
import { Gate } from './gate';
import { asGlass } from './glass';
import { paintedGlow } from './glow';
import { BayLamp, LampShadows } from './lamp-shadows';
import { Beam, LightBank, Tint } from './lights';
import { withOcclusion } from './occlusion';
import { Probe, Probes } from './probes';
import { LAYERS, WallInLayer, WallsLight } from './walls-light';

/** A place for one car. */
export interface Bay {
  /** The name of its point in the hall's file, for example "Bay_01". */
  anchor: string;
  /** The middle of the car, on the floor. */
  at: Vector3;
  /** 1 is to the right of somebody who walks in, -1 to the left. */
  side: 1 | -1;
}

/** A lamp whose file gives no brightness: white, so that it does not glow. Above 1 the bloom makes a lamp glow. */
const LAMP_BRIGHTNESS = 1;

/** The parts that the hall has, besides its lamps (docs/hall-brief.md). Blender baked the light of each. */
const BAKED_PARTS = [
  'Hall_Shell',
  'Hall_Ceiling',
  'Hall_Outside',
  'Ground',
  'Floor',
  'Ground_Far',
  'Neighbours',
] as const;

/** The leaves of the glass gate, as somebody on the street sees them from left to right. */
const LEAVES = ['Door_01', 'Door_02', 'Door_03', 'Door_04'];

/** The parts of the hall's inside, on which the light walls throw their light. */
const INSIDE_PARTS = ['Floor', 'Hall_Shell', 'Hall_Ceiling'];

/** The parts around the hall that glow by themselves, which its pictures of light show too. */
const GLOWING_PARTS = ['Sky', 'Trees'];

/** The name of a picture of light: a plain file next to hall.glb, so that the engine fetches nothing else. */
const PICTURE_NAME = /^[a-z0-9-]+\.webp$/;

/** Where the camera stands when the file does not say it: the numbers in docs/models.md. */
const CAMERA_OF_THE_PLAN = {
  Cam_Doors: [0, 1.9, 0],
  Cam_Hall_Start: [0, 1.9, -6],
  Cam_Hall_End: [0, 1.9, -46],
} as const;

/** Outside when the file does not say it: 18 m before the doors, 1.7 m high, looking up 5° at the hall. */
const OUTSIDE_OF_THE_PLAN = { at: [0, 1.7, 18], upDeg: 5 } as const;

const HALL_OF_THE_PLAN = new Box3(new Vector3(-8, 0, -68.2), new Vector3(8, 8.6, 0));
const FRONT_OF_THE_PLAN = new Box3(new Vector3(-8.75, 0, 0), new Vector3(8.75, 11.6, 0.6));

const byName = (a: Object3D, b: Object3D) => a.name.localeCompare(b.name);

/** A number that the file wrote into the custom properties of a part, or nothing. */
const numberIn = (written: Record<string, unknown>, key: string): number | null => {
  const value = written[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

/** A number above 0 that the file wrote into the custom properties of a part, or nothing. */
const positiveIn = (written: Record<string, unknown>, key: string): number | null => {
  const value = numberIn(written, key);
  return value !== null && value > 0 ? value : null;
};

/**
 * The number that bake.py divided the light of a part by: each group of parts has its own, which the part
 * carries, or the group that the loader makes of a part with several materials. Else the number of the file.
 */
const scaleOf = (part: Mesh, file: number): number =>
  positiveIn(part.userData, 'light_scale') ??
  (part.parent ? positiveIn(part.parent.userData, 'light_scale') : null) ??
  file;

/** The colour of a lamp's light that the file wrote, as red, green and blue, or nothing. */
const tintIn = (written: Record<string, unknown>): Tint | null => {
  const value = written['colour'];
  return Array.isArray(value) &&
    value.length === 3 &&
    value.every((part) => typeof part === 'number' && Number.isFinite(part) && part >= 0)
    ? [value[0], value[1], value[2]]
    : null;
};

/** Three numbers that the file wrote into the custom properties of a part, as a point, or nothing. */
const pointIn = (written: Record<string, unknown>, key: string): Vector3 | null => {
  const value = written[key];
  return Array.isArray(value) &&
    value.length === 3 &&
    value.every((part) => typeof part === 'number' && Number.isFinite(part))
    ? new Vector3(value[0], value[1], value[2])
    : null;
};

/**
 * Where a lamp sends its light, as the file wrote it in the coordinates of the website, turned as the hall is.
 * Nothing when the file gives the lamp no axis.
 */
const beamIn = (written: Record<string, unknown>, turn: Quaternion): Beam | null => {
  const axis = written['axis'];
  if (
    !Array.isArray(axis) ||
    axis.length !== 3 ||
    !axis.every((part) => typeof part === 'number' && Number.isFinite(part))
  ) {
    return null;
  }
  const facing = new Vector3(axis[0], axis[1], axis[2]).normalize().applyQuaternion(turn);
  const cone = numberIn(written, 'cone_deg');
  const blend = numberIn(written, 'blend');
  // A lens sends its light into its cone. Anything else is a diffuser, which the blend of 0 marks.
  return written['shape'] === 'lens' && cone !== null && cone > 0 && cone < 180 && blend !== null
    ? {
        axis: facing,
        cosHalf: Math.cos(MathUtils.degToRad(cone / 2)),
        blend: MathUtils.clamp(blend, 0.001, 1),
      }
    : { axis: facing, cosHalf: 0, blend: 0 };
};

/** How wide a disc is that stands in for a spotlight in the light of its bay, in metres (brief, round 3). */
const KEY_DISC_M = 0.45;
/** The sides of such a disc. */
const DISC_SIDES = 24;

/** The area of a lamp's triangles, given as their corners, three after three. */
const areaOf = (corners: readonly Vector3[]): number => {
  let area = 0;
  for (let first = 0; first + 2 < corners.length; first += 3) {
    const [a, b, c] = corners.slice(first, first + 3);
    area += b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
  }
  return area;
};

/** The materials of a mesh: one, or one for each part of its shape. */
const materialsOf = (mesh: Mesh): Material[] => [mesh.material].flat();

/** The parts with a place in a picture of light: bake.py gives it to them as second coordinates. */
const placedInLight = (root: Object3D): Mesh[] => {
  const found: Mesh[] = [];
  root.traverse((part) => {
    if (part instanceof Mesh && part.geometry.getAttribute('uv1')) {
      found.push(part);
    }
  });
  return found;
};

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
 * A picture of light that the custom properties of a file's scene name, and the number that bake.py divided its
 * light by. Empty when they name none, or not in a way that the engine can use.
 */
function pictureOf(
  written: Record<string, unknown>,
  name: string,
  divided: string,
): { picture: string; scale: number } | null {
  const picture = written[name];
  const scale = numberIn(written, divided);
  return typeof picture === 'string' && PICTURE_NAME.test(picture) && scale !== null && scale > 0
    ? { picture, scale }
    : null;
}

/** A part of the hall's inside, or one of the meshes of such a part. */
const isFloor = (part: Object3D) => part.name === 'Floor' || part.parent?.name === 'Floor';

const isInside = (part: Object3D) =>
  INSIDE_PARTS.includes(part.name) ||
  (part.parent !== null && INSIDE_PARTS.includes(part.parent.name));

/**
 * The hall as the engine uses it. It is made from what the loader read in hall.glb: plain shapes with names,
 * and named points without a shape (anchors). Whatever the file lacks is reported, and the rest is still shown.
 *
 * Blender worked out the light of the hall's lamps once and stored it in a picture next to the file, which the
 * file's scene names (docs/hall-brief.md). The file brings the colours and the photos of the design as its
 * materials, which stay, and its own floor. useBakedLight() adds the light.
 */
export class Hall {
  /** Everything of the hall that is drawn. */
  readonly root: Object3D;
  /** All lamps of the hall together, as one mesh. */
  readonly lamps: LightBank;
  /** What the file says of each lamp of the bank, in its order: its extras, brightness and colour. */
  private lampsOfFile: { extras: Record<string, unknown>; brightness: number; tint: Tint }[] = [];
  /** A cheap glow around the lamps, for a level without bloom. Hidden until such a level asks for it. */
  readonly glow: Mesh<BufferGeometry, ShaderMaterial>;
  readonly bays: readonly Bay[];
  /** Where the camera stands: in the doorway, 12 m before the first car, and 12 m before the last. */
  readonly camera: { doors: Vector3; first: Vector3; last: Vector3 };
  /** Where the camera stands outside, before the doors, and how it is turned. A camera looks along its -Z. */
  readonly outside: { at: Vector3; quaternion: Quaternion };
  /** The box of the floor. The picture that lights the cars is taken from its middle. */
  readonly ground: Box3;
  /** The box of the front, which the camera on the street keeps in the picture. */
  readonly front: Box3;
  /** The glass gate in the front, closed as the file has it. */
  readonly gate: Gate;
  /**
   * The picture of light that the file names, next to hall.glb, and the number that bake.py divided the light
   * by, so that the picture could hold it. Empty when the file names none.
   */
  readonly baked: { picture: string; scale: number } | null;
  /**
   * The picture of the light walls' light that the file names, next to hall.glb, and the number that bake.py
   * divided that light by. Empty when the file names none.
   */
  readonly wallsLight: { picture: string; scale: number } | null;
  /** How far the camera opens up outside and inside, as the file says. Empty when it says nothing. */
  readonly exposure: Exposure | null;

  /** The parts that have a place in the picture of light. */
  private readonly toLight: readonly Mesh[];
  /** Those of them that show their baked light, once its picture has come. */
  private readonly lit: Mesh[] = [];
  /** The picture of light, once it has come. */
  private light: Texture | null = null;
  /** The light walls' light on the hall's inside, once its picture has come. */
  private walls: WallsLight | null = null;
  /** The materials that mirror the picture of the hall. Empty until it first does. */
  private mirroring: MeshStandardMaterial[] | null = null;
  /**
   * The mirror images of the hall and of the street, when the file has the point of the hall's picture. Without
   * it, every material mirrors one picture of the hall, read by direction alone.
   */
  private readonly probes: Probes | null;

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
    // Now, while no car stands in the hall: a part of one may have second coordinates too, and keeps its own light.
    this.toLight = placedInLight(file);
    this.baked = pictureOf(file.userData, 'light_map', 'light_scale');
    if (!this.baked) {
      // Without it the parts show the materials of the file, lit by the picture of the lamps alone.
      this.missing('light_map');
    }
    this.wallsLight = pictureOf(file.userData, 'walls_map', 'wall_light_scale');
    if (!this.wallsLight) {
      // Then the light walls glow, and only what mirrors the hall shows their colour.
      this.missing('walls_map');
    }
    for (const name of BAKED_PARTS) {
      if (!hasShape(file.getObjectByName(name))) {
        this.missing(name);
      }
    }
    this.ground = this.boxOf('Floor') ?? this.boxOf('Hall_Shell') ?? HALL_OF_THE_PLAN.clone();
    this.front = this.boxOf('Hall_Outside') ?? FRONT_OF_THE_PLAN.clone();
    this.gate = new Gate(LEAVES.flatMap((name) => this.anchor(name) ?? []));
    this.dimSteel();
    // The edge of a leaf is cut where its picture turns clear. With this, each of the samples of a pixel is cut
    // on its own, so that the edge is as smooth as that of any other shape, and not a staircase.
    this.root.getObjectByName('Trees')?.traverse((part) => {
      if (part instanceof Mesh) {
        materialsOf(part).forEach((material) => (material.alphaToCoverage = true));
      }
    });
    this.lamps = this.bank((lamp) => numberIn(lamp.userData, 'brightness') ?? LAMP_BRIGHTNESS);
    this.glow = paintedGlow(this.lamps);
    this.root.add(this.glow);
    const [hall, street] = ['Probe_Hall', 'Probe_Outside'].map((name) => this.probeOf(name));
    this.probes = hall ? new Probes(hall, street) : null;
    // The hall's see-through materials are its glass, which mirrors more where it is seen at a glancing angle.
    for (const material of this.ownMaterials()) {
      if (material.transparent) {
        asGlass(material);
      }
    }

    this.camera = {
      doors: this.cameraPoint('Cam_Doors'),
      first: this.cameraPoint('Cam_Hall_Start'),
      last: this.cameraPoint('Cam_Hall_End'),
    };
    this.outside = this.outsidePoint();
    this.exposure = exposureOf(file.userData, this.root.worldToLocal(this.outside.at.clone()).z);
    if (!this.exposure) {
      // Then the camera opens up as far outside as inside, and the street stays almost black.
      this.missing('exposure');
    }
    this.bays = this.numbered('Bay').map((point) => {
      const at = point.getWorldPosition(new Vector3());
      return { anchor: point.name, at, side: at.x >= this.camera.doors.x ? 1 : -1 };
    });
  }

  /**
   * Gives each shape that says how much of the light around reaches its corners, as hall.py writes it for the
   * steel, a copy of its material that dims that light by it. Parts that share a material share its copy, and a
   * material that no part shows any more is freed.
   */
  private dimSteel(): void {
    const copies = new Map<Material, Material>();
    this.root.traverse((part) => {
      if (!(part instanceof Mesh) || !part.geometry.getAttribute('_occlusion')) {
        return;
      }
      const shown = materialsOf(part).map((was) => {
        if (!(was instanceof MeshStandardMaterial)) {
          return was;
        }
        const copy = copies.get(was) ?? withOcclusion(was);
        copies.set(was, copy);
        return copy;
      });
      part.material = Array.isArray(part.material) ? shown : shown[0];
    });
    const shownStill = new Set<Material>();
    this.root.traverse((part) => {
      if (part instanceof Mesh) {
        materialsOf(part).forEach((material) => shownStill.add(material));
      }
    });
    for (const was of copies.keys()) {
      if (!shownStill.has(was)) {
        was.dispose();
      }
    }
  }

  /**
   * The spotlights of a bay, its lamps of the kind "key", as discs 45 cm wide, for the picture of light that the
   * bay's car mirrors (brief, round 3). A lens 3 cm wide covers too few pixels of that picture to be counted
   * right, and a disc of 45 cm covers enough. Each disc lies where its lens is, faces where it faces, and has its
   * colour and beam. It sends as much light as the lens, at the lens's level: its brightness is the lens's, times
   * the lens's area over its own. Null for a bay without spotlights.
   *
   * @returns The discs, placed as the lamps are, and the lamps of the bank that they stand in for, which are to be
   *   off while that picture is made.
   */
  keyDiscs(anchor: string): { discs: LightBank; keys: number[] } | null {
    const bay = Number(/(\d+)$/.exec(anchor)?.[1]);
    const keys = this.lampsOfFile.flatMap(({ extras }, lamp) =>
      extras['kind'] === 'key' && extras['bay'] === bay ? [lamp] : [],
    );
    if (keys.length === 0) {
      return null;
    }
    const radius = KEY_DISC_M / 2;
    const discArea = (DISC_SIDES / 2) * radius * radius * Math.sin((2 * Math.PI) / DISC_SIDES);
    const up = new Vector3(0, 0, 1);
    const beams = keys.map((key) => this.lamps.beamOf(key));
    const shapes = beams.map(({ centre, axis }) => {
      const disc = new Mesh(new CircleGeometry(radius, DISC_SIDES));
      disc.position.copy(centre);
      // A circle faces +Z.
      if (axis.lengthSq() > 0) {
        disc.quaternion.setFromUnitVectors(up, axis.clone().normalize());
      }
      return disc;
    });
    const discs = new LightBank(
      shapes,
      keys.map(
        (key) =>
          (this.lampsOfFile[key].brightness *
            this.lamps.level(key) *
            areaOf(this.lamps.cornersOf(key))) /
          discArea,
      ),
      'Key_Discs',
      keys.map((key) => this.lampsOfFile[key].tint),
      beams.map(({ axis, cone: [cosHalf, blend] }) =>
        axis.lengthSq() > 0 ? { axis, cosHalf, blend } : null,
      ),
    );
    for (const shape of shapes) {
      shape.geometry.dispose();
    }
    // The discs' corners are where the lamps' corners are: so they stand as the lamps stand.
    this.lamps.mesh.updateWorldMatrix(true, false);
    this.lamps.mesh.matrixWorld.decompose(
      discs.mesh.position,
      discs.mesh.quaternion,
      discs.mesh.scale,
    );
    return { discs, keys };
  }

  /**
   * The lamps whose shadows the car of a bay casts on the floor (docs/engine.md): its two spotlights and
   * the pendant over it, as hall.glb names them, each as bake.py lit the hall with it. A lamp that the file gives
   * no watts is left out, and a bay without such lamps has none.
   */
  bayLamps(anchor: string): BayLamp[] {
    const bay = Number(/(\d+)$/.exec(anchor)?.[1]);
    this.lamps.mesh.updateWorldMatrix(true, false);
    return this.lampsOfFile.flatMap(({ extras, tint }, lamp) => {
      const watts = positiveIn(extras, 'watts');
      const kind = extras['kind'];
      if (extras['bay'] !== bay || (kind !== 'key' && kind !== 'pendant') || watts === null) {
        return [];
      }
      const { centre, axis, cone } = this.lamps.beamOf(lamp);
      if (axis.lengthSq() === 0) {
        return [];
      }
      const radius = (positiveIn(extras, 'size_m') ?? 0) / 2;
      // A lens has a cone, a diffuser none (bank). Blender lights a lens from a ball as wide as the lens, which
      // stands just before it (hall.py).
      const lens = cone[1] > 0;
      const at = centre.applyMatrix4(this.lamps.mesh.matrixWorld);
      if (lens) {
        at.addScaledVector(axis, radius);
      }
      const power: BayLamp['power'] = [tint[0] * watts, tint[1] * watts, tint[2] * watts];
      return [{ at, axis, cone: lens ? cone : null, power, radius }];
    });
  }

  /**
   * Lets every part of the hall that mirrors (steel, shades and glass) mirror the picture of the hall, and that of the
   * street where the file has a point for it: a face takes the picture of the box that its mirrored ray goes into
   * first. The cars mirror the picture of their bay instead. A new picture replaces the last, for example when a
   * light wall changes.
   */
  reflect(hall: Texture, street: Texture | null): void {
    if (!this.mirroring) {
      // The hall's own materials, as they are the first time: cars and light walls that stand on its points later
      // keep their own light.
      this.mirroring = this.ownMaterials();
      for (const material of this.mirroring) {
        this.probes?.patch(material);
      }
    }
    for (const material of this.mirroring) {
      if (material.envMap === null) {
        // A material that mirrored nothing needs another shader. A new picture only needs to be bound.
        material.needsUpdate = true;
      }
      material.envMap = hall;
    }
    this.probes?.show(street, this.root.matrixWorld);
  }

  /**
   * Where the pictures of light that the steel, shades and glass mirror are to be made, in the world: that of the
   * hall and that of the street. Null where the file has no such point. Without the hall's, its picture is made in
   * the middle of the floor.
   */
  get probePoints(): { hall: Vector3 | null; street: Vector3 | null } {
    const inWorld = (probe: Probe | null | undefined) =>
      probe ? probe.at.clone().applyMatrix4(this.root.matrixWorld) : null;
    return { hall: inWorld(this.probes?.hall), street: inWorld(this.probes?.street) };
  }

  /** The sky and the trees, which glow by themselves: the pictures of light show them too. */
  get skyParts(): readonly Mesh[] {
    const found: Mesh[] = [];
    for (const name of GLOWING_PARTS) {
      this.root.getObjectByName(name)?.traverse((thing) => {
        if (thing instanceof Mesh) {
          found.push(thing);
        }
      });
    }
    return found;
  }

  private ownMaterials(): MeshStandardMaterial[] {
    const own = new Set<MeshStandardMaterial>();
    this.root.traverse((part) => {
      if (part instanceof Mesh && part !== this.lamps.mesh && part !== this.glow) {
        for (const material of materialsOf(part)) {
          if (material instanceof MeshStandardMaterial) {
            own.add(material);
          }
        }
      }
    });
    return [...own];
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
   * How far the camera opens up where it stands. The file says it along the hall, which the hall's own z
   * measures, also when the hall is turned.
   */
  exposureFor(camera: Vector3): number {
    return exposureAt(this.root.worldToLocal(camera.clone()).z, this.exposure);
  }

  /**
   * The pictures that the hall still lacks, as the file names them: that of its light, and that of its light walls'
   * light, which needs the first one. Null for one that it has, or that the file does not name.
   */
  get lacks(): { light: string | null; wallsLight: string | null } {
    return {
      light: this.light ? null : (this.baked?.picture ?? null),
      wallsLight: this.walls ? null : (this.wallsLight?.picture ?? null),
    };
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
   *   shapes, "uv1", its first row is at the top, it stores colours as a screen shows them, and the light of
   *   each part is divided by the number that the part carries, or else by the number of the file.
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
    const file = this.baked.scale;
    // One new material for each material of the file and each number its light was divided by.
    const made = new Map<Material, Map<number, MeshBasicMaterial>>();
    const inTheLight = (was: Material, scale: number) => {
      const { name, side, color, map, aoMap, aoMapIntensity } = was as MeshStandardMaterial;
      return new MeshBasicMaterial({
        name,
        side,
        color,
        map,
        aoMap,
        aoMapIntensity,
        lightMap: light,
        // Three.js divides the light of such a picture by π, as it does with all light that comes from around.
        lightMapIntensity: Math.PI * scale,
      });
    };
    for (const part of this.toLight) {
      // Parts that share a material and a number go on sharing one.
      const scale = scaleOf(part, file);
      const shown = materialsOf(part).map((was) => {
        const byScale = made.get(was) ?? new Map<number, MeshBasicMaterial>();
        const material = byScale.get(scale) ?? inTheLight(was, scale);
        made.set(was, byScale.set(scale, material));
        return material;
      });
      part.material = Array.isArray(part.material) ? shown : shown[0];
      this.lit.push(part);
    }
    // The photos stay: the new materials show them.
    for (const was of made.keys()) {
      was.dispose();
    }
  }

  /**
   * Adds the light walls' light to the baked light of the floor, the brick and the boards, once its picture has
   * come. It needs the picture of light first, and is dark until a wall glows. Each wall's point in the file says
   * which layer of the picture holds its light.
   */
  useWallsLight(picture: Texture): void {
    if (!this.wallsLight || this.lit.length === 0) {
      picture.dispose();
      return;
    }
    const walls = this.numbered('Wall_Bay').flatMap((point): WallInLayer[] => {
      const layer = numberIn(point.userData, 'walls_layer');
      if (layer === null || !Number.isInteger(layer) || layer < 0 || layer >= LAYERS) {
        this.missing(`walls_layer of ${point.name}`);
        return [];
      }
      // How far into the hall: its -z, in the hall itself.
      const along = -this.root.worldToLocal(point.getWorldPosition(new Vector3())).z;
      return [{ point: point.name, layer, along }];
    });
    const light = new WallsLight(walls, this.wallsLight.scale, this.root.matrixWorld);
    light.use(picture);
    const inside = new Set(this.lit.filter(isInside).flatMap(materialsOf));
    for (const material of inside) {
      light.patch(material);
    }
    this.walls = light;
  }

  /**
   * Lets the floor take the shadows that a car casts under its bay's lamps (docs/engine.md). Without its
   * picture of light, the floor holds no light of those lamps to take away.
   */
  useLampShadows(shadows: LampShadows): void {
    for (const material of new Set(this.lit.filter(isFloor).flatMap(materialsOf))) {
      shadows.patch(material);
    }
  }

  /**
   * Lights the floor, the brick and the boards around a light wall in its colour.
   *
   * @param point The wall's point in the file, for example "Wall_Bay_01".
   * @param radiance How bright the wall glows: its brightness times how far it has faded up.
   */
  lightWall(point: string, color: Color, radiance: number): void {
    this.walls?.glow(point, color, radiance);
  }

  dispose(): void {
    this.lamps.dispose();
    this.walls?.dispose();
    // Several parts may share a shape, a material or a picture, which is freed once.
    const shapes = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    this.root.traverse((thing) => {
      if (thing instanceof Mesh && thing !== this.lamps.mesh) {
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
   * A point where a picture of light is to be made, with the box that its picture stands for, in the coordinates of
   * the hall. Reported when the file has no such point, or gives it no box.
   */
  private probeOf(name: string): Probe | null {
    const point = this.root.getObjectByName(name);
    if (!point) {
      this.missing(name);
      return null;
    }
    const [low, high] = ['box_min', 'box_max'].map((key) => pointIn(point.userData, key));
    if (!low || !high || !(low.x < high.x && low.y < high.y && low.z < high.z)) {
      this.missing(`box of ${name}`);
      return null;
    }
    return {
      at: this.root.worldToLocal(point.getWorldPosition(new Vector3())),
      box: new Box3(low, high),
    };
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
   * All lamps of the file, "Light_01" and on, as one mesh, each in the colour of its light, or white, and with
   * the beam that the file gives it.
   *
   * @param brightness The brightness of one lamp of the file.
   */
  private bank(brightness: (lamp: Mesh) => number): LightBank {
    const lamps = this.numbered('Light').filter((thing) => thing instanceof Mesh);
    const tints = lamps.map((lamp) => tintIn(lamp.userData) ?? ([1, 1, 1] as const));
    // The file wrote each axis in its own coordinates, and the corners of the lamps are read where the hall is.
    const turn = this.root.getWorldQuaternion(new Quaternion());
    const beams = lamps.map((lamp) => beamIn(lamp.userData, turn));
    const brightnesses = lamps.map(brightness);
    this.lampsOfFile = lamps.map((lamp, index) => ({
      extras: lamp.userData,
      brightness: brightnesses[index],
      tint: tints[index],
    }));
    const bank = new LightBank(lamps, brightnesses, 'Lamps', tints, beams);
    for (const lamp of lamps) {
      lamp.removeFromParent();
    }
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
