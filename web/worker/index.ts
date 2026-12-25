import { takeNote } from './note';

export interface Env {
  /** The files of the web app. */
  ASSETS: { fetch(url: URL): Promise<Response> };
  /** The address of the API at Azure, or on your own machine. */
  API_ORIGIN: string;
  /** Proves to the API that a call came through this Worker. */
  WORKER_SECRET: string;
}

/** The addresses that the app has a page for, as in src/app/app.routes.ts. A test compares the two. */
const PAGES = /^\/(hall|about|credits|cars\/[^/]+(\/configure)?|b\/[^/]+)?\/?$/;

/** Cloudflare answers for every file that exists and asks this Worker only about the rest. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return forward(request, url, env);
    }
    if (url.pathname === '/note') {
      return takeNote(request);
    }

    // A missing file. The start page would confuse a program that expects a 3D model.
    if (/\.[^/]+$/.test(url.pathname)) {
      return new Response('Not found', { status: 404 });
    }

    // An address inside the app, such as /cars/bmw-m3-1986. The app itself knows what to show there, and shows the way
    // on where no page is. Only a program that checks links needs to hear that from here.
    const app = await env.ASSETS.fetch(new URL('/', url));
    return PAGES.test(url.pathname)
      ? app
      : new Response(app.body, { status: 404, headers: app.headers });
  },
};

async function forward(request: Request, url: URL, env: Env): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set('X-Worker-Secret', env.WORKER_SECRET);

  // Deleted first, so that an address a visitor made up never gets through.
  headers.delete('X-Visitor-Address');
  const visitor = request.headers.get('CF-Connecting-IP');
  if (visitor) {
    headers.set('X-Visitor-Address', visitor);
  }

  try {
    const target = new URL(url.pathname + url.search, env.API_ORIGIN);
    const answer = await fetch(new Request(target, request), { headers, redirect: 'manual' });
    // As public/_headers says it for the files: no browser shall take data for a page or a script.
    const passedOn = new Response(answer.body, answer);
    passedOn.headers.set('X-Content-Type-Options', 'nosniff');
    return passedOn;
  } catch {
    return Response.json(
      { title: 'The API cannot be reached.', status: 502 },
      { status: 502, headers: { 'Content-Type': 'application/problem+json' } },
    );
  }
}
