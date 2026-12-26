import { PerspectiveCamera, Vector3 } from 'three';
import { FIRST, HALL, onCanvas, WHEELS } from './camera.testing';
import { applyLens, freePicture, Screen } from './lens';
import { Orbit, orbitOf, orbitShot, turned } from './orbit';
import { closeTo } from './wheels';

const screen = (width: number, height: number, right = 0, bottom = 0): Screen => ({
  width,
  height,
  covered: { top: 0, right, bottom },
});

/** The configurator on common screens: the panel at the right, or at the bottom. */
const WIDE = {
  'a laptop': screen(1366, 768, 400),
  'a higher laptop': screen(1440, 900, 400),
  'a common screen': screen(1920, 1080, 400),
  'a screen with twice the width': screen(3440, 1440, 400),
  'a tablet with the panel below': screen(820, 1180, 0, 560),
};
const NARROW = {
  'a phone': screen(390, 844, 0, 468),
  'a phone with its panel put away': screen(390, 844, 0, 120),
  'a tablet on its side': screen(1180, 820, 400),
  'a phone on its side': screen(844, 390, 400),
};

/** A wheel of 65 cm on the near side of the car: its lowest, highest, foremost and hindmost point. */
const wheel = (axleM: number) =>
  [
    [0, 0],
    [0, 0.65],
    [-0.325, 0.325],
    [0.325, 0.325],
  ].map(([along, up]) =>
    FIRST.at
      .clone()
      .addScaledVector(FIRST.nose, axleM + along)
      .addScaledVector(FIRST.out, 0.85)
      .addScaledVector(new Vector3(0, 1, 0), up),
  );

describe('a close view of the wheels', () => {
  const at = (orbit: Orbit, shown: Screen) => closeTo(WHEELS, orbit, FIRST, freePicture(shown));
  /** Where a wheel is in the free picture: 0 to 1 across from the left and down from the top. */
  const seen = (axleM: number, orbit: Orbit, shown: Screen) => {
    const free = freePicture(shown);
    const camera = new PerspectiveCamera();
    applyLens(camera, orbit.lensDeg, shown);
    const points = onCanvas(
      wheel(axleM),
      orbitShot(FIRST, orbit),
      camera,
      shown.width,
      shown.height,
    );
    const across = points.map(({ x }) => x / free.width);
    const down = points.map(({ y }) => y / free.height);
    return {
      left: Math.min(...across),
      right: Math.max(...across),
      top: Math.min(...down),
      bottom: Math.max(...down),
      height: Math.max(...down) - Math.min(...down),
    };
  };
  const whole = ({ left, right, top, bottom }: ReturnType<typeof seen>) =>
    left >= 0 && right <= 1 && top >= 0 && bottom <= 1;

  it.each(Object.entries(WIDE))('shows both wheels on %s', (_, shown) => {
    const orbit = at(orbitOf(WHEELS), shown);
    const [front, rear] = [seen(1.14, orbit, shown), seen(-1.14, orbit, shown)];

    expect(whole(front) && whole(rear)).toBe(true);
    expect(orbit.alongM).toBe(0);
  });

  it.each(Object.entries(NARROW))('looks at the front wheel on %s', (_, shown) => {
    const orbit = at(orbitOf(WHEELS), shown);
    const front = seen(1.14, orbit, shown);

    expect(whole(front)).toBe(true);
    // It stands near the middle.
    expect((front.left + front.right) / 2).toBeCloseTo(0.5, 1);
  });

  it('gives a wheel more than a fifth of the height of the free picture on every screen', () => {
    const heights = Object.entries({ ...WIDE, ...NARROW }).map(([name, shown]) => {
      const { height } = seen(1.14, at(orbitOf(WHEELS), shown), shown);
      return `${name}: ${height > 0.2 && height < 0.5 ? 'close' : height.toFixed(2)}`;
    });

    expect(heights).toEqual(Object.keys({ ...WIDE, ...NARROW }).map((name) => `${name}: close`));
  });

  it('shows the front wheel of every car whole, also in a picture as narrow as a strip', () => {
    const strip = screen(200, 900);
    const orbit = at(orbitOf(WHEELS), strip);

    expect(whole(seen(1.14, orbit, strip))).toBe(true);
    expect(orbit.lensDeg).toBeGreaterThan(WHEELS.fovDeg);
  });

  it.each(Object.entries({ ...WIDE, ...NARROW }))(
    'neither jumps nor changes its mind while the visitor turns the car on %s',
    (_, shown) => {
      const { alongM } = at(orbitOf(WHEELS), shown);
      const jumps: string[] = [];
      for (const up of [3, 20, 45, 80]) {
        let before: number | null = null;
        for (let around = -100; around <= 100; around++) {
          const orbit = at(turned(orbitOf(WHEELS), around, up), shown);
          if (orbit.alongM !== alongM || Math.abs(orbit.lensDeg - (before ?? orbit.lensDeg)) > 1) {
            jumps.push(`${around}°, ${up}°: ${orbit.alongM} m, ${orbit.lensDeg.toFixed(1)}°`);
          }
          before = orbit.lensDeg;
        }
      }

      expect(jumps).toEqual([]);
    },
  );

  it('is the same on both sides of the hall', () => {
    const [right, left] = HALL.bays.map((bay) =>
      closeTo(WHEELS, orbitOf(WHEELS), bay, { width: 966, height: 768 }),
    );

    expect(left.lensDeg).toBeCloseTo(right.lensDeg, 6);
  });
});
