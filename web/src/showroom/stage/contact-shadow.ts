import {
  Box3,
  DataTexture,
  LinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three';
import { SHADOWS } from './layers';

/** How far the shadow reaches beyond the car on every side, in metres. */
const MARGIN = 0.3;
/** How high above the floor it lies: enough that the floor never shows through it, too little to be seen. */
const LIFT = 0.01;
/** Texels along each side. The texture is stretched over metres of floor and blurs anyway, so few are enough. */
const TEXELS = 64;
/** How dark the middle is: 0 leaves the floor as it is, 1 makes it black. */
const DARKEST = 0.7;
/** The share of each side over which the shadow fades out to nothing. */
const FADE = 0.25;

type Shadow = Mesh<PlaneGeometry, MeshBasicMaterial>;

/**
 * The soft dark patch under each car (section 2.4 of PLAN.md): a texture on the floor, and no real-time
 * shadows. All shadows share one shape, one material and one texture, so another car or another level costs
 * no memory.
 */
export class ContactShadows {
  /** One square metre, stretched to each car. */
  private readonly shape = new PlaneGeometry(1, 1);
  private readonly material = new MeshBasicMaterial({
    name: 'Contact_Shadow',
    map: shadowTexture(),
    transparent: true,
  });
  /** The shadow in each bay. */
  private readonly laid = new Map<Object3D, Shadow>();

  /**
   * Lays a shadow under the car in a bay, or fits the shadow that lies there to the new car.
   *
   * @param car The box around the car, in the directions of the bay: as the car stands in it.
   */
  lay(bay: Object3D, car: Box3): Shadow {
    let shadow = this.laid.get(bay);
    if (!shadow) {
      shadow = new Mesh(this.shape, this.material);
      shadow.name = 'Contact_Shadow';
      // A plane stands upright and faces +Z. Laid down, it faces up.
      shadow.rotation.x = -Math.PI / 2;
      shadow.layers.set(SHADOWS);
      bay.add(shadow);
      this.laid.set(bay, shadow);
    }
    const size = car.getSize(new Vector3());
    const middle = car.getCenter(new Vector3());
    // Laid down, the height of the plane runs along the bay's Z: the length of the car.
    shadow.scale.set(size.x + 2 * MARGIN, size.z + 2 * MARGIN, 1);
    shadow.position.set(middle.x, LIFT, middle.z);
    return shadow;
  }

  dispose(): void {
    for (const shadow of this.laid.values()) {
      shadow.removeFromParent();
    }
    this.laid.clear();
    this.shape.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }
}

/** Black, and as opaque as the shadow is dark. Computed here, so it needs no canvas. */
function shadowTexture(): DataTexture {
  const texels = new Uint8Array(TEXELS * TEXELS * 4);
  for (let y = 0; y < TEXELS; y++) {
    for (let x = 0; x < TEXELS; x++) {
      texels[(y * TEXELS + x) * 4 + 3] = Math.round(255 * DARKEST * fade(x) * fade(y));
    }
  }
  const texture = new DataTexture(texels, TEXELS, TEXELS);
  // A data texture shows its texels as squares unless it is told to blend them.
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 1 in the middle of a side, falling smoothly to 0 at its ends. The outer texels are 0, because the plane's
 * edge shows them: anything else would draw a faint rectangle around the shadow.
 */
function fade(texel: number): number {
  const along = texel / (TEXELS - 1);
  return MathUtils.smoothstep(Math.min(along, 1 - along), 0, FADE);
}
