import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEED_CARS } from '../src/app/data/seed.testing';
import { stillOfCar } from '../src/app/data/stills';

/** A file of the page by its address. */
const file = (address: string) => new URL(`../public${address}`, import.meta.url);

/** Where a WebP file with one lossy picture holds its width and its height. */
function sizeOf(address: string): [number, number] {
  const bytes = readFileSync(file(address));
  return [bytes.readUInt16LE(26), bytes.readUInt16LE(28)];
}

/** Those that stand in the page itself. */
const page = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const places = [...page.matchAll(/(?:src|srcset)="(\/stills\/[^"]+)"/g)].map(
  ([, address]) => address,
);

describe('the still pictures', () => {
  const cars = SEED_CARS.flatMap(({ card, optionGroups }) =>
    optionGroups
      .find(({ code }) => code === 'paint')!
      .options.map(({ code }) => ({
        name: `${card.slug} in ${code}`,
        still: stillOfCar(card.slug, code),
      })),
  );
  const ofCars = cars.flatMap(({ still }) => still?.address ?? []);
  const all = [...places, ...ofCars];

  it('show the street and the hall in wide and in upright windows, and every car in each of its paints', () => {
    const [folder] = /^\/stills\/v\d+\//.exec(all[0])!;
    const missing = all.filter((address) => !existsSync(file(address)));

    expect(places).toHaveLength(4);
    expect(cars.filter(({ still }) => !still).map(({ name }) => name)).toEqual([]);
    expect(
      missing,
      `Start the page with "npm start --prefix web", then take them with "node e2e/take-stills.mjs ${folder.slice(8, -1)}".`,
    ).toEqual([]);
    // The page and its program ask for the same version.
    expect(all.filter((address) => !address.startsWith(folder))).toEqual([]);
  });

  it('are all of them: none lies there that nobody asks for', () => {
    const [folder] = /^\/stills\/v\d+\//.exec(all[0])!;

    expect(readdirSync(file(folder)).map((name) => folder + name)).toEqual(all.toSorted());
  });

  it('have the shape in which the styles of the page lay them', () => {
    /** The last number that the styles give this part of the view, for wide windows or for upright ones. */
    const part = (kind: string, name: string, isUpright = false) => {
      const [, wide] = new RegExp(`\\.still\\.${kind} img \\{([^}]*--half-height[^}]*)\\}`).exec(
        page,
      )!;
      const [, upright = ''] =
        new RegExp(`aspect-ratio: \\d+/\\d+\\) \\{\\s*\\.still\\.${kind} img \\{([^}]*)\\}`).exec(
          page,
        ) ?? [];
      const last = [
        ...(wide + (isUpright ? upright : '')).matchAll(new RegExp(`--${name}: ([\\d.]+)`, 'g')),
      ].at(-1);
      return Number(last![1]);
    };
    const shapeOf = (kind: string, isUpright = false) =>
      (2 * part(kind, 'across', isUpright)) /
      (part(kind, 'above', isUpright) + part(kind, 'below', isUpright));

    const shapes: [string, number][] = [
      ...places.map((address): [string, number] => [
        address,
        shapeOf(address.includes('street') ? 'street' : 'hall', address.includes('upright')),
      ]),
      ...ofCars.map((address): [string, number] => [address, shapeOf('car')]),
    ];
    for (const [address, shape] of shapes) {
      const [width, height] = sizeOf(address);
      expect(width / height / shape, address).toBeCloseTo(1, 2);
    }
  });

  it('are light enough to come before the program', () => {
    const heavierThan = (bytes: number) => (address: string) =>
      statSync(file(address)).size > bytes;

    // A visitor on a slow line sees nothing until one of these has come.
    const [upright, wide] = [true, false].map((is) =>
      places.filter((address) => address.includes('upright') === is),
    );
    expect(wide.filter(heavierThan(45_000))).toEqual([]);
    expect(upright.filter(heavierThan(30_000))).toEqual([]);
    expect(ofCars.filter(heavierThan(60_000))).toEqual([]);
  });
});
