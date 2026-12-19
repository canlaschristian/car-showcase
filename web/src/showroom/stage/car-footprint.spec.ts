import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import { FloorArea, heightsBelow } from './car-footprint';

/** Two metres by two, in texels of 10 cm: 20 by 20. */
const AREA: FloorArea = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, texelM: 0.1 };
/** Parts higher than this are left out. */
const REACH = 1;

/** A box of the given size whose bottom lies at the given height, its middle above x and z. */
function box(size: [number, number, number], at: [number, number], bottom: number): Mesh {
  const shape = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial());
  shape.position.set(at[0], bottom + size[1] / 2, at[1]);
  return shape;
}

/** The height that the footprint tells for the texel above a point of the floor. */
function heightAt(
  { width, heights }: ReturnType<typeof heightsBelow>,
  area: FloorArea,
  x: number,
  z: number,
): number {
  // Columns run from minX to maxX, rows from maxZ to minZ: as a picture lies on a plane that faces up.
  const column = Math.floor((x - area.minX) / area.texelM);
  const row = Math.floor((area.maxZ - z) / area.texelM);
  return heights[row * width + column];
}

describe('heightsBelow', () => {
  it('covers the area in texels of the given size', () => {
    const footprint = heightsBelow(new Group(), AREA, REACH);

    expect([footprint.width, footprint.height, footprint.heights.length]).toEqual([20, 20, 400]);
  });

  it('tells for each texel how high above the floor the lowest part of the car over it is', () => {
    const car = new Group().add(box([1, 0.5, 1], [0, 0], 0.2));

    const footprint = heightsBelow(car, AREA, REACH);

    expect(heightAt(footprint, AREA, 0, 0)).toBeCloseTo(0.2, 5);
    expect(heightAt(footprint, AREA, 0.45, -0.45)).toBeCloseTo(0.2, 5);
  });

  it('leaves the texels beside the car empty', () => {
    const car = new Group().add(box([1, 0.5, 1], [0, 0], 0.2));

    const footprint = heightsBelow(car, AREA, REACH);

    expect(heightAt(footprint, AREA, 0.75, 0)).toBe(Infinity);
    expect(heightAt(footprint, AREA, 0, -0.95)).toBe(Infinity);
    expect(footprint.heights.filter((height) => height !== Infinity)).toHaveLength(100);
  });

  it('takes the lower of two parts over the same texel', () => {
    const car = new Group().add(
      box([1, 0.5, 1], [0, 0], 0.4),
      box([0.2, 0.2, 0.2], [0.25, 0.25], 0.05),
    );

    const footprint = heightsBelow(car, AREA, REACH);

    expect(heightAt(footprint, AREA, 0.25, 0.25)).toBeCloseTo(0.05, 5);
    expect(heightAt(footprint, AREA, -0.25, -0.25)).toBeCloseTo(0.4, 5);
  });

  it('finds each part where the car puts it: moved, turned and scaled', () => {
    // A board of 1 m by 0.2 m, 0.3 m above the floor, inside a group that turns it by 90° and doubles it.
    const board = box([1, 0.1, 0.2], [0, 0], 0.3);
    const holder = new Group();
    holder.add(board);
    holder.rotation.y = Math.PI / 2;
    holder.scale.set(1.5, 1, 1.5);
    holder.position.set(0.3, 0, 0);
    const car = new Group().add(holder);

    const footprint = heightsBelow(car, AREA, REACH);

    // Turned, the board lies along Z, 1.5 m long and 0.3 m wide, with its middle at x 0.3.
    expect(heightAt(footprint, AREA, 0.3, 0.6)).toBeCloseTo(0.3, 5);
    expect(heightAt(footprint, AREA, 0.3, -0.6)).toBeCloseTo(0.3, 5);
    expect(heightAt(footprint, AREA, 0.7, 0)).toBe(Infinity);
  });

  it('follows a slope from one side of a part to the other', () => {
    // A plate that rises from the floor at x -0.5 to 0.5 m at x 0.5: two triangles that share two corners.
    const corners = new Float32Array([-0.5, 0, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, -0.5, 0, 0.5]);
    const plate = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(corners, 3))
      .setIndex([0, 1, 2, 0, 2, 3]);
    const car = new Group().add(new Mesh(plate, new MeshBasicMaterial()));

    const footprint = heightsBelow(car, AREA, REACH);

    // The middles of the texels that these points lie in: x -0.25 and 0.25.
    expect(heightAt(footprint, AREA, -0.27, 0.03)).toBeCloseTo(0.125, 4);
    expect(heightAt(footprint, AREA, 0.27, 0.03)).toBeCloseTo(0.375, 4);
  });

  it('leaves out parts that are hidden, and parts higher than the reach', () => {
    const hidden = box([1, 0.5, 1], [0, 0], 0.1);
    hidden.visible = false;
    const high = box([0.4, 0.2, 0.4], [-0.5, 0.5], 1.2);
    const car = new Group().add(hidden, high);

    const footprint = heightsBelow(car, AREA, REACH);

    expect(footprint.heights).toHaveLength(400);
    expect(footprint.heights.every((height) => height === Infinity)).toBe(true);
  });

  it('reads shapes that list their corners once for each triangle, without an index', () => {
    // One triangle 0.1 m above the floor, from its own three corners.
    const corners = new Float32Array([-0.5, 0.1, -0.5, 0.5, 0.1, -0.5, -0.5, 0.1, 0.5]);
    const triangle = new BufferGeometry().setAttribute('position', new BufferAttribute(corners, 3));
    const car = new Group().add(new Mesh(triangle, new MeshBasicMaterial()));

    const footprint = heightsBelow(car, AREA, REACH);

    expect(heightAt(footprint, AREA, -0.3, -0.3)).toBeCloseTo(0.1, 5);
    expect(heightAt(footprint, AREA, 0.3, 0.3)).toBe(Infinity);
  });

  it('tells nothing below the floor: a tyre that sinks in a little stands on it', () => {
    const car = new Group().add(box([0.4, 0.4, 0.4], [0, 0], -0.01));

    const footprint = heightsBelow(car, AREA, REACH);

    expect(heightAt(footprint, AREA, 0, 0)).toBe(0);
  });
});
