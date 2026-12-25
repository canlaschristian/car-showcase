import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, Subject } from 'rxjs';
import { routes } from '../../app.routes';
import { PREFERS_REDUCED_MOTION } from '../../core/reduced-motion';
import { BuildDto } from '../../data/api/models';
import { BuildRepository, Opening } from '../../data/build-repository';
import { BuildStore } from '../../data/build-store';
import { Catalogue, CatalogueRepository } from '../../data/catalogue-repository';
import { SceneStore } from '../../data/scene-store';
import { SEED_CATALOGUE } from '../../data/seed.testing';

const CODES =
  'paint-lagoon-blue.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

/** The blue Porsche from its side, when it cost less than in the seed files. */
const saved: BuildDto = {
  shareCode: '7kq2m9xt',
  carSlug: 'porsche-911-turbo-1975',
  viewCode: 'side',
  lines: CODES.split('.').map((optionCode) => ({
    groupCode: optionCode.slice(0, optionCode.indexOf('-')),
    optionCode,
    label: optionCode,
    price: optionCode === 'paint-lagoon-blue' ? 600 : 0,
  })),
  basePrice: 140_000,
  totalPrice: 140_600,
  savedAtUtc: '2026-11-03T11:30:00Z',
};

describe('The page of a short link', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  /** What the page asked the database for, and the answers that a test gives. */
  let questions: { code: string; answer: Subject<Opening> }[];
  let file: Subject<Catalogue>;

  beforeEach(async () => {
    localStorage.clear();
    questions = [];
    file = new Subject();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        {
          provide: CatalogueRepository,
          useValue: { load: () => file, latest: () => NEVER },
        },
        {
          provide: BuildRepository,
          useValue: {
            open: (code: string) => {
              const answer = new Subject<Opening>();
              questions.push({ code, answer });
              return answer;
            },
          },
        },
        { provide: PREFERS_REDUCED_MOTION, useValue: signal(false) },
      ],
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
    await harness.navigateByUrl('/b/7kq2m9xt');
  });

  afterEach(() => localStorage.clear());

  const settled = () => harness.fixture.whenStable();
  const page = () => harness.routeNativeElement as HTMLElement;
  const words = (selector: string) =>
    page().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const catalogue = async (cars = SEED_CATALOGUE) => {
    file.next(cars);
    file.complete();
    await settled();
  };
  const answer = async (opening: Opening) => {
    questions.at(-1)!.answer.next(opening);
    await settled();
  };

  const heading = 'Somebody made a car for you';
  const said = () => [...page().querySelectorAll('[aria-live] p')].map((line) => line.textContent);

  it('says in the hall what is coming, while it asks the database for it', async () => {
    await catalogue();

    expect(questions.map(({ code }) => code)).toEqual(['7kq2m9xt']);
    expect(TestBed.inject(SceneStore).destination()).toEqual({ at: 'hall', position: 0 });
    expect(words('h1')).toBe(heading);
    expect(said()).toEqual(['Fetching it now.', 'This usually takes a second.']);
    expect(TestBed.inject(Title).getTitle()).toBe('A car made for you · Longhall');
    // The visitor can go on to the hall meanwhile.
    expect(words('a.button')).toBe('Look around the hall meanwhile');
    expect(page().querySelector('a.button')?.getAttribute('href')).toBe('/hall');
  });

  const sleeps = [
    'It is stored in a database that sleeps when nobody needs it, and is waking up now.',
    'That takes one to two minutes. The car opens by itself.',
  ];
  it.each([
    [{ state: 'waking' }, sleeps],
    [{ state: 'database-waking' }, sleeps],
    [
      { state: 'unreachable' },
      ['The database does not answer yet. Trying again.', 'The car opens by itself.'],
    ],
  ] as [Opening, string[]][])('says what it waits for: %o', async (opening, expected) => {
    await catalogue();

    await answer(opening);

    expect(said()).toEqual(expected);
    expect(words('h1')).toBe(heading);
    expect(page().querySelector('.time')).not.toBeNull();
  });

  it('goes on with the bar where it was for whoever comes back to the page', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:00:00Z') });
    await harness.navigateByUrl('/b/other234');
    const runs = () =>
      page().querySelector<HTMLElement>('.time')?.style.getPropertyValue('--since');
    expect(runs()).toBe('0s');

    await harness.navigateByUrl('/about');
    vi.setSystemTime(new Date('2026-12-25T10:00:42Z'));
    await harness.navigateByUrl('/b/other234');

    expect(runs()).toBe('42s');
    vi.useRealTimers();
  });

  it('opens the configurator with the build, at the price of its day and under the long address', async () => {
    await catalogue();
    const navigate = vi.spyOn(router, 'navigate');

    await answer({ state: 'here', build: saved });

    expect(router.url).toBe(`/cars/porsche-911-turbo-1975/configure?v=side&o=${CODES}`);
    // Back leads to where the visitor came from, and not to the short link again.
    expect(navigate.mock.calls[0][1]).toEqual(expect.objectContaining({ replaceUrl: true }));
    expect(words('.total [aria-live]')).toBe('Total $140,600');
    expect(TestBed.inject(BuildStore).saved()).toEqual(saved);
  });

  it('waits for the file with the cars before it opens the build', async () => {
    const navigate = vi.spyOn(router, 'navigate');
    questions[0].answer.next({ state: 'here', build: saved });
    TestBed.tick(); // the page is not at rest before the file has come
    expect(navigate).not.toHaveBeenCalled();
    expect(words('h1')).toBe(heading);

    await catalogue();

    expect(router.url).toContain('/cars/porsche-911-turbo-1975/configure');
  });

  it('says so for a car that has left the showroom, and keeps the address', async () => {
    const [, ...others] = SEED_CATALOGUE.cars;
    await catalogue({ ...SEED_CATALOGUE, cars: others });

    await answer({ state: 'here', build: saved });

    expect(words('h1')).toBe('The car behind this link is no longer in the showroom');
    expect(TestBed.inject(Title).getTitle()).toBe('No such car · Longhall');
    expect(page().querySelector('a.button')?.getAttribute('href')).toBe('/hall');
    expect(router.url).toBe('/b/7kq2m9xt');
    expect(TestBed.inject(SceneStore).destination()).toBeNull();
  });

  it('says so when no car has this code', async () => {
    await catalogue();

    await answer({ state: 'unknown' });

    expect(words('h1')).toBe('There is no car behind this link');
    expect(TestBed.inject(Title).getTitle()).toBe('No such car · Longhall');
    expect(TestBed.inject(SceneStore).destination()).toBeNull();
  });

  it('tells a screen reader that the link leads nowhere, in a line that was there before', async () => {
    await catalogue();
    const line = page().querySelector('.for-screen-readers[aria-live]')!;
    expect(line.textContent).toBe('');

    await answer({ state: 'unknown' });

    // A line that came together with its words would not be read out.
    expect(line.isConnected).toBe(true);
    expect(line.textContent).toBe('There is no car behind this link');
  });

  it('says when the database is back, once its free month is used up', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T20:00:00Z') });
    await catalogue();

    await answer({ state: 'used-up' });

    expect(words('h1')).toBe(heading);
    expect(said()).toEqual([
      'The database that keeps it is closed until 1\u00a0January, because its free month is used up.',
      'Ask the sender for the long link. It works without the database.',
    ]);
    // Nothing comes any more.
    expect(page().querySelector('.time, button')).toBeNull();
    expect(words('a.button')).toBe('Look around the hall');
    vi.useRealTimers();
  });

  it('asks again when the visitor wants to, after nobody answered', async () => {
    await catalogue();
    await answer({ state: 'gave-up' });
    expect(said()).toEqual([
      'The database does not answer.',
      'You can also ask the sender for the long link. It works without the database.',
    ]);

    const button = page().querySelector('button')!;
    button.focus();
    button.click();
    await settled();

    expect(questions).toHaveLength(2);
    await answer({ state: 'waking' });
    expect(said()).toEqual(sleeps);
    // It keeps its place and the focus, and has nothing to do meanwhile.
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    button.click();
    await settled();
    expect(questions).toHaveLength(2);
  });
});
