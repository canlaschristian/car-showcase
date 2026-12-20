import { fitName } from './wall-pattern';

/** A wall of 8.8 × 4.7 m, drawn 1024 pixels wide. */
const WALL = { width: 1024, height: 547 };

/**
 * The widths of a wide, heavy typeface, nearly as the canvas measures them: each letter about as wide as the
 * type is high, a W wider, and a little more or less than in step with the size, as real type is.
 */
const typeface = (text: string) => (sizePx: number) =>
  [...text].reduce((sum, letter) => sum + (letter === 'W' ? 1.3 : letter === ' ' ? 0.3 : 0.95), 0) *
  sizePx *
  (1 + sizePx / 20_000);

describe('fitName', () => {
  it('gives a short name the largest type, which stops at 30% of the height of the wall', () => {
    const size = fitName(typeface('M3'), WALL);

    expect(size).toBeCloseTo(547 * 0.3, 5);
  });

  it('makes a long name smaller, so that it takes at most 80% of the width', () => {
    const integrale = typeface('INTEGRALE');

    const size = fitName(integrale, WALL);

    expect(size).toBeLessThan(fitName(typeface('M3'), WALL));
    expect(integrale(size)).toBeLessThanOrEqual(1024 * 0.8);
    expect(integrale(size)).toBeGreaterThan(1024 * 0.79);
  });

  it('fits any name of up to 16 characters, even of the widest letter', () => {
    const widest = typeface('WWWWWWWWWWWWWWWW');

    const size = fitName(widest, WALL);

    expect(widest(size)).toBeLessThanOrEqual(1024 * 0.8);
    expect(size).toBeGreaterThan(30);
  });

  it('measures again, because type does not grow exactly in step with its size', () => {
    const measured: number[] = [];
    const name = typeface('911 TURBO S');

    fitName((size) => {
      measured.push(size);
      return name(size);
    }, WALL);

    expect(measured.length).toBeGreaterThan(1);
  });

  it('gives an empty name the largest type, and nothing breaks', () => {
    expect(fitName(() => 0, WALL)).toBeCloseTo(547 * 0.3, 5);
  });
});
