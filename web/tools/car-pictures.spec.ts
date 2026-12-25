import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { carPicture, HALL_PICTURE } from '../src/app/data/car-pictures';

interface Named {
  code: string;
}

const seed = new URL('../../api/src/Showroom.Api/Data/Seed/', import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, seed), 'utf8'));

/** The address of the picture of every car in the hall, in every paint that it comes in. */
function pictures(): string[] {
  const groups: { code: string; options: Named[] }[] = read('option-groups.json');
  const paints = groups.find(({ code }) => code === 'paint')?.options.map(({ code }) => code);
  return readdirSync(new URL('cars/', seed))
    .map((file): { slug: string; isPublished: boolean; options: Named[] } => read(`cars/${file}`))
    .filter(({ isPublished }) => isPublished)
    .flatMap(({ slug, options }) =>
      options
        .filter(({ code }) => paints?.includes(code))
        .map(({ code }) => carPicture(slug, code)),
    );
}

/** A file of the page by its address. */
const file = (address: string) => new URL(`../public${address}`, import.meta.url);

describe('the pictures of the cars', () => {
  const all = [...pictures(), HALL_PICTURE];

  it('show every car of the hall in each of its paints, and the hall itself', () => {
    const missing = all.filter((address) => !existsSync(file(address)));
    const [version] = /v\d+/.exec(HALL_PICTURE)!;

    expect(all.length).toBeGreaterThan(1);
    expect(
      missing,
      `Start the page with "npm start --prefix web", then take them with "node e2e/car-pictures.mjs ${version}".`,
    ).toEqual([]);
  });

  it('are light enough for a page that shows one after the other', () => {
    const heavierThan = (bytes: number) => (address: string) =>
      existsSync(file(address)) && statSync(file(address)).size > bytes;

    expect(all.filter(heavierThan(100_000))).toEqual([]);
    expect([HALL_PICTURE].filter(heavierThan(60_000))).toEqual([]);
  });
});
