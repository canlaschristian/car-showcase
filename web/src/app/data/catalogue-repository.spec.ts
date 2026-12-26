import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CatalogueRepository, LatestCar } from './catalogue-repository';
import { catalogue } from './catalogue.testing';

const address = '/api/v1/cars/bmw-m3-1986';
const bmw = catalogue.cars[1];
const second = 1000;
const minute = 60 * second;

describe('CatalogueRepository', () => {
  let http: HttpTestingController;
  let repository: CatalogueRepository;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(CatalogueRepository);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('opens with the file that belongs to this page, and leaves the API alone', () => {
    const loaded = vi.fn();
    repository.load().subscribe(loaded);

    http.expectOne('/catalogue/catalogue.json').flush(catalogue);

    expect(loaded).toHaveBeenCalledExactlyOnceWith(catalogue);
  });

  describe('takes a file for one that did not come, so that nobody waits for what is not in it,', () => {
    const { showroom, cars } = catalogue;
    const [porsche, ...others] = cars;
    /** The file with something else in the place of the Porsche. */
    const withPorsche = (car: object) => ({
      ...catalogue,
      cars: [{ ...porsche, ...car }, ...others],
    });

    it.each<[string, object | null]>([
      ['nothing in it', {}],
      ['no data', null],
      ['no bays', { ...catalogue, showroom: { bays: [] } }],
      ['no list of bays', { ...catalogue, showroom: {} }],
      ['no cars', { ...catalogue, cars: [] }],
      ['a bay whose car it does not have', { ...catalogue, cars: others }],
      ['no credits, which every page shows', { showroom, cars }],
      ['a car without a card', withPorsche({ card: undefined })],
      ['a car without figures on its card', withPorsche({ card: { slug: porsche.card.slug } })],
      ['a car without a view', withPorsche({ views: [] })],
      ['a car without a list of views', withPorsche({ views: undefined })],
      ['a car without figures', withPorsche({ specs: undefined })],
      ['a car without groups of options', withPorsche({ optionGroups: undefined })],
      ['a group without options', withPorsche({ optionGroups: [{ code: 'paint' }] })],
    ])('when it has %s', (_, file) => {
      const [loaded, failed] = [vi.fn(), vi.fn()];
      repository.load().subscribe({ next: loaded, error: failed });

      http.expectOne('/catalogue/catalogue.json').flush(file);

      expect(loaded).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledOnce();
    });
  });

  describe('when it asks the API for a car', () => {
    let seen: LatestCar[];
    let finished: boolean;
    let leave: () => void;

    beforeEach(() => {
      seen = [];
      finished = false;
      const asking = repository.latest('bmw-m3-1986').subscribe({
        next: (answer) => seen.push(answer),
        complete: () => (finished = true),
      });
      leave = () => asking.unsubscribe();
    });

    const pass = (milliseconds: number) => vi.advanceTimersByTime(milliseconds);
    const states = () => seen.map(({ state }) => state);

    const answer = () =>
      http.expectOne(address).flush(bmw, { headers: { 'X-Api-Commit': '3ff66f4' } });
    /** An error as our API describes it. */
    const problem = (status: number, headers: Record<string, string> = {}) =>
      http.expectOne(address).flush(
        { status },
        {
          status,
          statusText: 'Error',
          headers: { 'Content-Type': 'application/problem+json', ...headers },
        },
      );
    /** An error page of somebody on the way, such as Azure or Cloudflare. */
    const page = (status: number) =>
      http.expectOne(address).flush('<h1>Error</h1>', {
        status,
        statusText: 'Error',
        headers: { 'Content-Type': 'text/html' },
      });

    it('hands over the car with the commit of the API, and never asks again', () => {
      answer();

      expect(seen).toEqual([
        { state: 'asking' },
        { state: 'here', car: bmw, apiCommit: '3ff66f4' },
      ]);
      expect(finished).toBe(true);
      pass(60 * minute);
      http.expectNone(address);
      expect(states()).toEqual(['asking', 'here']);
    });

    it('says after two seconds without an answer that something is waking up', () => {
      pass(1.9 * second);
      expect(states()).toEqual(['asking']);

      pass(0.1 * second);
      expect(states()).toEqual(['asking', 'waking']);

      answer();
      expect(states()).toEqual(['asking', 'waking', 'here']);
    });

    it('does not ask a second time while the first question is open', () => {
      pass(30 * second);

      http.expectOne(address);
    });

    it('asks every ten seconds while the database wakes up', () => {
      problem(503, { 'Retry-After': '10' });
      expect(states()).toEqual(['asking', 'database-waking']);

      pass(9.9 * second);
      http.expectNone(address);
      pass(0.1 * second);
      problem(503, { 'Retry-After': '10' });

      pass(10 * second);
      answer();

      expect(states()).toEqual(['asking', 'database-waking', 'database-waking', 'here']);
    });

    it('counts these ten seconds from question to question, not from the answer', () => {
      pass(4 * second);
      problem(503, { 'Retry-After': '10' });

      pass(5.9 * second);
      http.expectNone(address);
      pass(0.1 * second);
      answer();

      expect(states().at(-1)).toBe('here');
    });

    it('asks again after a second when the API has held the question for longer than that', () => {
      pass(16 * second); // as long as Azure holds the sign-in to a sleeping database
      problem(503, { 'Retry-After': '10' });

      pass(0.9 * second);
      http.expectNone(address);
      pass(0.1 * second);
      answer();

      expect(states()).toEqual(['asking', 'waking', 'database-waking', 'here']);
    });

    it.each([
      ['the month of the free database is used up', 503, 'used-up'],
      ['the car is not published any more', 404, 'gone'],
    ])('stops when %s', (_, status, state) => {
      problem(status);

      expect(states()).toEqual(['asking', state]);
      expect(finished).toBe(true);
      pass(60 * minute);
      http.expectNone(address);
    });

    it.each([
      ['refuses the call, as it does for a moment during a deploy', () => problem(403)],
      ['has an error', () => problem(500)],
      ['is out of reach for the Worker', () => problem(502)],
      ['is replaced by a page of Azure that says 503', () => page(503)],
      ['is replaced by a page of Azure that says 404', () => page(404)],
      ['has no network', () => http.expectOne(address).error(new ProgressEvent('error'))],
      ['is replaced by data of somebody else', () => http.expectOne(address).flush({ ok: true })],
      ['is replaced by an empty answer', () => http.expectOne(address).flush(null)],
    ])('asks again when the API %s', (_, fail) => {
      fail();
      expect(states()).toEqual(['asking', 'unreachable']);

      pass(10 * second);
      answer();

      expect(states()).toEqual(['asking', 'unreachable', 'here']);
    });

    it('gives up after three minutes of errors', () => {
      for (let time = 0; time < 3 * minute; time += 10 * second) {
        problem(503, { 'Retry-After': '10' });
        pass(10 * second);
      }

      expect(states().at(-1)).toBe('gave-up');
      expect(finished).toBe(true);
      pass(60 * minute);
      http.expectNone(address);
    });

    it.each([
      ['three minutes without any answer', () => pass(3 * minute), ['asking', 'waking', 'gave-up']],
      ['the visitor has left the page', () => leave(), ['asking']],
    ])('drops the open question after %s', (_, end, expected) => {
      const question: TestRequest = http.expectOne(address);

      end();

      expect(question.cancelled).toBe(true);
      pass(60 * minute);
      http.expectNone(address);
      expect(states()).toEqual(expected);
    });

    it('does not ask again after the visitor has left the page', () => {
      problem(503, { 'Retry-After': '10' });

      leave();
      pass(60 * minute);

      http.expectNone(address);
    });
  });
});
