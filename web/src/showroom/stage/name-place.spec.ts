import { MathUtils, Matrix4, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { quaternionOf, Shot } from '../camera/shot';
import { AS_DRAWN, NamedWall, NamePlace, placeName, SMALLEST_NAME } from './name-place';

/** The middle of the name: 30% of the wall's height below its top, as wall-pattern.ts draws it. */
const MIDDLE_M = 4.7 * 0.7;

/** A light wall of the hall, 8.8 × 4.7 m, with its foot at the origin and facing +Z. */
const wall = (
  name = { widthShare: 0.8, heightShare: 0.2 },
  matrixWorld = new Matrix4(),
): NamedWall => ({
  matrixWorld,
  widthM: 8.8,
  heightM: 4.7,
  name,
});

/** A camera in front of the wall that looks straight at it, at the height of the name. */
const straight = (x: number, distanceM: number, lensDeg = 42): Shot => ({
  at: new Vector3(x, MIDDLE_M, distanceM),
  target: new Vector3(x, MIDDLE_M, 0),
  lensDeg,
});

/** How far a straight camera sees to either side of where it looks, on the wall, in metres. */
const halfAcross = (distanceM: number, aspect: number, lensDeg = 42) =>
  Math.tan(MathUtils.degToRad(lensDeg) / 2) * aspect * distanceM;

/** Where the corners of a placed name land in the picture: from -1 to 1 across and up. */
function corners(named: NamedWall, place: NamePlace, shot: Shot, aspect: number): Vector3[] {
  const camera = new PerspectiveCamera(shot.lensDeg, aspect, 0.1, 100);
  camera.position.copy(shot.at);
  camera.quaternion.copy(quaternionOf(shot));
  camera.updateMatrixWorld();
  const halfWide = (named.name.widthShare * named.widthM * place.scale) / 2;
  const halfHigh = (named.name.heightShare * named.heightM * place.scale) / 2;
  return [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([across, up]) =>
    new Vector3(place.offsetM + across * halfWide, MIDDLE_M + up * halfHigh, 0)
      .applyMatrix4(named.matrixWorld)
      .project(camera),
  );
}

describe('placeName', () => {
  it('leaves the name as it was drawn where the picture shows all of it', () => {
    expect(placeName(wall(), straight(0, 12), 16 / 9)).toEqual(AS_DRAWN);
  });

  it('shrinks the name around its middle until it fits a narrow picture, such as that of an upright phone', () => {
    const shot = straight(0, 15);

    const place = placeName(wall(), shot, 0.5, 0);

    // The name is 7.04 m wide, and the picture shows 2 · 2.88 m of the wall.
    expect(place.scale).toBeCloseTo(halfAcross(15, 0.5) / 3.52, 4);
    expect(place.offsetM).toBeCloseTo(0, 6);
    for (const corner of corners(wall(), place, shot, 0.5)) {
      expect(Math.abs(corner.x)).toBeLessThanOrEqual(1 + 1e-4);
      expect(Math.abs(corner.y)).toBeLessThanOrEqual(1);
    }
  });

  it('leaves a margin around the name', () => {
    const shot = straight(0, 15);

    const place = placeName(wall(), shot, 0.5);

    expect(place.scale).toBeLessThan(placeName(wall(), shot, 0.5, 0).scale);
    for (const corner of corners(wall(), place, shot, 0.5)) {
      expect(Math.abs(corner.x)).toBeLessThan(0.97);
    }
  });

  it('moves the name towards the part of the wall that the picture shows, within the middle 80% of the wall', () => {
    // The picture shows the wall from 3.88 m left of its middle to 1.88 m right of it.
    const shot = straight(-1, 15);

    const place = placeName(wall(), shot, 0.5, 0);

    const right = -1 + halfAcross(15, 0.5);
    expect(place.scale).toBeCloseTo((right + 3.52) / 7.04, 4);
    expect(place.offsetM).toBeCloseTo((right - 3.52) / 2, 4);
    // Its left end stays 0.88 m from the end of the wall, as a name that is drawn as wide as it may be.
    expect(place.offsetM - place.scale * 3.52).toBeCloseTo(-3.52, 4);
  });

  it('shrinks the name to a quarter of its size where the picture shows only the end of its part of the wall, as the front view of a tablet does', () => {
    // The picture shows the wall from 7.38 m left of its middle to 1.62 m left of it.
    const shot = straight(-4.5, 15);

    const place = placeName(wall(), shot, 0.5, 0);

    const right = -4.5 + halfAcross(15, 0.5);
    expect(place.scale).toBeLessThan(0.3);
    expect(place.scale).toBeCloseTo((right + 3.52) / 7.04, 4);
    expect(place.offsetM).toBeCloseTo((right - 3.52) / 2, 4);
  });

  it('moves the name no further than the picture needs', () => {
    // A shorter name, 60% of the width, which fits a wide picture whole once it moves 0.45 m to the left.
    const named = wall({ widthShare: 0.6, heightShare: 0.2 });

    const place = placeName(named, straight(-6, 12), 16 / 9, 0);

    expect(place.scale).toBe(1);
    expect(place.offsetM).toBeCloseTo(-6 + halfAcross(12, 16 / 9) - 2.64, 4);
  });

  it('shrinks a name whose letters would reach out of the top of the picture', () => {
    // Letters 1.88 m high, in a narrow lens that sees 2.12 m up and down from 2 m above the floor.
    const named = wall({ widthShare: 0.8, heightShare: 0.4 });
    const shot = { at: new Vector3(0, 2, 12), target: new Vector3(0, 2, 0), lensDeg: 20 };

    const place = placeName(named, shot, 3, 0);

    const top = 2 + Math.tan(MathUtils.degToRad(10)) * 12;
    expect(place.scale).toBeCloseTo((top - MIDDLE_M) / 0.94, 4);
    expect(place.offsetM).toBeCloseTo(0, 6);
  });

  it(`leaves the name as it was drawn where it would have to be smaller than ${SMALLEST_NAME * 100}% of that, as on a wall seen from the side`, () => {
    // The picture shows only the last 0.4 m of the name's part of the wall.
    expect(placeName(wall(), straight(-6, 15), 0.5)).toEqual(AS_DRAWN);
  });

  it('leaves the name as it was drawn when its wall is behind the camera', () => {
    const away = {
      at: new Vector3(0, MIDDLE_M, -5),
      target: new Vector3(0, MIDDLE_M, -10),
      lensDeg: 42,
    };

    expect(placeName(wall(), away, 0.5)).toEqual(AS_DRAWN);
  });

  it('finds the wall where it stands in the hall, and moves the name along the wall’s own width', () => {
    // Wall_Bay_01: on the right of the hall, turned to face its middle, so that its own +X points to the doors.
    const point = new Object3D();
    point.position.set(7.65, 0, -18);
    point.rotation.y = -Math.PI / 2;
    point.updateMatrixWorld();
    const named = wall(undefined, point.matrixWorld);
    // 15 m in front of the wall, and 1 m towards the back of the hall: as straight(-1, 15) in the wall's own metres.
    const shot = {
      at: new Vector3(7.65 - 15, MIDDLE_M, -19),
      target: new Vector3(7.65, MIDDLE_M, -19),
      lensDeg: 42,
    };

    const place = placeName(named, shot, 0.5, 0);

    expect(place.scale).toBeCloseTo(placeName(wall(), straight(-1, 15), 0.5, 0).scale, 6);
    expect(place.offsetM).toBeCloseTo(placeName(wall(), straight(-1, 15), 0.5, 0).offsetM, 6);
    for (const corner of corners(named, place, shot, 0.5)) {
      expect(Math.abs(corner.x)).toBeLessThanOrEqual(1 + 1e-4);
    }
  });
});
