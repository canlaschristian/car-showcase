import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import { routes } from '../../app.routes';
import { PageFocus } from '../../core/page-focus';
import { PREFERS_REDUCED_MOTION } from '../../core/reduced-motion';
import { CarDto, OptionDto } from '../../data/api/models';
import { BuildStore } from '../../data/build-store';
import { catalogue, VIEWS } from '../../data/catalogue.testing';
import { CatalogueRepository, LatestCar } from '../../data/catalogue-repository';
import { PAGE_COMMIT } from '../../data/page-commit';
import { Preferences } from '../../data/preferences';
import { SceneStore } from '../../data/scene-store';
import { viewOf } from '../../data/views';

describe('Configurator', () => {
  let harness: RouterTestingHarness;
  let scene: SceneStore;
  let router: Router;
  /** The open questions to the API, by car. A test answers them. */
  let questions: Record<string, Subject<LatestCar>>;
  const [, bmw] = catalogue.cars;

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
        { provide: PREFERS_REDUCED_MOTION, useValue: signal(false) },
      ],
    });
    harness = await RouterTestingHarness.create();
    scene = TestBed.inject(SceneStore);
    router = TestBed.inject(Router);
  });

  const go = async (address: string) => {
    await harness.navigateByUrl(address);
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const views = () => [...page().querySelectorAll<HTMLButtonElement>('[aria-label=Views] button')];
  /** What a screen reader says of a button. */
  const nameOf = (button: Element) => words(button.querySelector(':not([aria-hidden])') ?? button);
  const view = (label: string) => views().find((button) => nameOf(button) === label);
  const click = async (element: HTMLElement | undefined | null) => {
    element?.click();
    await harness.fixture.whenStable();
  };
  const answer = async (slug: string, latest: LatestCar) => {
    questions[slug].next(latest);
    await harness.fixture.whenStable();
  };
  const text = (selector: string) => words(page().querySelector(selector));
  /** The BMW with other paints than in the file. */
  const paints = bmw.optionGroups[0].options;
  const withPaints = (options: OptionDto[]): CarDto => ({
    ...bmw,
    optionGroups: [{ ...bmw.optionGroups[0], options }],
  });
  /** The option that the car shows in the group of its paint. */
  const paint = () =>
    TestBed.inject(BuildStore)
      .choices()
      .find(({ group }) => group.code === 'paint')?.option.code;
  const press = async (key: string, on: EventTarget = document.body) => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await harness.fixture.whenStable();
  };

  it('stops the camera at the car in the view that the address names', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');

    expect(scene.destination()).toEqual({
      at: 'configure',
      slug: 'bmw-m3-1986',
      view: viewOf(bmw, 'side'),
    });
    expect(TestBed.inject(Title).getTitle()).toBe('Configure the BMW M3 · Longhall');
  });

  it('starts in the first view when the address names none, or one that the car does not have', async () => {
    await go('/cars/bmw-m3-1986/configure');
    const none = scene.destination();
    await go('/cars/bmw-m3-1986/configure?v=underneath');

    expect(none).toEqual({
      at: 'configure',
      slug: 'bmw-m3-1986',
      view: viewOf(bmw, 'three-quarter'),
    });
    expect(scene.destination()).toEqual(none);
    // The address names the view that the camera shows.
    expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=three-quarter&o=paint-signal-red');
  });

  it('takes the first view and the first choices of an address that holds them twice', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side&v=top&o=paint-lagoon-blue&o=paint-signal-red');

    expect(scene.destination()).toMatchObject({ view: { code: 'side' } });
    expect(paint()).toBe('paint-lagoon-blue');
  });

  it('shows a button for every view, and marks the view that it shows', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');

    expect(views().map(nameOf)).toEqual(VIEWS.map(({ label }) => label));
    expect(
      views()
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map(words),
    ).toEqual(['Side']);
  });

  it('has a short name for a long one where the bar is narrow, which no screen reader reads', async () => {
    await go('/cars/bmw-m3-1986/configure');

    const brief = views().map((button) => words(button.querySelector('[aria-hidden=true]')));
    expect(brief).toEqual(['¾', undefined, undefined, undefined, undefined, undefined]);
  });

  it('changes the view in the address, without a new step in the history', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side&o=paint-signal-red');
    const navigate = vi.spyOn(router, 'navigate');

    await click(view('Front'));

    expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=front&o=paint-signal-red');
    expect(navigate.mock.calls[0][1]).toEqual(expect.objectContaining({ replaceUrl: true }));
  });

  it('takes the camera back to the view when its button is pressed again', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side&o=paint-signal-red');
    const before = scene.viewPresses();

    await click(view('Side'));

    expect(scene.viewPresses()).toBe(before + 1);
    expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=side&o=paint-signal-red');
  });

  it('chooses the views with the number keys', async () => {
    await go('/cars/bmw-m3-1986/configure');
    const visited: string[] = [];

    for (const key of ['2', '5', '6', '1']) {
      await press(key);
      visited.push(router.url);
    }

    expect(visited).toEqual([
      '/cars/bmw-m3-1986/configure?v=front&o=paint-signal-red',
      '/cars/bmw-m3-1986/configure?v=top&o=paint-signal-red',
      '/cars/bmw-m3-1986/configure?v=detail&o=paint-signal-red',
      '/cars/bmw-m3-1986/configure?v=three-quarter&o=paint-signal-red',
    ]);
  });

  it('offers no views in a browser that cannot draw in 3D, because its picture shows only one', async () => {
    scene.canDraw.set(false);
    await go('/cars/bmw-m3-1986/configure?v=side');

    expect(views()).toEqual([]);
    await press('1');
    expect(router.url).toContain('v=side');
    // The neighbouring cars stay.
    expect([...page().querySelectorAll('[aria-label="Neighbouring cars"] a')].map(words)).toEqual([
      'Previous car',
      'Next car',
    ]);
  });

  it('leaves the number keys alone for a visitor who switched them off', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');
    TestBed.inject(Preferences).switchNumberKeys(false);

    await press('2');

    expect(scene.destination()).toMatchObject({ view: { code: 'side' } });
    // The other keys still lead on.
    await press('ArrowLeft');
    expect(router.url).toContain('/cars/porsche-911-turbo-1975/configure');
  });

  it('opens the configurator of the neighbouring car in the same view, also with the arrow keys', async () => {
    await go('/cars/bmw-m3-1986/configure?v=rear');

    expect(page().querySelector('a[rel=next]')?.getAttribute('href')).toBe(
      '/cars/mazda-rx7-1992/configure?v=rear&o=paint-signal-red',
    );
    await press('ArrowLeft');

    expect(router.url).toBe('/cars/porsche-911-turbo-1975/configure?v=rear&o=paint-signal-red');
    // At the end of the hall the link stays in its place, so that it keeps the focus, but leads nowhere.
    const previous = page().querySelector('a[rel=prev]');
    expect(previous?.hasAttribute('href')).toBe(false);
    expect(previous?.getAttribute('aria-disabled')).toBe('true');
    expect(previous?.getAttribute('tabindex')).toBe('0');
    expect(
      [...page().querySelectorAll('.neighbours [aria-disabled=true]')].map((each) => words(each)),
    ).toEqual(['Previous car']);
  });

  it('opens the neighbouring car also while its heading has the focus, as on every way in', async () => {
    TestBed.inject(PageFocus);
    await go('/cars/bmw-m3-1986');
    await go('/cars/bmw-m3-1986/configure?v=rear');
    const focused = document.activeElement!;

    await press('ArrowLeft', focused);

    expect(words(focused)).toBe('Configure the Porsche 911 Turbo');
    expect(router.url).toBe('/cars/porsche-911-turbo-1975/configure?v=rear&o=paint-signal-red');
  });

  it('goes back to the car with Escape, and with its link', async () => {
    await go('/cars/bmw-m3-1986/configure?v=rear');
    const back = [...page().querySelectorAll('a')].find(
      (anchor) => words(anchor) === 'Back to the car',
    );

    await press('Escape');

    expect(back?.getAttribute('href')).toBe('/cars/bmw-m3-1986');
    expect(router.url).toBe('/cars/bmw-m3-1986');
  });

  describe('its choices', () => {
    it('writes every choice into the address, without a new step in the history', async () => {
      const navigate = vi.spyOn(router, 'navigate');

      await go('/cars/bmw-m3-1986/configure?v=side');

      expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=side&o=paint-signal-red');
      expect(navigate.mock.calls.at(-1)?.[1]).toEqual(
        expect.objectContaining({ replaceUrl: true }),
      );
    });

    it('shows the choices that the address names', async () => {
      await go('/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue');

      expect(paint()).toBe('paint-lagoon-blue');
      expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue');
    });

    it('shows the default of a group whose option the car does not have, and says so', async () => {
      await go('/cars/bmw-m3-1986/configure?v=side&o=paint-gold');

      expect(paint()).toBe('paint-signal-red');
      expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=side&o=paint-signal-red');
      expect(text('.notice')).toBe(
        'This link asks for paint-gold, which the M3 does not have. Paint shows Signal red, its standard option.',
      );
    });

    it('still says what it shows instead once the API has answered with the car of today', async () => {
      await go('/cars/bmw-m3-1986/configure?v=side&o=paint-gold');

      // The API's car is another object than the file's, as a copy is.
      await answer('bmw-m3-1986', {
        state: 'here',
        car: structuredClone(bmw),
        apiCommit: '3ff66f4',
      });

      expect(text('.notice')).toBe(
        'This link asks for paint-gold, which the M3 does not have. Paint shows Signal red, its standard option.',
      );
    });

    it('shows an option that only the API knows once it has answered, and takes the notice back', async () => {
      await go('/cars/bmw-m3-1986/configure?v=side&o=paint-gold');

      await answer('bmw-m3-1986', {
        state: 'here',
        car: withPaints([...paints, { ...paints[0], code: 'paint-gold', isDefault: false }]),
        apiCommit: 'd5b1c86',
      });

      expect(paint()).toBe('paint-gold');
      expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=side&o=paint-gold');
      expect(page().querySelector('.notice')).toBeNull();
    });

    it('says so when the API has withdrawn an option of the address that this page has written', async () => {
      // Without a view: the page adds one to the address, before the API has answered.
      await go('/cars/bmw-m3-1986/configure?o=paint-lagoon-blue');

      await answer('bmw-m3-1986', {
        state: 'here',
        car: withPaints([paints[0]]),
        apiCommit: 'd5b1c86',
      });

      expect(paint()).toBe('paint-signal-red');
      expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=three-quarter&o=paint-signal-red');
      expect(text('.notice')).toBe(
        'This link asks for paint-lagoon-blue, which the M3 does not have. Paint shows Signal red, its standard option.',
      );
    });

    it('says so also for a code that belongs to no group of the car', async () => {
      await go('/cars/bmw-m3-1986/configure?o=paint-lagoon-blue.sunroof-open');

      expect(paint()).toBe('paint-lagoon-blue');
      expect(text('.notice')).toBe('This link asks for sunroof-open, which the M3 does not have.');
    });

    it('names three of the options that the car does not have, and counts the others', async () => {
      await go('/cars/bmw-m3-1986/configure?o=sunroof-open.tow-bar.roof-rack.ski-box.spoiler-tall');

      expect(text('.notice')).toBe(
        'This link asks for sunroof-open, tow-bar, roof-rack and 2 more, which the M3 does not have.',
      );
    });

    it('cuts a name that would fill the panel', async () => {
      await go(`/cars/bmw-m3-1986/configure?o=paint-${'gold'.repeat(400)}`);

      expect(text('.notice')).toBe(
        'This link asks for paint-goldgoldgoldgoldgoldgold…, which the M3 does not have. Paint shows Signal red, its standard option.',
      );
    });

    it('keeps the choices of a car when the visitor goes to the next car and back', async () => {
      await go('/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue');

      await click(page().querySelector<HTMLElement>('a[rel=next]'));
      expect(router.url).toBe('/cars/mazda-rx7-1992/configure?v=side&o=paint-signal-red');
      expect(page().querySelector('a[rel=prev]')?.getAttribute('href')).toBe(
        '/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue',
      );

      await click(page().querySelector<HTMLElement>('a[rel=prev]'));
      expect(paint()).toBe('paint-lagoon-blue');
    });

    it('leaves the choices to the visit when the visitor goes back to the car', async () => {
      await go('/cars/bmw-m3-1986/configure?o=paint-lagoon-blue');

      await press('Escape');

      expect(TestBed.inject(BuildStore).slug()).toBeNull();
      expect(TestBed.inject(BuildStore).linkFor('bmw-m3-1986')).toBe('paint-lagoon-blue');
    });
  });

  describe('the API', () => {
    it('asks the API for the car, and works from the file until it answers', async () => {
      await go('/cars/bmw-m3-1986/configure');

      expect(questions['bmw-m3-1986'].observed).toBe(true);
      expect(text('.news')).toBe('Asking for the prices of today.');
      expect(TestBed.inject(BuildStore).price()).toBe(92_000);
    });

    it('takes over the prices of the API', async () => {
      await go('/cars/bmw-m3-1986/configure');
      const dearer = { ...bmw, card: { ...bmw.card, basePrice: 93_000 } };

      await answer('bmw-m3-1986', { state: 'here', car: dearer, apiCommit: '3ff66f4' });

      expect(TestBed.inject(BuildStore).price()).toBe(93_000);
      expect(text('.news')).toBe('These are the prices of today.');
    });

    it('says in one short line which prices it shows, whatever the API does', async () => {
      await go('/cars/bmw-m3-1986/configure');
      const states = ['waking', 'database-waking', 'unreachable', 'gave-up', 'used-up'] as const;
      const lines = [text('.news')];

      for (const state of states) {
        await answer('bmw-m3-1986', { state });
        lines.push(text('.news'));
      }

      expect(lines).toEqual([
        'Asking for the prices of today.',
        'Prices of the last update. The API is waking up.',
        'Prices of the last update. The database is waking up.',
        'Prices of the last update. Trying to reach the API.',
        'Prices of the last update. The API does not answer.',
        'Prices of the last update. The database is off this month.',
      ]);
    });

    // A phone has no room for a line that says nothing new. There it shows only what is not as it should be.
    it('marks the line as quiet while the prices are those of today, or on their way', async () => {
      await go('/cars/bmw-m3-1986/configure');
      const isQuiet = () => page().querySelector('.news')?.classList.contains('quiet');
      const states = ['waking', 'database-waking', 'unreachable', 'gave-up', 'used-up'] as const;
      const found: Record<string, boolean | undefined> = { asking: isQuiet() };

      for (const state of states) {
        await answer('bmw-m3-1986', { state });
        found[state] = isQuiet();
      }
      await answer('bmw-m3-1986', { state: 'here', car: bmw, apiCommit: 'd5b1c86' });
      found['here'] = isQuiet();

      expect(found).toEqual({
        asking: true,
        waking: false,
        'database-waking': false,
        unreachable: false,
        'gave-up': false,
        'used-up': false,
        here: true,
      });
    });

    it('names the version of the API only when it is not the one of the page', async () => {
      await go('/cars/bmw-m3-1986/configure');

      await answer('bmw-m3-1986', { state: 'here', car: bmw, apiCommit: '3ff66f4' });
      const same = text('.news');
      await answer('bmw-m3-1986', { state: 'here', car: bmw, apiCommit: 'd5b1c86' });

      expect([same, text('.news')]).toEqual([
        'These are the prices of today.',
        'Prices of today, from version d5b1c86 of the API.',
      ]);
    });

    it('asks for the next car when the visitor goes there, and drops the old question', async () => {
      await go('/cars/bmw-m3-1986/configure');

      await click(page().querySelector<HTMLElement>('a[rel=next]'));

      expect(questions['bmw-m3-1986'].observed).toBe(false);
      expect(questions['mazda-rx7-1992'].observed).toBe(true);
    });

    it('asks only once for a car, also when the answer changes its price', async () => {
      await go('/cars/bmw-m3-1986/configure');
      const first = questions['bmw-m3-1986'];

      await answer('bmw-m3-1986', { state: 'here', car: { ...bmw }, apiCommit: '3ff66f4' });

      expect(questions['bmw-m3-1986']).toBe(first);
    });

    it('stops asking when the visitor goes back to the car', async () => {
      await go('/cars/bmw-m3-1986/configure');

      await go('/cars/bmw-m3-1986');

      expect(questions['bmw-m3-1986'].observed).toBe(false);
    });

    it('does not wake the API for a car that does not exist', async () => {
      await go('/cars/lada-niva-1977/configure');

      expect(questions).toEqual({});
    });

    it('says so when the car has left the showroom since this page was made', async () => {
      await go('/cars/bmw-m3-1986/configure');

      await answer('bmw-m3-1986', { state: 'gone' });

      expect(words(page().querySelector('h1'))).toBe('This car is not in the showroom');
      expect(TestBed.inject(Title).getTitle()).toBe('No such car · Longhall');
      expect(scene.destination()).toBeNull();
      // The file of this page still has it, but it is no way on.
      expect([...page().querySelectorAll('nav a')].map((car) => car.getAttribute('href'))).toEqual([
        '/cars/porsche-911-turbo-1975',
        '/cars/mazda-rx7-1992',
      ]);
    });
  });

  it('says so for a car that is not in the showroom, also behind an old share link', async () => {
    await go('/cars/lada-niva-1977/configure?v=side&o=paint-signal-red');

    expect(words(page().querySelector('h1'))).toBe('This car is not in the showroom');
    expect(TestBed.inject(Title).getTitle()).toBe('No such car · Longhall');
    expect(scene.destination()).toBeNull();
  });
});
