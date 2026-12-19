import { exposureAt, exposureOf } from './exposure';

/** What the hall's file writes: 2 in the hall, 8 outside, and the step between 6 m before the doors and the doors. */
const written = { exposure: { inside: 2, outside: 8, from_y_m: -6, to_y_m: 0 } };

describe('exposureOf', () => {
  it('reads how far the camera opens up from the custom properties of the file', () => {
    expect(exposureOf(written)).toEqual({ inside: 2, outside: 8, fromZ: 6, toZ: 0 });
  });

  it('turns the y of Blender, along the hall, into the z of three.js, which points the other way', () => {
    const turned = exposureOf({ exposure: { inside: 2, outside: 8, from_y_m: -10, to_y_m: -2 } });

    expect([turned?.fromZ, turned?.toZ]).toEqual([10, 2]);
  });

  it('is empty when the file says nothing, or nothing that a camera can use', () => {
    expect(exposureOf({})).toBeNull();
    expect(exposureOf({ exposure: { inside: 2, outside: 0, from_y_m: -6, to_y_m: 0 } })).toBeNull();
    expect(exposureOf({ exposure: { inside: 2, outside: 8, from_y_m: 0, to_y_m: 0 } })).toBeNull();
    expect(exposureOf({ exposure: 'bright' })).toBeNull();
  });
});

describe('exposureAt', () => {
  const exposure = { inside: 2, outside: 8, fromZ: 6, toZ: 0 };

  it('opens up 8 times on the street and 2 times in the hall, as a camera at blue hour would', () => {
    expect(exposureAt(18, exposure)).toBe(8);
    expect(exposureAt(6, exposure)).toBe(8);
    expect(exposureAt(0, exposure)).toBe(2);
    expect(exposureAt(-46, exposure)).toBe(2);
  });

  it('changes smoothly through the doorway, in stops, as the dial of a camera turns, and without a jolt', () => {
    // Halfway, it stands halfway between the stops of 8 and 2: the square root of their product.
    expect(exposureAt(3, exposure)).toBeCloseTo(4, 10);
    const steps = Array.from({ length: 13 }, (_, step) => exposureAt(6 - step * 0.5, exposure));
    steps.slice(1).forEach((value, step) => expect(value).toBeLessThan(steps[step]));
    // It starts and ends without a jolt: the first and the last step are smaller than the one in the middle.
    const stops = steps.map(Math.log2);
    expect(stops[0] - stops[1]).toBeLessThan((stops[5] - stops[7]) / 2);
    expect(stops[11] - stops[12]).toBeLessThan((stops[5] - stops[7]) / 2);
  });

  it('is 1 for a hall whose file says nothing, which then looks as it did before', () => {
    expect(exposureAt(18, null)).toBe(1);
    expect(exposureAt(-30, null)).toBe(1);
  });
});
