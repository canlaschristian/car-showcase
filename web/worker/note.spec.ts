import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from './index';

const EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0';

/** The first picture of a visit, as the page tells it. */
const shown = {
  kind: 'shown',
  filesAfter: 1.4,
  shownAfter: 1.9,
  place: 'street',
  level: 'high',
  before: false,
};

/** A model that did not come. */
const failed = { kind: 'failed', failure: 'model', detail: 'bmw-m3-1986/v2/hero.glb: 404' };

describe('a note about a visit', () => {
  const api = vi.fn<typeof fetch>();
  const files = vi.fn<Env['ASSETS']['fetch']>();
  const log = vi.spyOn(console, 'log');
  const env: Env = {
    ASSETS: { fetch: files },
    API_ORIGIN: 'https://api.example',
    WORKER_SECRET: 'the-real-secret',
  };

  beforeEach(() => {
    vi.stubGlobal('fetch', api);
    log.mockReset().mockReturnValue(undefined);
  });

  afterEach(() => {
    // Whatever comes: the API and its database sleep on, and no file is read.
    expect(api).not.toHaveBeenCalled();
    expect(files).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  const send = (body: BodyInit | null, headers: Record<string, string> = {}, method = 'POST') =>
    worker.fetch(
      new Request('https://longhall.example/note', {
        method,
        headers: { 'Sec-Fetch-Site': 'same-origin', 'User-Agent': EDGE, ...headers },
        body,
        // Node.js asks for it when a body comes in pieces.
        ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
      }),
      env,
    );
  const tell = (note: object, headers?: Record<string, string>) =>
    send(JSON.stringify(note), headers);

  /** The lines that the Worker has written, each of them one piece of JSON. */
  const lines = () => log.mock.calls.map(([line]) => JSON.parse(line as string) as unknown);

  it('becomes one line with what the page has told, and a word each for the system and the browser', async () => {
    const response = await tell(shown);

    expect([response.status, response.body]).toEqual([204, null]);
    expect(lines()).toEqual([{ ...shown, system: 'Windows', browser: 'Edge 148' }]);
  });

  it.each([
    { kind: 'configure' },
    { kind: 'chosen' },
    { kind: 'saved' },
    { kind: 'shared' },
    failed,
    { ...shown, place: 'car', level: 'low', before: true },
    // A visit that began without the hall, or in a tab that nobody saw, tells no seconds.
    { kind: 'shown', place: 'page', level: 'medium', before: false },
  ])('is written down for %o', async (note) => {
    expect((await tell(note)).status).toBe(204);
    expect(lines()).toEqual([{ ...note, system: 'Windows', browser: 'Edge 148' }]);
  });

  it('says nothing about who it was, and leaves out what the Worker does not know', async () => {
    await tell(
      { ...shown, visitor: 42, screen: '390 × 844' },
      {
        'CF-Connecting-IP': '203.0.113.7',
        Cookie: 'visitor=42',
        Referer: 'https://longhall.example/cars/bmw-m3-1986?o=paint-lagoon-blue',
        'Accept-Language': 'de-AT',
      },
    );

    expect(lines()).toEqual([{ ...shown, system: 'Windows', browser: 'Edge 148' }]);
  });

  describe('is refused, without a line,', () => {
    afterEach(() => {
      expect(log).not.toHaveBeenCalled();
    });

    it.each(['GET', 'PUT', 'DELETE'])('when it comes with %s', async (method) => {
      const response = await send(null, {}, method);

      expect([response.status, response.headers.get('Allow')]).toEqual([405, 'POST']);
    });

    it.each(['cross-site', 'same-site', 'none'])(
      'when the browser says that it comes from elsewhere: %s',
      async (site) => {
        const headers = { 'Sec-Fetch-Site': site, Origin: 'https://longhall.example' };

        expect((await tell(shown, headers)).status).toBe(403);
      },
    );

    it.each([
      [{ Origin: 'https://garage.example' }],
      [{ Origin: 'http://longhall.example' }],
      [{ Origin: 'null' }],
      [{}],
    ])('when a browser that does not say so names another origin: %o', async (headers) => {
      const request = new Request('https://longhall.example/note', {
        method: 'POST',
        headers,
        body: JSON.stringify(shown),
      });

      expect((await worker.fetch(request, env)).status).toBe(403);
    });

    it('when it has more than 1 KB', async () => {
      const detail = 'ü'.repeat(500);

      expect((await tell({ ...failed, detail })).status).toBe(413);
    });

    it('when it has more than its length says, and then no more of it is read', async () => {
      let pieces = 0;
      const endless = new ReadableStream<Uint8Array>({
        pull: (stream) => {
          pieces++;
          stream.enqueue(new TextEncoder().encode(' '.repeat(100)));
        },
      });

      expect((await send(endless, { 'Content-Length': '20' })).status).toBe(413);
      expect(pieces).toBeLessThan(20);
    });

    it.each([
      ['nothing', ''],
      ['no JSON', 'shown=1'],
      ['a list', JSON.stringify([shown])],
      ['no object', 'null'],
      ['no kind', '{}'],
      ['an unknown kind', '{"kind":"clicked"}'],
      ['a kind that every object has', '{"kind":"toString"}'],
      ['an unknown place', JSON.stringify({ ...shown, place: 'garage' })],
      ['no place', JSON.stringify({ ...shown, place: undefined })],
      ['an unknown level', JSON.stringify({ ...shown, level: 'ultra' })],
      ['a word in place of yes or no', JSON.stringify({ ...shown, before: 'no' })],
      ['a time before the start', JSON.stringify({ ...shown, filesAfter: -1 })],
      ['a time that no visitor waits', JSON.stringify({ ...shown, shownAfter: 4000 })],
      ['a time in words', JSON.stringify({ ...shown, shownAfter: '1.9' })],
      ['one time without the other', JSON.stringify({ ...shown, filesAfter: undefined })],
      ['an unknown failure', JSON.stringify({ ...failed, failure: 'tyre' })],
      ['a failure without a detail', JSON.stringify({ ...failed, detail: undefined })],
      ['a detail that is no text', JSON.stringify({ ...failed, detail: { path: '/hall' } })],
    ])('when it holds %s', async (_, body) => {
      expect((await send(body)).status).toBe(400);
    });
  });

  it('is taken from a browser that names only its origin, as an older Safari does', async () => {
    const request = new Request('https://longhall.example/note', {
      method: 'POST',
      headers: { Origin: 'https://longhall.example' },
      body: JSON.stringify({ kind: 'saved' }),
    });

    expect((await worker.fetch(request, env)).status).toBe(204);
    expect(lines()).toEqual([{ kind: 'saved', system: 'other', browser: 'other' }]);
  });

  it('is read in the pieces in which it comes', async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...failed, detail: 'Türen' }));
    const oneByOne = new ReadableStream<Uint8Array>({
      start: (stream) => {
        bytes.forEach((byte) => stream.enqueue(Uint8Array.of(byte)));
        stream.close();
      },
    });

    expect((await send(oneByOne)).status).toBe(204);
    expect(lines()).toMatchObject([{ detail: 'Türen' }]);
  });

  describe('about a failure', () => {
    const detailOf = async (detail: string) => {
      await tell({ ...failed, detail });
      return (lines()[0] as typeof failed).detail;
    };

    it.each([
      ['an address', 'https://longhall.example/cars/bmw-m3-1986?o=paint-lagoon-blue&v=side'],
      ['its place on a page', 'https://longhall.example/cars/bmw-m3-1986#rims'],
    ])('loses what follows %s', async (_, address) => {
      expect(await detailOf(`Cannot open ${address} in the hall`)).toBe(
        'Cannot open https://longhall.example/cars/bmw-m3-1986 in the hall',
      );
    });

    it('has no line breaks and no other signs that nobody sees', async () => {
      expect(await detailOf('hall.glb:\r\n\t404\u0000\u001b[31m \u202egnp.\u200b red \u2028')).toBe(
        'hall.glb: 404 [31m gnp. red',
      );
    });

    it('has 160 characters at most, and no half ones', async () => {
      expect(await detailOf('🏁'.repeat(170))).toBe('🏁'.repeat(160));
    });
  });

  it.each([
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/148.0.0.0 Safari/537.36',
    'Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  ])('is thanked for and not written down when a robot sends it: %s', async (robot) => {
    expect((await tell(shown, { 'User-Agent': robot })).status).toBe(204);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ['Windows', 'Edge 148', EDGE],
    [
      'Windows',
      'Chrome 148',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36',
    ],
    [
      'macOS',
      'Safari 26',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
    ],
    [
      'iPhone',
      'Safari 26',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
    ],
    [
      'iPhone',
      'Chrome 148',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/148.0.7000.10 Mobile/15E148 Safari/604.1',
    ],
    [
      'iPad',
      'Firefox 146',
      'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15',
    ],
    [
      'Android',
      'Chrome 148',
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36',
    ],
    [
      // The name of its maker ends like that of a robot.
      'Android',
      'Firefox 146',
      'Mozilla/5.0 (Android 14; Mobile; CUBOT KINGKONG; rv:146.0) Gecko/146.0 Firefox/146.0',
    ],
    [
      'Android',
      'other',
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
    ],
    [
      'ChromeOS',
      'Chrome 148',
      'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36',
    ],
    [
      'Linux',
      'Firefox 146',
      'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
    ],
    [
      'Linux',
      'other',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 OPR/132.0.0.0',
    ],
    ['other', 'other', ''],
    ['other', 'other', 'curl/8.17.0'],
  ])('keeps %s and %s of what a browser says about itself', async (system, browser, agent) => {
    await tell({ kind: 'saved' }, { 'User-Agent': agent });

    expect(lines()).toEqual([{ kind: 'saved', system, browser }]);
  });

  it('is all that Cloudflare stores: its own line of each call would hold the address of the visitor', () => {
    const settings = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

    // On, or off for whoever wants no counting (docs/runbook.md).
    expect(settings).toMatch(
      /^ {2}"observability": \{ "logs": \{ "enabled": (true|false), "invocation_logs": false \} \},$/m,
    );
  });
});
