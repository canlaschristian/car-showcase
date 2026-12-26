import { Box3, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { applyLens, cornersOf, freeInPicture, Screen } from './lens';
import { quaternionOf, Shot } from './shot';
import { StreetView } from './street-view';

/** The front as hall.glb has it, 30 m before the camera, which looks up a little. */
const FRONT = new Box3(new Vector3(-8.82, 0, 0.3), new Vector3(8.82, 12.15, 1.12));
const AT = new Vector3(0, 1.7, 30);
const UP_8_DEG = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (8 * Math.PI) / 180);

const screen = (width: number, height: number, bottom = 0): Screen => ({
  width,
  height,
  covered: { top: 0, right: 0, bottom },
});

describe('StreetView', () => {
  let street: StreetView;

  beforeEach(() => (street = new StreetView(AT, UP_8_DEG, FRONT, 38)));

  /** Where points of the scene are on the canvas, from -1 to 1 across and up. */
  const seen = (shot: Shot, on: Screen, points: Vector3[]) => {
    const camera = new PerspectiveCamera();
    camera.position.copy(shot.at);
    camera.quaternion.copy(quaternionOf(shot));
    applyLens(camera, shot.lensDeg, on);
    camera.updateMatrixWorld();
    return points.map((point) => point.clone().project(camera));
  };
  /** How much of the free height of the canvas the front takes, in CSS pixels. */
  const heightOf = (on: Screen) => {
    const [foot, top] = seen(street.shot(on), on, [
      new Vector3(0, 0, 1.12),
      new Vector3(0, 12.15, 1.12),
    ]);
    return ((top.y - foot.y) / 2) * on.height;
  };

  it('stands where the file says, with the lens of the hall, on a wide screen', () => {
    const shot = street.shot(screen(1920, 1080));

    expect(shot.at.toArray()).toEqual([0, 1.7, 30]);
    expect(shot.lensDeg).toBeCloseTo(38, 5);
  });

  it.each([
    ['a desktop', screen(1920, 1080)],
    ['a desktop with the headline', screen(1920, 1080, 260)],
    ['a square window', screen(900, 900, 220)],
    ['a tablet', screen(768, 1024, 240)],
    ['an upright phone', screen(390, 664, 260)],
    ['a small upright phone', screen(320, 568, 260)],
    ['a phone on its side', screen(844, 390, 100)],
  ])('shows the whole front on %s, from wherever the visitor looks', (_name, on) => {
    for (const [x, y] of [
      [0, 0],
      [-1, 1],
      [1, -1],
    ]) {
      street.lookFrom(x, y);
      street.settle();
      const free = freeInPicture(on);
      for (const corner of seen(street.shot(on), on, cornersOf(FRONT))) {
        expect(Math.abs(corner.x)).toBeLessThan(1);
        expect(corner.y).toBeLessThan(1);
        expect(corner.y).toBeGreaterThan(free.bottom);
      }
    }
  });

  it('fills an upright phone from side to side, and leaves 3% free on either side', () => {
    const phone = screen(390, 664, 260);

    const [left, right] = seen(street.shot(phone), phone, [
      new Vector3(-8.82, 6, 1.12),
      new Vector3(8.82, 6, 1.12),
    ]);

    expect((right.x - left.x) / 2).toBeCloseTo(0.94, 2);
  });

  it('keeps the front as large as it is when a panel moves it up', () => {
    expect(heightOf(screen(1920, 1080, 260))).toBeCloseTo(heightOf(screen(1920, 1080)), -1);
  });

  it('looks around: the camera goes to the side and up a little, and looks at the same point', () => {
    const on = screen(1920, 1080);
    const before = street.shot(on);

    street.lookFrom(1, 1);
    street.settle();
    const after = street.shot(on);

    expect(after.at.x).toBeCloseTo(1.5, 5);
    expect(after.at.y).toBeCloseTo(2, 5);
    expect(after.target.toArray()).toEqual(before.target.toArray());
    expect(after.lensDeg).toBe(before.lensDeg);
  });

  it('glides to where the visitor looks from, and rests there', () => {
    const on = screen(1920, 1080);
    street.lookFrom(1, 0);
    const places: number[] = [];

    let frames = 0;
    while (street.advance(16) && frames < 600) {
      places.push(street.shot(on).at.x);
      frames++;
    }

    expect(places[0]).toBeGreaterThan(0);
    expect(places[0]).toBeLessThan(0.15);
    expect(places.every((place, k) => k === 0 || place >= places[k - 1])).toBe(true);
    expect(places.at(-1)).toBeCloseTo(1.5, 5);
    expect(street.advance(16)).toBe(false);
  });

  it('goes no farther than its ends, however far a finger drags', () => {
    street.lookBy(-5, 0);
    street.lookBy(0.5, 0);
    street.settle();

    expect(street.shot(screen(390, 664)).at.x).toBeCloseTo(-0.75, 5);
  });
});
