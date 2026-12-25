import {
  ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { Destination, EngineEvents } from '../../showroom/contract';
import { NullShowroom } from '../../showroom/null-showroom';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { App } from '../app';
import { routes } from '../app.routes';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { PAGE_COMMIT } from '../data/page-commit';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { Reload } from './reload';
import { START_ENGINE, StartEngine } from './showroom-engine';

describe('ShowroomCanvas', () => {
  let engine: ScriptedShowroom;
  /** Every time the page asked for an engine: with which canvas, and what the address asked for. */
  let starts: ({ canvas: HTMLCanvasElement } & Parameters<StartEngine>[1])[];
  let app: ComponentFixture<App>;
  let reloads: number;
  let reload: { now(): void; happened: boolean; bringsNewer(): Promise<boolean> };

  beforeEach(() => {
    localStorage.clear();
    engine = new ScriptedShowroom();
    starts = [];
    reloads = 0;
    reload = {
      now: () => reloads++,
      happened: false,
      bringsNewer: () => Promise.resolve(false),
    };
  });

  afterAll(() => localStorage.clear());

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

      TestBed.inject(SceneStore).cover(Symbol('panel'), { right: 380, bottom: 60 });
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

  describe('the still picture of the street', () => {
    /** index.html has put it into the page, before the program came. */
    beforeEach(() => {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div class="street-still"><picture><img src="/stills/street.webp" alt="" /></picture></div>',
      );
    });

    afterEach(() => document.querySelector('.street-still')?.remove());

    const still = () => page().querySelector<HTMLElement>('app-showroom-canvas .street-still');
    const shows = () => still() !== null;

    it('lies over the canvas until the first picture has come, and never comes back', async () => {
      await open('/');

      expect(shows()).toBe(true);
      expect(still()?.querySelector('img')?.getAttribute('src')).toBe('/stills/street.webp');
      expect(document.querySelectorAll('.street-still')).toHaveLength(1);

      await show({ at: 'entrance' });
      const over = still();
      await go('/hall');
      await go('/');

      expect(over).toBeNull();
      expect(still()).toBeNull();
    });

    it('gets brighter while the files come', async () => {
      await open('/');
      const done = () => still()?.style.getPropertyValue('--done');
      const before = done();

      await say('progress', { loaded: 200, total: 800 });
      const quarter = done();
      await say('progress', { loaded: 900, total: 800 });

      expect([before, quarter, done()]).toEqual(['0', '0.25', '1']);
    });

    it('lies where the engine will draw the hall, above the words of the page', async () => {
      await open('/');

      TestBed.inject(SceneStore).cover(Symbol('words'), { right: 0, bottom: 253 });
      await app.whenStable();

      expect(still()?.style.getPropertyValue('--words')).toBe('253px');
    });

    it('stays while the opening waits for the hall, and goes when the visitor skips it', async () => {
      await open('/');

      await go('/hall');
      await say('opening', 'waiting');
      const waiting = shows();
      await say('opening', 'over');

      expect([waiting, shows()]).toEqual([true, false]);
      expect(bar()?.closest('app-loading-screen')?.classList).not.toContain('below');
    });

    it('is not there on a page without the hall, and comes again on the way back while the hall still loads', async () => {
      await open('/');

      await go('/credits');
      const away = shows();
      await go('/');

      expect([away, shows()]).toEqual([false, true]);
    });

    it('leaves the place to the words when the hall did not load', async () => {
      await open('/');

      await say('problem', { kind: 'model-failed', detail: 'hall/v1/hall.glb' });
      const failed = shows();
      await click('Try again');

      expect([failed, shows()]).toEqual([false, true]);
    });

    it('is not missed by a visitor who comes in by another way', async () => {
      document.querySelector('.street-still')?.remove();

      await open('/');

      expect(still()).toBeNull();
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

    it('says that part of the showroom did not load while the hall is on the screen, and leaves it in view', async () => {
      await open('/hall');
      await show({ at: 'hall', position: 0 });

      await say('problem', { kind: 'model-failed', detail: 'stand-in/v1/hero.glb' });
      expect(alerts()).toEqual(['Part of the showroom did not load. Try again']);
      expect(page().querySelector('[role=alert]')?.classList).toContain('notice');
      expect(bar()).toBeNull();

      await click('Try again');
      expect(alerts()).toEqual([]);
      expect(told('load')).toHaveLength(2);
    });

    it('asks for the engine itself again when that did not come', async () => {
      let offline = true;
      await open('/hall', () =>
        offline ? Promise.reject(new Error('offline')) : Promise.resolve(engine),
      );
      const { problems } = TestBed.inject(SceneStore);
      expect(alerts()).toEqual(['The hall did not load. Try again']);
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
      await say('problem', { kind: 'model-failed', detail: 'stand-in/v1/hero.glb' });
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

    it('offers to load the page again when the picture does not come back', async () => {
      await open('/hall');
      await say('arrived', { at: 'hall', position: 0 });

      await say('problem', { kind: 'context-lost', detail: 'high' });
      await say('problem', { kind: 'context-gone', detail: 'high' });
      expect(alerts()).toEqual([
        'The graphics card has dropped the picture, and this browser cannot bring it back. Reload the page',
      ]);

      await click('Reload the page');
      expect(reloads).toBe(1);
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

    it('says nothing about the picture on a page without the hall', async () => {
      await open('/hall');
      await say('arrived', { at: 'hall', position: 0 });
      await go('/credits');

      await say('problem', { kind: 'context-gone', detail: 'low' });

      expect(alerts()).toEqual([]);
    });

    it('tells a screen reader what it shows, wherever the visitor goes', async () => {
      await open('/hall');
      expect(canvas().getAttribute('role')).toBe('img');
      expect(canvas().getAttribute('aria-label')).toContain('The hall from its doorway');

      await go('/cars/bmw-m3-1986');

      expect(canvas().getAttribute('aria-label')).toContain('BMW M3, three-quarter view');
    });

    describe('in a browser that cannot draw in 3D', () => {
      const noEngine: StartEngine = () => Promise.resolve(null);
      const still = () => page().querySelector<HTMLImageElement>('app-showroom-canvas img');
      const note = () => page().querySelector('app-showroom-canvas p')?.textContent;

      it('says so in the hall, and has no picture and no settings for one', async () => {
        await open('/hall', noEngine);

        expect(note()).toContain('This browser cannot draw the hall in 3D');
        expect(still()).toBeNull();
        expect(bar()).toBeNull();
        expect(canvas().hidden).toBe(true);
        expect(page().querySelector('app-settings')).toBeNull();
      });

      it('shows a still picture of a car, and says that it does not follow the choices', async () => {
        await open('/cars/bmw-m3-1986/configure?v=side&o=paint-lagoon-blue', noEngine);

        expect(still()?.getAttribute('src')).toBe('stills/bmw-m3-1986.webp');
        // The words of the picture, and not of what the visitor chose.
        expect(still()?.alt).toBe(
          'BMW M3, three-quarter view, before its light wall. Paint: Signal red.',
        );
        expect(note()).toContain('does not follow your choices');
        expect(canvas().hidden).toBe(true);
      });

      it('keeps the picture clear of what the panels cover', async () => {
        await open('/cars/bmw-m3-1986', noEngine);
        TestBed.inject(SceneStore).cover(Symbol('panel'), { right: 380, bottom: 90 });
        await app.whenStable();

        const { right, bottom } = still()!.parentElement!.style;
        expect([right, bottom]).toEqual(['380px', '90px']);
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
