import { Quality } from '../contract';
import { pixelRatioFor } from './drawing-size';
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

  it('learns nothing from one long stall, as when the computer did something else for some seconds', () => {
    expect(rule.add(3000, true)).toBeNull();
    expect(pass(10, 10)).toEqual([]);

    expect(rule.add(3000, true)).toBeNull();
    expect(pass(10, 10)).toEqual([]);
  });

  it('learns nothing from a stall that a late frame or two follow', () => {
    const levels = [1900, 40, 40, 16, 16].map((ms) => rule.add(ms, true));

    expect(levels).toEqual([null, null, null, null, null]);
    expect(pass(10, 16)).toEqual([]);
  });

  it('drops after five frames where every frame takes half a second', () => {
    const levels = [500, 500, 500, 500, 500].map((ms) => rule.add(ms, true));

    expect(levels).toEqual([null, null, null, null, 'medium']);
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

  it('goes back when no lower level is faster, and then leaves the level alone', () => {
    // A browser that saves the battery draws 30 frames a second, on every level.
    expect(pass(2, 33)).toEqual(['medium']);
    expect(pass(6.1, 33)).toEqual(['low']);

    expect(pass(2.1, 33)).toEqual(['high']);

    expect(pass(60, 33)).toEqual([]);
  });

  it('goes back from Low to Medium on a phone, which started there', () => {
    rule.startAt('medium');

    expect(pass(4.2, 33)).toEqual(['low', 'medium']);
    expect(pass(60, 33)).toEqual([]);
  });

  it('does not wake up again for the rest of the visit, also when the visitor wants it to choose', () => {
    expect(pass(11, 33)).toEqual(['medium', 'low', 'high']);

    rule.startAt('high');

    expect(pass(60, 33)).toEqual([]);
  });

  it('keeps a level that draws 45 frames a second, also when it is hardly faster than the one before', () => {
    expect(pass(2, 23)).toEqual(['medium']);

    expect(pass(60, 21.5)).toEqual([]);
  });

  it('tries Low too when Medium does not help, as on a laptop with 1920 × 1080 pixels at 60 Hz', () => {
    // A window that fills this screen has 1.8 million pixels, and Medium still draws 1.5 of them. All the time goes
    // into the pixels here, and a frame that is ready waits for the screen's next turn.
    const pixels = (level: Quality) => pixelRatioFor(1920, 950, 1, level) ** 2;
    const turn = 1000 / 60;
    const shown = (level: Quality) =>
      Math.ceil((30 * pixels(level)) / pixels('high') / turn) * turn;
    expect(['high', 'medium', 'low'].map((level) => Math.round(shown(level as Quality)))).toEqual([
      33, 33, 17,
    ]);

    let level: Quality = 'high';
    for (let ms = 0; ms < 60_000; ms += shown(level)) {
      level = rule.add(shown(level), true) ?? level;
    }

    expect(level).toBe('low');
  });

  it('starts afresh on another level, with none of the frames before', () => {
    pass(1.9, 50);

    rule.startAt('medium');

    expect(pass(1.9, 50)).toEqual([]);
    expect(pass(0.1, 50)).toEqual(['low']);
  });
});
