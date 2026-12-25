import { Object3D, Vector3 } from 'three';
import { CarView } from '../contract';
import { CarPlace, carPlace, carPose } from './car-view';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
const looks = (pose: ReturnType<typeof carPose>) =>
  round(new Vector3(0, 0, -1).applyQuaternion(pose.quaternion).toArray());

/** The first car of the hall: on the right, with its light wall behind it and its nose towards the doors. */
const right: CarPlace = {
  at: new Vector3(3.5, 0, -18),
  nose: new Vector3(0, 0, 1),
  out: new Vector3(-1, 0, 0),
};
/** The second car, on the left. */
const left: CarPlace = {
  at: new Vector3(-3.5, 0, -28),
  nose: new Vector3(0, 0, 1),
  out: new Vector3(1, 0, 0),
};
const side: CarView = {
  code: 'side',
  azimuthDeg: 0,
  elevationDeg: 0,
  distanceM: 7,
  targetHeightM: 1,
  fovDeg: 42,
  alongM: 0,
};

describe('carPose', () => {
  it('stands between the car and the middle of the hall at 0°, and looks straight at the light wall', () => {
    const pose = carPose(right, side);

    expect(round(pose.at.toArray())).toEqual([-3.5, 1, -18]);
    expect(looks(pose)).toEqual([1, 0, 0]);
  });

  it('turns towards the nose with a positive angle, on both sides of the hall', () => {
    const front = { ...side, azimuthDeg: 90 };
    const rear = { ...side, azimuthDeg: -90 };

    expect(round(carPose(right, front).at.toArray())).toEqual([3.5, 1, -11]);
    expect(round(carPose(left, front).at.toArray())).toEqual([-3.5, 1, -21]);
    expect(round(carPose(left, rear).at.toArray())).toEqual([-3.5, 1, -35]);
    expect(looks(carPose(left, rear))).toEqual([0, 0, 1]);
  });

  it('rises with the angle up, and still looks at the height of the view', () => {
    const top = { ...side, elevationDeg: 80, distanceM: 4.6, targetHeightM: 0.4 };

    const pose = carPose(right, top);

    expect(round(pose.at.toArray())).toEqual([2.701, 4.93, -18]);
    expect(looks(pose)).toEqual([0.174, -0.985, 0]);
  });

  it('keeps the distance of the view from the point it looks at', () => {
    const threeQuarter = { ...side, azimuthDeg: 34, elevationDeg: 5, distanceM: 7.4 };

    const pose = carPose(left, threeQuarter);

    expect(pose.at.distanceTo(new Vector3(-3.5, 1, -28))).toBeCloseTo(7.4, 6);
    expect(pose.at.z).toBeGreaterThan(-28);
  });

  it('takes the lens of the view', () => {
    expect(carPose(right, { ...side, fovDeg: 55 }).fovDeg).toBe(55);
  });

  it('counts the angles from the wall behind the car, however the hall is turned', () => {
    const turned: CarPlace = {
      at: new Vector3(0, 0, 0),
      nose: new Vector3(1, 0, 0),
      out: new Vector3(0, 0, 1),
    };

    expect(round(carPose(turned, side).at.toArray())).toEqual([0, 1, 7]);
    expect(round(carPose(turned, { ...side, azimuthDeg: 90 }).at.toArray())).toEqual([7, 1, 0]);
  });
});

describe('carPlace', () => {
  it('measures from the bay: out points from its light wall to the car, the nose where the bay points', () => {
    const hall = new Object3D();
    hall.rotation.y = Math.PI / 2;
    const bay = new Object3D();
    bay.position.set(3.5, 0, -18);
    const wall = new Object3D();
    wall.position.set(7.65, 0.5, -18);
    hall.add(bay, wall);
    hall.updateMatrixWorld();

    const place = carPlace(bay, wall);

    // Turned by 90°, the bay at (3.5, 0, -18) lies at (-18, 0, -3.5), and its wall further out at -7.65.
    expect(round(place.at.toArray())).toEqual([-18, 0, -3.5]);
    expect(round(place.nose.toArray())).toEqual([1, 0, 0]);
    expect(round(place.out.toArray())).toEqual([0, 0, 1]);
  });
});
