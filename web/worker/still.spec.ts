import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CarDto } from '../src/app/data/api/models';
import { SEED_CATALOGUE } from '../src/app/data/seed.testing';
import type { Env } from './index';

const frame = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

const BMW = '/cars/bmw-m3-1986';
const bmw = SEED_CATALOGUE.cars.find(({ card }) => card.slug === 'bmw-m3-1986')!;

/** The options of the BMW in a group: the one that it has by default first. */
const optionsOf = (group: string) =>
  bmw.optionGroups
    .find(({ code }) => code === group)!
    .options.toSorted((one, other) => Number(other.isDefault) - Number(one.isDefault))
    .map(({ code }) => code);
const [standardPaint, otherPaint] = optionsOf('paint');
const [first, second] = bmw.views.map(({ code }) => code);

describe('the still picture in the page of a car', () => {
  let cars: CarDto[] | null;
  let worker: (typeof import('./index'))['default'];

  beforeEach(async () => {
    cars = SEED_CATALOGUE.cars;
    // The Worker keeps the cars for as long as it runs, so every test starts it anew.
    vi.resetModules();
    worker = (await import('./index')).default;
  });

  const open = async (address: string) => {
    const files: Env['ASSETS']['fetch'] = async ({ pathname }) => {
      if (pathname !== '/catalogue/catalogue.json') {
        return new Response(frame);
      }
      return cars ? Response.json({ cars }) : new Response('Not found', { status: 404 });
    };
    const answer = await worker.fetch(new Request(`https://longhall.example${address}`), {
      ASSETS: { fetch: files },
      API_ORIGIN: 'https://api.example',
      WORKER_SECRET: 'the-real-secret',
    });
    return answer.text();
  };

  /** What the script of index.html finds for a car: its picture, nothing yet, or no place for one. Then it takes the hall. */
  const templateIn = (html: string) => /<template id="car">([\s\S]*?)<\/template>/.exec(html)?.[1];
  const still = async (address: string) => {
    const template = templateIn(await open(address));
    return template && /<img src="([^"]*)"/.exec(template)?.[1];
  };

  it('is the car as the link has it, in its first view', async () => {
    const standard = `/stills/v1/bmw-m3-1986-${standardPaint}.webp`;
    const painted = `/stills/v1/bmw-m3-1986-${otherPaint}.webp`;
    const [, otherCalipers] = optionsOf('caliper');

    for (const address of [BMW, `${BMW}/configure`]) {
      expect(await still(address)).toBe(standard);
      expect(await still(`${address}?v=${first}`)).toBe(standard);
      expect(await still(`${address}?o=${otherPaint}`)).toBe(painted);
      expect(await still(`${address}?v=${first}&o=${otherPaint}&utm_source=chat`)).toBe(painted);
      // The page takes the first view for one that it does not know, and the standard option in the same way.
      expect(await still(`${address}?v=from-below`)).toBe(standard);
      expect(await still(`${address}?o=paint-rainbow`)).toBe(standard);
      // The rims hide the calipers in this view.
      expect(await still(`${address}?o=${otherPaint}.${otherCalipers}`)).toBe(painted);
    }
  });

  it('is as large as the styles of the page need it, and says nothing to a screen reader', async () => {
    const html = await open(BMW);

    expect(templateIn(html)).toMatch(
      /^<div class="still car" style="--reaches: 0\.4\d*"><img src="[^"]+" alt="" decoding="sync" fetchpriority="high" \/><\/div>$/,
    );
  });

  it('is the hall where no picture shows the car as it will be', async () => {
    const [, otherRims] = optionsOf('rims');
    const [, otherWall] = optionsOf('wall');

    for (const query of [`v=${second}`, `o=${otherRims}`, `o=${otherPaint}.${otherWall}`]) {
      expect(await still(`${BMW}?${query}`), query).toBeUndefined();
      expect(await still(`${BMW}/configure?${query}`), query).toBeUndefined();
    }
  });

  it('is the hall for a car that has no picture yet', async () => {
    cars = [{ ...bmw, card: { ...bmw.card, slug: 'a-sixth-car-2001' } }];

    expect(await still('/cars/a-sixth-car-2001')).toBeUndefined();
  });

  it('is not there where the page has no car', async () => {
    // The Worker keeps the cars for the next page of a car, and only for that.
    await open(BMW);

    const others = ['/hall', '/about', '/b/7kq2m9xt', '/garage', '/cars/bmw-m1-1978'];
    for (const address of [...others, '/b/bmw-m3-1986']) {
      expect(await still(address), address).toBe('');
    }
  });

  it('is not there when the cars did not come', async () => {
    cars = null;

    expect(await still(BMW)).toBe('');
  });

  it('writes a code of the catalogue as it is, whatever stands in it', async () => {
    const code = 'paint-"$&';
    const paint = bmw.optionGroups.find(({ code }) => code === 'paint')!;
    const strange = { ...paint, options: [{ ...paint.options[0], code, isDefault: true }] };
    cars = [{ ...bmw, optionGroups: [strange] }];

    expect(templateIn(await open(BMW))).toContain(
      'src="/stills/v1/bmw-m3-1986-paint-&quot;$&amp;.webp"',
    );
  });

  it('takes no word from the address', async () => {
    const attack = '"><script>alert(1)</script>';

    for (const query of [`o=${standardPaint}${attack}`, `v=${attack}`, `o=${attack}`]) {
      const html = await open(`${BMW}?${query}`);

      expect(html).not.toContain('alert(1)');
      expect(templateIn(html)).toContain(`${standardPaint}.webp`);
    }
  });
});
