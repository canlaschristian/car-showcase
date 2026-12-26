import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from './index';

const frame = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../src/app/app.routes.ts', import.meta.url), 'utf8');

const option = (code: string, label: string, isDefault = false) => ({ code, label, isDefault });

const PORSCHE_CARD = {
  slug: 'porsche-911-turbo-1975',
  make: 'Porsche',
  model: '911 Turbo',
  blurb: 'The first 911 you could buy with a 3.0 l turbo engine. Its tail kept it on the road.',
};

/** As much of a catalogue file as the Worker reads. */
const CATALOGUE = {
  cars: [
    {
      card: PORSCHE_CARD,
      views: [{ code: 'three-quarter' }, { code: 'side' }],
      optionGroups: [
        {
          code: 'paint',
          options: [
            option('paint-signal-red', 'Signal red', true),
            option('paint-lagoon-blue', 'Lagoon blue'),
          ],
        },
        {
          code: 'rims',
          shownIn: ['three-quarter'],
          options: [option('rims-own', 'Own', true), option('rims-mesh', 'Mesh')],
        },
      ],
    },
    {
      card: {
        slug: 'bmw-m3-1986',
        make: 'BMW "Motorsport" & <Co>',
        model: 'M3 $& $1',
        blurb: 'Built to race',
      },
      views: [{ code: 'three-quarter' }],
      optionGroups: [
        { code: 'paint', options: [option('paint-paper-white', 'Paper white', true)] },
      ],
    },
  ],
};

/** What a page says about itself to a program that runs no JavaScript. */
interface Said {
  /** The name of its tab. */
  tab: string;
  title: string;
  words: string;
  picture: string;
  shows: string;
}

const PLAIN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' };
const plain = (text: string) => text.replaceAll(/&(\w+);/g, (_, name: string) => PLAIN[name]);

/** Every tag of the page's head by its name, as a chat reads it. */
function tagsOf(html: string): Record<string, string> {
  const tags = html.matchAll(/<meta\s+(?:name|property)="([^"]*)"\s+content="([^"]*)"\s*\/>/g);
  return Object.fromEntries([...tags].map(([, name, text]) => [name, plain(text)]));
}

function read(html: string): Said {
  const tags = tagsOf(html);
  return {
    tab: plain(/<title>([^<]*)<\/title>/.exec(html)![1]),
    title: tags['og:title'],
    words: tags['og:description'],
    picture: tags['og:image'],
    shows: tags['og:image:alt'],
  };
}

/** What the file says for the whole site. */
const { title, words, picture, shows } = read(frame);
const GENERAL = { title, words, picture, shows };

describe('the preview of a link', () => {
  const files = vi.fn<Env['ASSETS']['fetch']>();
  let worker: (typeof import('./index'))['default'];

  /** Answers for the two files that the Worker reads. */
  let catalogue: () => Response;

  beforeEach(async () => {
    catalogue = () => Response.json(CATALOGUE);
    files.mockReset().mockImplementation(async ({ pathname }) =>
      pathname === '/catalogue/catalogue.json'
        ? catalogue()
        : new Response(frame, {
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Length': `${frame.length}`,
              'Cache-Control': 'public, max-age=0, must-revalidate',
              'Content-Security-Policy': "default-src 'none'",
              ETag: '"the-file-as-it-was-built"',
            },
          }),
    );
    // The Worker keeps the cars for as long as it runs, so every test starts it anew.
    vi.resetModules();
    worker = (await import('./index')).default;
  });

  const open = (address: string) =>
    worker.fetch(new Request(`https://longhall.example${address}`), {
      ASSETS: { fetch: files },
      API_ORIGIN: 'https://api.example',
      WORKER_SECRET: 'the-real-secret',
    });

  const said = async (address: string) => read(await (await open(address)).text());

  /** The files that the Worker has read. */
  const asked = () => files.mock.calls.map(([{ pathname }]) => pathname);

  describe('to a car', () => {
    const PORSCHE = '/cars/porsche-911-turbo-1975';

    it('names it, with the first sentence of its story and its picture in its standard paint', async () => {
      const preview = {
        title: 'Porsche 911 Turbo',
        words: 'The first 911 you could buy with a 3.0 l turbo engine.',
        picture: 'https://longhall.dev/preview/cars-v1/porsche-911-turbo-1975-paint-signal-red.jpg',
        shows: 'Porsche 911 Turbo in Signal red',
      };

      expect(await said(PORSCHE)).toEqual({ tab: 'Porsche 911 Turbo · Longhall', ...preview });
      expect(await said(`${PORSCHE}/configure`)).toEqual({
        tab: 'Configure the Porsche 911 Turbo · Longhall',
        ...preview,
      });
    });

    it('names the paint that the link asks for, and shows it', async () => {
      const preview = {
        title: 'Porsche 911 Turbo in Lagoon blue',
        words: 'The first 911 you could buy with a 3.0 l turbo engine.',
        picture:
          'https://longhall.dev/preview/cars-v1/porsche-911-turbo-1975-paint-lagoon-blue.jpg',
        shows: 'Porsche 911 Turbo in Lagoon blue',
      };

      for (const query of [
        '?o=paint-lagoon-blue',
        '?v=side&o=rims-mesh.paint-lagoon-blue&utm_source=chat',
        // Of two paints the first counts, as in the configurator, and so does the first of two lists.
        '?o=paint-lagoon-blue.paint-signal-red',
        '?o=paint-lagoon-blue&o=paint-signal-red',
        // The configurator shows this one too, when it does not know the other.
        '?o=paint-rainbow.paint-lagoon-blue',
      ]) {
        expect(await said(PORSCHE + query), query).toMatchObject(preview);
        expect(await said(`${PORSCHE}/configure${query}`), query).toMatchObject(preview);
      }
    });

    it('names the standard paint too when the link asks for it', async () => {
      expect(await said(`${PORSCHE}/configure?o=paint-signal-red.rims-mesh`)).toMatchObject({
        title: 'Porsche 911 Turbo in Signal red',
        picture: expect.stringContaining('paint-signal-red.jpg'),
      });
    });

    it('says nothing about its other options', async () => {
      expect(await said(`${PORSCHE}/configure?o=rims-mesh.rims-gone`)).toEqual(
        await said(`${PORSCHE}/configure`),
      );
    });

    it('is the one of the site when the car does not come in this paint', async () => {
      expect(await said(`${PORSCHE}/configure?o=paint-rainbow.rims-mesh`)).toEqual({
        tab: 'Configure the Porsche 911 Turbo · Longhall',
        ...GENERAL,
      });
    });

    it('is the one of the site when the hall has no such car', async () => {
      const unknown = { tab: 'No such car · Longhall', ...GENERAL };

      expect(await said('/cars/bmw-m1-1978')).toEqual(unknown);
      expect(await said('/cars/bmw-m1-1978/configure?o=paint-lagoon-blue')).toEqual(unknown);
    });

    it('writes the words of the catalogue as text, whatever stands in them', async () => {
      const answer = await open('/cars/bmw-m3-1986');
      const html = await answer.text();

      expect(read(html)).toMatchObject({
        tab: 'BMW "Motorsport" & <Co> M3 $& $1 · Longhall',
        title: 'BMW "Motorsport" & <Co> M3 $& $1',
        words: 'Built to race',
      });
      expect(html).toContain('content="BMW &quot;Motorsport&quot; &amp; &lt;Co&gt; M3 $&amp; $1"');
      expect(html).not.toContain('<Co>');
    });
  });

  it('is the one of the site for the hall', async () => {
    expect(await said('/hall')).toEqual({ tab: 'The hall · Longhall', ...GENERAL });
  });

  it('says what stands on a page to read, with the picture of the hall', async () => {
    expect(await said('/about')).toEqual({
      tab: 'How it works · Longhall',
      title: 'How it works',
      words: 'Every paint, rim and price of this car showroom is a row in a database.',
      picture,
      shows,
    });
    expect(await said('/about/rows')).toEqual({
      tab: 'Change a row · Longhall',
      title: 'Change a row, and the car changes',
      words:
        'Two rows of a database paint this car. Give them another colour, and it follows at once.',
      picture,
      shows,
    });
    expect(await said('/credits')).toEqual({
      tab: 'Credits · Longhall',
      title: 'Credits',
      words:
        'Who made the 3D models of the cars, where they come from, their licences, and what this project changed.',
      picture,
      shows,
    });
  });

  it('tells of a short link only that somebody made a car, and asks nobody which', async () => {
    const api = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', api);

    expect(await said('/b/7kq2m9xt')).toEqual({
      tab: 'A car made for you · Longhall',
      title: 'Somebody made a car for you',
      words: 'Open it in the 3D hall, look at it from all sides, and change what you like.',
      picture,
      shows,
    });
    expect(api).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('gives a search engine the same words as a chat', async () => {
    const tags = tagsOf(await (await open('/cars/porsche-911-turbo-1975')).text());

    expect(tags['description']).toBe('The first 911 you could buy with a 3.0 l turbo engine.');
  });

  it('gives every tab the name that the app gives it, also where there is no page', async () => {
    const titled = [...routes.matchAll(/ path: '([^']*)',[^}]*? title: '([^']*)'/g)];
    expect(titled.length).toBeGreaterThan(5);

    // The start page never comes here: Cloudflare sends it as a file.
    for (const [, path, title] of titled.filter(([, path]) => path !== '')) {
      const address = path === '**' ? '/garage' : `/${path.replace(':code', '7kq2m9xt')}`;
      expect((await said(address)).tab, address).toBe(title);
    }
  });

  it('lets no word of the address into the page', async () => {
    const attack = '"><script>alert(1)</script>';
    const long = 'paint-'.repeat(2500);

    for (const address of [
      `/cars/porsche-911-turbo-1975?o=${attack}`,
      `/cars/porsche-911-turbo-1975/configure?o=paint-${attack}`,
      `/cars/porsche-911-turbo-1975/configure?o=${long}`,
      `/cars/porsche-911-turbo-1975/configure?o=${'a.'.repeat(7500)}`,
      `/cars/${attack}`,
      `/cars/"quoted"'slug'/configure`,
      '/cars/%',
      '/cars/__proto__/configure?o=__proto__',
      '/cars/constructor',
      `/b/${attack}`,
      `/${attack}`,
      '/constructor',
    ]) {
      const html = await (await open(address)).text();
      const { tab, ...rest } = read(html);

      expect([
        'No such car · Longhall',
        'Not found · Longhall',
        'A car made for you · Longhall',
        'Porsche 911 Turbo · Longhall',
        'Configure the Porsche 911 Turbo · Longhall',
      ]).toContain(tab);
      expect(html).not.toMatch(/alert\(1\)|quoted|__proto__|paint-paint-/);
      expect(Object.values(rest).join().length).toBeLessThan(400);
      // The scripts of the page are named by their fingerprints, and no other may run.
      expect(scriptsOf(html)).toEqual(scriptsOf(frame));
    }
  });

  it('changes nothing else in the page', async () => {
    const html = await (await open('/cars/porsche-911-turbo-1975')).text();
    // The still picture of the car has tests of its own (still.spec.ts).
    const rest = (page: string) =>
      page
        .replace(/<title>.*<\/title>/, '')
        .replaceAll(/<meta\s[^>]*>/g, '')
        .replace(/<template id="car">[\s\S]*?<\/template>/, '');

    expect(rest(html)).toBe(rest(frame));
    expect(Object.keys(tagsOf(html))).toEqual(Object.keys(tagsOf(frame)));
  });

  it('keeps the headers, but not the name and the length of the file that it has changed', async () => {
    const { status, headers } = await open('/cars/porsche-911-turbo-1975');

    expect(status).toBe(200);
    expect(headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(headers.get('Content-Security-Policy')).toBe("default-src 'none'");
    expect([headers.has('ETag'), headers.has('Content-Length')]).toEqual([false, false]);
  });

  it('reads the catalogue once, and only for a car', async () => {
    for (const address of [
      ...['/hall', '/about', '/about/rows', '/credits', '/b/7kq2m9xt', '/garage'],
    ]) {
      await open(address);
    }
    expect(asked()).not.toContain('/catalogue/catalogue.json');

    for (let visit = 0; visit < 3; visit++) {
      await open('/cars/porsche-911-turbo-1975');
    }
    expect(asked().filter((path) => path === '/catalogue/catalogue.json')).toHaveLength(1);
  });

  it.each<[string, () => Response]>([
    ['does not come', () => new Response('Not found', { status: 404 })],
    ['cannot be read', () => new Response('{"cars": [')],
    ['has no cars', () => Response.json({})],
    ['says nothing about the paints', () => Response.json({ cars: [{ card: PORSCHE_CARD }] })],
    [
      'breaks off',
      () => {
        throw new TypeError('The connection was lost.');
      },
    ],
  ])('is the one of the site when the catalogue %s', async (_, answer) => {
    catalogue = answer;

    const page = await open('/cars/porsche-911-turbo-1975');

    expect(page.status).toBe(200);
    // Then the app cannot name the car either.
    expect(read(await page.text())).toEqual({ tab: 'Longhall', ...GENERAL });
  });

  it('asks for the catalogue again when it did not come', async () => {
    const whole = catalogue;
    catalogue = () => new Response('Not found', { status: 404 });
    await open('/cars/porsche-911-turbo-1975');
    catalogue = whole;

    expect((await said('/cars/porsche-911-turbo-1975')).title).toBe('Porsche 911 Turbo');
  });
});

const scriptsOf = (html: string) => html.match(/<script[\s\S]*?<\/script>/g);
