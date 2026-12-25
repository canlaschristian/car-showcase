import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { NullShowroom } from '../showroom/null-showroom';
import { App } from './app';
import { routes } from './app.routes';
import { START_ENGINE } from './core/showroom-engine';
import { BuildDto, CreditDto } from './data/api/models';
import { BuildStore } from './data/build-store';
import { catalogue } from './data/catalogue.testing';
import { CatalogueRepository } from './data/catalogue-repository';
import { PAGE_COMMIT } from './data/page-commit';
import { SceneStore } from './data/scene-store';
import { Visits } from './data/visits';

describe('App', () => {
  const load = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    load.mockReset().mockReturnValue(of(catalogue));
  });

  afterAll(() => localStorage.clear());

  const open = async (address: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: { load, latest: () => NEVER } },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
        { provide: START_ENGINE, useValue: () => Promise.resolve(new NullShowroom()) },
      ],
    });
    const app = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(address);
    await app.whenStable();
    settled = () => app.whenStable();
    return app.nativeElement as HTMLElement;
  };
  let settled: () => Promise<unknown>;

  it('opens on the street before the hall, with one headline and one button', async () => {
    const page = await open('/');

    expect(TestBed.inject(Router).url).toBe('/');
    expect(TestBed.inject(Title).getTitle()).toBe('Longhall');
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect([...page.querySelectorAll('main .button')].map((link) => link.textContent)).toEqual([
      'Open the hall',
    ]);
  });

  it('opens in the hall for whoever has been there before, and keeps what the address asks for', async () => {
    new Visits().inTheHall();

    const page = await open('/?quality=low');

    expect(TestBed.inject(Router).url).toBe('/hall?quality=low');
    expect(page.querySelector('h1')?.textContent).toBe('The hall');
  });

  it('leads out to the street on a click on the name of the showroom, also after a visit to the hall', async () => {
    const page = await open('/hall');

    page.querySelector<HTMLElement>('header .wordmark')?.click();
    await settled();

    expect(TestBed.inject(Router).url).toBe('/');
    expect(TestBed.inject(SceneStore).destination()).toEqual({ at: 'entrance' });
  });

  describe.each(['/cars/bmw-m3-1986', '/cars/bmw-m3-1986/configure'])('at %s', (address) => {
    let catalogueComes: Subject<typeof catalogue>;
    let opened: Promise<HTMLElement>;
    const overHall = () => document.querySelector('.over-hall') !== null;
    const says = (words: string) => document.body.textContent.includes(words);

    beforeEach(async () => {
      catalogueComes = new Subject();
      load.mockReturnValue(catalogueComes);
      opened = open(address);
      await vi.waitFor(() => expect(says('Loading')).toBe(true));
    });

    it('lies over the hall from the first moment on, before the catalogue tells where', async () => {
      const scene = TestBed.inject(SceneStore);
      expect([overHall(), scene.destination()]).toEqual([true, null]);

      catalogueComes.next(catalogue);
      catalogueComes.complete();
      await opened;

      expect([overHall(), scene.destination()?.at]).toEqual([true, expect.any(String)]);
    });

    it('does not call the car missing in the tab while the cars are on their way', () => {
      expect(TestBed.inject(Title).getTitle()).not.toContain('No such car');

      catalogueComes.complete();
    });

    it('leaves the hall when the visitor does not wait for it', async () => {
      await TestBed.inject(Router).navigateByUrl('/credits');

      await vi.waitFor(() => expect(overHall()).toBe(false));
      expect(document.querySelector('h1')?.textContent).toBe('Credits');
      catalogueComes.complete();
    });

    it('looks like a page to read when the catalogue does not come', async () => {
      catalogueComes.error(new Error('offline'));
      await opened;

      expect(says('The cars did not load.')).toBe(true);
      expect(overHall()).toBe(false);
    });
  });

  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();

  it.each(['/about', '/credits', '/garage'])(
    'says at %s, which is there to read, what it is, who made it, and which version is live',
    async (address) => {
      const footer = (await open(address)).querySelector('footer');

      expect(words(footer?.querySelector('p'))).toBe(
        'Longhall is a non-commercial portfolio project by Christian Canlas. It is not affiliated with or endorsed by ' +
          'any car maker. Names only identify the cars. Prices are invented. Complaints: the Issues page on GitHub.',
      );
      expect(footer?.querySelector('a')?.href).toBe(
        'https://github.com/canlaschristian/car-showcase/issues',
      );
      expect(words(footer)).toContain('Version 3ff66f4');
    },
  );

  it.each(['/hall', '/cars/bmw-m3-1986', '/cars/bmw-m3-1986/configure'])(
    'says it in one line at %s, because the picture needs the room, and leads to the rest of it',
    async (address) => {
      const line = (await open(address)).querySelector(':scope > footer')!;

      expect(words(line.querySelector('p'))).toBe(
        'By Christian Canlas. Not affiliated with any car maker. Prices are invented.',
      );
      expect([...line.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
        '/about',
        '/credits',
      ]);
    },
  );

  it('leaves the maker out of the last line on the street, which names them above it', async () => {
    const page = await open('/');

    expect(page.querySelector('main')?.textContent).toContain('Christian Canlas');
    expect([...page.querySelector(':scope > footer')!.children].map(words)).toEqual([
      'Not affiliated with any car maker. Prices are invented.',
      'Credits',
      'Settings',
    ]);
  });

  it('has one panel of settings on every page, and a button for it: in the last line of the street, else in the bar', async () => {
    const page = await open('/');
    const places: (string | undefined)[][] = [];
    for (const address of ['/', '/hall', '/credits']) {
      await TestBed.inject(Router).navigateByUrl(address);
      await settled();
      places.push(
        [...page.querySelectorAll('[popovertarget=settings]')].map(
          (button) => button.closest('header, footer')?.localName,
        ),
      );
    }

    expect(places).toEqual([['footer'], ['header'], ['header']]);
    expect(page.querySelectorAll('#settings')).toHaveLength(1);
  });

  it('has no settings in a browser that cannot draw in 3D, because they are all about the picture', async () => {
    const page = await open('/');

    TestBed.inject(SceneStore).canDraw.set(false);
    await settled();

    expect(page.querySelectorAll('#settings, [popovertarget=settings]')).toHaveLength(0);
  });

  it('begins with a way past the bar, straight to the heading', async () => {
    const page = await open('/credits');
    const first = page.querySelector<HTMLElement>('a, button');
    expect(words(first)).toBe('Skip to the page');

    first?.click();

    expect(document.activeElement).toBe(page.querySelector('h1'));
  });

  it('gives each kind of page its own frame, because its panels need the picture or the room', async () => {
    const page = await open('/');
    const frames: string[] = [];
    for (const address of ['/', '/hall', '/cars/bmw-m3-1986', '/about', '/cars/no-such-car']) {
      await TestBed.inject(Router).navigateByUrl(address);
      await settled();
      frames.push([...page.classList].sort().join(' '));
    }

    expect(frames).toEqual([
      'at-street over-hall',
      'at-hall over-hall',
      'at-car over-hall',
      'reads',
      'reads',
    ]);
  });

  it('credits on a page to read what stands for no car of its own, with source and licence', async () => {
    const standIn: CreditDto = {
      carSlug: null,
      title: 'Car Concept',
      author: 'Eric Chadwick, Darmstadt Graphics Group GmbH',
      sourceUrl: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
      licence: 'CC-BY-4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changesMade: 'Parts renamed, logos removed.',
    };
    // The model of a car is credited with the car, and on the Credits page.
    const porsche: CreditDto = {
      ...standIn,
      carSlug: 'porsche-911-turbo-1975',
      title: 'FREE 1975 Porsche 911 (930) Turbo',
      author: 'Lionsharp Studios',
    };
    load.mockReturnValue(of({ ...catalogue, credits: [standIn, porsche] }));

    const page = await open('/');
    expect(page.querySelector('footer .credit')).toBeNull();
    await TestBed.inject(Router).navigateByUrl('/about');
    await settled();
    const credit = page.querySelector('footer .credit');

    expect(credit?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '3D model: Car Concept by Eric Chadwick, Darmstadt Graphics Group GmbH, CC BY 4.0. Parts renamed, logos removed.',
    );
    expect([...(credit?.querySelectorAll('a') ?? [])].map((link) => link.href)).toEqual([
      'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
      'https://creativecommons.org/licenses/by/4.0/',
    ]);
    expect(document.body.textContent).not.toContain('Lionsharp');
  });

  it.each([
    ['/', 'How it works', '/about'],
    ['/', 'Credits', '/credits'],
    ['/hall', 'How it works', '/about'],
    ['/hall', 'Credits', '/credits'],
    ['/about', 'Credits', '/credits'],
    ['/credits', 'How it works', '/about'],
  ])('leads from %s to "%s"', async (from, title, to) => {
    const page = await open(from);
    const link = [...page.querySelectorAll('a')].find((each) => words(each) === title);
    expect(link?.getAttribute('href')).toBe(to);

    link?.click();
    await settled();

    expect(page.querySelector('h1')?.textContent).toBe(title);
    expect(TestBed.inject(Title).getTitle()).toBe(`${title} · Longhall`);
  });

  it('says when the cars did not load, and tries again on a click', async () => {
    load.mockReturnValueOnce(throwError(() => new Error('no network')));
    const page = await open('/hall');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('The cars did not load.');

    page.querySelector<HTMLElement>('[role=alert] button')?.click();
    await settled();

    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(page.textContent).toContain('BMW M3');
  });

  it('tells a screen reader that the car of a short link has come, in a line that was there before', async () => {
    const saved: BuildDto = {
      shareCode: '7kq2m9xt',
      carSlug: 'porsche-911-turbo-1975',
      viewCode: 'side',
      lines: [
        { groupCode: 'paint', optionCode: 'paint-lagoon-blue', label: 'Lagoon blue', price: 600 },
      ],
      basePrice: 140_000,
      totalPrice: 140_600,
      savedAtUtc: '2026-11-03T11:30:00Z',
    };
    const page = await open('/cars/porsche-911-turbo-1975');
    const line = page.querySelector('main > .for-screen-readers[aria-live]')!;
    expect(line.textContent).toBe('');
    const build = TestBed.inject(BuildStore);

    // What the page of the short link and then the configurator do.
    build.openSaved(saved);
    build.open('porsche-911-turbo-1975', 'paint-lagoon-blue');
    await settled();

    expect(line.textContent).toBe('The saved build is open: Porsche 911 Turbo.');
    // From the first change on it is the visitor's own car.
    build.choose('paint', 'paint-signal-red');
    await settled();
    expect(line.textContent).toBe('');
  });

  it('leads back from an address that does not exist', async () => {
    const page = await open('/garage');

    expect(page.querySelector('h1')?.textContent).toBe('There is nothing at this address');
    expect(page.querySelector('main .button')?.getAttribute('href')).toBe('/hall');
  });
});
