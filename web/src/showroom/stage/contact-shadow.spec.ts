import {
  Box3,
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

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The box around a car: 1.8 m wide with a mirror that reaches out to 1.1 m, and 4.4 m long. */
const car = () => new Box3(new Vector3(-0.9, 0, -2.2), new Vector3(1.1, 1.2, 2.2));
/** A wider and longer car: 2 m by 5 m. */
const largerCar = () => new Box3(new Vector3(-1, 0, -2.5), new Vector3(1, 1.4, 2.5));
/** The texels of a shadow's texture: red, green, blue and opacity, from 0 to 255 each. */
const texelsOf = (shadow: Mesh<PlaneGeometry, MeshBasicMaterial>) =>
  (shadow.material.map as DataTexture).image as { data: Uint8Array; width: number; height: number };
/** The box that a shadow covers in the hall. */
const boxOf = (shadow: Mesh) => {
  shadow.updateWorldMatrix(true, false);
  return new Box3().setFromObject(shadow);
};

describe('ContactShadows', () => {
  let shadows: ContactShadows;

  beforeEach(() => (shadows = new ContactShadows()));

  it('lies a hair above the floor under the car, 0.3 m larger than the car on every side', () => {
    const bay = new Group();
    bay.position.set(3.5, 0, -18);

    const shadow = shadows.lay(bay, car());

    const box = boxOf(shadow);
    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([
      2.3, 0.01, -20.5, 4.9, 0.01, -15.5,
    ]);
    expect(shadow.parent).toBe(bay);
    expect(shadow.name).toBe('Contact_Shadow');
  });

  it('turns with the bay, so that it lies under the car however the hall turns it', () => {
    const bay = new Group();
    bay.rotation.y = Math.PI / 2;

    const box = boxOf(shadows.lay(bay, car()));

    // Turned by 90°, the length of the car lies along X.
    expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([-2.5, 2.5, -1.4, 1.2]);
  });

  it('is darkest under the middle of the car, and fades out to nothing at its edges', () => {
    const { data, width, height } = texelsOf(shadows.lay(new Group(), car()));
    const opacity = (x: number, y: number) => data[(y * width + x) * 4 + 3] / 255;
    const middle = width / 2;
    // From the middle to the right edge, and from the middle to the far edge.
    const across = Array.from({ length: middle }, (_, step) => opacity(middle + step, middle));
    const along = Array.from({ length: height / 2 }, (_, step) => opacity(middle, middle + step));

    expect(opacity(middle, middle)).toBeCloseTo(0.7, 2);
    for (const line of [across, along]) {
      expect(line.at(-1)).toBe(0);
      expect(line.every((value, step) => step === 0 || value <= line[step - 1])).toBe(true);
    }
    expect(opacity(0, 0)).toBe(0);
  });

  it('only darkens: the texture is black, and the floor shows through where it is not opaque', () => {
    const shadow = shadows.lay(new Group(), car());
    const { data } = texelsOf(shadow);

    expect(data.filter((_, index) => index % 4 !== 3).every((value) => value === 0)).toBe(true);
    expect(shadow.material.transparent).toBe(true);
  });

  it('blends its texels, because one of them covers several centimetres of floor', () => {
    const texture = shadows.lay(new Group(), car()).material.map as DataTexture;

    expect([texture.magFilter, texture.minFilter]).toEqual([LinearFilter, LinearFilter]);
  });

  it('shares one shape, one material and one texture among all cars', () => {
    const first = shadows.lay(new Group(), car());

    const second = shadows.lay(new Group(), largerCar());

    expect(second.geometry).toBe(first.geometry);
    expect(second.material).toBe(first.material);
  });

  it('fits the shadow that lies in a bay to the next car, instead of laying a second one', () => {
    const bay = new Group();
    const first = shadows.lay(bay, car());

    const second = shadows.lay(bay, largerCar());

    expect(second).toBe(first);
    expect(bay.children).toEqual([first]);
    const box = boxOf(second);
    expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([-1.3, 1.3, -2.8, 2.8]);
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
