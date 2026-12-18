import { Vector3 } from 'three';
import { HallPath } from './hall-path';

const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The hall of the plan: five bays, the first on the right, 10 m apart. */
const path = (sides: (1 | -1)[] = [1, -1, 1, -1, 1]) =>
  new HallPath(
    {
      doors: new Vector3(0, 1.9, 0),
      first: new Vector3(0, 1.9, -6),
      last: new Vector3(0, 1.9, -6 - 10 * (sides.length - 1)),
    },
    sides,
  );
/** Where the camera looks at a position, as a direction in the hall. */
const looks = (way: HallPath, position: number) =>
  round(new Vector3(0, 0, -1).applyQuaternion(way.poseAt(position).quaternion).toArray());

describe('HallPath', () => {
  it('has a position for the doorway and one for every bay', () => {
    expect(path().last).toBe(5);
    expect(path([1, -1]).last).toBe(2);
  });

  it('stands in the doorway at position 0 and looks along the hall', () => {
    const pose = path().poseAt(0);

    expect(round(pose.at.toArray())).toEqual([0, 1.9, 0]);
    expect(pose.turnDeg).toBe(0);
    expect(looks(path(), 0)).toEqual([0, 0, -1]);
  });

  it('stands 12 m before each car, in the middle of the hall', () => {
    // The cars stand at 18, 28, 38, 48 and 58 m.
    expect([1, 2, 3, 4, 5].map((position) => round(path().poseAt(position).at.toArray()))).toEqual([
      [0, 1.9, -6],
      [0, 1.9, -16],
      [0, 1.9, -26],
      [0, 1.9, -36],
      [0, 1.9, -46],
    ]);
  });

  it('turns 16° towards the car: to the right for a bay on the right, to the left for one on the left', () => {
    const way = path();

    expect([1, 2, 3, 4, 5].map((position) => way.poseAt(position).turnDeg)).toEqual([
      -16, 16, -16, 16, -16,
    ]);
    // +X is to the right of somebody who walks in.
    expect(looks(way, 1)).toEqual([0.276, 0, -0.961]);
    expect(looks(way, 2)).toEqual([-0.276, 0, -0.961]);
  });

  it('is between two places, and between their turns, while the visitor is between two positions', () => {
    const way = path();

    expect(round(way.poseAt(0.5).at.toArray())).toEqual([0, 1.9, -3]);
    expect(way.poseAt(0.5).turnDeg).toBe(-8);
    expect(round(way.poseAt(1.25).at.toArray())).toEqual([0, 1.9, -8.5]);
    expect(way.poseAt(1.25).turnDeg).toBe(-8);
    expect(way.poseAt(1.5).turnDeg).toBe(0);
  });

  it('keeps the eye level', () => {
    const way = path();

    for (const position of [0, 0.7, 1, 2.5, 5]) {
      expect(looks(way, position)[1], `position ${position}`).toBe(0);
    }
  });

  it('finds the position of a place, and the place of that position again', () => {
    const way = path();

    for (let position = 0; position <= 5; position += 0.125) {
      expect(way.positionOf(way.poseAt(position).at), `position ${position}`).toBeCloseTo(
        position,
        9,
      );
    }
  });

  it('takes the nearest point of the path for a place beside it', () => {
    const way = path();

    expect(way.positionOf(new Vector3(3, 0.5, -16))).toBeCloseTo(2, 9);
    expect(way.positionOf(new Vector3(-2, 4, -3))).toBeCloseTo(0.5, 9);
  });

  it('does not go beyond the doorway or the last car', () => {
    const way = path();

    expect(way.clamp(-0.4)).toBe(0);
    expect(way.clamp(7.3)).toBe(5);
    expect(way.clamp(2.5)).toBe(2.5);
    expect(round(way.poseAt(9).at.toArray())).toEqual([0, 1.9, -46]);
    expect(way.positionOf(new Vector3(0, 1.9, 30))).toBe(0);
    expect(way.positionOf(new Vector3(0, 1.9, -90))).toBe(5);
  });

  it('works in a hall with a single bay, where the first car is also the last', () => {
    const way = path([-1]);

    expect(way.last).toBe(1);
    expect(round(way.poseAt(1).at.toArray())).toEqual([0, 1.9, -6]);
    expect(way.poseAt(1).turnDeg).toBe(16);
    expect(way.positionOf(new Vector3(0, 1.9, -3))).toBeCloseTo(0.5, 9);
  });

  it('works in a hall without bays, where the doorway is the only place', () => {
    const way = path([]);

    expect(way.last).toBe(0);
    expect(round(way.poseAt(1).at.toArray())).toEqual([0, 1.9, 0]);
    expect(way.positionOf(new Vector3(0, 1.9, -3))).toBe(0);
  });

  it('looks along the hall, whatever direction the hall has in its file', () => {
    // A hall that runs towards +X.
    const way = new HallPath(
      {
        doors: new Vector3(0, 1.9, 0),
        first: new Vector3(6, 1.9, 0),
        last: new Vector3(46, 1.9, 0),
      },
      [1, -1, 1, -1, 1],
    );

    expect(looks(way, 0)).toEqual([1, 0, 0]);
  });
});
