import { HallWalk } from './hall-walk';

const FRAME_MS = 1000 / 60;

/** Lets time pass in frames of a 60 Hz screen. */
function wait(walk: HallWalk, ms: number, frame = FRAME_MS): void {
  for (let passed = 0; passed < ms; passed += frame) {
    walk.advance(frame);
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

    it('let the camera glide on to the nearer position when the visitor stops', () => {
      walk.push(0.6);
      wait(walk, 2000);

      expect(walk.position).toBe(1);
      expect(walk.moving).toBe(false);
    });

    it('let it glide back when the position behind is nearer', () => {
      walk.push(0.4);
      wait(walk, 2000);

      expect(walk.position).toBe(0);
    });

    it('let the camera follow where the visitor scrolls, and not yet the nearer position', () => {
      walk.push(0.3);
      wait(walk, 100);
      walk.push(0.1);
      wait(walk, 100);

      // On the way to 0.4. Heading for 0, the nearer position, it would be back below 0.1 by now.
      expect(walk.position).toBeGreaterThan(0.1);
      expect(walk.advance(FRAME_MS)).toBe(true);
      expect(walk.position).toBeGreaterThan(0.1);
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
