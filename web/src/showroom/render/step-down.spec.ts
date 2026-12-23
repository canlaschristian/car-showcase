import { Quality } from '../contract';
import { StepDown } from './step-down';

describe('StepDown', () => {
  let rule: StepDown;

  beforeEach(() => (rule = new StepDown('high')));

  /** Lets steady frames of this length pass for so long, and returns the levels that they led to. */
  const pass = (seconds: number, frameMs: number, steady = true): Quality[] => {
    const levels: Quality[] = [];
    for (let ms = 0; ms < seconds * 1000 - 0.001; ms += frameMs) {
      const level = rule.add(frameMs, steady);
      if (level) {
        levels.push(level);
      }
    }
    return levels;
  };

  it('drops one level when the median frame of two seconds takes longer than 22 ms', () => {
    expect(pass(1.9, 25)).toEqual([]);
    expect(pass(0.1, 25)).toEqual(['medium']);
  });

  it('stays where 45 frames a second are drawn', () => {
    expect(pass(30, 22)).toEqual([]);
  });

  it('takes the middle frame, so that a few long ones do not count', () => {
    for (let second = 0; second < 10; second++) {
      expect(pass(0.5, 100)).toEqual([]);
      expect(pass(0.5, 10)).toEqual([]);
    }
  });

  it('counts no frame that was not steady: after a rest, or while a model came', () => {
    expect(pass(10, 50, false)).toEqual([]);
    expect(pass(1.9, 50)).toEqual([]);
    expect(pass(10, 50, false)).toEqual([]);
    expect(pass(0.1, 50)).toEqual(['medium']);
  });

  it('drops the next level five seconds later at the earliest, as long as each step helps', () => {
    expect(pass(2, 50)).toEqual(['medium']);

    expect(pass(4.9, 30)).toEqual([]);
    expect(pass(1.2, 30)).toEqual(['low']);
  });

  it('has no level below Low', () => {
    rule.startAt('low');

    expect(pass(60, 50)).toEqual([]);
  });

  it('goes back when the lower level is not faster, and then leaves the level alone', () => {
    // A browser that saves the battery draws 30 frames a second, on every level.
    expect(pass(2, 33)).toEqual(['medium']);

    expect(pass(2.1, 33)).toEqual(['high']);

    expect(pass(60, 33)).toEqual([]);
  });

  it('does not wake up again for the rest of the visit, also when the visitor wants it to choose', () => {
    pass(2, 33);
    pass(2.1, 33);

    rule.startAt('high');

    expect(pass(60, 33)).toEqual([]);
  });

  it('starts afresh on another level, with none of the frames before', () => {
    pass(1.9, 50);

    rule.startAt('medium');

    expect(pass(1.9, 50)).toEqual([]);
    expect(pass(0.1, 50)).toEqual(['low']);
  });
});
