import { HallWalk } from './hall-walk';

/** Lets time pass in frames of a 60 Hz screen. */
function wait(walk: HallWalk, ms: number, frame = 1000 / 60): void {
  for (let passed = 0; passed < ms; passed += frame) {
    walk.advance(frame);
  }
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
    it('move the visitor at once', () => {
      walk.push(0.3);

      expect(walk.position).toBe(0.3);
      expect(walk.moving).toBe(true);
    });

    it('never take the visitor out of the hall', () => {
      walk.push(-2);
      expect(walk.position).toBe(0);

      walk.push(99);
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

    it('do not pull the camera away while the visitor is still scrolling', () => {
      walk.push(0.3);
      wait(walk, 100);
      walk.push(0.1);
      wait(walk, 100);

      expect(walk.position).toBeCloseTo(0.4, 12);
      expect(walk.moving).toBe(true);
    });

    it('stop a glide that is under way', () => {
      walk.step(1);
      wait(walk, 100);
      const reached = walk.position;

      walk.push(-0.05);

      expect(walk.position).toBeCloseTo(reached - 0.05, 12);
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
