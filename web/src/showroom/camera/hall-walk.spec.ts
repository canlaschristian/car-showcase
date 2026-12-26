import { HallWalk } from './hall-walk';

const FRAME_MS = 1000 / 60;

/** Lets time pass in frames of a 60 Hz screen, while the visitor holds the picture or not. */
function wait(walk: HallWalk, ms: number, frame = FRAME_MS, held = false): void {
  for (let passed = 0; passed < ms; passed += frame) {
    walk.advance(frame, held);
  }
}

/** Turns the wheel: so many notches, each a quarter of the way to the next car, so far apart in time. */
function notches(walk: HallWalk, count: number, msApart: number): void {
  for (let notch = 0; notch < Math.abs(count); notch++) {
    walk.push(Math.sign(count) * 0.25);
    wait(walk, msApart);
  }
}

/** One swing of two fingers on a touchpad: it starts at once, dies away for 0.6 s and adds up to this many cars. */
function swing(walk: HallWalk, cars: number): void {
  const strengths = Array.from({ length: 36 }, (_, frame) => Math.exp(-frame / 9));
  const together = strengths.reduce((sum, strength) => sum + strength);
  for (const strength of strengths) {
    walk.push((cars * strength) / together);
    walk.advance(FRAME_MS);
  }
}

/** Where the camera is after each frame of a 60 Hz screen, until it stands still. */
function course(walk: HallWalk): number[] {
  const seen: number[] = [];
  for (let frame = 0; frame < 600 && walk.moving; frame++) {
    walk.advance(FRAME_MS);
    seen.push(walk.position);
  }
  return seen;
}

/** How far the camera went in each frame of a course that started at `from`. */
function steps(seen: number[], from: number): number[] {
  return seen.map((at, frame) => at - (frame === 0 ? from : seen[frame - 1]));
}

/** Where the camera is now, and after each frame of a 60 Hz screen for this long. */
function track(walk: HallWalk, ms: number): number[] {
  const seen = [walk.position];
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    walk.advance(FRAME_MS);
    seen.push(walk.position);
  }
  return seen;
}

/**
 * The largest change from one frame's step to the next, on a course that starts at rest. A camera that jumps
 * or stops dead shows it here.
 */
function largestJolt(seen: number[]): number {
  const moved = steps(seen.slice(1), seen[0]);
  return Math.max(
    ...moved.map((step, frame) => Math.abs(step - (frame === 0 ? 0 : moved[frame - 1]))),
  );
}

describe('HallWalk', () => {
  let walk: HallWalk;

  beforeEach(() => (walk = new HallWalk(5)));

  it('starts in the doorway and stands still', () => {
    expect(walk.position).toBe(0);
    expect(walk.moving).toBe(false);
    expect(walk.advance(16)).toBe(false);
  });

  it('passes by what it shows until it is almost there, and not while it stands', () => {
    const standing = walk.passes;
    const passing: number[] = [];
    const landing: number[] = [];

    walk.step(1);
    for (let frame = 0; frame < 600 && walk.moving; frame++) {
      (walk.passes ? passing : landing).push(walk.position);
      walk.advance(FRAME_MS);
    }

    expect(standing).toBe(false);
    expect(passing[0]).toBe(0);
    expect(passing.at(-1)).toBeLessThan(0.9);
    expect(landing[0]).toBeGreaterThanOrEqual(0.9);
    expect(landing.length).toBeGreaterThan(5);
  });

  describe('the wheel and the finger', () => {
    it('pull the camera along like a spring: it starts in the next frame, and nothing jumps', () => {
      walk.push(1);

      expect(walk.position).toBe(0);
      expect(walk.moving).toBe(true);
      const seen = course(walk);
      expect(seen[0]).toBeGreaterThan(0);
      // Its step changes by less than 0.03 from one frame to the next. A camera that jumped would change it by 1.
      expect(largestJolt([0, ...seen])).toBeLessThan(0.03);
    });

    it('get the camera up to full speed in about a seventh of a second, and let it land softly', () => {
      walk.push(1);

      const seen = course(walk);
      const moved = steps(seen, 0);
      const fastest = moved.indexOf(Math.max(...moved));
      expect((fastest + 1) * FRAME_MS).toBeGreaterThan(100);
      expect((fastest + 1) * FRAME_MS).toBeLessThan(200);
      // Slower in every frame after that. The last frame puts it exactly there.
      const landing = moved.slice(fastest, -1);
      expect(landing).toEqual([...landing].sort((a, b) => b - a));
      expect(Math.max(...seen)).toBe(1);
      // From one car to the next in about a second: then it is less than 2 cm from there.
      const there = seen.findIndex((at) => 1 - at < 0.002);
      expect((there + 1) * FRAME_MS).toBeGreaterThan(900);
      expect((there + 1) * FRAME_MS).toBeLessThan(1300);
      expect(seen.length * FRAME_MS).toBeLessThan(2000);
    });

    it('let it land without a last step that one could see', () => {
      walk.push(1);

      const moved = steps(course(walk), 0);
      // A position is 10 m. Half a millimetre is a quarter of a pixel on a wide screen, even 4 m away.
      expect(Math.abs(moved[moved.length - 1])).toBeLessThan(0.00005);
    });

    it('never take the visitor out of the hall', () => {
      walk.push(-2);
      expect(Math.min(...course(walk))).toBe(0);

      walk.push(99);
      const seen = course(walk);
      expect(Math.max(...seen)).toBe(5);
      expect(walk.position).toBe(5);
    });

    it('let the camera glide on to a car when the visitor stops between two of them', () => {
      walk.push(0.6);
      wait(walk, 2000);

      expect(walk.position).toBe(1);
      expect(walk.moving).toBe(false);
    });

    it('lead on to the next car, and back, with a single notch', () => {
      notches(walk, 1, 2000);
      expect(walk.position).toBe(1);

      notches(walk, -1, 2000);
      expect(walk.position).toBe(0);
    });

    it('go one car on with each notch of a wheel that is turned slowly', () => {
      notches(walk, 4, 250);
      wait(walk, 2000);

      expect(walk.position).toBe(4);
    });

    it('count quick notches as one movement, four of them for each car, the same forth and back', () => {
      notches(walk, 6, 60);
      wait(walk, 2000);
      expect(walk.position).toBe(2);

      walk.cutTo(5);
      notches(walk, -6, 60);
      wait(walk, 2000);
      expect(walk.position).toBe(3);
    });

    it.each([
      { cars: 0.3, reached: 1 },
      { cars: 0.7, reached: 1 },
      { cars: 0.85, reached: 1 },
      { cars: 1.1, reached: 1 },
      { cars: 1.6, reached: 2 },
    ])(
      'go $reached on with a swing on a touchpad that is $cars long, also when the camera is there first',
      ({ cars, reached }) => {
        swing(walk, cars);
        wait(walk, 2000);

        expect(walk.position).toBe(reached);
      },
    );

    it('add up over two swings on a touchpad', () => {
      swing(walk, 0.7);
      wait(walk, 400);
      swing(walk, 0.7);
      wait(walk, 2000);

      expect(walk.position).toBe(2);
    });

    it('move nothing when a hand only rests on the touchpad', () => {
      walk.push(0.03);
      wait(walk, 2000);

      expect(walk.position).toBe(0);
      expect(walk.moving).toBe(false);
    });

    it('go to the next car in their direction from a place between two of them', () => {
      walk.cutTo(1.5);
      walk.push(0.25);
      wait(walk, 2000);
      expect(walk.position).toBe(2);

      walk.cutTo(1.5);
      walk.push(-0.25);
      wait(walk, 2000);
      expect(walk.position).toBe(1);
    });

    it('let the camera follow where the visitor scrolls, and not yet the next position', () => {
      walk.push(0.3);
      wait(walk, 100);
      walk.push(0.1);
      wait(walk, 100);

      // On the way to 0.4. Heading for 1, the next position, it would be beyond 0.25 by now.
      expect(walk.position).toBeGreaterThan(0.1);
      expect(walk.advance(FRAME_MS)).toBe(true);
      expect(walk.position).toBeLessThan(0.25);
    });

    it('leave the camera under a finger that rests, and lead on as soon as it lets go', () => {
      walk.push(0.3);
      wait(walk, 1500, FRAME_MS, true);
      expect(walk.position).toBeCloseTo(0.3, 3);

      walk.push(0.2);
      wait(walk, 1500, FRAME_MS, true);
      expect(walk.position).toBeCloseTo(0.5, 3);

      walk.letGo();
      expect(walk.heading).toBe(1);

      wait(walk, 2000);
      expect(walk.position).toBe(1);
      expect(walk.moving).toBe(false);
    });

    it('go one car on with each of several quick flicks, and back with one the other way', () => {
      const flick = (by: number) => {
        walk.push(by);
        wait(walk, 80, FRAME_MS, true);
        walk.letGo();
        wait(walk, 90);
      };

      [0.2, 0.2, 0.2, 0.2].forEach(flick);
      expect(walk.heading).toBe(4);

      flick(-0.2);
      wait(walk, 2000);
      expect(walk.position).toBe(3);
    });

    it('lead nowhere when a finger lets go that has hardly moved', () => {
      walk.push(0.03);
      wait(walk, 80, FRAME_MS, true);
      walk.letGo();
      wait(walk, 2000);

      expect(walk.position).toBe(0);
      expect(walk.moving).toBe(false);
    });

    it('change where a glide that is under way ends, without a jump', () => {
      walk.step(1);
      const before = track(walk, 100);
      const reached = walk.position;

      walk.push(1);

      expect(walk.position).toBe(reached);
      const seen = [...before, ...course(walk)];
      expect(seen.at(-1)).toBe(2);
      expect(seen).toEqual([...seen].sort((a, b) => a - b));
      expect(largestJolt(seen)).toBeLessThan(0.03);
    });

    it('turn a glide round softly', () => {
      walk.step(1);
      const before = track(walk, 150);

      walk.push(-1);

      const seen = [...before, ...course(walk)];
      expect(seen.at(-1)).toBe(0);
      expect(Math.min(...seen)).toBe(0);
      expect(largestJolt(seen)).toBeLessThan(0.03);
    });
  });

  describe('an arrow key', () => {
    it('glides to the next position', () => {
      walk.step(1);

      expect(walk.moving).toBe(true);
      wait(walk, 2000);
      expect(walk.position).toBe(1);
      expect(walk.moving).toBe(false);
    });

    it('glides back to the position before', () => {
      walk.cutTo(3);

      walk.step(-1);
      wait(walk, 2000);

      expect(walk.position).toBe(2);
    });

    it('starts at once, without the pause that follows scrolling', () => {
      walk.step(1);
      walk.advance(16);

      expect(walk.position).toBeGreaterThan(0);
    });

    it('pressed twice quickly goes two positions on, in one move', () => {
      const seen: number[] = [];
      walk.step(1);
      walk.advance(16);
      walk.step(1);
      for (let frame = 0; frame < 200; frame++) {
        walk.advance(16);
        seen.push(walk.position);
      }

      expect(walk.position).toBe(2);
      expect(seen).toEqual([...seen].sort((a, b) => a - b));
    });

    it('held down goes from car to car, and never runs past several at once', () => {
      const headed: number[] = [];
      walk.step(1);
      // A keyboard repeats a held key about 30 times a second.
      for (let ms = 0; ms < 4000; ms += 32) {
        walk.step(1, true);
        headed.push(walk.heading - walk.position);
        walk.advance(32);
      }

      expect(Math.max(...headed)).toBeLessThan(1.2);
      expect(walk.position).toBeCloseTo(5);
    });

    it('held down turns round only once the camera has almost landed, and pressed anew at once', () => {
      walk.step(1);
      wait(walk, 100);

      walk.step(-1, true);
      expect(walk.heading).toBe(1);

      walk.step(-1);
      expect(walk.heading).toBe(0);
    });

    it('pressed in the middle of scrolling goes to the next whole position in its direction', () => {
      walk.push(0.3);
      walk.step(1);
      wait(walk, 2000);
      expect(walk.position).toBe(1);

      walk.push(0.7);
      walk.step(-1);
      wait(walk, 2000);
      expect(walk.position).toBe(1);

      walk.push(0.7);
      walk.step(1);
      wait(walk, 2000);
      expect(walk.position).toBe(2);
    });

    it('changes nothing at the end of the hall', () => {
      walk.cutTo(5);
      walk.step(1);

      expect(walk.moving).toBe(false);
      expect(walk.position).toBe(5);

      walk.cutTo(0);
      walk.step(-1);

      expect(walk.moving).toBe(false);
    });
  });

  describe('a cut', () => {
    it('puts the visitor there at once, and nothing moves afterwards', () => {
      walk.push(0.3);

      walk.cutTo(3);

      expect(walk.position).toBe(3);
      expect(walk.moving).toBe(false);
    });

    it('may end between two positions, because an address may name such a place', () => {
      walk.cutTo(1.5);
      wait(walk, 2000);

      expect(walk.position).toBe(1.5);
    });

    it('stays inside the hall', () => {
      walk.cutTo(12);

      expect(walk.position).toBe(5);
    });
  });

  describe('for a visitor who asked for less motion', () => {
    beforeEach(() => (walk.glides = false));

    it('stays while the visitor scrolls, and then wants to be a whole position on, at least the next', () => {
      walk.push(0.25);
      const whileScrolling = track(walk, 100);

      expect(whileScrolling.every((at) => at === 0)).toBe(true);
      expect(walk.jump).toBeNull();
      wait(walk, 100);
      expect(walk.jump).toBe(1);
      // The camera goes there behind a short fade, which the engine draws: the walk only says where to.
      expect(walk.position).toBe(0);
      expect(walk.moving).toBe(true);
    });

    it('goes as many whole positions on as the visitor scrolled', () => {
      walk.push(1.6);
      wait(walk, 200);

      expect(walk.jump).toBe(2);
    });

    it('wants the next position at once after an arrow key', () => {
      walk.step(1);

      expect(walk.jump).toBe(1);
    });

    it('stands still once the camera is there', () => {
      walk.step(1);
      walk.cutTo(walk.jump!);

      expect(walk.jump).toBeNull();
      expect(walk.moving).toBe(false);
    });

    it('wants nothing beyond the first position', () => {
      walk.push(-0.25);
      wait(walk, 200);

      expect(walk.jump).toBeNull();
      expect(walk.moving).toBe(false);
    });

    it('keeps a scroll that came before the camera got to where it jumped', () => {
      walk.step(1);
      walk.push(0.25);

      walk.landAt(1);
      wait(walk, 200);

      expect(walk.position).toBe(1);
      expect(walk.jump).toBe(2);
    });

    it('glides no further when the visitor asks for less motion on the way, and wants to be where it headed', () => {
      walk.glides = true;
      walk.step(1);
      wait(walk, 100);
      const there = walk.position;

      walk.glides = false;

      expect(walk.advance(16)).toBe(false);
      expect(walk.position).toBe(there);
      expect(walk.jump).toBe(1);
    });
  });

  it('says whether a frame has moved the visitor', () => {
    walk.step(1);

    expect(walk.advance(16)).toBe(true);
    wait(walk, 3000);
    expect(walk.advance(16)).toBe(false);
  });

  it('takes the same time on a fast and on a slow screen', () => {
    const slow = new HallWalk(5);
    walk.step(1);
    slow.step(1);

    wait(walk, 320, 8);
    wait(slow, 320, 32);

    expect(slow.position).toBeCloseTo(walk.position, 9);
    expect(walk.position).toBeGreaterThan(0.5);
    expect(walk.position).toBeLessThan(1);
  });

  it('is not thrown off by a very long frame, for example after the browser tab was hidden', () => {
    walk.step(1);
    walk.advance(60_000);

    expect(walk.position).toBe(1);
    expect(walk.moving).toBe(false);
  });
});
