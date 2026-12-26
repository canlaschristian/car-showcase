import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  carPicture,
  HALL_PICTURE,
  rimPicture,
  smallCarPicture,
} from '../src/app/data/car-pictures';

interface Named {
  code: string;
}

const seed = new URL('../../api/src/Showroom.Api/Data/Seed/', import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, seed), 'utf8'));

/** Every car in the hall with each of its options of this group, such as its paints. */
function cars(group: string): { slug: string; code: string }[] {
  const groups: { code: string; options: Named[] }[] = read('option-groups.json');
  const ofTheGroup = groups.find(({ code }) => code === group)?.options.map(({ code }) => code);
  return readdirSync(new URL('cars/', seed))
    .map((file): { slug: string; isPublished: boolean; options: Named[] } => read(`cars/${file}`))
    .filter(({ isPublished }) => isPublished)
    .flatMap(({ slug, options }) =>
      options.filter(({ code }) => ofTheGroup?.includes(code)).map(({ code }) => ({ slug, code })),
    );
}

/** A file of the page by its address. */
const file = (address: string) => new URL(`../public${address}`, import.meta.url);

/** The width and the height of a JPEG. They stand in the first of its blocks that begins with FFC0, FFC1 or FFC2. */
function sizeOf(address: string): [number, number] {
  const bytes = readFileSync(file(address));
  let block = 2;
  while (![0xffc0, 0xffc1, 0xffc2].includes(bytes.readUInt16BE(block))) {
    block += 2 + bytes.readUInt16BE(block + 2);
  }
  return [bytes.readUInt16BE(block + 7), bytes.readUInt16BE(block + 5)];
}

/** Where a WebP file with one lossy picture holds its width and its height. */
function sizeOfWebP(address: string): [number, number] {
  const bytes = readFileSync(file(address));
  return [bytes.readUInt16LE(26), bytes.readUInt16LE(28)];
}

describe('the pictures of the cars', () => {
  const large = cars('paint').map(({ slug, code }) => carPicture(slug, code));
  const small = cars('paint').map(({ slug, code }) => smallCarPicture(slug, code));
  const all = [...large, HALL_PICTURE];

  it('show every car of the hall in each of its paints, large and small, and the hall itself', () => {
    const missing = [...all, ...small].filter((address) => !existsSync(file(address)));
    const [version] = /v\d+/.exec(HALL_PICTURE)!;

    expect(all.length).toBeGreaterThan(1);
    expect(
      missing,
      `Start the page with "npm start --prefix web", then take them with "node e2e/car-pictures.mjs ${version}".`,
    ).toEqual([]);
  });

  it('are as large as the page says it of the picture for a link, which each of them can be', () => {
    const page = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
    const said = ['width', 'height'].map((side) =>
      Number(new RegExp(`"og:image:${side}" content="(\\d+)"`).exec(page)?.[1]),
    );

    expect(said).toEqual([1200, 630]);
    expect(large.filter((address) => sizeOf(address).join() !== said.join())).toEqual([]);
  });

  it('are light enough for a page that shows one after the other', () => {
    const heavierThan = (bytes: number) => (address: string) =>
      existsSync(file(address)) && statSync(file(address)).size > bytes;

    expect(all.filter(heavierThan(100_000))).toEqual([]);
    expect([HALL_PICTURE].filter(heavierThan(60_000))).toEqual([]);
    expect(small.filter(heavierThan(5_000))).toEqual([]);
  });

  it('have the size that a list of cars keeps free for them', () => {
    expect(small.map(sizeOfWebP)).toEqual(small.map(() => [192, 112]));
  });
});

describe('the pictures of the rims', () => {
  const rims = cars('rims').map(({ slug, code }) => rimPicture(slug, code));

  it('show every car of the hall with each of its rims, and are light', () => {
    const missing = rims.filter((address) => !existsSync(file(address)));
    const [version] = /v\d+/.exec(rimPicture('', ''))!;

    expect(rims.length).toBeGreaterThan(1);
    expect(
      missing,
      `Start the page with "npm start --prefix web", then take them with "node e2e/rim-pictures.mjs ${version}".`,
    ).toEqual([]);
    expect(rims.filter((address) => statSync(file(address)).size > 8_000)).toEqual([]);
  });
});
