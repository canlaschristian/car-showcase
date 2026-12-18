import {
  Box3,
  Camera,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { POLISHED_FLOOR } from './polished-floor';

/** The floor without what it mirrors: almost black, like polished dark concrete. */
const FLOOR_COLOUR = '#1A1C20';

/**
 * The floors to try in the design round of milestone 4. "polished" is the floor of milestone 3, which mirrors
 * the hall. "matte" mirrors nothing, and "cars" mirrors only the cars. Temporary: task 7 keeps the floor that
 * is picked, and removes the others.
 */
export type FloorKind = 'polished' | 'matte' | 'cars';

/** The matte floor without light on it: dark grey concrete. The light of the hall makes it a little lighter. */
const MATTE_COLOUR = '#34373C';

/** Three.js knows 32 layers. */
const EVERY_LAYER = Array.from({ length: 32 }, (_, layer) => layer);

/** What the engine does with a floor, whichever kind it is. */
export interface HallFloor {
  readonly mesh: Mesh;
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
  readonly mesh: Reflector & { material: ShaderMaterial };

  /** @param ground The box around the hall. The floor covers its foot. */
  constructor(ground: Box3) {
    const size = ground.getSize(new Vector3());
    const middle = ground.getCenter(new Vector3());
    // The size of the mirror image follows the picture: see fit().
    this.mesh = new Reflector(new PlaneGeometry(size.x, size.z), {
      shader: POLISHED_FLOOR,
      color: FLOOR_COLOUR,
      textureWidth: 1,
      textureHeight: 1,
      // Without the 4 samples, the thin strips turn into ladders in the mirror image.
      multisample: 4,
      clipBias: 0.001,
    }) as Floor['mesh'];
    this.mesh.name = 'Floor';
    // A plane stands upright and faces +Z. Laid down, its mirror side faces up.
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(middle.x, ground.min.y, middle.z);

    // The smaller copies of the picture are what blurs it.
    const { texture } = this.mesh.getRenderTarget();
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
  }

  /**
   * Makes the mirror image a share of the picture's width and height. Half is enough on High: the blur hides
   * the missing pixels.
   *
   * @param width The width of the picture in pixels of the screen.
   * @param height Its height.
   */
  fit(width: number, height: number, share: number): void {
    this.mesh
      .getRenderTarget()
      .setSize(Math.max(1, Math.round(width * share)), Math.max(1, Math.round(height * share)));
  }

  /**
   * Decides which layers the mirror image shows when the visitor looks through this camera. The camera
   * itself sees what it saw before.
   */
  show(camera: Camera, layers: readonly number[]): void {
    const mirror = this.mesh.getReflectionCamera(camera);
    mirror.layers.disableAll();
    for (const layer of layers) {
      mirror.layers.enable(layer);
    }
  }

  mirrors(camera: Camera): number[] {
    const { layers } = this.mesh.getReflectionCamera(camera);
    return EVERY_LAYER.filter((layer) => layers.isEnabled(layer));
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    // The mirror image and the material.
    this.mesh.dispose();
  }
}

/**
 * A floor that mirrors nothing: dark, rough concrete. Without a mirror image the scene is drawn once instead of
 * twice. Temporary, like FloorKind: it stays only if it is picked.
 */
export class MatteFloor implements HallFloor {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;

  /** @param ground The box around the hall. The floor covers its foot. */
  constructor(ground: Box3) {
    const size = ground.getSize(new Vector3());
    const middle = ground.getCenter(new Vector3());
    this.mesh = new Mesh(
      new PlaneGeometry(size.x, size.z),
      new MeshStandardMaterial({
        name: 'Matte_Floor',
        color: MATTE_COLOUR,
        // Rough enough that a lamp above leaves no bright spot on it.
        roughness: 0.9,
        metalness: 0,
      }),
    );
    this.mesh.name = 'Floor';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(middle.x, ground.min.y, middle.z);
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
