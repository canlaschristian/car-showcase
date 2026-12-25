import { seenFrom } from './seen-from';

describe('seenFrom', () => {
  const from = (azimuthDeg: number, elevationDeg = 3, zoom = 0) =>
    seenFrom({ azimuthDeg, elevationDeg, zoom });

  it.each([
    [100, 'from the front'],
    [62, 'from the front'],
    [44, 'from the front corner'],
    [21, 'from the front corner'],
    [12, 'from the side'],
    [0, 'from the side'],
    [-19, 'from the side'],
    [-30, 'from the rear corner'],
    [-50, 'from the rear corner'],
    [-65, 'from the rear'],
    [-100, 'from the rear'],
  ])(
    'names the part of the car at which one looks at %i°, from its nose to its tail',
    (at, words) => {
      expect(from(at)).toBe(words);
    },
  );

  it('says how high one looks from, already after one step up from a view as low as a car', () => {
    expect([3, 5, 18.5, 48.5, 63.5, 80].map((up) => from(0, up))).toEqual([
      'from the side',
      'from the side',
      'from the side, from above',
      'from the side, from above',
      'from the side, from high above',
      'from the side, from high above',
    ]);
  });

  it('says how close one has come, from the first step on', () => {
    expect([0, 0.2, 0.4, 0.6, 1].map((zoom) => from(44, 3, zoom))).toEqual([
      'from the front corner',
      'from the front corner, a little closer',
      'from the front corner, a little closer',
      'from the front corner, close',
      'from the front corner, close',
    ]);
  });

  it('says all of it in this order', () => {
    expect(from(44, 33, 1)).toBe('from the front corner, from above, close');
  });

  it('says of a close view what it shows, however far one has zoomed there', () => {
    const wheels = (zoom: number) => seenFrom({ azimuthDeg: 27, elevationDeg: 18, zoom }, true);

    expect(wheels(0)).toBe('from the front corner, from above, close to its wheels');
    expect(wheels(1)).toBe(wheels(0));
  });
});
