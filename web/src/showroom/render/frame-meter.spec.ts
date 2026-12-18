import { FrameMeter } from './frame-meter';

/** Gives the meter frames of these lengths, and collects what it reports. */
const measure = (meter: FrameMeter, ...frames: number[]) =>
  frames.map((ms) => meter.add(ms)).filter((second) => second !== null);
const times = (count: number, ms: number) => Array<number>(count).fill(ms);

describe('FrameMeter', () => {
  it('says nothing until the frames fill a second', () => {
    const meter = new FrameMeter();

    expect(measure(meter, ...times(62, 16))).toEqual([]);
    expect(measure(meter, 16)).toEqual([{ frameMs: 16, slowestFrameMs: 16 }]);
  });

  it('gives the middle frame time of that second, and the slowest', () => {
    const meter = new FrameMeter();

    const seconds = measure(meter, ...times(25, 12), ...times(25, 20), 200);

    expect(seconds).toEqual([{ frameMs: 20, slowestFrameMs: 200 }]);
  });

  it('starts every second afresh', () => {
    const meter = new FrameMeter();

    const seconds = measure(meter, ...times(63, 16), ...times(50, 20));

    expect(seconds).toEqual([
      { frameMs: 16, slowestFrameMs: 16 },
      { frameMs: 20, slowestFrameMs: 20 },
    ]);
  });

  it('leaves out a frame without a frame before it, because its time is unknown', () => {
    const meter = new FrameMeter();

    expect(measure(meter, 0, 0, 0, 500, 500)).toEqual([{ frameMs: 500, slowestFrameMs: 500 }]);
  });
});
