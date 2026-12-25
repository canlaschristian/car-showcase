import { FrameClock } from './render/frame-loop';
import { ThreeShowroom } from './three-showroom';

describe('ThreeShowroom on a device without WebGL 2', () => {
  it('does not start, and nothing of it goes on listening to the page', () => {
    let listening = 0;
    const clock: FrameClock = {
      request: () => 1,
      cancel: () => undefined,
      onHidden: () => {
        listening++;
        return () => listening--;
      },
    };
    const painter = () => {
      throw new Error('no WebGL 2');
    };

    expect(() => new ThreeShowroom(document.createElement('canvas'), { clock, painter })).toThrow(
      'no WebGL 2',
    );
    expect(listening).toBe(0);
  });
});
