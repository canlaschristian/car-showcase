import { Opening, OPENING } from './opening';

/** How long a light wall takes to fade up (light-wall.ts). */
const WALL_MS = 1100;

describe('Opening', () => {
  let opening: Opening;

  beforeEach(() => (opening = new Opening()));

  it('begins with a closed gate and a camera that stands on the street', () => {
    expect(opening.gate).toBe(0);
    expect(opening.glide).toBe(0);
    expect(opening.landed).toBe(false);
    expect(opening.untilWall(0)).toBe(OPENING.walls.from);
  });

  it('opens the gate before the camera comes to it', () => {
    let wide = 0;
    while (opening.glide < 0.95) {
      opening.advance(10);
      wide = opening.gate;
    }

    // The last 5% of 30 m are the 1.5 m before the gate.
    expect(wide).toBe(1);
  });

  it('gathers speed, is fast and lands softly', () => {
    const steps: number[] = [];
    let before = 0;
    opening.advance(OPENING.glide.from);
    for (let ms = OPENING.glide.from; ms < OPENING.glide.to; ms += 100) {
      opening.advance(100);
      steps.push(opening.glide - before);
      before = opening.glide;
    }

    expect(before).toBe(1);
    const fastest = Math.max(...steps);
    // Its fastest step comes within the first quarter, and no step jumps: the first is a small one.
    expect(steps.indexOf(fastest)).toBeLessThan(steps.length / 4);
    expect(steps[0]).toBeLessThan(fastest / 4);
    expect(steps.at(-1)).toBeLessThan(fastest / 40);
    // From the fastest step on, each is shorter than the one before.
    const landing = steps.slice(steps.indexOf(fastest));
    expect(landing.every((step, k) => k === 0 || step < landing[k - 1])).toBe(true);
  });

  it('lights the walls after the landing, one after another from the doors on', () => {
    opening.advance(OPENING.glide.to);

    expect(opening.landed).toBe(true);
    expect([opening.glide, opening.gate]).toEqual([1, 1]);
    expect([0, 1, 2, 3, 4].map((wall) => opening.untilWall(wall))).toEqual([
      200, 500, 800, 1100, 1400,
    ]);
  });

  it('takes 8 seconds in all for five cars', () => {
    expect(OPENING.walls.from + 4 * OPENING.walls.every + WALL_MS).toBe(8000);
  });

  it('stays at its end', () => {
    opening.advance(60_000);

    expect([opening.gate, opening.glide, opening.landed]).toEqual([1, 1, true]);
    expect(opening.untilWall(4)).toBe(0);
  });
});
