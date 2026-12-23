import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BuildDto, SaveBuildRequest } from './api/models';
import { BuildRepository, Opening, Saving } from './build-repository';

const id = '0b7e2f1c-5d3a-4a86-9d0e-8f0c2b6a1e55';
const second = 1000;

const wish: SaveBuildRequest = {
  carSlug: 'porsche-911-turbo-1975',
  optionCodes: ['paint-lagoon-blue', 'finish-matte'],
  viewCode: 'side',
};
const saved: BuildDto = {
  shareCode: '7kq2m9xt',
  carSlug: 'porsche-911-turbo-1975',
  viewCode: 'side',
  lines: [
    { groupCode: 'paint', optionCode: 'paint-lagoon-blue', label: 'Lagoon blue', price: 650 },
    { groupCode: 'finish', optionCode: 'finish-matte', label: 'Matte', price: 2100 },
  ],
  basePrice: 148000,
  totalPrice: 150750,
  savedAtUtc: '2026-12-22T11:30:00Z',
};

describe('BuildRepository', () => {
  let http: HttpTestingController;
  let repository: BuildRepository;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(BuildRepository);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  const fromTheApi = { 'X-Api-Commit': '3ff66f4' };
  /** An error as our API describes it. */
  const problem = (status: number, headers: Record<string, string> = {}) => ({
    status,
    statusText: 'Error',
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });

  describe('saves a build', () => {
    let seen: Saving[];
    const request = () => http.expectOne({ method: 'PUT', url: `/api/v1/builds/${id}` });

    beforeEach(() => {
      seen = [];
      repository.save(id, wish).subscribe((known) => seen.push(known));
    });

    it.each([
      ['a new build', 201],
      ['a build that is stored already', 200],
    ])('under the id of the page, and hands over what the database holds, for %s', (_, status) => {
      const sent = request();
      expect(sent.request.body).toEqual(wish);

      sent.flush(saved, { status, statusText: 'Fine', headers: fromTheApi });

      expect(seen).toEqual([{ state: 'asking' }, { state: 'saved', build: saved }]);
    });

    it('sends the same build under the same id every ten seconds while the database wakes up', () => {
      request().flush({}, problem(503, { 'Retry-After': '10' }));
      vi.advanceTimersByTime(10 * second);
      const again = request();
      expect(again.request.body).toEqual(wish);

      again.flush(saved, { status: 201, statusText: 'Created', headers: fromTheApi });

      expect(seen.map(({ state }) => state)).toEqual(['asking', 'database-waking', 'saved']);
    });

    it('sends it again also when the answer to the first try got lost', () => {
      request().error(new ProgressEvent('error'));
      vi.advanceTimersByTime(10 * second);

      request().flush(saved, { headers: fromTheApi });

      expect(seen.map(({ state }) => state)).toEqual(['asking', 'unreachable', 'saved']);
    });

    it('waits for its turn when more than ten saves came within a minute', () => {
      request().flush({}, problem(429));
      vi.advanceTimersByTime(10 * second);
      request().flush({}, problem(429));
      vi.advanceTimersByTime(10 * second);

      request().flush(saved, { headers: fromTheApi });

      expect(seen.map(({ state }) => state)).toEqual(['asking', 'limit', 'limit', 'saved']);
    });

    it.each([
      ['the month of the free database is used up', 503, {}, { state: 'used-up' }],
      [
        'the car cannot have an option',
        400,
        {
          title: 'One or more validation errors occurred.',
          errors: { optionCodes: ["The 911 Turbo does not offer the option 'finish-matte'."] },
        },
        { state: 'refused', why: "The 911 Turbo does not offer the option 'finish-matte'." },
      ],
      [
        'several things are wrong',
        400,
        { errors: { optionCodes: ['One.', 'Two.'], viewCode: ['Three.'] } },
        { state: 'refused', why: 'One. Two. Three.' },
      ],
      [
        'the id belongs to another build',
        409,
        { title: 'This id belongs to another build.' },
        { state: 'refused', why: 'This id belongs to another build.' },
      ],
    ])('stops when %s, and says so', (_, status, body, last) => {
      request().flush(body, problem(status));

      expect(seen).toEqual([{ state: 'asking' }, last]);
      vi.advanceTimersByTime(3600 * second);
      http.expectNone(`/api/v1/builds/${id}`);
    });
  });

  describe('opens a saved build', () => {
    let seen: Opening[];
    const request = () => http.expectOne('/api/v1/builds/by-code/7kq2m9xt');

    beforeEach(() => {
      seen = [];
      repository.open('7kq2m9xt').subscribe((known) => seen.push(known));
    });

    it('by its share code, also when the database has to wake up first', () => {
      request().flush({}, problem(503, { 'Retry-After': '10' }));
      vi.advanceTimersByTime(10 * second);

      request().flush(saved, { headers: fromTheApi });

      expect(seen).toEqual([
        { state: 'asking' },
        { state: 'database-waking' },
        { state: 'here', build: saved },
      ]);
    });

    it('says so when there is none, and does not ask again', () => {
      request().flush({}, problem(404));

      expect(seen).toEqual([{ state: 'asking' }, { state: 'unknown' }]);
      vi.advanceTimersByTime(3600 * second);
      http.expectNone('/api/v1/builds/by-code/7kq2m9xt');
    });
  });
});
