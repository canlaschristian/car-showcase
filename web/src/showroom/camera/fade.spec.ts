import { Fade } from './fade';

describe('Fade', () => {
  let fade: Fade;
  let mayMove: boolean;
  let moves: number;
  /** How bright the picture is after each of these frames. */
  const brightness = (...frames: number[]) =>
    frames.map((ms) => {
      fade.advance(ms, { mayMove: () => mayMove, move: () => moves++ });
      return Number(fade.brightness.toFixed(3));
    });

  beforeEach(() => {
    fade = new Fade();
    mayMove = true;
    moves = 0;
  });

  it('fades the picture down, moves the camera in the dark, and fades it up again', () => {
    fade.begin();

    expect(brightness(75)).toEqual([0.5]);
    expect(moves).toBe(0);
    expect(brightness(75)).toEqual([0]);
    expect(moves).toBe(1);
    expect(brightness(75, 75)).toEqual([0.5, 1]);
    expect(fade.runs).toBe(false);
  });

  it('waits in the dark until the camera may move, and then loses no time', () => {
    mayMove = false;
    fade.begin();

    expect(brightness(150, 400, 400)).toEqual([0, 0, 0]);
    expect(fade.isDark).toBe(true);
    expect(moves).toBe(0);

    mayMove = true;

    expect(brightness(15)).toEqual([0.1]);
    expect(moves).toBe(1);
  });

  it('needs no second cut while it still fades down', () => {
    fade.begin();
    brightness(90);
    fade.begin();

    expect(brightness(60)).toEqual([0]);
    expect(moves).toBe(1);
  });

  it('goes down from as bright as the picture is when the next cut comes while it fades up', () => {
    fade.begin();

    expect(brightness(150, 60)).toEqual([0, 0.4]);

    fade.begin();

    expect(fade.isDown).toBe(true);
    expect(brightness(30, 30)).toEqual([0.2, 0]);
    expect(moves).toBe(2);
  });
});
