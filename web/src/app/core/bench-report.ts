import { BenchResults, FrameTimes, Most } from './bench-tour';

/** One line of the table. The widths fit it on an upright phone. */
const row = (name: string, median: string, slowest: string, worst: string, late: string) =>
  name.padEnd(17) + median.padStart(8) + slowest.padStart(6) + worst.padStart(7) + late.padStart(6);

/** From a second on without a decimal, so that the longest leaves a space before it. */
const time = (ms: number) => ms.toFixed(ms < 1000 ? 1 : 0);

const rowOf = (name: string, { medianMs, slowestMs, worstMs, late }: FrameTimes) =>
  row(name, time(medianMs), time(slowestMs), time(worstMs), String(late));

/**
 * The numbers of a ?bench tour in plain text, which a visitor can copy from a phone and paste anywhere.
 *
 * @param about What was measured: when, which version, on which level and device. One line each.
 */
export function benchReport(results: BenchResults, about: readonly string[]): string {
  const { all, parts, loading, most, slowest, gaveUp } = results;
  const mostOf = (what: string, found: Most | null, words: (value: number) => string) =>
    found ? [`${what}: ${words(found.value)} (${found.where}).`] : [];
  const count = (value: number) => value.toLocaleString('en-US');
  return [
    ...about,
    '',
    row('ms', 'median', '5%', 'worst', 'late'),
    ...parts.map((part) => rowOf(part.part, part)),
    rowOf('All', all),
    ...(loading ? [rowOf('While a car loads', loading)] : []),
    '',
    `${all.frames} frames, ${all.perSecond.toFixed(1)} a second. 5%: the slowest 5% took at least so long. ` +
      'Late: the picture before showed once more.',
    ...mostOf('Most draw calls', most.drawCalls, count),
    ...mostOf('Most triangles', most.triangles, count),
    ...mostOf('Longest on the graphics card', most.graphicsMs, (value) => `${value.toFixed(1)} ms`),
    'Slowest frames, with the time since the tour set off for the stop: ' +
      slowest
        .map(
          ({ ms, where, afterMs }) => `${time(ms)} ms (${where}, ${(afterMs / 1000).toFixed(1)} s)`,
        )
        .join(', ') +
      '.',
    ...(gaveUp.length > 0 ? [`Went on before everything had come: ${gaveUp.join('; ')}.`] : []),
  ].join('\n');
}
