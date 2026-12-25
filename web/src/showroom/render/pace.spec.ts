import { Pace } from './pace';

/** How far frames of these lengths move things on, one after another. */
const steps = (pace: Pace, ...frames: number[]) => frames.map((ms) => pace.stepOf(ms));

describe('Pace', () => {
  it('moves things on as long as a frame took', () => {
    expect(steps(new Pace(), 6, 17, 34, 100)).toEqual([6, 17, 34, 100]);
  });

  it('moves them on by 100 ms in a single late frame', () => {
    expect(steps(new Pace(), 17, 450, 17)).toEqual([17, 100, 17]);
  });

  it('holds nothing back on a computer whose every frame is late', () => {
    expect(steps(new Pace(), 150, 150, 160, 150)).toEqual([100, 150, 150, 150]);
  });

  it('begins a move with two short frames, whatever they took', () => {
    const pace = new Pace();
    pace.setOff();

    expect(steps(pace, 120, 90, 90)).toEqual([17, 17, 90]);
  });

  it('does not count a frame after a rest among them, because it only starts the clock', () => {
    const pace = new Pace();
    pace.setOff();

    expect(steps(pace, 0, 120, 0, 120, 60)).toEqual([0, 17, 0, 17, 60]);
  });
});
