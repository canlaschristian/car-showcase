import { catalogue, VIEWS } from './catalogue.testing';
import { firstViewOf, seenView, viewOf } from './views';

describe('the views of a car', () => {
  const [porsche] = catalogue.cars;

  it('become what the engine takes, without the words of their buttons', () => {
    expect(viewOf(porsche, 'side')).toEqual({
      code: 'side',
      azimuthDeg: 0,
      elevationDeg: 4,
      distanceM: 7,
      targetHeightM: 1.1,
      fovDeg: 42,
      alongM: 0,
    });
  });

  it('tell the engine where the front axle is, for a view of the wheels', () => {
    expect(viewOf(porsche, 'detail')?.alongM).toBe(1.28);
  });

  it('know no view that the car does not have', () => {
    expect(viewOf(porsche, 'underneath')).toBeUndefined();
  });

  it('begin with the view in which a visitor arrives, the first of the database', () => {
    expect(firstViewOf(porsche)?.code).toBe(VIEWS[0].code);
    expect(firstViewOf({ ...porsche, views: [] })).toBeUndefined();
  });

  describe('that shows what the visitor sees', () => {
    const named = (code: string) => VIEWS.find((view) => view.code === code)!;
    const seen = (from: string, azimuthDeg: number, elevationDeg: number) =>
      seenView(VIEWS, named(from), { azimuthDeg, elevationDeg, zoom: 0.3 }).code;

    it('is that of the camera, as long as nobody has turned the car', () => {
      expect(seenView(VIEWS, named('rear'))).toBe(named('rear'));
      expect(seenView(VIEWS, named('detail'))).toBe(named('detail'));
    });

    it.each([
      ['three-quarter', 40, 5],
      ['front', 60, 5],
      ['side', -12, 10],
      ['rear', -40, 10],
      ['rear', -100, 3],
      // Both angles count: from there it is 45° down to the three-quarter view, and 32° up to the top.
      ['top', 34, 50],
    ])('is the nearest one to where they have turned it, here %s', (code, around, up) => {
      expect(seen('three-quarter', around, up)).toBe(code);
    });

    it('is a close one only for whoever stands there, and has hardly turned the car', () => {
      const { azimuthDeg: around, elevationDeg: up } = named('detail');

      expect(seen('three-quarter', around, up)).toBe('side');
      // Zoomed alone, and turned a little.
      expect([seen('detail', around, up), seen('detail', around + 8, up)]).toEqual([
        'detail',
        'detail',
      ]);
      // From further round a spoke hides the brake of the Audi.
      expect([seen('detail', around - 15, up), seen('detail', around + 15, up)]).toEqual([
        'side',
        'three-quarter',
      ]);
    });
  });
});
