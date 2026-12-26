/**
 * What the page tells about a visit (src/app/core/notes.ts): that the first picture stood, how far the visitor went, or
 * that something failed. The Worker takes it by itself, so the API and its database sleep on, and writes one line into
 * its own log. No line says who it was, and none says which lines belong together: there is no cookie, no number of a
 * visit and no address in it (ADR 22).
 */
export type Note =
  | {
      kind: 'shown';
      /** When the last file of the first picture had come, and when that picture stood, in seconds from the start. */
      filesAfter?: number;
      shownAfter?: number;
      place: (typeof PLACES)[number];
      level: (typeof LEVELS)[number];
      /** Whether this browser has been in the hall on an earlier visit. */
      before: boolean;
    }
  | { kind: 'configure' | 'chosen' | 'saved' | 'shared' }
  | { kind: 'failed'; failure: (typeof FAILURES)[number]; detail: string };

/** Where a visit began. "page" is one of those without the hall. */
const PLACES = ['street', 'hall', 'car', 'configure', 'link', 'page'] as const;
const LEVELS = ['high', 'medium', 'low'] as const;
const FAILURES = [
  /** The program that draws the hall did not come, did not start, or broke off. */
  'engine',
  /** This browser has no WebGL 2. */
  'webgl',
  /** The hall, a car or a picture of theirs did not come, or could not be unpacked. */
  'model',
  /** One of them came without a part that the page looks for. */
  'part',
  /** The picture stands, but not quite as it should, and the visitor hears nothing of it. */
  'flaw',
  /** The graphics card dropped the picture, and then it did not come back. */
  'card-lost',
  'card-gone',
  /** A mistake in the page itself. */
  'page',
  /** The file with the cars did not come. */
  'catalogue',
] as const;

const MOST_BYTES = 1024;
const MOST_CHARACTERS = 160;
/** In seconds. Nobody waits for a picture for an hour. */
const LONGEST = 3600;

export async function takeNote(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  if (!comesFromThisSite(request)) {
    return new Response(null, { status: 403 });
  }
  const text = await readAtMost(MOST_BYTES, request);
  if (text === null) {
    return new Response(null, { status: 413 });
  }
  const note = check(text);
  if (!note) {
    return new Response(null, { status: 400 });
  }
  const agent = (request.headers.get('User-Agent') ?? '').slice(0, 512);
  if (!ROBOT.test(agent)) {
    console.log(JSON.stringify({ ...note, system: systemOf(agent), browser: browserOf(agent) }));
  }
  return new Response(null, { status: 204 });
}

/** A page of others cannot write here. A program that is no browser can say what it wants, as everywhere. */
function comesFromThisSite({ headers, url }: Request): boolean {
  const site = headers.get('Sec-Fetch-Site');
  // Safari says so since version 16.4 only.
  return site ? site === 'same-origin' : headers.get('Origin') === new URL(url).origin;
}

/** Empty when there is more. The length that a request names is only a word, so what comes is counted too. */
async function readAtMost(limit: number, { headers, body }: Request): Promise<string | null> {
  if (Number(headers.get('Content-Length')) > limit) {
    return null;
  }
  const letters = new TextDecoder();
  const reader = body?.getReader();
  let text = '';
  let bytes = 0;
  for (;;) {
    const piece = await reader?.read();
    if (!piece?.value) {
      return text + letters.decode();
    }
    bytes += piece.value.length;
    if (bytes > limit) {
      await reader?.cancel();
      return null;
    }
    text += letters.decode(piece.value, { stream: true });
  }
}

/** The note with nothing in it but what is known here, or nothing when it is none. */
function check(text: string): Note | null {
  let told: Record<string, unknown> | null;
  try {
    told = JSON.parse(text) as Record<string, unknown> | null;
  } catch {
    return null;
  }
  const { kind, filesAfter, shownAfter, place, level, before, failure, detail } = told ?? {};
  switch (kind) {
    case 'configure':
    case 'chosen':
    case 'saved':
    case 'shared':
      return { kind };
    case 'shown': {
      const times =
        filesAfter === undefined && shownAfter === undefined
          ? {}
          : isTime(filesAfter) && isTime(shownAfter)
            ? { filesAfter, shownAfter }
            : null;
      return times && isIn(PLACES, place) && isIn(LEVELS, level) && typeof before === 'boolean'
        ? { kind, ...times, place, level, before }
        : null;
    }
    case 'failed':
      return isIn(FAILURES, failure) && typeof detail === 'string'
        ? { kind, failure, detail: clean(detail) }
        : null;
    default:
      return null;
  }
}

const isIn = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.some((known) => known === value);

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= LONGEST;

/**
 * The only words that nobody has chosen beforehand: those of an error. They can name an address, and what follows its
 * "?" or "#" is what a visitor has chosen, and no concern of ours.
 */
function clean(detail: string): string {
  const line = detail
    .replaceAll(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ')
    .replaceAll(/[?#]\S*/g, '')
    .replaceAll(/ {2,}/g, ' ')
    .trim();
  return [...line].slice(0, MOST_CHARACTERS).join('');
}

/** Those that say so. Cubot, whose name ends like theirs, makes phones. */
const ROBOT = /(?<!cu)bot|crawl|spider|slurp|preview|headless|lighthouse|\+http/i;

/** The first that fits. Android calls itself Linux as well, and an iPad mostly calls itself a Mac. */
const SYSTEMS = [
  ['Windows', 'Windows'],
  ['iPhone', 'iPhone'],
  ['iPad', 'iPad'],
  ['Android', 'Android'],
  ['CrOS', 'ChromeOS'],
  ['Macintosh', 'macOS'],
  ['Linux', 'Linux'],
] as const;

const systemOf = (agent: string): string =>
  SYSTEMS.find(([word]) => agent.includes(word))?.[1] ?? 'other';

/** By the word that has its version behind it. Safari has the version behind another word than its name. */
const BROWSERS: ReadonlyMap<string, string> = new Map([
  ['Version', 'Safari'],
  ['Chrome', 'Chrome'],
  ['CriOS', 'Chrome'],
  ['Firefox', 'Firefox'],
  ['FxiOS', 'Firefox'],
  ['Edg', 'Edge'],
  ['EdgA', 'Edge'],
  ['EdgiOS', 'Edge'],
]);

/** What every browser says, whichever it is. */
const SAID_BY_ALL = ['Mozilla', 'AppleWebKit', 'Gecko', 'Mobile', 'Safari'];

/**
 * Edge calls itself Chrome too, and puts its own name behind that. Every other browser that is built on Chrome and adds
 * a name of its own is none of these four.
 */
function browserOf(agent: string): string {
  const words = agent.replaceAll(/\([^)]*\)/g, '').matchAll(/([\w.-]+)\/(\d+)/g);
  const names = [...words].filter(([, name]) => !SAID_BY_ALL.includes(name));
  const [, name, version] = names.at(-1) ?? [];
  return name && names.every(([, word]) => BROWSERS.has(word))
    ? `${BROWSERS.get(name)} ${version}`
    : 'other';
}
