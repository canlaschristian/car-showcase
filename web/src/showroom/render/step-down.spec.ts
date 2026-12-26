import { Quality } from '../contract';
import { pixelRatioFor } from './drawing-size';
import { StepDown } from './step-down';

describe('StepDown', () => {
  let rule: StepDown;

  /** Of the pixels of High, as in a large window on a sharp screen: 4 million, 1.5 million and 0.9 million. */
  const PIXELS: Record<Quality, number> = { high: 1, medium: 0.72, low: 0.44 };

  beforeEach(() => (rule = new StepDown('high', (level) => PIXELS[level])));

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

    expect(levels).toEqual([null, null, null, null, 'low']);
  });

  it('goes at once to the level whose frames should be in time, because a frame takes as long as it has pixels', () => {
    // 50 ms on High are about 36 on Medium and 22 on Low.
    expect(pass(2, 50)).toEqual(['low']);

    rule = new StepDown('high', (level) => PIXELS[level]);
    expect(pass(2, 30)).toEqual(['medium']);
  });

  it('tries Medium also where its frames should be a little late, because it has less glow as well', () => {
    expect(pass(2, 35)).toEqual(['medium']);
  });

  it('asks for the pixels when it needs them: a window may have another size by then', () => {
    let small = false;
    rule = new StepDown('high', (level) => (small && level === 'medium' ? 1 : PIXELS[level]));
    pass(1.9, 30);
    small = true;

    expect(pass(0.1, 30)).toEqual(['low']);
  });

  it('knows its level once the frames of a whole watch were in time, or once no level helps', () => {
    const known = [rule.settled];
    pass(1.9, 16);
    known.push(rule.settled);
    pass(0.2, 16);
    known.push(rule.settled);
    rule.startAt('high');
    known.push(rule.settled);
    pass(2, 33);
    known.push(rule.settled);
    pass(8.2, 33);
    known.push(rule.settled);

    expect(known).toEqual([false, false, true, false, false, true]);
  });

  it('knows its level on Low as well, whatever the frames say', () => {
    rule.startAt('low');
    pass(2.1, 50);

    expect(rule.settled).toBe(true);
  });

  it('counts no frame that was not steady: after a rest, or while a model came', () => {
    expect(pass(10, 30, false)).toEqual([]);
    expect(pass(1.9, 30)).toEqual([]);
    expect(pass(10, 30, false)).toEqual([]);
    expect(pass(0.1, 30)).toEqual(['medium']);
  });

  it('drops the next level five seconds later at the earliest, as long as each step helps', () => {
    expect(pass(2, 35)).toEqual(['medium']);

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

  it('goes back from Low to High at once too, when it came from there', () => {
    // Twenty frames a second on every level, as on a warm phone that saves its battery.
    expect(pass(2, 50)).toEqual(['low']);
    expect(pass(2.1, 50)).toEqual(['high']);

    expect(pass(60, 50)).toEqual([]);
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

  it('goes past a Medium that would not help, as on a laptop with 1920 × 1080 pixels at 60 Hz', () => {
    // A window that fills this screen has 1.8 million pixels, and Medium still draws 1.5 of them. All the time goes
    // into the pixels here, and a frame that is ready waits for the screen's next turn.
    const pixels = (level: Quality) => pixelRatioFor(1920, 950, 1, level) ** 2;
    const turn = 1000 / 60;
    const shown = (level: Quality) =>
      Math.ceil((30 * pixels(level)) / pixels('high') / turn) * turn;
    expect(['high', 'medium', 'low'].map((level) => Math.round(shown(level as Quality)))).toEqual([
      33, 33, 17,
    ]);

    rule = new StepDown('high', pixels);
    let level: Quality = 'high';
    const levels: Quality[] = [];
    for (let ms = 0; ms < 60_000; ms += shown(level)) {
      const next = rule.add(shown(level), true);
      if (next) {
        level = next;
        levels.push(next);
      }
    }

    expect(levels).toEqual(['low']);
  });

  it('starts afresh on another level, with none of the frames before', () => {
    pass(1.9, 50);

    rule.startAt('medium');

    expect(pass(1.9, 50)).toEqual([]);
    expect(pass(0.1, 50)).toEqual(['low']);
  });
});
