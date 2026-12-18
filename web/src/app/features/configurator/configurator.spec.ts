import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import { routes } from '../../app.routes';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository, LatestCar } from '../../data/catalogue-repository';
import { PAGE_COMMIT } from '../../data/page-commit';

const bmw = catalogue.cars[1];

describe('Configurator', () => {
  /** The open questions to the API, by car. A test answers them. */
  let questions: Record<string, Subject<LatestCar>>;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    questions = {};
    const repository: Pick<CatalogueRepository, 'load' | 'latest'> = {
      load: () => of(catalogue),
      latest: (slug) => (questions[slug] = new Subject()),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: repository },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  const open = async (slug: string) => {
    await harness.navigateByUrl(`/cars/${slug}/configure`);
    await harness.fixture.whenStable();
  };
  const answer = async (slug: string, latest: LatestCar) => {
    questions[slug].next(latest);
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;
  const text = (selector: string) =>
    page().querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();

  it('shows the car from the file at once, while the API is still asleep', async () => {
    await open('bmw-m3-1986');

    expect(text('h1')).toBe('BMW M3');
    expect(page().textContent).toContain('1986');
    expect(page().textContent).toContain('A few words about the M3.');
    expect(page().textContent).toContain('$92,000');
  });

  it('shows every figure with its unit, and where they come from', async () => {
    await open('bmw-m3-1986');

    const figures = [...page().querySelectorAll('.figures dl > div')].map(
      (row) => row.querySelector('dt')?.textContent + ': ' + row.querySelector('dd')?.textContent,
    );
    expect(figures).toEqual(['Engine: Flat six', 'Power: 260\u00a0PS', 'Weight: 1,140\u00a0kg']);

    const sources = [...page().querySelectorAll<HTMLAnchorElement>('.figures a')];
    expect(sources.map((link) => [link.textContent, link.href])).toEqual([
      ['example.com', 'https://www.example.com/bmw-m3-1986'],
    ]);
  });

  it('shows every option with its price, and which one is standard', async () => {
    await open('bmw-m3-1986');

    expect(text('.options h3')).toBe('Paint');
    const options = [...page().querySelectorAll('.options li')].map((option) =>
      option.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(options).toEqual(['Signal red standard', 'Lagoon blue + $650']);
    const swatch = page().querySelector<HTMLElement>('.options li .swatch');
    expect(swatch?.style.backgroundColor).toBe('rgb(181, 18, 27)');
  });

  it.each<[LatestCar, string]>([
    [{ state: 'asking' }, 'Asking for the prices of today.'],
    [{ state: 'waking' }, 'API and database are waking up, which can take a minute.'],
    [{ state: 'database-waking' }, 'The API is awake, its database is still waking up.'],
    [{ state: 'unreachable' }, 'The API cannot be reached. Trying again.'],
    [{ state: 'used-up' }, 'The free database has used up this month'],
    [{ state: 'gave-up' }, 'The API did not answer.'],
    [{ state: 'here', car: bmw, apiCommit: '3ff66f4' }, 'These are the prices of today.'],
  ])('says in words what it knows: %o', async (latest, words) => {
    await open('bmw-m3-1986');

    await answer('bmw-m3-1986', latest);

    expect(text('[role=status]')).toContain(words);
    expect(text('h1')).toBe('BMW M3');
  });

  it('takes over a new price from the API', async () => {
    await open('bmw-m3-1986');
    const dearer = { ...bmw, card: { ...bmw.card, basePrice: 93000 } };

    await answer('bmw-m3-1986', { state: 'here', car: dearer, apiCommit: '3ff66f4' });

    expect(page().textContent).toContain('$93,000');
    expect(page().textContent).not.toContain('$92,000');
  });

  it('names the version of the API only when it is not the one of the page', async () => {
    await open('bmw-m3-1986');

    await answer('bmw-m3-1986', { state: 'here', car: bmw, apiCommit: '3ff66f4' });
    expect(text('[role=status]')).not.toContain('3ff66f4');

    await answer('bmw-m3-1986', { state: 'here', car: bmw, apiCommit: 'd5b1c86' });
    expect(text('[role=status]')).toContain('d5b1c86');
  });

  it('asks for the next car when the visitor goes there, and drops the old question', async () => {
    await open('bmw-m3-1986');
    expect(questions['bmw-m3-1986'].observed).toBe(true);

    page().querySelector<HTMLAnchorElement>('a[rel=next]')?.click();
    await harness.fixture.whenStable();

    expect(text('h1')).toBe('Mazda RX-7');
    expect(questions['bmw-m3-1986'].observed).toBe(false);
    expect(questions['mazda-rx7-1992'].observed).toBe(true);
  });

  it('asks only once for a car, also when the answer changes its price', async () => {
    await open('bmw-m3-1986');
    const first = questions['bmw-m3-1986'];

    await answer('bmw-m3-1986', { state: 'here', car: { ...bmw }, apiCommit: '3ff66f4' });

    expect(questions['bmw-m3-1986']).toBe(first);
  });

  it('stops asking when the visitor goes back to the list', async () => {
    await open('bmw-m3-1986');

    await harness.navigateByUrl('/');

    expect(questions['bmw-m3-1986'].observed).toBe(false);
  });

  it('has no way on at the two ends of the hall', async () => {
    await open('porsche-911-turbo-1975');
    expect(text('a[rel=prev]')).toBeUndefined();
    expect(text('a[rel=next]')).toContain('BMW M3');

    await open('mazda-rx7-1992');
    expect(text('a[rel=prev]')).toContain('BMW M3');
    expect(text('a[rel=next]')).toBeUndefined();
  });

  it('puts the name of the car into the title of the tab', async () => {
    await open('bmw-m3-1986');
    expect(document.title).toBe('BMW M3 · Longhall');

    await open('mazda-rx7-1992');
    expect(document.title).toBe('Mazda RX-7 · Longhall');
  });

  it('does not wake the API for a car that does not exist', async () => {
    await open('unknown');

    expect(page().textContent).toContain('This car is not in the showroom.');
    expect(page().querySelector('a')?.getAttribute('href')).toBe('/');
    expect(document.title).toBe('Longhall');
    expect(questions).toEqual({});
  });

  it('says so when the car has left the showroom since this page was made', async () => {
    await open('bmw-m3-1986');

    await answer('bmw-m3-1986', { state: 'gone' });

    expect(page().textContent).toContain('This car is not in the showroom.');
    expect(page().textContent).not.toContain('$92,000');
  });
});
