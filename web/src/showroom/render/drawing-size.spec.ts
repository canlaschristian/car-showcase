import { pixelRatioFor } from './drawing-size';

describe('pixelRatioFor', () => {
  // The expected ratios are worked out by hand from the table "Quality levels" in section 2.4 of PLAN.md.
  it.each([
    ['High on a desktop screen draws every pixel', 1920, 1080, 1, 'high', 1],
    ['High on a sharp phone screen stops at ratio 2', 390, 844, 3, 'high', 2],
    ['High on a sharp desktop screen stops at 4 million pixels', 1920, 1080, 2, 'high', 1.3889],
    ['High on a 4K screen goes below ratio 1 for that', 3840, 2160, 1, 'high', 0.6944],
    ['Medium on a tablet stops at 1.5 million pixels', 1024, 768, 2, 'medium', 1.3811],
    ['Low on a desktop screen stops at 0.9 million pixels', 1920, 1080, 1, 'low', 0.6588],
    ['Low on a sharp phone screen stops at ratio 1', 390, 844, 3, 'low', 1],
  ] as const)('%s', (_, width, height, deviceRatio, level, ratio) => {
    expect(pixelRatioFor(width, height, deviceRatio, level)).toBeCloseTo(ratio, 4);
  });
});
