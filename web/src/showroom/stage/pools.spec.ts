import {
  AdditiveBlending,
  Box3,
  Color,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import { ContactShadows } from './contact-shadow';
import { layPools } from './pools';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The pools as the file brings them: flat squares, with texture places from 0 to 1 across each. */
const poolsOfTheFile = () =>
  new Mesh(new PlaneGeometry(4, 7), new MeshStandardMaterial({ name: 'From_The_File' }));
/** A floor colour as Three.js keeps it, in linear numbers. */
const floor = () => new Color(0.2, 0.3, 0.4);

describe('layPools', () => {
  it('only adds light to the floor: it hides nothing, and nothing hides behind it', () => {
    const pools = poolsOfTheFile();

    const material = layPools(pools, floor(), 4);

    expect(pools.material).toBe(material);
    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
  });

  it('adds light in the colour of the floor, as light falling on it would look', () => {
    const material = layPools(poolsOfTheFile(), floor(), 4);

    expect(round(material.color.toArray())).toEqual([0.8, 1.2, 1.6]);
  });

  it('is brightest in the middle of a pool, and fades out to nothing at every edge', () => {
    const material = layPools(poolsOfTheFile(), floor(), 4);
    const { data, width, height } = (material.map as DataTexture).image as {
      data: Uint8Array;
      width: number;
      height: number;
    };
    const light = (x: number, y: number) => data[(y * width + x) * 4] / 255;
    const middle = width / 2;
    const outwards = Array.from({ length: middle }, (_, step) => light(middle + step, middle));

    expect([width, height]).toEqual([64, 64]);
    expect(light(middle, middle)).toBe(1);
    expect([light(0, middle), light(width - 1, middle), light(middle, 0), light(0, 0)]).toEqual([
      0, 0, 0, 0,
    ]);
    expect(outwards.every((value, step) => step === 0 || value <= outwards[step - 1])).toBe(true);
  });

  it('is drawn before the shadows under the cars, so that a shadow darkens the pool it lies in', () => {
    const pools = poolsOfTheFile();
    const shadow = new ContactShadows().lay(
      new Group(),
      new Box3(new Vector3(-0.9, 0, -2.2), new Vector3(0.9, 1.2, 2.2)),
    );

    layPools(pools, floor(), 4);

    expect(pools.renderOrder).toBeLessThan(shadow.renderOrder);
  });
});
