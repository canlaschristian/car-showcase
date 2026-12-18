import {
  Box3,
  Camera,
  LinearMipmapLinearFilter,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { POLISHED_FLOOR } from './polished-floor';

/** The floor without what it mirrors: almost black, like polished dark concrete. */
const FLOOR_COLOUR = '#1A1C20';

/**
 * The polished floor of the hall. It is a mirror (Three.js's Reflector): before the floor is drawn, the scene
 * is drawn a second time from below, into a picture of its own. The floor shows that picture, blurred more
 * with distance (ADR 9).
 */
export class Floor {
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

  dispose(): void {
    this.mesh.geometry.dispose();
    // The mirror image and the material.
    this.mesh.dispose();
  }
}
