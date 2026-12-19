import {
  Box3,
  DataTexture,
  LinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
} from 'three';
import { Footprint, heightsBelow } from './car-footprint';
import { SHADOWS } from './layers';

/** How far the shadow reaches beyond the car on every side, in metres: far enough for its soft edge to fade out. */
const MARGIN = 0.55;
/** How high above the floor it lies: enough that the floor never shows through it, too little to be seen. */
const LIFT = 0.01;
/** The side of one texel, in metres. */
const TEXEL_M = 0.025;
/**
 * Parts of the car higher than this cast no shadow. The lamps of the hall are high above the cars, so the body
 * shades the floor beside the sills too, where its sides bulge out. The roof and the mirrors are left out.
 */
const REACH = 1;
/** Up to this height a part nearly touches the floor, as a tyre does. Its shadow is small, sharp and dark. */
const TOUCH_M = 0.05;
/** How far each of the two shadows spreads beyond what casts it, in metres: how soft it is. */
const TOUCH_SPREAD_M = 0.035;
const SOFT_SPREAD_M = 0.15;
/** How dark each of the two is at most: 0 leaves the floor as it is, 1 makes it black. */
const TOUCH_DARKEST = 0.8;
const SOFT_DARKEST = 0.7;
/** Over this many texels at each edge the shadow fades to nothing, so that the edge of the plane never shows. */
const EDGE_TEXELS = 4;

type Shadow = Mesh<PlaneGeometry, MeshBasicMaterial>;

/**
 * The soft dark patch under each car (section 2.4 of PLAN.md): a texture on the floor, and no real-time
 * shadows. It is made once from the shape of the car, when the car arrives: dark and sharp under the tyres, and
 * softer under the body, as far as it comes near the floor. All shadows share one shape. Each car has its own
 * picture, which the next car in its bay replaces.
 */
export class ContactShadows {
  /** One square metre, stretched to each car. */
  private readonly shape = new PlaneGeometry(1, 1);
  /** The shadow in each bay. */
  private readonly laid = new Map<Object3D, Shadow>();

  /**
   * Lays a shadow under the car in a bay, or fits the shadow that lies there to the new car.
   *
   * @param car Not yet in the bay, so that it has the bay's directions: as it will stand in it.
   */
  lay(bay: Object3D, car: Object3D): Shadow {
    const box = new Box3().setFromObject(car);
    const area = {
      minX: box.min.x - MARGIN,
      maxX: box.max.x + MARGIN,
      minZ: box.min.z - MARGIN,
      maxZ: box.max.z + MARGIN,
      texelM: TEXEL_M,
    };
    const picture = shadowPicture(heightsBelow(car, area, REACH));
    let shadow = this.laid.get(bay);
    if (shadow) {
      shadow.material.map?.dispose();
      shadow.material.map = picture;
    } else {
      const material = new MeshBasicMaterial({
        name: 'Contact_Shadow',
        map: picture,
        transparent: true,
      });
      shadow = new Mesh(this.shape, material);
      shadow.name = 'Contact_Shadow';
      // A plane stands upright and faces +Z. Laid down, it faces up, and its picture's first row lies at +Z.
      shadow.rotation.x = -Math.PI / 2;
      shadow.layers.set(SHADOWS);
      bay.add(shadow);
      this.laid.set(bay, shadow);
    }
    // Laid down, the height of the plane runs along the bay's Z: the length of the car.
    shadow.scale.set(area.maxX - area.minX, area.maxZ - area.minZ, 1);
    shadow.position.set((area.minX + area.maxX) / 2, LIFT, (area.minZ + area.maxZ) / 2);
    return shadow;
  }

  dispose(): void {
    for (const shadow of this.laid.values()) {
      shadow.removeFromParent();
      shadow.material.map?.dispose();
      shadow.material.dispose();
    }
    this.laid.clear();
    this.shape.dispose();
  }
}

/** Black, and as opaque as the shadow is dark. */
function shadowPicture(footprint: Footprint): DataTexture {
  const { width, height } = footprint;
  const texels = new Uint8Array(width * height * 4);
  darkness(footprint).forEach((share, texel) => {
    texels[texel * 4 + 3] = Math.round(255 * share);
  });
  const texture = new DataTexture(texels, width, height);
  // A data texture shows its texels as squares unless it is told to blend them.
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * How dark the floor gets at each texel, from 0 to 1. Two shadows lie on top of each other: a small sharp one
 * where the car touches the floor, and a soft one that grows fainter the higher the car is above the floor.
 */
function darkness({ width, height, heights }: Footprint): Float32Array {
  const touch = new Float32Array(heights.length);
  const soft = new Float32Array(heights.length);
  heights.forEach((over, texel) => {
    // Beside the car the height is Infinity, and both are 0.
    touch[texel] = Math.max(0, 1 - over / TOUCH_M);
    soft[texel] = Math.max(0, 1 - over / REACH);
  });
  spread(touch, width, height, TOUCH_SPREAD_M / TEXEL_M);
  spread(soft, width, height, SOFT_SPREAD_M / TEXEL_M);
  const dark = new Float32Array(heights.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const texel = y * width + x;
      // Two shadows on top of each other: each lets through a share of what the other lets through.
      const shade = 1 - (1 - TOUCH_DARKEST * touch[texel]) * (1 - SOFT_DARKEST * soft[texel]);
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y);
      dark[texel] = shade * MathUtils.smoothstep(edge, 0, EDGE_TEXELS);
    }
  }
  return dark;
}

/**
 * Blurs one number per texel in place, as the edge of a shadow blurs. Beyond the picture the floor counts as
 * empty. Three averages over a few neighbours, one after the other, blur almost exactly as a Gaussian blur does,
 * and they cost the same however far the blur spreads.
 *
 * @param by How far it spreads, in texels: the standard deviation of the Gaussian blur it stands for.
 */
function spread(values: Float32Array, width: number, height: number, by: number): void {
  const line = new Float32Array(Math.max(width, height));
  for (const across of averagesFor(by)) {
    const reach = (across - 1) / 2;
    for (let y = 0; y < height; y++) {
      average(values, width, 1, y * width, reach, line);
    }
    for (let x = 0; x < width; x++) {
      average(values, height, width, x, reach, line);
    }
  }
}

/**
 * How many texels each of the three averages takes in, odd numbers all: together they spread as far as a
 * Gaussian blur of that standard deviation. After Kovesi, "Fast almost-Gaussian filtering" (2010).
 */
function averagesFor(by: number): number[] {
  const ideal = Math.sqrt((12 * by * by) / 3 + 1);
  const narrow = Math.floor(ideal) % 2 === 0 ? Math.floor(ideal) - 1 : Math.floor(ideal);
  const narrowCount = Math.round(
    (12 * by * by - 3 * narrow * narrow - 12 * narrow - 9) / (-4 * narrow - 4),
  );
  return [0, 1, 2].map((pass) => (pass < narrowCount ? narrow : narrow + 2));
}

/**
 * Replaces each number of one row or column by the average of it and its neighbours up to `reach` away. A sum
 * runs along: each step adds the number that comes in and takes away the one that leaves.
 */
function average(
  values: Float32Array,
  count: number,
  stride: number,
  start: number,
  reach: number,
  line: Float32Array,
): void {
  let sum = 0;
  for (let at = 0; at <= reach && at < count; at++) {
    sum += values[start + at * stride];
  }
  for (let at = 0; at < count; at++) {
    line[at] = sum / (2 * reach + 1);
    const comes = at + reach + 1;
    const leaves = at - reach;
    if (comes < count) {
      sum += values[start + comes * stride];
    }
    if (leaves >= 0) {
      sum -= values[start + leaves * stride];
    }
  }
  for (let at = 0; at < count; at++) {
    values[start + at * stride] = line[at];
  }
}
