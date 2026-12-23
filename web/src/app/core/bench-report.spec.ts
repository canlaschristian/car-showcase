import { benchReport } from './bench-report';
import { BenchResults, FrameTimes } from './bench-tour';

const times: FrameTimes = {
  frames: 5512,
  medianMs: 5.58,
  slowestMs: 5.71,
  worstMs: 16.74,
  late: 14,
  perSecond: 179.12,
};
const results: BenchResults = {
  all: times,
  parts: [
    { part: 'Street', ...times, late: 0 },
    { part: '911 TURBO', ...times, worstMs: 133.3, late: 14 },
  ],
  loading: { ...times, slowestMs: 11.1, late: 3 },
  most: {
    drawCalls: { value: 143, where: 'Street' },
    triangles: { value: 375_546, where: 'Street' },
    graphicsMs: { value: 0.94, where: '911 TURBO, Front' },
  },
  slowest: [
    { ms: 133.3, where: '911 TURBO', afterMs: 17 },
    { ms: 16.74, where: '911 TURBO, Front', afterMs: 1240 },
  ],
  gaveUp: [],
};

describe('benchReport', () => {
  const lines = (from = results) => benchReport(from, ['On a test device.']).split('\n');

  it('writes the numbers as a table in plain text, which can be pasted anywhere', () => {
    expect(lines()).toEqual([
      'On a test device.',
      '',
      'ms                 median    5%  worst  late',
      'Street                5.6   5.7   16.7     0',
      '911 TURBO             5.6   5.7  133.3    14',
      'All                   5.6   5.7   16.7    14',
      'While a car loads     5.6  11.1   16.7     3',
      '',
      '5512 frames, 179.1 a second. 5%: the slowest 5% took at least so long. Late: the picture before showed once more.',
      'Most draw calls: 143 (Street).',
      'Most triangles: 375,546 (Street).',
      'Longest on the graphics card: 0.9 ms (911 TURBO, Front).',
      'Slowest frames, with the time since the tour set off for the stop: ' +
        '133.3 ms (911 TURBO, 0.0 s), 16.7 ms (911 TURBO, Front, 1.2 s).',
    ]);
  });

  it('fits the width of an upright phone, 46 letters of 12 px', () => {
    const table = lines().slice(2, 7);

    expect(Math.max(...table.map(({ length }) => length))).toBeLessThanOrEqual(46);
  });

  it('keeps the columns apart where a frame took seconds, as on a computer without a graphics card', () => {
    const slow = { ...times, medianMs: 450, slowestMs: 1116.6, worstMs: 12_345.6 };

    expect(lines({ ...results, parts: [{ part: '911 TURBO', ...slow }] })[3]).toBe(
      '911 TURBO           450.0  1117  12346    14',
    );
  });

  it('leaves out what this browser could not measure, and what did not happen', () => {
    const text = benchReport(
      { ...results, loading: null, most: { ...results.most, graphicsMs: null } },
      [],
    );

    expect(text).not.toContain('While a car loads');
    expect(text).not.toContain('graphics card');
  });

  it('says where the tour gave up waiting, because its numbers say less there', () => {
    expect(lines({ ...results, gaveUp: ['RX-7, Rear', 'R8'] }).at(-1)).toBe(
      'Went on before everything had come: RX-7, Rear; R8.',
    );
  });
});
