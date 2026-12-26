import { Object3D } from 'three';
import { carPlace } from './car-view';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);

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
