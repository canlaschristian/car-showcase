import {
  AdditiveBlending,
  Box3,
  Camera,
  ColorRepresentation,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ON_THE_FLOOR } from './draw-order';
import { POLISHED_FLOOR } from './polished-floor';

/** The floor without what it mirrors: almost black, like polished dark concrete. */
const FLOOR_COLOUR = '#1A1C20';

/**
 * The floors to try in the design round of milestone 4. "polished" is the floor of milestone 3, which mirrors
 * the hall. "matte" mirrors nothing, and "cars" mirrors only the cars. A hall whose light Blender baked brings a
 * floor of its own, which stays: there "polished" is "matte", and "cars" adds the mirror image of the cars to that
 * floor. Temporary: task 7 keeps the floor that is picked, and removes the others.
 */
export type FloorKind = 'polished' | 'matte' | 'cars';

/**
 * The matte floor: dark grey concrete. The light of the hall makes it a little lighter. Rough enough that a lamp
 * above leaves no bright spot on it.
 */
const MATTE_COLOUR = '#34373C';
const MATTE_ROUGHNESS = 0.9;

/** Three.js knows 32 layers. */
const EVERY_LAYER = Array.from({ length: 32 }, (_, layer) => layer);

/** How far above the floor its added mirror image lies: enough that the two never flicker, too little to see. */
const MIRROR_LIFT = 0.001;

type Mirror = Reflector & { material: ShaderMaterial };

/** What the engine does with a floor, whichever kind it is. */
export interface HallFloor {
  /** What the engine adds to the scene. Empty when the hall's own floor needs nothing added. */
  readonly mesh: Mesh | null;
  /** Sizes the mirror image as a share of the picture. A floor without one has nothing to size. */
  fit(width: number, height: number, share: number): void;
  /** Decides which layers the mirror image shows to the visitor of this camera. */
  show(camera: Camera, layers: readonly number[]): void;
  /** The layers that the mirror image shows to the visitor of this camera. Empty for a floor that mirrors nothing. */
  mirrors(camera: Camera): number[];
  dispose(): void;
}

/**
 * The polished floor of the hall. It is a mirror (Three.js's Reflector): before the floor is drawn, the scene
 * is drawn a second time from below, into a picture of its own. The floor shows that picture, blurred more
 * with distance (ADR 9).
 */
export class Floor implements HallFloor {
  readonly mesh: Mirror;

  /** @param ground The box around the hall. The floor covers its foot. */
  constructor(ground: Box3) {
    this.mesh = blurredMirror(planeUnder(ground), FLOOR_COLOUR, true);
    this.mesh.name = 'Floor';
    layFlat(this.mesh, ground);
  }

  /**
   * Makes the mirror image a share of the picture's width and height. Half is enough on High: the blur hides
   * the missing pixels.
   *
   * @param width The width of the picture in pixels of the screen.
   * @param height Its height.
   */
  fit(width: number, height: number, share: number): void {
    fitMirror(this.mesh, width, height, share);
  }

  /**
   * Decides which layers the mirror image shows when the visitor looks through this camera. The camera
   * itself sees what it saw before.
   */
  show(camera: Camera, layers: readonly number[]): void {
    showInMirror(this.mesh, camera, layers);
  }

  mirrors(camera: Camera): number[] {
    return layersOfMirror(this.mesh, camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    // The mirror image and the material.
    this.mesh.dispose();
  }
}

/**
 * A floor that mirrors nothing: rough dark concrete. Without a mirror image the scene is drawn once instead of
 * twice. Temporary, like FloorKind: it stays only if it is picked.
 */
export class MatteFloor implements HallFloor {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;

  /** @param ground The box around the hall. The floor covers its foot. */
  constructor(ground: Box3) {
    this.mesh = new Mesh(
      planeUnder(ground),
      new MeshStandardMaterial({
        name: 'Matte_Floor',
        color: MATTE_COLOUR,
        roughness: MATTE_ROUGHNESS,
        metalness: 0,
      }),
    );
    this.mesh.name = 'Floor';
    layFlat(this.mesh, ground);
  }

  /** There is no mirror image to size. */
  fit(): void {
    // Nothing to do.
  }

  /** There is no mirror image to fill. */
  show(): void {
    // Nothing to do.
  }

  mirrors(): number[] {
    return [];
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * A floor that mirrors only the cars: the matte floor, and 1 mm above it a mirror image that adds the simple
 * copies of the cars to it. So the floor is lit exactly like the matte one, and shows no wall, roof or lamp
 * in it. Temporary, like FloorKind: it stays only if it is picked.
 */
export class CarsFloor implements HallFloor {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  /** The mirror image, which lies on the floor as its child. */
  private readonly mirror: Mirror;

  /** @param ground The box around the hall. The floor covers its foot. */
  constructor(ground: Box3) {
    this.mesh = new MatteFloor(ground).mesh;
    // It shares the floor's shape.
    this.mirror = addingMirror(this.mesh.geometry);
    // The floor lies with its own +Z upwards, so a step along that is a step up.
    this.mirror.position.z = MIRROR_LIFT;
    this.mesh.add(this.mirror);
  }

  fit(width: number, height: number, share: number): void {
    fitMirror(this.mirror, width, height, share);
  }

  show(camera: Camera, layers: readonly number[]): void {
    showInMirror(this.mirror, camera, layers);
  }

  mirrors(camera: Camera): number[] {
    return layersOfMirror(this.mirror, camera);
  }

  dispose(): void {
    // Once, although both use it.
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    // The mirror image and its material.
    this.mirror.dispose();
  }
}

/**
 * The mirror image of the cars alone, for the floor that a hall whose light Blender baked brings in its file:
 * 1 mm above that floor, it adds the simple copies of the cars to it. Temporary, like FloorKind.
 */
export class CarsMirror implements HallFloor {
  readonly mesh: Mirror;

  /** @param ground The box of the hall's floor. The mirror image covers it. */
  constructor(ground: Box3) {
    this.mesh = addingMirror(planeUnder(ground));
    layFlat(this.mesh, ground);
    this.mesh.position.y += MIRROR_LIFT;
  }

  fit(width: number, height: number, share: number): void {
    fitMirror(this.mesh, width, height, share);
  }

  show(camera: Camera, layers: readonly number[]): void {
    showInMirror(this.mesh, camera, layers);
  }

  mirrors(camera: Camera): number[] {
    return layersOfMirror(this.mesh, camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    // The mirror image and its material.
    this.mesh.dispose();
  }
}

/**
 * No floor of the engine: the floor that a hall whose light Blender baked brings in its file is the floor, and
 * it mirrors nothing. Temporary, like FloorKind.
 */
export class FileFloor implements HallFloor {
  readonly mesh = null;

  /** There is no mirror image to size. */
  fit(): void {
    // Nothing to do.
  }

  /** There is no mirror image to fill. */
  show(): void {
    // Nothing to do.
  }

  mirrors(): number[] {
    return [];
  }

  /** The hall frees its own floor. */
  dispose(): void {
    // Nothing to do.
  }
}

/** A flat shape as large as the foot of the box. It still stands upright: layFlat() lays it down. */
function planeUnder(ground: Box3): PlaneGeometry {
  const size = ground.getSize(new Vector3());
  return new PlaneGeometry(size.x, size.z);
}

/** Lays a floor under the box. A plane stands upright and faces +Z; laid down, it faces up. */
function layFlat(floor: Mesh, ground: Box3): void {
  const middle = ground.getCenter(new Vector3());
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(middle.x, ground.min.y, middle.z);
}

/**
 * A mirror image on a floor, blurred more with distance (ADR 9). Its size follows the picture: see fitMirror().
 *
 * @param colour The colour of the floor itself, without what it mirrors.
 * @param joints Whether the floor shows the joints between slabs of concrete.
 */
function blurredMirror(shape: PlaneGeometry, colour: ColorRepresentation, joints: boolean): Mirror {
  const mirror = new Reflector(shape, {
    shader: POLISHED_FLOOR,
    color: colour,
    textureWidth: 1,
    textureHeight: 1,
    // Without the 4 samples, thin strips turn into ladders in the mirror image.
    multisample: 4,
    clipBias: 0.001,
  }) as Mirror;
  mirror.material.uniforms['joints'].value = joints ? 1 : 0;
  // The smaller copies of the picture are what blurs it.
  const { texture } = mirror.getRenderTarget();
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  return mirror;
}

/**
 * A mirror image that only adds what it mirrors to the floor under it: black and without joints, drawn after that
 * floor and before the shadows under the cars, so that a shadow darkens it too.
 */
function addingMirror(shape: PlaneGeometry): Mirror {
  const mirror = blurredMirror(shape, '#000000', false);
  mirror.name = 'Floor_Mirror';
  mirror.material.blending = AdditiveBlending;
  mirror.material.transparent = true;
  mirror.material.depthWrite = false;
  mirror.renderOrder = ON_THE_FLOOR;
  return mirror;
}

function fitMirror(mirror: Reflector, width: number, height: number, share: number): void {
  mirror
    .getRenderTarget()
    .setSize(Math.max(1, Math.round(width * share)), Math.max(1, Math.round(height * share)));
}

function showInMirror(mirror: Reflector, camera: Camera, layers: readonly number[]): void {
  const reflection = mirror.getReflectionCamera(camera);
  reflection.layers.disableAll();
  for (const layer of layers) {
    reflection.layers.enable(layer);
  }
}

function layersOfMirror(mirror: Reflector, camera: Camera): number[] {
  const { layers } = mirror.getReflectionCamera(camera);
  return EVERY_LAYER.filter((layer) => layers.isEnabled(layer));
}
