import { Bays } from '../stage/bay';
import { Framing } from './framing';

/** What a page takes of the canvas with a panel on the right, in CSS pixels. */
const panel = { top: 0, right: 400, bottom: 0 };

describe('Framing', () => {
  let framing: Framing;

  beforeEach(() => {
    framing = new Framing(new Bays());
    framing.canvasSize = { width: 1280, height: 720 };
  });

  it('follows a panel as far in many short frames as in one long one', () => {
    const slow = new Framing(new Bays());
    framing.wanted = panel;
    slow.wanted = panel;

    slow.follow(60);
    for (let frame = 0; frame < 10; frame++) {
      framing.follow(6);
    }

    expect(slow.covered.right).toBeGreaterThan(100);
    expect(slow.covered.right).toBeLessThan(300);
    expect(framing.covered.right).toBeCloseTo(slow.covered.right, 6);
  });

  it('comes to rest where the panel wants it, and does not only come closer and closer', () => {
    framing.wanted = panel;
    let frames = 0;
    while (!framing.fitsThePage && frames < 1000) {
      framing.follow(16);
      frames++;
    }

    expect(framing.covered).toEqual(panel);
    // A second at most: 120 ms bring it two thirds of the way.
    expect(frames).toBeLessThan(60);
  });

  it('sees 45 degrees across in the hall on an upright phone, and 38 degrees up on a wide screen', () => {
    expect(framing.hallLens).toBe(38);

    framing.canvasSize = { width: 390, height: 844 };
    const up = Math.tan((framing.hallLens * Math.PI) / 360);

    expect((2 * Math.atan((up * 390) / 844) * 180) / Math.PI).toBeCloseTo(45, 6);
  });
});
