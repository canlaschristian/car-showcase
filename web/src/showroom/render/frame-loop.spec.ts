import { FrameLoop } from './frame-loop';
import { HandClock } from './hand-clock.testing';

describe('FrameLoop', () => {
  let clock: HandClock;
  /** For every frame that was drawn: the time since the frame before. */
  let frames: number[];
  let loop: FrameLoop;

  beforeEach(() => {
    clock = new HandClock();
    frames = [];
    loop = new FrameLoop((elapsedMs) => frames.push(elapsedMs), clock);
  });

  it('draws nothing while nothing changes, so that a still hall costs nothing', () => {
    clock.tick();
    clock.tick();

    expect(frames).toEqual([]);
    expect(clock.waiting).toBe(0);
  });

  it('draws one frame after a change, however often the change was reported', () => {
    loop.invalidate();
    loop.invalidate();
    loop.invalidate();

    clock.tick();
    clock.tick();

    expect(frames).toHaveLength(1);
    expect(clock.waiting).toBe(0);
  });

  it('draws frame after frame while something moves', () => {
    loop.keepRunning();

    clock.tick();
    clock.tick();
    clock.tick();

    expect(frames).toHaveLength(3);
  });

  it('comes to rest when the move has ended', () => {
    const ended = loop.keepRunning();
    clock.tick();

    ended();
    clock.tick();
    clock.tick();
    const drawn = frames.length;
    clock.tick();
    clock.tick();

    expect(drawn).toBeGreaterThan(0);
    expect(frames).toHaveLength(drawn);
    expect(clock.waiting).toBe(0);
  });

  it('keeps running until every move has ended, also when one ends twice', () => {
    const first = loop.keepRunning();
    loop.keepRunning();

    first();
    first();
    clock.tick();
    clock.tick();
    clock.tick();

    expect(frames).toHaveLength(3);
  });

  it('tells a frame how long the one before was on the screen', () => {
    loop.keepRunning();

    clock.tick(16);
    clock.tick(20);
    clock.tick(33);

    expect(frames).toEqual([0, 20, 33]);
  });

  it('does not count the time of a rest, or the next move would start with a jump', () => {
    loop.invalidate();
    clock.tick(16);
    clock.tick(5000);

    loop.invalidate();
    clock.tick(16);

    expect(frames).toEqual([0, 0]);
  });

  it('draws a change that was reported while a frame was drawn', () => {
    let reportOnce = true;
    loop = new FrameLoop(() => {
      frames.push(0);
      if (reportOnce) {
        reportOnce = false;
        loop.invalidate();
      }
    }, clock);

    loop.invalidate();
    clock.tick();
    clock.tick();
    clock.tick();

    expect(frames).toHaveLength(2);
  });

  it('draws nothing after it was stopped', () => {
    loop.invalidate();

    loop.stop();
    clock.tick();
    loop.invalidate();
    loop.keepRunning();
    clock.tick();

    expect(frames).toEqual([]);
    expect(clock.waiting).toBe(0);
  });
});
