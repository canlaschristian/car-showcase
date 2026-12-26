import { Vector3 } from 'three';
import { FIRST, HALL, SECOND, view } from './camera.testing';
import {
  alongTheHall,
  aroundTheCar,
  Course,
  fly,
  startsFastLandsSoftly,
  towardsShot,
} from './flight';
import { orbitOf, orbitShot } from './orbit';
import { Shot } from './shot';

const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
const atOf = (shot: Shot) => round(shot.at.toArray());

/** How far a shot moved: its eye, the point it looks at, or its lens, whichever changed most. */
const step = (one: Shot, other: Shot) =>
  Math.max(
    one.at.distanceTo(other.at),
    one.target.distanceTo(other.target),
    Math.abs(one.lensDeg - other.lensDeg) / 10,
  );

/** Every frame of a course at a screen of so many frames a second, the first one included. */
function frames(course: Course, hz: number): Shot[] {
  const shots = [course.shot];
  while (!course.done) {
    course.advance(1000 / hz);
    shots.push(course.shot);
  }
  return shots;
}

const threeQuarter = orbitOf(view('three-quarter'));
const top = orbitOf(view('top'));
const atFirst = orbitShot(FIRST, threeQuarter);
const atSecond = orbitShot(SECOND, threeQuarter);

describe('the move between two views of a car', () => {
  const path = aroundTheCar(FIRST, orbitOf(view('side')), orbitOf(view('front')));

  it('starts at the first view and ends at the second', () => {
    expect(atOf(path.shotAt(0))).toEqual(atOf(orbitShot(FIRST, orbitOf(view('side')))));
    expect(atOf(path.shotAt(1))).toEqual(atOf(orbitShot(FIRST, orbitOf(view('front')))));
  });

  it('goes around the car by blending the five numbers, and never through it', () => {
    const halfway = path.shotAt(0.5);
    const blended = orbitShot(FIRST, {
      azimuthDeg: 35,
      elevationDeg: 4.5,
      distanceM: 6.7,
      targetHeightM: 0.975,
      alongM: 0,
      lensDeg: 42,
    });

    expect(atOf(halfway)).toEqual(atOf(blended));
    expect(halfway.at.distanceTo(FIRST.at)).toBeGreaterThan(6);
  });

  it('stays below 5 m on its way down from the top view', () => {
    const down = aroundTheCar(FIRST, top, threeQuarter);

    const heights = Array.from({ length: 101 }, (_, k) => down.shotAt(k / 100).at.y);

    expect(Math.max(...heights)).toBeLessThanOrEqual(5.0001);
  });

  it('takes about 0.8 s', () => {
    expect(path.durationMs).toBe(800);
  });
});

describe('the move from one car to another', () => {
  const path = alongTheHall(atFirst, atSecond, HALL.middle);

  it('starts at the first car and ends at the second', () => {
    expect(atOf(path.shotAt(0))).toEqual(atOf(atFirst));
    expect(atOf(path.shotAt(1))).toEqual(atOf(atSecond));
    expect(round(path.shotAt(1).target.toArray())).toEqual(round(atSecond.target.toArray()));
  });

  it('backs off to the middle of the hall, travels, and turns in', () => {
    // The three-quarter view of the first car stands 2.6 m left of the middle, that of the second 2.6 m right.
    const across = [0.25, 0.5, 0.75].map((progress) => Math.abs(path.shotAt(progress).at.x));

    expect(across.every((x) => x < 1.5)).toBe(true);
    expect(path.shotAt(0.5).at.y).toBeCloseTo(HALL.eyeM, 0);
  });

  it('keeps the same speed along its way, so that only the timing makes it start fast and land softly', () => {
    const points = Array.from({ length: 21 }, (_, k) => path.shotAt(k / 20).at);
    const steps = points.slice(1).map((point, k) => point.distanceTo(points[k]));

    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
  });

  it('takes 1 to 1.2 s, the longer the farther', () => {
    const farther = alongTheHall(atFirst, orbitShot(HALL.bays[4], threeQuarter), HALL.middle);

    expect(path.durationMs).toBeGreaterThanOrEqual(1000);
    expect(farther.durationMs).toBeGreaterThan(path.durationMs);
    expect(farther.durationMs).toBeLessThanOrEqual(1200);
  });

  it('comes from the doorway along the hall and turns to the car', () => {
    const doorway: Shot = {
      at: new Vector3(0, 1.9, 0),
      target: new Vector3(0, 1.9, -30),
      lensDeg: 38,
    };

    const inward = alongTheHall(doorway, atSecond, HALL.middle);

    expect(Math.abs(inward.shotAt(0.5).at.x)).toBeLessThan(1.5);
    expect(inward.shotAt(0.5).lensDeg).toBeCloseTo(40, 5);
  });
});

describe('flying a path', () => {
  const path = alongTheHall(atFirst, atSecond, HALL.middle);

  it('starts fast and lands softly', () => {
    expect(startsFastLandsSoftly(0)).toBe(0);
    expect(startsFastLandsSoftly(1)).toBe(1);
    const shots = frames(fly(path), 60);
    const steps = shots.slice(1).map((shot, k) => step(shot, shots[k]));
    const average = steps.reduce((sum, one) => sum + one, 0) / steps.length;

    expect(steps[0]).toBeGreaterThan(2 * average);
    expect(steps.at(-1)).toBeLessThan(average / 20);
  });

  it('takes as long as its path says', () => {
    const shots = frames(fly(path), 100);

    expect(shots.length - 1).toBe(Math.ceil(path.durationMs / 10));
    expect(atOf(shots.at(-1)!)).toEqual(atOf(atSecond));
  });

  it('draws no frame that repeats the one before it, on a fast screen and a slow one', () => {
    for (const hz of [60, 179]) {
      const shots = frames(fly(path), hz);

      expect(shots.slice(1).every((shot, k) => step(shot, shots[k]) > 1e-6)).toBe(true);
    }
  });
});

describe('a move that a new destination interrupts', () => {
  /** Flies for a while, then takes the new path, and returns every frame. */
  function interrupted(afterMs: number, next: (from: Shot) => ReturnType<typeof alongTheHall>) {
    const first = fly(alongTheHall(atFirst, atSecond, HALL.middle));
    const shots = [first.shot];
    for (let ms = 0; ms < afterMs; ms += 1000 / 60) {
      first.advance(1000 / 60);
      shots.push(first.shot);
    }
    const before = shots.length;
    shots.push(...frames(fly(next(first.shot), first), 60).slice(1));
    return { shots, before };
  }

  it('goes on from where the camera is, without a jump, and keeps its speed', () => {
    for (const afterMs of [50, 300, 700]) {
      const { shots, before } = interrupted(afterMs, (from) =>
        alongTheHall(from, atFirst, HALL.middle),
      );
      const stepBefore = step(shots[before - 1], shots[before - 2]);
      const stepAfter = step(shots[before], shots[before - 1]);

      expect(stepAfter).toBeLessThan(1.5 * stepBefore + 0.01);
    }
  });

  it('turns back without whipping round: hardly faster than the old move or a new one', () => {
    const fastest = (shots: Shot[]) =>
      Math.max(...shots.slice(1).map((shot, k) => step(shot, shots[k])));
    const ratios = [150, 300, 500].map((afterMs) => {
      const { shots, before } = interrupted(afterMs, (from) =>
        alongTheHall(from, atFirst, HALL.middle),
      );
      const fresh = frames(fly(alongTheHall(shots[before - 1], atFirst, HALL.middle)), 60);
      // As fast as the old move was when it turned, or as the new one starts, whichever is faster.
      const speed = Math.max(step(shots[before - 1], shots[before - 2]), fastest(fresh));
      return fastest(shots.slice(before - 1)) / speed;
    });

    // Turning back, the camera slows down, turns and catches up with the new move, which starts at full speed
    // from where it turned. That costs a little speed, but no whip: a blend that starts slowly needs 75% more.
    expect(Math.max(...ratios)).toBeLessThan(1.3);
  });

  it('ends where the new destination is', () => {
    const { shots } = interrupted(300, (from) => alongTheHall(from, atFirst, HALL.middle));

    expect(atOf(shots.at(-1)!)).toEqual(atOf(atFirst));
  });

  it('arrives at its end as that is when it lands, and starts where it began', () => {
    const planned = atSecond;
    const now = {
      at: planned.at.clone().add(new Vector3(0.5, 0, -1)),
      target: planned.target.clone().add(new Vector3(0, 0.2, -1)),
      lensDeg: 55,
    };
    let end = planned;
    const course = towardsShot(
      fly(alongTheHall(atFirst, planned, HALL.middle)),
      planned,
      () => end,
    );
    const first = course.shot;
    // As when the page shows its panel in the first frame of the move, or a phone is turned.
    end = now;
    const shots = [first, course.shot];
    while (!course.done) {
      course.advance(1000 / 60);
      shots.push(course.shot);
    }

    expect(atOf(first)).toEqual(atOf(atFirst));
    expect(step(shots[1], first)).toBe(0);
    expect(atOf(shots.at(-1)!)).toEqual(atOf(now));
    expect(round(shots.at(-1)!.target.toArray())).toEqual(round(now.target.toArray()));
    expect(shots.at(-1)!.lensDeg).toBeCloseTo(55, 6);
  });

  it('keeps arriving at a lens that changes on the way, while the next move takes over', () => {
    // As at a car whose panel comes after the move began: the lens to arrive at grows from 42° to 60°.
    let fits = 42;
    const first = towardsShot(
      fly(alongTheHall(atFirst, atSecond, HALL.middle)),
      { ...atSecond, lensDeg: 42 },
      () => ({ ...atSecond, lensDeg: fits }),
    );
    const lenses = [first.shot.lensDeg];
    for (let frame = 0; frame < 20; frame++) {
      fits = Math.min(60, fits + 2);
      first.advance(1000 / 60);
      lenses.push(first.shot.lensDeg);
    }
    const shown = first.shot;
    const next = fly(alongTheHall(shown, atFirst, HALL.middle), first);
    next.advance(1000 / 60);
    lenses.push(next.shot.lensDeg);

    const [before, after] = [lenses[20] - lenses[19], lenses[21] - lenses[20]];
    expect(first.shot.lensDeg).toBeGreaterThan(42);
    // The old move goes on widening as it did, while the picture goes over to the new one: the lens does not turn
    // back at once, nor jump.
    expect(before).toBeGreaterThan(0);
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(1.5 * before);
  });

  it('ends at the right car after Next, Previous and Next in quick succession, in one move', () => {
    let course = fly(alongTheHall(atFirst, atSecond, HALL.middle));
    const shots = [course.shot];
    const run = (ms: number) => {
      for (let done = 0; done < ms && !course.done; done += 1000 / 60) {
        course.advance(1000 / 60);
        shots.push(course.shot);
      }
    };
    run(120);
    course = fly(alongTheHall(course.shot, atFirst, HALL.middle), course);
    run(120);
    course = fly(alongTheHall(course.shot, atSecond, HALL.middle), course);
    run(5000);
    const steps = shots.slice(1).map((shot, k) => step(shot, shots[k]));

    expect(atOf(shots.at(-1)!)).toEqual(atOf(atSecond));
    // The camera turns round twice, and is a little faster than at the start of a move for a few frames, but it
    // never jumps.
    expect(Math.max(...steps)).toBeLessThanOrEqual(steps[0] * 1.25);
  });
});
