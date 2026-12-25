import { Vector3 } from 'three';
import { CarView } from '../contract';
import { HALL, VIEWS_IN_BAYS } from './camera.testing';
import { alongTheHall, aroundTheCar, Path } from './flight';
import { HallPath } from './hall-path';
import { LIMITS, Orbit, orbitOf, orbitShot, turned } from './orbit';
import { Shot } from './shot';

/** The camera keeps at least this far from everything, in metres. Its picture begins 0.1 m before it. */
const CLEARANCE = 0.3;

/**
 * What the camera must never enter, with the numbers of hall.py (hall/v3) and the largest of the five cars. In
 * the scene the doors are at z = 0 and the hall lies towards -z.
 */
const SOLID = {
  /** The light walls stand 0.35 m before the brick, which stands 8 m from the middle; the columns stand behind them. */
  side: HALL.halfWidthM - 0.35,
  /** The knee braces of the steel frames begin 6.2 m above the floor, the trusses 7.3 m. */
  ceiling: 6.2,
  /** The glass gate in the front is 8 m wide and 4.8 m high, and the front 0.6 m deep. */
  gate: { halfWidth: 4, height: 4.8, depth: 0.6 },
  /** The Audi R8 with its mirrors is 2.03 m wide, the BMW 1.37 m high, the Audi 4.43 m long. */
  car: { halfWidth: 1.05, height: 1.45, halfLength: 2.35 },
};

/** What a point of the camera's way touches, or null when it is clear of everything. */
function touches(point: Vector3): string | null {
  const { x, y, z } = point;
  const depth = -z;
  if (y < CLEARANCE) return 'the floor';
  if (y > SOLID.ceiling - CLEARANCE) return 'the ceiling';
  if (Math.abs(x) > SOLID.side - CLEARANCE) return 'a wall or a column';
  if (depth > HALL.lengthM - CLEARANCE) return 'the end wall';
  if (depth < 0) return 'the street';
  if (
    depth < SOLID.gate.depth &&
    (Math.abs(x) > SOLID.gate.halfWidth - CLEARANCE || y > SOLID.gate.height - CLEARANCE)
  ) {
    return 'the front';
  }
  for (const [index, bay] of HALL.bays.entries()) {
    const { halfWidth, height, halfLength } = SOLID.car;
    if (
      Math.abs(x - bay.at.x) < halfWidth + CLEARANCE &&
      y < height + CLEARANCE &&
      Math.abs(z - bay.at.z) < halfLength + CLEARANCE
    ) {
      return `the car in bay ${index + 1}`;
    }
  }
  return null;
}

/** The first point of 200 on a path that touches something, described. */
function firstTouch(name: string, path: Path): string | null {
  for (let k = 0; k < 200; k++) {
    const point = path.shotAt(k / 199).at;
    const touched = touches(point);
    if (touched) {
      return `${name} touches ${touched} at ${point.toArray().map((n) => n.toFixed(2))}`;
    }
  }
  return null;
}

const walk = new HallPath(
  { doors: new Vector3(0, 1.9, 0), first: new Vector3(0, 1.9, -6), last: new Vector3(0, 1.9, -46) },
  HALL.bays.map((bay) => bay.side),
);
/** A shot of the hall walk: it looks 30 m ahead, as the camera is turned there. */
const hallShot = (position: number): Shot => {
  const pose = walk.poseAt(position);
  const ahead = new Vector3(0, 0, -30).applyQuaternion(pose.quaternion);
  return { at: pose.at, target: pose.at.clone().add(ahead), lensDeg: 38 };
};

/** All that a view of a car can show: one of the wheels looks at both of them or at the front one. */
const orbitsOf = (view: CarView): { name: string; orbit: Orbit }[] => [
  { name: view.code, orbit: orbitOf(view) },
  ...(view.alongM > 0
    ? [{ name: `${view.code} (front wheel)`, orbit: { ...orbitOf(view), alongM: view.alongM } }]
    : []),
];

const places: { name: string; shot: Shot; bay: number | null; orbit: Orbit | null }[] = [
  ...[0, 1, 2, 3, 4, 5].map((position) => ({
    name: `hall position ${position}`,
    shot: hallShot(position),
    bay: null,
    orbit: null,
  })),
  ...HALL.bays.flatMap((bay, index) =>
    VIEWS_IN_BAYS[index].flatMap(orbitsOf).map(({ name, orbit }) => ({
      name: `the ${name} view of the car in bay ${index + 1}`,
      shot: orbitShot(bay, orbit),
      bay: index,
      orbit,
    })),
  ),
];

describe('the camera in the hall', () => {
  it('stands clear of everything at every place', () => {
    const touched = places.map(
      ({ name, shot }) => touches(shot.at) && `${name}: ${touches(shot.at)}`,
    );

    expect(touched.filter(Boolean)).toEqual([]);
  });

  it('stays clear on 200 points of every path between two places', () => {
    const touched: string[] = [];
    let paths = 0;
    for (const from of places) {
      for (const to of places) {
        if (from === to) continue;
        const sameCar = from.bay !== null && from.bay === to.bay;
        const path =
          sameCar && from.orbit && to.orbit
            ? aroundTheCar(HALL.bays[from.bay!], from.orbit, to.orbit)
            : alongTheHall(from.shot, to.shot, HALL.middle);
        paths++;
        const touch = firstTouch(`${from.name} to ${to.name}`, path);
        if (touch) touched.push(touch);
      }
    }

    // 6 stops of the walk, and 7 orbits of each of the 5 cars.
    expect(paths).toBe(41 * 40);
    expect(touched).toEqual([]);
  });

  it('stays clear on 200 points of the walk from the doors to the last car', () => {
    const along: Path = { durationMs: 0, shotAt: (share) => hallShot(share * 5) };

    expect(firstTouch('the walk', along)).toBeNull();
  });

  it('stays clear wherever the visitor turns a car by hand, at every distance of its views', () => {
    const touched: string[] = [];
    for (const [index, bay] of HALL.bays.entries()) {
      for (const { name, orbit } of VIEWS_IN_BAYS[index].flatMap(orbitsOf)) {
        for (let around = -LIMITS.aroundDeg - 20; around <= LIMITS.aroundDeg + 20; around += 5) {
          for (let up = -10; up <= 90; up += 2.5) {
            const point = orbitShot(bay, turned(orbit, around, up)).at;
            const touch = touches(point);
            if (touch)
              touched.push(`bay ${index + 1}, ${name} turned to ${around}°, ${up}°: ${touch}`);
          }
        }
      }
    }

    expect(touched).toEqual([]);
  });

  // Each bay by itself, because these are many paths for the time that a test has.
  it.each(HALL.bays.map((bay, index) => ({ bay, index, car: `the car in bay ${index + 1}` })))(
    'stays clear on 200 points of every path from $car when the visitor turned it by hand',
    ({ bay, index, car }) => {
      const touched: string[] = [];
      let paths = 0;
      for (const { name, orbit } of VIEWS_IN_BAYS[index].flatMap(orbitsOf)) {
        for (let around = -LIMITS.aroundDeg; around <= LIMITS.aroundDeg; around += 20) {
          for (const up of [LIMITS.lowestDeg, 20, 45, LIMITS.highestDeg]) {
            const start = turned(orbit, around, up);
            const from = orbitShot(bay, start);
            for (const to of places) {
              // As the engine flies: around the car to one of its own views, and along the hall to anywhere else.
              const path =
                to.bay === index && to.orbit
                  ? aroundTheCar(bay, start, to.orbit)
                  : alongTheHall(from, to.shot, HALL.middle);
              paths++;
              const touch = firstTouch(
                `${car}, ${name} turned to ${around}°, ${up}°, to ${to.name}`,
                path,
              );
              if (touch) touched.push(touch);
            }
          }
        }
      }

      // 7 orbits, 11 directions around and 4 heights, to each of the 41 places.
      expect(paths).toBe(7 * 11 * 4 * 41);
      expect(touched).toEqual([]);
    },
  );

  it('never rises above 5 m while the visitor turns a car', () => {
    const heights = VIEWS_IN_BAYS.flat().flatMap((view) =>
      [3, 30, 60, 80, 90].map((up) => orbitShot(HALL.bays[0], turned(orbitOf(view), 0, up)).at.y),
    );

    expect(Math.max(...heights)).toBeLessThanOrEqual(LIMITS.ceilingM + 1e-9);
  });
});
