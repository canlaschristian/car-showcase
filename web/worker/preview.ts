import type { CarDto } from '../src/app/data/api/models';
import { readLink } from '../src/app/data/build-link';
import { carPicture } from '../src/app/data/car-pictures';
import { choicesOf } from '../src/app/data/choices';
import type { Env } from './index';

/**
 * What a chat or a social network shows for a link. Its program runs no JavaScript, so the app cannot tell it which car
 * a link leads to, and this Worker writes it into the page (ADR 23). What is left out here stays as src/index.html says
 * it for the whole site.
 */
export interface Preview {
  /** The name in the browser's tab, the same that the app gives this page a moment later. */
  tab: string;
  title?: string;
  words?: string;
  picture?: { address: string; shows: string };
}

/** A chat wants the whole address of a picture, and this is the one that visitors use. */
const SITE = 'https://longhall.dev';

/** The group of options that a picture shows. */
const PAINT = 'paint';

/** The one of the whole site, as it stands in the page. */
const OF_THE_SITE: Preview = { tab: 'Longhall' };

/** For an address that the app has no page for. */
export const NOT_FOUND: Preview = { tab: 'Not found · Longhall' };

/** The pages without a car, by their address. A short link has another code each time. */
const PAGES: Record<string, Preview | undefined> = {
  hall: { tab: 'The hall · Longhall' },
  about: {
    tab: 'How it works · Longhall',
    title: 'How it works',
    words: 'Every paint, rim and price of this car showroom is a row in a database.',
  },
  'about/rows': {
    tab: 'Change a row · Longhall',
    title: 'Change a row, and the car changes',
    words:
      'Two rows of a database paint this car. Give them another colour, and it follows at once.',
  },
  credits: {
    tab: 'Credits · Longhall',
    title: 'Credits',
    words:
      'Who made the 3D models of the cars, where they come from, their licences, and what this project changed.',
  },
  // Only the API knows which car it is, and the question would wake its database for every chat that a link passes.
  b: {
    tab: 'A car made for you · Longhall',
    title: 'Somebody made a car for you',
    words: 'Open it in the 3D hall, look at it from all sides, and change what you like.',
  },
};

/** The preview of a page of the app. */
export async function previewOf(url: URL, files: Env['ASSETS']): Promise<Preview> {
  const [, page, slug, configure] = url.pathname.split('/');
  if (page !== 'cars') {
    return PAGES[page === 'b' ? page : url.pathname.replace(/^\/|\/$/g, '')] ?? OF_THE_SITE;
  }
  try {
    return previewOfCar(await readCars(files, url), slug, Boolean(configure), url.searchParams);
  } catch {
    // Without the cars the app has no name for the page either. It comes all the same, and says what is wrong.
    return OF_THE_SITE;
  }
}

/** Only words of the catalogue get into it. What the address says is compared with them, and never written. */
function previewOfCar(
  cars: readonly CarDto[],
  slug: string,
  configure: boolean,
  query: URLSearchParams,
): Preview {
  const car = cars.find(({ card }) => card.slug === slug);
  if (!car) {
    return { tab: 'No such car · Longhall' };
  }
  const name = `${car.card.make} ${car.card.model}`;
  const tab = `${configure ? `Configure the ${name}` : name} · Longhall`;

  const { chosen, unknown } = readLink(car, query.get('o') ?? undefined);
  const paint = choicesOf(car, chosen).find(({ group }) => group.code === PAINT)?.option;
  const isAskedFor = PAINT in chosen;
  if (!paint || (!isAskedFor && unknown.some(({ group }) => group?.code === PAINT))) {
    return { tab };
  }
  const painted = `${name} in ${paint.label}`;
  return {
    tab,
    title: isAskedFor ? painted : name,
    words: firstSentenceOf(car.card.blurb),
    picture: { address: SITE + carPicture(car.card.slug, paint.code), shows: painted },
  };
}

/** Up to the first mark at the end of a word. The one in "3.0 l" is none. */
const firstSentenceOf = (text: string) => /^.*?[.!?](?=\s|$)/s.exec(text)?.[0] ?? text;

/** The cars of the catalogue file, once it has come. Each deploy starts this Worker anew, so they never get old. */
let known: readonly CarDto[] | undefined;

async function readCars(files: Env['ASSETS'], url: URL): Promise<readonly CarDto[]> {
  if (!known) {
    const file = await files.fetch(new URL('/catalogue/catalogue.json', url));
    known = ((await file.json()) as { cars: CarDto[] }).cars;
  }
  return known;
}

/** Writes a preview into the page of the app. Everything else in it stays as it is, its scripts above all. */
export function withPreview(page: string, { tab, title, words, picture }: Preview): string {
  const texts: Record<string, string | undefined> = {
    description: words,
    'og:title': title,
    'og:description': words,
    'og:image': picture?.address,
    'og:image:alt': picture?.shows,
  };
  return page
    .replace(/(<title>)[^<]*/, (_, start: string) => start + escaped(tab))
    .replace(
      /(<meta\s+(?:name|property)="([^"]*)"\s+content=")[^"]*/g,
      (tag, start: string, name: string) => {
        const text = texts[name];
        return text === undefined ? tag : start + escaped(text);
      },
    );
}

const ESCAPED: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escaped = (text: string) => text.replaceAll(/[&<>"]/g, (letter) => ESCAPED[letter]);
