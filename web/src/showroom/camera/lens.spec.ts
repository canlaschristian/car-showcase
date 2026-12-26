import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { HALL, onCanvas, VIEWS } from './camera.testing';
import {
  applyLens,
  cornersOf,
  freeInPicture,
  freePicture,
  lensToFit,
  WIDEST_LENS_DEG,
} from './lens';
import { orbitOf, orbitShot } from './orbit';
import { Shot } from './shot';

/** A box as large as the largest of the five cars, mirrors included, standing in a bay with its nose towards the doors. */
const carBox = (at: Vector3) =>
  new Box3(
    at.clone().add(new Vector3(-1.05, 0, -2.35)),
    at.clone().add(new Vector3(1.05, 1.45, 2.35)),
  );

describe('lensToFit', () => {
  const box = new Box3(new Vector3(-1, -1, -10.5), new Vector3(1, 1, -9.5));
  const straight: Shot = { at: new Vector3(), target: new Vector3(0, 0, -1), lensDeg: 0 };

  it('finds the narrowest lens that shows every corner of a box', () => {
    // The nearest corners are 9.5 m away and 1 m above the middle.
    expect(lensToFit(cornersOf(box), straight, 2, 0)).toBeCloseTo(
      2 * Math.atan(1 / 9.5) * (180 / Math.PI),
      6,
    );
  });

  it('widens it for a narrow picture, such as that of an upright phone', () => {
    const narrow = lensToFit(cornersOf(box), straight, 0.5, 0);

    expect(narrow).toBeCloseTo(2 * Math.atan(2 / 9.5) * (180 / Math.PI), 6);
  });

  it('leaves a margin around the box', () => {
    expect(lensToFit(cornersOf(box), straight, 2)).toBeGreaterThan(
      lensToFit(cornersOf(box), straight, 2, 0),
    );
  });

  it('cannot fit a box that reaches behind the camera', () => {
    const around = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));

    expect(lensToFit(cornersOf(around), straight, 1)).toBe(WIDEST_LENS_DEG);
  });
});

describe('applyLens', () => {
  it('gives the camera the lens as it is when no panel covers the canvas', () => {
    const camera = new PerspectiveCamera();

    applyLens(camera, 42, { width: 1600, height: 900, covered: { top: 0, right: 0, bottom: 0 } });

    expect(camera.fov).toBeCloseTo(42, 9);
    expect(camera.aspect).toBeCloseTo(1600 / 900, 9);
    expect(camera.view?.enabled ?? false).toBe(false);
  });

  // A panel at the right, and a bar at the top or a sheet along the bottom, or both.
  for (const [covered, x, y] of [
    [{ top: 0, right: 400, bottom: 100 }, 600, 400],
    [{ top: 52, right: 400, bottom: 86 }, 600, 433],
    [{ top: 100, right: 0, bottom: 20 }, 800, 490],
  ] as const) {
    const { top, right, bottom } = covered;

    it(`puts the middle of the picture in the middle of what ${top}, ${right} and ${bottom} pixels leave free`, () => {
      const camera = new PerspectiveCamera();
      applyLens(camera, 42, { width: 1600, height: 900, covered });
      const ahead: Shot = { at: new Vector3(), target: new Vector3(0, 0, -1), lensDeg: 42 };

      const [middle] = onCanvas([new Vector3(0, 0, -5)], ahead, camera, 1600, 900);

      expect(middle.x).toBeCloseTo(x, 6);
      expect(middle.y).toBeCloseTo(y, 6);
    });

    it(`keeps the lens as the height of what ${top} pixels at the top and ${bottom} at the bottom leave free`, () => {
      const camera = new PerspectiveCamera();
      applyLens(camera, 42, { width: 1600, height: 900, covered });
      const ahead: Shot = { at: new Vector3(), target: new Vector3(0, 0, -1), lensDeg: 42 };
      const half = Math.tan((21 * Math.PI) / 180);

      const [above, below] = onCanvas(
        [new Vector3(0, half, -1), new Vector3(0, -half, -1)],
        ahead,
        camera,
        1600,
        900,
      );

      expect(above.y).toBeCloseTo(top, 6);
      expect(below.y).toBeCloseTo(900 - bottom, 6);
    });
  }

  it('makes a circle round, whatever covers the canvas', () => {
    const camera = new PerspectiveCamera();
    const covered = { top: 52, right: 400, bottom: 86 };
    applyLens(camera, 42, { width: 1600, height: 900, covered });
    const ahead: Shot = { at: new Vector3(), target: new Vector3(0, 0, -1), lensDeg: 42 };

    const [middle, right, above] = onCanvas(
      [new Vector3(0, 0, -5), new Vector3(1, 0, -5), new Vector3(0, 1, -5)],
      ahead,
      camera,
      1600,
      900,
    );

    expect(right.x - middle.x).toBeCloseTo(middle.y - above.y, 6);
  });
});

describe('every view of a car on an upright phone', () => {
  // An iPhone 14 in Safari, upright: 390 × 664 CSS pixels below the address bar, with the bar of the page at the top,
  // and with the views, the panel and the last line on the lowest 346.
  const screen = { width: 390, height: 664, covered: { top: 52, right: 0, bottom: 346 } };

  for (const view of VIEWS) {
    it(`shows the whole car in the ${view.code} view`, () => {
      const [bay] = HALL.bays;
      const corners = cornersOf(carBox(bay.at));
      const orbit = orbitOf(view);
      const shot = orbitShot(bay, orbit);
      const free = { width: 390, height: 664 - 52 - 346 };
      const lens = Math.max(orbit.lensDeg, lensToFit(corners, shot, free.width / free.height));
      const camera = new PerspectiveCamera();
      applyLens(camera, lens, screen);

      const points = onCanvas(
        corners,
        { ...shot, lensDeg: lens },
        camera,
        screen.width,
        screen.height,
      );

      expect(points.every(({ x }) => x >= 0 && x <= free.width)).toBe(true);
      expect(points.every(({ y }) => y >= 52 && y <= 52 + free.height)).toBe(true);
    });
  }
});

describe('freePicture', () => {
  it('is as large as what the bar, a panel and what lies along the bottom leave free', () => {
    const covered = { top: 52, right: 400, bottom: 92 };

    expect(freePicture({ width: 1280, height: 664, covered })).toEqual({ width: 880, height: 520 });
  });
});

describe('freeInPicture', () => {
  it('gives the part of the canvas that no panel covers, in the coordinates of its picture', () => {
    // A panel 400 px wide on the right of 1280 px, a bar on the top 52 of 664 px, and 220 px high at the bottom.
    expect(
      freeInPicture({ width: 1280, height: 664, covered: { top: 52, right: 400, bottom: 220 } }),
    ).toEqual({
      top: 1 - 104 / 664,
      right: 1 - 800 / 1280,
      bottom: -1 + 440 / 664,
    });
  });

  it('leaves the car 40% of the width and a quarter of the height, however large the panels say they are', () => {
    expect(
      freeInPicture({ width: 1000, height: 500, covered: { top: 50, right: 900, bottom: 450 } }),
    ).toEqual({
      top: 1 - 100 / 500,
      right: 1 - 1200 / 1000,
      bottom: -1 + 650 / 500,
    });
  });
});
