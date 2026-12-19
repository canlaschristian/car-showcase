import {
  Box3,
  BoxGeometry,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import { ContactShadows } from './contact-shadow';
import { HALL, SHADOWS } from './layers';

type Shadow = Mesh<PlaneGeometry, MeshBasicMaterial>;

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);

/** A box of the given size whose bottom lies at the given height, its middle above x and z. */
function box(size: [number, number, number], x: number, z: number, bottom: number): Mesh {
  const shape = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial());
  shape.position.set(x, bottom + size[1] / 2, z);
  return shape;
}

/**
 * A car of boxes, its nose at +Z: a body 1.8 m wide and 4.4 m long whose floor is 15 cm above the ground,
 * four tyres that stand on it, and a mirror at the left that reaches out to x 1.1.
 */
function car(): Group {
  const made = new Group();
  made.add(box([1.8, 1, 4.4], 0, 0, 0.15));
  for (const [x, z] of [
    [-0.8, -1.4],
    [0.8, -1.4],
    [-0.8, 1.4],
    [0.8, 1.4],
  ]) {
    made.add(box([0.2, 0.6, 0.6], x, z, 0));
  }
  made.add(box([0.2, 0.1, 0.1], 1, 0.8, 1));
  return made;
}

/** A larger car of one box: 2 m by 5 m, 10 cm above the ground. */
const largerCar = () => new Group().add(box([2, 1.3, 5], 0, 0, 0.1));

/** How dark the shadow is over a point of the hall: 0 leaves the floor as it is, 1 makes it black. */
function darknessAt(shadow: Shadow, x: number, z: number): number {
  const texture = shadow.material.map as DataTexture;
  const { data, width, height } = texture.image as {
    data: Uint8Array;
    width: number;
    height: number;
  };
  shadow.updateWorldMatrix(true, false);
  // The plane is 1 by 1 before it is stretched. Its picture runs from 0 to 1 across it.
  const local = shadow.worldToLocal(new Vector3(x, shadow.getWorldPosition(new Vector3()).y, z));
  const column = Math.floor((local.x + 0.5) * width);
  const row = Math.floor((local.y + 0.5) * height);
  if (column < 0 || column >= width || row < 0 || row >= height) {
    return 0;
  }
  return data[(row * width + column) * 4 + 3] / 255;
}

/** The box that a shadow covers in the hall. */
const boxOf = (shadow: Mesh) => {
  shadow.updateWorldMatrix(true, false);
  return new Box3().setFromObject(shadow);
};

describe('ContactShadows', () => {
  let shadows: ContactShadows;

  beforeEach(() => (shadows = new ContactShadows()));

  it('lies a hair above the floor under the car, 0.55 m larger than the car on every side', () => {
    const bay = new Group();
    bay.position.set(3.5, 0, -18);

    const shadow = shadows.lay(bay, car());

    const box = boxOf(shadow);
    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([
      2.05, 0.01, -20.75, 5.15, 0.01, -15.25,
    ]);
    expect(shadow.parent).toBe(bay);
    expect(shadow.name).toBe('Contact_Shadow');
  });

  it('turns with the bay, so that it lies under the car however the hall turns it', () => {
    const bay = new Group();
    bay.rotation.y = Math.PI / 2;

    const box = boxOf(shadows.lay(bay, car()));

    // Turned by 90°, the length of the car lies along X.
    expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([-2.75, 2.75, -1.65, 1.45]);
  });

  it('is darkest under the tyres, a little lighter under the body, and clear well beside the car', () => {
    const shadow = shadows.lay(new Group(), car());

    const tyre = darknessAt(shadow, 0.8, 1.4);
    const body = darknessAt(shadow, 0, 0);
    expect(tyre).toBeGreaterThanOrEqual(0.6);
    expect(body).toBeLessThan(tyre);
    expect(body).toBeGreaterThanOrEqual(0.3);
    expect(darknessAt(shadow, -1.25, 0)).toBeLessThan(0.02);
  });

  it('reaches a little beyond the car, so that the car stands on the floor instead of floating over it', () => {
    const shadow = shadows.lay(new Group(), car());

    // 10 cm beside the body, and 10 cm before its nose.
    expect(darknessAt(shadow, -1, 0)).toBeGreaterThanOrEqual(0.05);
    expect(darknessAt(shadow, 0, 2.3)).toBeGreaterThanOrEqual(0.05);
  });

  it('fades out to nothing before its edges, so that no outline of the plane shows', () => {
    const texture = shadows.lay(new Group(), car()).material.map as DataTexture;
    const { data, width, height } = texture.image as {
      data: Uint8Array;
      width: number;
      height: number;
    };
    const opacity = (x: number, y: number) => data[(y * width + x) * 4 + 3];

    for (let x = 0; x < width; x++) {
      expect([opacity(x, 0), opacity(x, height - 1)]).toEqual([0, 0]);
    }
    for (let y = 0; y < height; y++) {
      expect([opacity(0, y), opacity(width - 1, y)]).toEqual([0, 0]);
    }
  });

  it('lies under the low parts of the car where they are, also in a bay that is moved and turned', () => {
    // A car whose body is high, with one low block under its front left corner.
    const made = new Group().add(
      box([1.8, 0.8, 4.4], 0, 0, 0.6),
      box([0.4, 0.6, 0.6], -0.6, 1.5, 0),
    );
    const bay = new Group();
    bay.position.set(-3.5, 0, -28);
    bay.rotation.y = 0.4;

    const shadow = shadows.lay(bay, made);

    const at = (x: number, z: number) => {
      const point = bay.localToWorld(new Vector3(x, 0, z));
      return darknessAt(shadow, point.x, point.z);
    };
    const block = at(-0.6, 1.5);
    expect(block).toBeGreaterThanOrEqual(0.6);
    for (const [x, z] of [
      [0.6, 1.5],
      [-0.6, -1.5],
      [0.6, -1.5],
    ]) {
      expect(at(x, z)).toBeLessThan(block / 2);
    }
  });

  it('only darkens: the texture is black, and the floor shows through where it is not opaque', () => {
    const shadow = shadows.lay(new Group(), car());
    const { data } = (shadow.material.map as DataTexture).image as { data: Uint8Array };

    expect(data.filter((_, index) => index % 4 !== 3).every((value) => value === 0)).toBe(true);
    expect(shadow.material.transparent).toBe(true);
  });

  it('blends its texels, because one of them covers a few centimetres of floor', () => {
    const texture = shadows.lay(new Group(), car()).material.map as DataTexture;

    expect([texture.magFilter, texture.minFilter]).toEqual([LinearFilter, LinearFilter]);
  });

  it('shares one shape among all cars, and makes each car a picture of its own', () => {
    const first = shadows.lay(new Group(), car());

    const second = shadows.lay(new Group(), largerCar());

    expect(second.geometry).toBe(first.geometry);
    expect(second.material.map).not.toBe(first.material.map);
  });

  it('fits the shadow that lies in a bay to the next car, and frees the picture of the car before', () => {
    const bay = new Group();
    const first = shadows.lay(bay, car());
    const before = first.material.map as DataTexture;
    const freed: string[] = [];
    before.addEventListener('dispose', () => freed.push('picture'));

    const second = shadows.lay(bay, largerCar());

    expect(second).toBe(first);
    expect(bay.children).toEqual([first]);
    const box = boxOf(second);
    expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([-1.55, 1.55, -3.05, 3.05]);
    expect(second.material.map).not.toBe(before);
    expect(freed).toEqual(['picture']);
  });

  it('lies on a layer of its own, which the mirror image can leave out', () => {
    const shadow = shadows.lay(new Group(), car());

    expect(shadow.layers.isEnabled(SHADOWS)).toBe(true);
    expect(shadow.layers.isEnabled(HALL)).toBe(false);
  });

  it('gives its memory back, and leaves the bays', () => {
    const bay = new Group();
    const shadow = shadows.lay(bay, car());
    const freed: string[] = [];
    shadow.geometry.addEventListener('dispose', () => freed.push('shape'));
    shadow.material.addEventListener('dispose', () => freed.push('material'));
    shadow.material.map?.addEventListener('dispose', () => freed.push('texture'));

    shadows.dispose();

    expect(freed.sort()).toEqual(['material', 'shape', 'texture']);
    expect(bay.children).toEqual([]);
  });
});
