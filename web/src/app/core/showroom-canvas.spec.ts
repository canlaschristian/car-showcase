import {
  ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { Destination, EngineEvents } from '../../showroom/contract';
import { NullShowroom } from '../../showroom/null-showroom';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { App } from '../app';
import { routes } from '../app.routes';
import { catalogue } from '../data/catalogue.testing';
import { choicesOf } from '../data/choices';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { LostCard } from '../data/lost-card';
import { PAGE_COMMIT } from '../data/page-commit';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { Reload } from './reload';
import { EngineDidNotStart, START_ENGINE, StartEngine } from './showroom-engine';

describe('ShowroomCanvas', () => {
  let engine: ScriptedShowroom;
  /** Every time the page asked for an engine: with which canvas, and what the address asked for. */
  let starts: ({ canvas: HTMLCanvasElement } & Parameters<StartEngine>[1])[];
  let app: ComponentFixture<App>;
  let reloads: number;
  let reload: { now(): void; happened: boolean; bringsNewer(): Promise<boolean> };

  /** As in index.html. The first of its script's pictures stands beside the body, before the program comes. */
  const templateOf = (kind: 'street' | 'hall') =>
    `<template id="${kind}"><div class="still ${kind}"><picture><img src="/stills/v1/${kind}.webp" alt="" />` +
    '</picture></div></template>';
  const showFirst = (still: string) => document.body.insertAdjacentHTML('beforebegin', still);
  const first = () => document.querySelector<HTMLElement>(':root > .still');

  beforeEach(() => {
    document.head.insertAdjacentHTML('beforeend', templateOf('street') + templateOf('hall'));
    localStorage.clear();
    sessionStorage.clear();
    engine = new ScriptedShowroom();
    starts = [];
    reloads = 0;
    reload = {
      now: () => reloads++,
      happened: false,
      bringsNewer: () => Promise.resolve(false),
    };
  });

  afterEach(() => {
    document
      .querySelectorAll('template#street, template#hall, :root > .still')
      .forEach((part) => part.remove());
  });

  afterAll(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  const open = async (
    address: string,
    startEngine: StartEngine = () => Promise.resolve(engine),
    file: () => Observable<Catalogue> = () => of(catalogue),
    deferBlockBehavior = DeferBlockBehavior.Playthrough,
  ) => {
    const counting: StartEngine = (canvas, start) => {
      starts.push({ canvas, ...start });
      return startEngine(canvas, start);
    };
    TestBed.configureTestingModule({
      deferBlockBehavior,
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: { load: () => file(), latest: () => NEVER } },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
        { provide: START_ENGINE, useValue: counting },
        { provide: Reload, useValue: reload },
      ],
    });
    app = TestBed.createComponent(App);
    await go(address);
  };
  const go = async (address: string) => {
    await TestBed.inject(Router).navigateByUrl(address);
    await app.whenStable();
  };
  const say = async <K extends keyof EngineEvents>(type: K, event: EngineEvents[K]) => {
    engine.say(type, event);
    await app.whenStable();
  };
  /** The engine shows its first picture, of the place that the visitor waited for. */
  const show = async (place: Destination) => {
    engine.say('waiting', false);
    await say('arrived', place);
  };
  const click = async (button: string) => {
    const buttons = [...page().querySelectorAll('button')];
    buttons.find(({ textContent }) => textContent.trim() === button)?.click();
    await app.whenStable();
  };
  const page = () => app.nativeElement as HTMLElement;
  const canvas = () => page().querySelector('canvas') as HTMLCanvasElement;
  const bar = () => page().querySelector('[role=progressbar]');
  const alerts = () =>
    [...page().querySelectorAll('[role=alert]')].map(({ textContent }) =>
      textContent.replace(/\s+/g, ' ').trim(),
    );
  const told = (start: string) => engine.told.filter((command) => command.startsWith(start));
  /** The still picture before the canvas, and the address of its image. */
  const still = () => page().querySelector<HTMLElement>('app-showroom-canvas app-still');
  const picture = () => still()?.querySelector('img')?.getAttribute('src') ?? null;
  const problems = () => TestBed.inject(SceneStore).problems();

  describe('the engine', () => {
    it('is not started for a page without the hall, which needs no 3D', async () => {
      await open('/credits');

      expect(starts).toEqual([]);
      expect(canvas().hidden).toBe(true);
    });

    it('is started with the canvas of the page when a page shows the hall', async () => {
      await open('/hall');

      expect(starts).toEqual([{ canvas: canvas(), quality: undefined, measure: false }]);
      expect(canvas().hidden).toBe(false);
      expect(told('go to')).toEqual(['go to hall 0']);
    });

    it('is started only once, however often the visitor comes back', async () => {
      await open('/hall');

      await go('/');
      await go('/hall');

      expect(starts).toHaveLength(1);
    });

    it('shows the hall in a landmark of its own, which a screen reader lists beside the page', async () => {
      await open('/hall');

      const showroom = canvas().closest('[role=region]');
      expect(showroom?.getAttribute('aria-label')).toBe('Showroom');
      expect(showroom?.contains(page().querySelector('main'))).toBe(false);
    });

    it('is no landmark while it rests behind a page without the hall', async () => {
      await open('/hall');

      await go('/credits');

      expect(page().querySelector('[aria-label=Showroom]')).toBeNull();
    });

    it('rests behind a page without the hall', async () => {
      await open('/hall');

      await go('/credits');

      expect(canvas().hidden).toBe(true);
    });

    it.each([
      ['/hall?quality=low', 'low'],
      ['/hall?quality=high', 'high'],
      ['/hall?quality=best', undefined],
    ])('starts at %s on the level %s', async (address, quality) => {
      await open(address);

      expect(starts).toEqual([{ canvas: canvas(), quality, measure: false }]);
    });

    it('is started on the level that the visitor chose on an earlier visit', async () => {
      new Preferences().chooseQuality('medium');

      await open('/hall');

      expect(starts).toEqual([{ canvas: canvas(), quality: 'medium', measure: false }]);
      expect(TestBed.inject(SceneStore).chosenQuality()).toBe('medium');
    });

    it('goes by the address first, which is for tests and for measuring', async () => {
      new Preferences().chooseQuality('medium');

      await open('/hall?quality=high');

      expect(starts).toEqual([{ canvas: canvas(), quality: 'high', measure: false }]);
      expect(TestBed.inject(SceneStore).chosenQuality()).toBe('high');
      expect(new Preferences().quality()).toBe('medium');
    });

    it('is started to measure when the address asks with ?perf', async () => {
      await open('/hall?perf&quality=low');

      expect(starts).toEqual([{ canvas: canvas(), quality: 'low', measure: true }]);
    });

    it('is started to measure for the tour of ?bench too, which has a panel of its own', async () => {
      await open('/hall?bench&quality=low');

      expect(starts).toEqual([{ canvas: canvas(), quality: 'low', measure: true }]);
      expect(page().querySelector('footer ~ app-bench')).not.toBeNull();
      expect(page().querySelector('app-perf-panel')).toBeNull();
    });

    it('hands on nothing of the addresses that tried halls and floors in milestone 4', async () => {
      await open('/hall?design=red-brick&floor=cars');

      expect(starts).toHaveLength(1);
      expect(Object.keys(starts[0]).sort()).toEqual(['canvas', 'measure', 'quality', 'startOn']);
    });

    it('is started on the level that it had found for this device before', async () => {
      localStorage.setItem('longhall.found-level', `low ${new Date().toISOString().slice(0, 10)}`);

      await open('/hall');

      expect(starts).toEqual([{ canvas: canvas(), startOn: 'low', measure: false }]);
      localStorage.removeItem('longhall.found-level');
    });

    it('is started on Low after the graphics card had given up, whatever the visitor had chosen or the engine had found', async () => {
      new LostCard().gaveUp();
      new Preferences().chooseQuality('high');
      new Preferences().keepFoundLevel('medium');

      await open('/hall');

      expect(starts).toEqual([{ canvas: canvas(), startOn: 'low', measure: false }]);
      // The bridge would hand the engine the level that somebody chose.
      expect(TestBed.inject(SceneStore).chosenQuality()).toBeNull();
      expect(new Preferences().quality()).toBe('high');
    });

    it('goes by the address then too, which is for tests and for measuring', async () => {
      new LostCard().gaveUp();

      await open('/hall?quality=medium');

      expect(starts).toEqual([
        { canvas: canvas(), quality: 'medium', startOn: 'low', measure: false },
      ]);
    });

    it('is taken down with the page', async () => {
      await open('/hall');

      app.destroy();

      expect(told('dispose')).toEqual(['dispose']);
    });
  });

  describe('the ?perf panel', () => {
    const panel = () => page().querySelector('app-perf-panel');

    it('lies over the hall when the address asks for it', async () => {
      await open('/hall?perf');

      expect(panel()).not.toBeNull();
    });

    it('lies over the whole page, so that no text or link of the page covers its buttons', async () => {
      await open('/hall?perf');

      // Of the parts that lie over each other, the browser draws the later one on top.
      expect(page().querySelector('footer ~ app-perf-panel')).not.toBeNull();
    });

    it('comes as a file of its own, because no visitor needs it', async () => {
      await open('/hall?perf', undefined, undefined, DeferBlockBehavior.Manual);
      expect(panel()).toBeNull();

      const [file] = await app.getDeferBlocks();
      await file.render(DeferBlockState.Complete);

      expect(panel()).not.toBeNull();
    });

    it('is not there without ?perf', async () => {
      await open('/hall');

      expect(panel()).toBeNull();
    });

    it('goes with the hall', async () => {
      await open('/hall?perf');

      await go('/credits?perf');

      expect(panel()).toBeNull();
    });
  });

  describe('the loading screen', () => {
    it('stays until the first picture, and shows how far it is', async () => {
      await open('/hall');
      expect(bar()).not.toBeNull();
      expect(bar()?.hasAttribute('aria-valuenow')).toBe(false);

      await say('progress', { loaded: 50, total: 200 });
      expect(bar()?.getAttribute('aria-valuenow')).toBe('25');

      await show({ at: 'hall', position: 0 });
      expect(bar()).toBeNull();
    });

    it('stands with the words on the street, below the button that opens what comes', async () => {
      await open('/');

      expect(page().querySelectorAll('[role=progressbar]')).toHaveLength(1);
      expect(bar()?.closest('app-entrance')).not.toBeNull();
    });

    it('comes back over the street when somebody opens the hall before its cars are there, and names them', async () => {
      await open('/');
      await show({ at: 'entrance' });
      const onTheStreet = bar();

      await go('/hall');
      engine.say('opening', 'waiting');
      await say('waiting', true);

      expect(onTheStreet).toBeNull();
      expect(bar()?.getAttribute('aria-label')).toBe('Loading the cars');
      // The front of the hall stands in the middle of the picture, so the bar keeps to its lower edge.
      expect(bar()?.closest('app-loading-screen')?.classList).toContain('below');

      engine.say('waiting', false);
      await say('opening', 'playing');
      expect(bar()).toBeNull();
    });

    it('is not needed for an engine that draws nothing and arrives at once', async () => {
      await open('/hall', () => Promise.resolve(new NullShowroom()));

      expect(bar()).toBeNull();
      expect(alerts()).toEqual([]);
    });

    it('does not come back when the camera travels on', async () => {
      await open('/hall');
      await show({ at: 'hall', position: 0 });

      await say('departed', { at: 'hall', position: 2 });

      expect(bar()).toBeNull();
    });

    it('stands in the part of the picture that no panel covers', async () => {
      await open('/hall');

      TestBed.inject(SceneStore).cover(Symbol('panel'), { top: 0, right: 380, bottom: 60 });
      await app.whenStable();

      const { paddingRight, paddingBottom } =
        bar()!.closest<HTMLElement>('app-showroom-canvas')!.style;
      expect([paddingRight, paddingBottom]).toEqual(['380px', '60px']);
    });

    it('is not shown on a page without the hall', async () => {
      await open('/hall');

      await go('/credits');

      expect(bar()).toBeNull();
    });
  });

  describe('the still picture before the canvas', () => {
    const FIRST =
      '<div class="still street"><picture><img src="/stills/v1/street.webp" alt="" /></picture></div>';
    const BMW = '/stills/v1/bmw-m3-1986-paint-signal-red.webp';

    it('takes over the one that index.html has shown so far, with the same image', async () => {
      showFirst(FIRST);
      const image = first()!.querySelector('img');

      await open('/');

      expect(still()?.querySelector('img')).toBe(image);
      expect(still()?.className).toBe('still street');
      expect(first()).toBeNull();
    });

    it.each([
      [
        'a car',
        '/cars/bmw-m3-1986',
        `<div class="still car"><img src="${BMW}" alt="" /></div>`,
        BMW,
      ],
      ['another place', '/hall', FIRST, '/stills/v1/hall.webp'],
      [
        'another car',
        '/cars/bmw-m3-1986',
        '<div class="still car"><img src="/stills/v1/mazda-rx7-1992-paint-signal-red.webp" alt="" /></div>',
        BMW,
      ],
    ])(
      'takes it over only where it shows what the page does: %s',
      async (_, address, before, after) => {
        showFirst(before);
        const image = first()!.querySelector('img')!;
        const isTheSame = image.getAttribute('src') === after;

        await open(address);

        expect(picture()).toBe(after);
        expect(still()?.querySelector('img') === image).toBe(isTheSame);
        expect(first()).toBeNull();
      },
    );

    it('leaves it where it is until the page knows where the visitor is', async () => {
      showFirst(`<div class="still car"><img src="${BMW}" alt="" /></div>`);
      const cars = new Subject<Catalogue>();
      const opens = open('/cars/bmw-m3-1986', undefined, () => cars);
      await TestBed.inject(Router).navigateByUrl('/cars/bmw-m3-1986');
      TestBed.tick();
      const before = [first() !== null, still()];

      cars.next(catalogue);
      cars.complete();
      await opens;

      expect(before).toEqual([true, null]);
      expect([first(), picture()]).toEqual([null, BMW]);
    });

    it('takes it away where the page shows none', async () => {
      showFirst(FIRST);

      await open('/credits');

      expect([first(), still()]).toEqual([null, null]);
    });

    it.each([
      ['/', { at: 'entrance' }, '/stills/v1/street.webp'],
      ['/hall', { at: 'hall', position: 0 }, '/stills/v1/hall.webp'],
    ] as const)(
      'stays at %s until the 3D picture is complete, and never comes back',
      async (address, place, shown) => {
        await open(address);
        const before = picture();

        await show(place);
        const there = picture();
        await say('complete', place);
        const complete = picture();
        await go('/credits');
        await go(address);

        expect([before, there, complete, picture()]).toEqual([shown, shown, null, null]);
      },
    );

    it('gets brighter while the files come', async () => {
      await open('/hall');
      const done = () => still()?.style.getPropertyValue('--done');
      const before = done();

      await say('progress', { loaded: 200, total: 800 });
      const quarter = done();
      await say('progress', { loaded: 900, total: 800 });

      expect([before, quarter, done()]).toEqual(['0', '0.25', '1']);
    });

    it('lies where the engine will draw the same: in what the page leaves free, and as large as the car', async () => {
      await open('/cars/bmw-m3-1986');
      const sizes = () =>
        ['--top', '--right', '--bottom', '--reaches'].map((name) =>
          still()!.style.getPropertyValue(name),
        );

      TestBed.inject(SceneStore).cover(Symbol('panel'), { top: 52, right: 400, bottom: 88 });
      await app.whenStable();
      const atTheCar = sizes();
      await go('/hall');

      expect(atTheCar).toEqual(['52px', '400px', '88px', '0.4108']);
      // The styles of index.html have the number for the hall.
      expect(sizes()[3]).toBe('');
    });

    it('fills the window with the hall, also where the panel of a car covers a part of it', async () => {
      await open('/cars/bmw-m3-1986?v=side');

      TestBed.inject(SceneStore).cover(Symbol('panel'), { top: 52, right: 400, bottom: 88 });
      await app.whenStable();

      expect(picture()).toBe('/stills/v1/hall.webp');
      expect(
        ['--top', '--right', '--bottom'].map((name) => still()!.style.getPropertyValue(name)),
      ).toEqual(['', '', '']);
    });

    it('keeps its image for another paint, because the browser shows the one before until the next has come', async () => {
      await open('/cars/bmw-m3-1986/configure');
      const image = still()!.querySelector('img');

      await go('/cars/bmw-m3-1986/configure?o=paint-lagoon-blue');

      expect(still()!.querySelector('img')).toBe(image);
      expect(picture()).toBe('/stills/v1/bmw-m3-1986-paint-lagoon-blue.webp');
    });

    it('takes a new one for another car, or the one before would stand there under its name', async () => {
      await open('/cars/bmw-m3-1986');
      const image = still()!.querySelector('img');

      await go('/cars/mazda-rx7-1992');

      expect(still()!.querySelector('img')).not.toBe(image);
      expect(picture()).toBe('/stills/v1/mazda-rx7-1992-paint-signal-red.webp');
    });

    it('takes a new one for another place', async () => {
      await open('/hall');

      await go('/cars/bmw-m3-1986');
      const atTheBmw = [picture(), still()?.className, still()?.querySelectorAll('img').length];
      await go('/');

      expect(atTheBmw).toEqual([BMW, 'still car', 1]);
      expect([picture(), still()?.className]).toEqual(['/stills/v1/street.webp', 'still street']);
    });

    it('goes dark before the 3D picture comes up where it does not show the same', async () => {
      await open('/cars/bmw-m3-1986?v=side');
      const goesDark = () => still()?.classList.contains('of-another-place');
      const fromTheSide = [picture(), goesDark()];
      await go('/cars/bmw-m3-1986?v=three-quarter');

      expect(fromTheSide).toEqual(['/stills/v1/hall.webp', true]);
      expect([picture(), goesDark()]).toEqual([BMW, false]);
    });

    it('says nothing to a screen reader, to which the canvas says what comes', async () => {
      await open('/hall');

      expect(still()?.hasAttribute('role')).toBe(false);
      expect(still()?.hasAttribute('aria-label')).toBe(false);
      expect(canvas().getAttribute('aria-label')).toContain('The hall from its doorway');
    });

    it('gives the loading bar a ground, but none before the hall, where the forecourt is black', async () => {
      const onPicture = () =>
        bar()?.closest('app-loading-screen')?.classList.contains('on-picture');
      await open('/hall');
      const inTheHall = onPicture();
      await go('/');
      await go('/hall');
      await say('opening', 'waiting');

      expect([inTheHall, onPicture()]).toEqual([true, false]);
      expect(picture()).toBe('/stills/v1/street.webp');
    });

    it('stays on the street while the opening waits for the hall, and turns into the hall when the visitor skips it', async () => {
      await open('/');

      await go('/hall');
      await say('opening', 'waiting');
      const waiting = picture();
      await say('opening', 'over');

      expect([waiting, picture()]).toEqual(['/stills/v1/street.webp', '/stills/v1/hall.webp']);
      expect(bar()?.closest('app-loading-screen')?.classList).not.toContain('below');
    });

    it('leaves the place to the words when the hall did not load', async () => {
      await open('/');

      await say('problem', { kind: 'model-failed', detail: 'hall/v1/hall.glb' });
      const failed = picture();
      await click('Try again');

      expect([failed, picture()]).toEqual([null, '/stills/v1/street.webp']);
    });

    it('stays while the hall is on its way, although a car did not come', async () => {
      await open('/');

      await say('problem', { kind: 'model-failed', detail: 'cars/bmw-m3-1986/v1/far.glb' });

      expect(picture()).toBe('/stills/v1/street.webp');
      expect(bar()).not.toBeNull();
    });
  });

  describe('when something goes wrong', () => {
    it('says that the hall did not load, and asks for the files again on a click', async () => {
      await open('/hall');

      await say('problem', { kind: 'model-failed', detail: 'hall/v1/hall.glb' });
      expect(alerts()).toEqual(['The hall did not load. Try again']);
      expect(bar()).toBeNull();

      await click('Try again');
      expect(alerts()).toEqual([]);
      expect(bar()).not.toBeNull();
      expect(told('load')).toHaveLength(2);
    });

    it('says which car did not load while the hall is on the screen, and leaves it in view', async () => {
      await open('/hall');
      await show({ at: 'hall', position: 0 });

      await say('problem', { kind: 'model-failed', detail: 'cars/bmw-m3-1986/v1/far.glb: 404' });
      expect(alerts()).toEqual(['The BMW M3 did not load completely. Try again']);
      expect(page().querySelector('[role=alert]')?.classList).toContain('notice');
      expect(canvas().hidden).toBe(false);
      expect(bar()).toBeNull();

      await click('Try again');
      expect(alerts()).toEqual([]);
      expect(told('load')).toHaveLength(2);
    });

    it('goes on loading the hall when only a car of it did not come', async () => {
      await open('/hall');

      await say('problem', { kind: 'model-failed', detail: 'cars/bmw-m3-1986/v1/far.glb: 404' });
      const loading = [bar() !== null, alerts()];
      await show({ at: 'hall', position: 0 });

      expect(loading).toEqual([true, ['The BMW M3 did not load completely. Try again']]);
      expect([bar(), alerts()]).toEqual([null, ['The BMW M3 did not load completely. Try again']]);
    });

    it('speaks only of the hall when that did not come either', async () => {
      await open('/hall');

      await say('problem', { kind: 'model-failed', detail: 'cars/bmw-m3-1986/v1/far.glb: 404' });
      await say('problem', { kind: 'model-failed', detail: 'hall/v1/hall.glb: 404' });

      expect(alerts()).toEqual(['The hall did not load. Try again']);
      expect(bar()).toBeNull();
    });

    it('asks for the engine itself again when that did not come', async () => {
      let offline = true;
      await open('/hall', () =>
        offline ? Promise.reject(new Error('offline')) : Promise.resolve(engine),
      );
      expect(alerts()).toEqual(['The hall did not load. Try again']);
      expect(still()).toBeNull();
      expect(problems()).toEqual([
        { kind: 'engine-failed', detail: 'It did not come: Error: offline' },
      ]);

      offline = false;
      await click('Try again');

      expect(starts).toHaveLength(2);
      expect(alerts()).toEqual([]);
      expect(problems()).toEqual([]);
      expect(told('go to')).toEqual(['go to hall 0']);
    });

    it('loads the page again when the engine is gone from the server, because a newer version is there', async () => {
      reload.bringsNewer = () => Promise.resolve(true);

      await open('/hall', () => Promise.reject(new Error('404')));

      expect(reloads).toBe(1);
      expect(alerts()).toEqual([]);
    });

    it('does so by itself only once, or a page that stays old would load for ever', async () => {
      reload.bringsNewer = () => Promise.resolve(true);
      reload.happened = true;

      await open('/hall', () => Promise.reject(new Error('404')));
      expect(reloads).toBe(0);
      expect(alerts()).toEqual(['The hall did not load. Try again']);

      await click('Try again');
      expect(reloads).toBe(1);
    });

    it('loads the page again on "Try again" when a newer version has come since', async () => {
      await open('/hall');
      await say('arrived', { at: 'hall', position: 0 });
      await say('problem', { kind: 'model-failed', detail: 'cars/bmw-m3-1986/v1/hero.glb: 404' });
      reload.bringsNewer = () => Promise.resolve(true);

      await click('Try again');

      expect(reloads).toBe(1);
      expect(told('load')).toHaveLength(1);
    });

    it('says that the picture is gone for a moment, instead of showing nothing, until it is back', async () => {
      await open('/hall');
      await show({ at: 'hall', position: 0 });

      await say('problem', { kind: 'context-lost', detail: 'high' });
      expect(alerts()).toEqual([
        'The graphics card has dropped the picture. It should be back in a moment.',
      ]);
      expect(bar()).toBeNull();
      // The browser paints it white meanwhile. It keeps its size, so the engine need not begin anew.
      expect(canvas().style.visibility).toBe('hidden');
      expect(canvas().hidden).toBe(false);

      await say('quality', { level: 'medium', reason: 'lost' });
      expect(alerts()).toEqual([]);
      expect(bar()).toBeNull();
      expect(canvas().style.visibility).toBe('');
    });

    it('goes on loading when the graphics card went while the hall was on its way', async () => {
      await open('/hall');

      await say('problem', { kind: 'context-lost', detail: 'medium' });
      expect(alerts()).toHaveLength(1);
      expect(bar()).toBeNull();

      await say('quality', { level: 'low', reason: 'lost' });
      expect(alerts()).toEqual([]);
      expect(bar()).not.toBeNull();
    });

    it('says nothing about the picture on a page without the hall, and shows photos from then on', async () => {
      await open('/hall');
      await say('arrived', { at: 'hall', position: 0 });
      await go('/credits');

      await say('problem', { kind: 'context-gone', detail: 'low' });
      const elsewhere = [alerts(), still()];
      await go('/cars/bmw-m3-1986');

      expect(elsewhere).toEqual([[], null]);
      expect(picture()).toBe('/stills/v1/bmw-m3-1986-paint-signal-red.webp');
    });

    it('tells a screen reader what it shows, wherever the visitor goes', async () => {
      await open('/hall');
      expect(canvas().getAttribute('role')).toBe('img');
      expect(canvas().getAttribute('aria-label')).toContain('The hall from its doorway');

      await go('/cars/bmw-m3-1986');

      expect(canvas().getAttribute('aria-label')).toContain('BMW M3, three-quarter view');
    });

    describe('and there is no 3D picture for good', () => {
      const atTheBmw = '/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue';
      const didNotStart: StartEngine = () =>
        Promise.reject(new EngineDidNotStart(new Error('Error creating WebGL context.')));
      const atACar =
        'There is no 3D picture right now. This is a photo, and follows only the paint. Options, prices and sharing ' +
        'work as always. Try the 3D picture again';
      const RED = '/stills/v1/bmw-m3-1986-paint-signal-red.webp';
      const BLUE = '/stills/v1/bmw-m3-1986-paint-lagoon-blue.webp';
      const elsewhere =
        'There is no 3D picture right now. Each car shows a photo instead. Try the 3D picture again';

      it('shows a photo of the car when the engine does not start, and says that the rest works', async () => {
        await open(atTheBmw, didNotStart);

        expect(alerts()).toEqual([atACar]);
        expect(picture()).toBe(BLUE);
        // Nothing else says now what there is to see.
        expect(still()?.getAttribute('role')).toBe('img');
        expect(still()?.getAttribute('aria-label')).toBe(
          'BMW M3, three-quarter view, before its light wall. Paint: Lagoon blue.',
        );
        expect(canvas().hidden).toBe(true);
        expect(bar()).toBeNull();
        // They are all about the 3D picture.
        expect(page().querySelector('app-settings')).toBeNull();
        expect(problems()).toEqual([
          {
            kind: 'engine-failed',
            detail: 'It did not start: Error: Error creating WebGL context.',
          },
        ]);
      });

      it('does so when the engine breaks off before its first picture, and ends it', async () => {
        vi.spyOn(console, 'error').mockReturnValue(undefined);
        vi.spyOn(engine, 'load').mockRejectedValue(new TypeError('no light'));

        await open(atTheBmw);
        await app.whenStable();

        expect(alerts()).toEqual([atACar]);
        expect(picture()).toBe(BLUE);
        expect(told('dispose')).toEqual(['dispose']);
        vi.restoreAllMocks();
      });

      it('does so when the graphics card does not bring the picture back, and ends the engine', async () => {
        await open(atTheBmw);
        await say('arrived', { at: 'hall', position: 0 });

        await say('problem', { kind: 'context-lost', detail: 'high' });
        await say('problem', { kind: 'context-gone', detail: 'high' });

        expect(alerts()).toEqual([atACar]);
        expect(picture()).toBe(BLUE);
        expect(canvas().hidden).toBe(true);
        expect(told('dispose')).toEqual(['dispose']);
        expect(new LostCard().times()).toBe(1);
      });

      it('goes with the visitor from car to car, and through the hall', async () => {
        await open(atTheBmw, didNotStart);

        await go('/cars/mazda-rx7-1992');
        const atTheMazda = [picture(), alerts()];
        await go('/hall');

        expect(atTheMazda).toEqual(['/stills/v1/mazda-rx7-1992-paint-signal-red.webp', [atACar]]);
        expect(alerts()).toEqual([elsewhere]);
        expect(picture()).toBe('/stills/v1/hall.webp');
        expect(starts).toHaveLength(1);
      });

      it('shows the photos at once, and starts no engine, when the graphics card has given up twice', async () => {
        new LostCard().gaveUp();
        new LostCard().gaveUp();

        await open('/cars/bmw-m3-1986');

        expect(starts).toEqual([]);
        expect(alerts()).toEqual([atACar]);
        expect(picture()).toBe(RED);
        expect(problems()).toEqual([
          { kind: 'engine-failed', detail: 'It did not start: the graphics card gave up twice' },
        ]);
      });

      it('keeps the photo and the button while the browser refuses 3D after the graphics card has given up', async () => {
        new LostCard().gaveUp();

        await open('/cars/bmw-m3-1986', () => Promise.resolve(null));

        // It has drawn in 3D before, so nobody may read that it cannot.
        expect(alerts()).toEqual([atACar]);
        expect(picture()).toBe(RED);
        expect(problems()).toEqual([
          {
            kind: 'engine-failed',
            detail: 'It did not start: no WebGL 2 since the graphics card gave up',
          },
        ]);
      });

      it('loads the page again when the visitor asks for it, which then starts on Low', async () => {
        await open('/cars/bmw-m3-1986');
        await say('problem', { kind: 'context-gone', detail: 'high' });

        await click('Try the 3D picture again');

        expect(reloads).toBe(1);
        expect(new LostCard().times()).toBe(1);
      });

      it('starts on Low once more when the visitor asks for it after the second time', async () => {
        new LostCard().gaveUp();
        new LostCard().gaveUp();
        await open('/cars/bmw-m3-1986');

        await click('Try the 3D picture again');

        expect(reloads).toBe(1);
        // After another loss the photos come at once again.
        expect(new LostCard().times()).toBe(1);
      });

      it('starts as always when the visitor asks for it and the graphics card has never given up', async () => {
        await open('/cars/bmw-m3-1986', didNotStart);

        await click('Try the 3D picture again');

        expect(reloads).toBe(1);
        expect(new LostCard().times()).toBe(0);
      });

      it.each([
        ['which index.html has shown from the start', true],
        ['also when the visitor did not come in there', false],
      ])('keeps the picture of the street as bright as it gets, %s', async (_, cameInThere) => {
        if (cameInThere) {
          showFirst('<div class="still street"><img src="/stills/v1/street.webp" alt="" /></div>');
        }

        await open('/', didNotStart);

        expect(alerts()).toEqual([elsewhere]);
        expect(picture()).toBe('/stills/v1/street.webp');
        expect(still()?.style.getPropertyValue('--done')).toBe('1');
        expect(still()?.getAttribute('role')).toBe('img');
        expect(still()?.getAttribute('aria-label')).toContain('The street before the hall');
      });

      it('shows it again to a visitor who comes back from the hall', async () => {
        await open('/', didNotStart);

        await go('/hall');
        const inTheHall = [picture(), still()?.getAttribute('aria-label')];
        await go('/');

        expect(inTheHall).toEqual([
          '/stills/v1/hall.webp',
          expect.stringContaining('The hall from its doorway'),
        ]);
        expect(picture()).toBe('/stills/v1/street.webp');
      });
    });

    describe('in a browser that cannot draw in 3D', () => {
      const noEngine: StartEngine = () => Promise.resolve(null);
      const note = () => page().querySelector('app-showroom-canvas p')?.textContent;

      it.each([
        ['/', '/stills/v1/street.webp'],
        ['/hall', '/stills/v1/hall.webp'],
      ])(
        'says so at %s, on a still picture, and has no settings for the 3D one',
        async (address, shown) => {
          await open(address, noEngine);

          expect(note()).toContain('This browser cannot draw the hall in 3D');
          expect(page().querySelector('app-showroom-canvas p')?.classList).toContain('notice');
          expect(picture()).toBe(shown);
          expect(alerts()).toEqual([]);
          expect(bar()).toBeNull();
          expect(canvas().hidden).toBe(true);
          expect(page().querySelector('app-settings')).toBeNull();
        },
      );

      it('shows a still picture of a car in its paint, and says that it follows nothing else', async () => {
        await open('/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue', noEngine);

        expect(picture()).toBe('/stills/v1/bmw-m3-1986-paint-lagoon-blue.webp');
        // The words of the picture: it shows another view than the one that the visitor chose.
        expect(still()?.getAttribute('aria-label')).toBe(
          'BMW M3, three-quarter view, before its light wall. Paint: Lagoon blue.',
        );
        expect(note()).toContain('The picture follows only the paint.');
        expect(canvas().hidden).toBe(true);
      });

      it('promises no more where somebody tries other colours', async () => {
        await open('/cars/bmw-m3-1986', noEngine);
        const [bmw] = catalogue.cars.filter(({ card }) => card.slug === 'bmw-m3-1986');

        TestBed.inject(SceneStore).tried.set({ slug: 'bmw-m3-1986', choices: choicesOf(bmw) });
        await app.whenStable();
        const refused = note();
        TestBed.inject(SceneStore).picture.set('gone');
        await app.whenStable();

        expect(refused).toContain('The picture keeps the stored colours.');
        expect(alerts()).toEqual([
          'There is no 3D picture right now. This is a photo, and keeps the stored colours. Try the 3D picture again',
        ]);
      });
    });

    it('leaves the word to the message about the cars when the catalogue did not come', async () => {
      let offline = true;
      await open('/hall', undefined, () =>
        offline ? throwError(() => new Error('offline')) : of(catalogue),
      );
      expect(alerts()).toEqual(['The cars did not load. Try again']);
      expect(bar()).toBeNull();

      offline = false;
      await click('Try again');

      expect(alerts()).toEqual([]);
      expect(bar()).not.toBeNull();
      expect(told('load')).toHaveLength(1);
    });
  });
});
