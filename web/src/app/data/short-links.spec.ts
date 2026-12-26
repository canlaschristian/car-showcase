import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BuildDto } from './api/models';
import { Opening } from './build-repository';
import { OwnCars } from './own-cars';
import { CarToShare, ShortLinks } from './short-links';

const STANDARD =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';
/** The Porsche in lagoon blue from its side, and what it costs in the seed files. */
const BLUE: CarToShare = {
  slug: 'porsche-911-turbo-1975',
  view: 'side',
  codes: STANDARD.replace('signal-red', 'lagoon-blue'),
};
const PRICE = 148_650;
const BLACK: CarToShare = { ...BLUE, codes: STANDARD.replace('signal-red', 'night-black') };
const BMW: CarToShare = { slug: 'bmw-m3-1986', view: 'front', codes: 'paint-paper-white' };

/** The build behind a short link, as the database holds it. */
const buildOf = ({ slug, view, codes }: CarToShare, shareCode: string): BuildDto => ({
  shareCode,
  carSlug: slug,
  viewCode: view,
  lines: codes.split('.').map((optionCode) => ({
    groupCode: optionCode.slice(0, optionCode.indexOf('-')),
    optionCode,
    label: optionCode,
    price: optionCode === 'paint-lagoon-blue' ? 650 : 0,
  })),
  basePrice: 148_000,
  totalPrice: PRICE,
  savedAtUtc: '2026-12-22T11:30:00Z',
});

describe('ShortLinks', () => {
  let http: HttpTestingController;
  let links: ShortLinks;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    visit();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  /** Opens the site, which knows only what this browser has kept. */
  const visit = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    links = TestBed.inject(ShortLinks);
  };

  const second = 1000;
  const asleep = {
    status: 503,
    statusText: 'Error',
    headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '10' },
  };
  /** The build that the page asks to save now. The test fails when there is none, or more than one. */
  const request = () => http.expectOne(({ method }) => method === 'PUT');
  const nothingSent = () => http.expectNone(({ method }) => method === 'PUT');
  const idOf = ({ request: { url } }: TestRequest) => url.replace('/api/v1/builds/', '');
  /** The database stores the build and answers with its link. */
  const store = (sent: TestRequest, shareCode = '7kq2m9xt') => {
    const { carSlug: slug, viewCode: view, optionCodes } = sent.request.body;
    const build = buildOf({ slug, view, codes: optionCodes.join('.') }, shareCode);
    sent.flush(build, { headers: { 'X-Api-Commit': '3ff66f4' } });
    return build;
  };
  const state = (car = BLUE) => links.of(car, PRICE)?.now.state;
  const codesOfAll = () =>
    links.all().map(({ now }) => (now.state === 'saved' ? now.build.shareCode : now.state));

  it('has none for a car until somebody asks for one', () => {
    expect(links.of(BLUE, PRICE)).toBeNull();
    expect(links.all()).toEqual([]);
  });

  it('sends one option of every group and the view, and no price', () => {
    links.make(BLUE);

    const sent = request();
    expect(sent.request.body).toEqual({
      carSlug: BLUE.slug,
      optionCodes: BLUE.codes.split('.'),
      viewCode: 'side',
    });
    expect(idOf(sent)).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
    expect(state()).toBe('asking');

    const build = store(sent);

    expect(links.of(BLUE, PRICE)).toEqual({ ...BLUE, now: { state: 'saved', build } });
  });

  it('sends it once, however often the visitor presses the button', () => {
    links.make(BLUE);
    links.make(BLUE);
    request().flush({}, asleep);
    links.make(BLUE);
    nothingSent();
    vi.advanceTimersByTime(10 * second);
    store(request());

    links.make(BLUE);

    nothingSent();
    expect(state()).toBe('saved');
  });

  it('has another one for another view, because a link opens in its view', () => {
    links.make(BLUE);
    store(request());

    expect(state({ ...BLUE, view: 'front' })).toBeUndefined();
  });

  it('goes on with the same build until the database is awake', () => {
    links.make(BLUE);
    const first = request();
    first.flush({}, asleep);
    expect(state()).toBe('database-waking');

    vi.advanceTimersByTime(10 * second);

    const again = request();
    expect(idOf(again)).toBe(idOf(first));
    expect(again.request.body).toEqual(first.request.body);
    store(again);
    expect(state()).toBe('saved');
  });

  it('goes on with the first one while the visitor asks for another', () => {
    links.make(BLUE);
    const blue = request();
    blue.flush({}, asleep);

    links.make(BLACK);
    const black = request();
    store(black, 'bbbbbbbb');
    const meanwhile = codesOfAll();
    vi.advanceTimersByTime(10 * second);
    const again = request();
    store(again, 'aaaaaaaa');

    expect(idOf(black)).not.toBe(idOf(blue));
    expect(idOf(again)).toBe(idOf(blue));
    expect(meanwhile).toEqual(['database-waking', 'bbbbbbbb']);
    expect([state(), state(BLACK)]).toEqual(['saved', 'saved']);
  });

  it('keeps the id of a build that nobody answered for, because the database may hold it', () => {
    links.make(BLUE);
    const id = idOf(http.match(({ method }) => method === 'PUT')[0]);
    vi.advanceTimersByTime(180 * second);
    expect(state()).toBe('gave-up');

    links.make(BLUE);

    const again = request();
    expect(idOf(again)).toBe(id);
    store(again);
    expect(state()).toBe('saved');
  });

  it('knows whether one has come on this visit', () => {
    links.make(BLUE);
    const before = links.hasMadeOne();

    store(request());

    expect([before, links.hasMadeOne()]).toEqual([false, true]);
  });

  describe('has news once the wait for one has ended, until somebody has read them', () => {
    it.each([
      ['with a link', 'saved', () => store(request())],
      ['without one', 'gave-up', () => vi.advanceTimersByTime(180 * second)],
    ])('%s', (_, expected, end) => {
      links.make(BLUE);
      const before = links.news();
      if (expected === 'gave-up') {
        http.match(({ method }) => method === 'PUT');
      }

      end();
      const then = links.news();
      links.haveReadNews();

      expect(before).toBeNull();
      expect(then).toEqual(links.of(BLUE, PRICE));
      expect(then?.now.state).toBe(expected);
      expect(links.news()).toBeNull();
    });
  });

  describe('on the next visit', () => {
    it('knows the last ones, the newest first, and those on their way before them', () => {
      links.make(BLUE);
      store(request(), 'aaaaaaaa');
      links.make(BMW);
      store(request(), 'bbbbbbbb');

      visit();
      const kept = codesOfAll();
      links.make(BLACK);
      request();
      links.make(BMW);
      request();

      expect(kept).toEqual(['bbbbbbbb', 'aaaaaaaa']);
      expect(codesOfAll()).toEqual(['asking', 'asking', 'bbbbbbbb', 'aaaaaaaa']);
      expect(links.all()[0]).toMatchObject({ slug: BMW.slug });
      expect(links.hasMadeOne()).toBe(false);
    });

    it('has the one of a car that costs the same, and asks for another when its price has changed', () => {
      links.make(BLUE);
      store(request());

      visit();
      const same = links.of(BLUE, PRICE)?.now.state;
      const other = links.of(BLUE, PRICE + 500);
      links.make(BLUE);

      expect([same, other]).toEqual(['saved', null]);
      request();
      expect(links.of(BLUE, PRICE + 500)?.now.state).toBe('asking');
    });
  });

  describe('a link that somebody opens', () => {
    const opened = (code: string) => {
      const seen: Opening[] = [];
      links.find(code).subscribe((now) => seen.push(now));
      return seen;
    };

    it('comes from the database, which the visitor may have to wait for', () => {
      const seen = opened('cccccccc');

      const build = buildOf(BMW, 'cccccccc');
      http
        .expectOne('/api/v1/builds/by-code/cccccccc')
        .flush(build, { headers: { 'X-Api-Commit': '3ff66f4' } });

      expect(seen).toEqual([{ state: 'asking' }, { state: 'here', build }]);
      expect(links.all()).toEqual([]);
    });

    it('is there at once when this browser has made it, however it is written', () => {
      links.make(BLUE);
      const build = store(request(), '7kq2m9xt');
      visit();

      expect(opened('7kq2m9xt')).toEqual([{ state: 'here', build }]);
      expect(opened('7KQ2M9XT.')).toEqual([{ state: 'here', build }]);
    });

    it('is the one of its car from then on, at the price of its day', () => {
      const build = { ...buildOf(BLUE, 'cccccccc'), totalPrice: 140_600 };

      links.learn(build);

      expect(links.of(BLUE, 140_600)?.now).toEqual({ state: 'saved', build });
      expect(links.of(BLUE, PRICE)).toBeNull();
      // Somebody else has made it, so it stands neither in the list nor in this browser.
      expect(links.all()).toEqual([]);
      expect(TestBed.inject(OwnCars).links()).toEqual([]);
    });
  });
});
