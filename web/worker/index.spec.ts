import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from './index';

describe('the Worker', () => {
  const api = vi.fn<typeof fetch>();
  const files = vi.fn<Env['ASSETS']['fetch']>();
  const env: Env = {
    ASSETS: { fetch: files },
    API_ORIGIN: 'https://api.example',
    WORKER_SECRET: 'the-real-secret',
  };

  beforeEach(() => {
    api.mockReset().mockImplementation(async () => Response.json({ api: 'ok' }));
    files.mockReset().mockImplementation(async () => new Response('the app'));
    vi.stubGlobal('fetch', api);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const call = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://longhall.example${path}`, init), env);

  /** The request as it reached the API. */
  const received = () => {
    expect(api).toHaveBeenCalledOnce();
    return new Request(...api.mock.calls[0]);
  };

  describe('a call to the API', () => {
    it('arrives with the same method, path, query and body', async () => {
      await call('/api/v1/builds/42?again=1&view=three-quarter', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: '{"carSlug":"bmw-m3-1986"}',
      });

      const request = received();
      expect(request.method).toBe('PUT');
      expect(request.url).toBe('https://api.example/api/v1/builds/42?again=1&view=three-quarter');
      expect(request.headers.get('Content-Type')).toBe('application/json');
      expect(await request.text()).toBe('{"carSlug":"bmw-m3-1986"}');
      expect(files).not.toHaveBeenCalled();
    });

    it('carries the secret and the address of the visitor', async () => {
      await call('/api/v1/status', { headers: { 'CF-Connecting-IP': '203.0.113.7' } });

      expect(received().headers.get('X-Worker-Secret')).toBe('the-real-secret');
      expect(received().headers.get('X-Visitor-Address')).toBe('203.0.113.7');
    });

    it('replaces the copies that a visitor has faked', async () => {
      await call('/api/v1/status', {
        headers: {
          'CF-Connecting-IP': '203.0.113.7',
          'X-Worker-Secret': 'a-guess',
          'X-Visitor-Address': '198.51.100.1',
        },
      });

      expect(received().headers.get('X-Worker-Secret')).toBe('the-real-secret');
      expect(received().headers.get('X-Visitor-Address')).toBe('203.0.113.7');
    });

    it('drops a faked address when Cloudflare names none', async () => {
      await call('/api/v1/status', { headers: { 'X-Visitor-Address': '198.51.100.1' } });

      expect(received().headers.has('X-Visitor-Address')).toBe(false);
    });

    it('brings back the answer as it is', async () => {
      api.mockResolvedValue(
        new Response('asleep', { status: 503, headers: { 'Retry-After': '10' } }),
      );

      const response = await call('/api/v1/builds/42');

      expect(response.status).toBe(503);
      expect(response.headers.get('Retry-After')).toBe('10');
      expect(await response.text()).toBe('asleep');
    });

    it('tells the browser to take the answer for what it says that it is', async () => {
      const response = await call('/api/v1/showroom');

      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    });

    it('hands on an answer without a body, as for a catalogue that the browser has already', async () => {
      api.mockResolvedValue(new Response(null, { status: 304, headers: { ETag: '"7"' } }));

      const response = await call('/api/v1/showroom');

      expect([response.status, response.headers.get('ETag'), response.body]).toEqual([
        304,
        '"7"',
        null,
      ]);
    });

    it('leaves it to the browser to follow a redirect', async () => {
      api.mockResolvedValue(new Response(null, { status: 302, headers: { Location: '/hall' } }));

      const response = await call('/api/v1/somewhere');

      expect(received().redirect).toBe('manual');
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/hall');
    });

    it('is answered with 502 when the API cannot be reached', async () => {
      api.mockRejectedValue(new TypeError('connection to https://api.example refused'));

      const response = await call('/api/v1/status');

      expect(response.status).toBe(502);
      expect(response.headers.get('Content-Type')).toBe('application/problem+json');
      const problem = await response.text();
      expect(JSON.parse(problem)).toMatchObject({ status: 502 });
      expect(problem).not.toContain('api.example');
    });
  });

  it.each([
    '/models/missing.glb',
    '/models/bmw-m3-1986/v2/hero.glb',
    '/main-OLD.js',
    '/favicon.ico',
  ])(
    'answers 404 for %s, because Cloudflare asks only for files that do not exist',
    async (path) => {
      const response = await call(path);

      expect(response.status).toBe(404);
      expect(files).not.toHaveBeenCalled();
    },
  );

  it.each([
    '/hall',
    '/cars/anything',
    '/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue.finish-gloss',
    '/b/7kq2m9xt',
  ])('opens the app for %s', async (path) => {
    const response = await call(path);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('the app');
    expect(String(files.mock.calls[0][0])).toBe('https://longhall.example/');
    expect(api).not.toHaveBeenCalled();
  });

  it.each(['/garage', '/cars', '/cars/bmw-m3-1986/doors', '/hall(menu:cars)'])(
    'opens the app for %s too, which shows the way on, but says 404 to a program that checks links',
    async (path) => {
      const headers = { 'Content-Security-Policy': "default-src 'self'" };
      files.mockResolvedValue(new Response('the app', { headers }));

      const response = await call(path);

      expect(response.status).toBe(404);
      expect(await response.text()).toBe('the app');
      expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'self'");
    },
  );

  it('knows every address that the app has a page for', async () => {
    const routes = readFileSync(new URL('../src/app/app.routes.ts', import.meta.url), 'utf8');
    const pages = [...routes.matchAll(/ path: '([^'*]*)'/g)].map(([, path]) => `/${path}`);
    expect(pages).toContain('/cars/:slug/configure');

    for (const page of pages) {
      const response = await call(page.replaceAll(/:\w+/g, 'anything'));
      expect(response.status, page).toBe(200);
    }
  });
});
