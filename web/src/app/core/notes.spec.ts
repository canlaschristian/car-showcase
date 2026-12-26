import { ErrorHandler } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { takeNote } from '../../../worker/note';
import { EngineEvents, MARKS } from '../../showroom/contract';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { App } from '../app';
import { routes } from '../app.routes';
import { BuildDto } from '../data/api/models';
import { BuildRepository } from '../data/build-repository';
import { BuildStore } from '../data/build-store';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { LostCard } from '../data/lost-card';
import { Notes } from './notes';
import { Reload } from './reload';
import { EngineDidNotStart, START_ENGINE, StartEngine } from './showroom-engine';
import { UnexpectedErrors } from './unexpected-errors';

const CONFIGURATOR = '/cars/bmw-m3-1986/configure';

/** What the database answers to whoever saves a car. */
const stored: BuildDto = {
  shareCode: '7kq2m9xt',
  carSlug: 'bmw-m3-1986',
  viewCode: 'side',
  lines: [],
  basePrice: 96_000,
  totalPrice: 96_650,
  savedAtUtc: '2026-12-22T11:30:00Z',
};

/** The first picture of a visit that began in the hall. */
const shown = {
  kind: 'shown',
  filesAfter: 1.4,
  shownAfter: 1.9,
  place: 'hall',
  level: 'high',
  before: false,
};

describe('the notes about a visit', () => {
  let engine: ScriptedShowroom;
  let app: ComponentFixture<App>;
  /** Every note that the page has sent, and what the Worker answered to it. */
  let sent: object[];
  let answers: Promise<Response>[];
  /** What waits for an idle moment of the browser. */
  let forLater: (() => void)[];

  /** A browser of a visitor, with what a test says about it. */
  const browse = (about: object = {}) =>
    vi.stubGlobal('navigator', {
      sendBeacon: (path: string, body: string) => {
        sent.push(JSON.parse(body) as object);
        const headers = { 'Sec-Fetch-Site': 'same-origin' };
        const request = new Request(`https://longhall.example${path}`, {
          method: 'POST',
          headers,
          body,
        });
        answers.push(takeNote(request));
        return true;
      },
      ...about,
    });

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    performance.clearMarks();
    engine = new ScriptedShowroom();
    sent = [];
    answers = [];
    forLater = [];
    vi.stubGlobal('location', { hostname: 'longhall.example' });
    vi.stubGlobal('requestIdleCallback', (work: () => void) => forLater.push(work));
    browse();
    vi.spyOn(console, 'log').mockReturnValue(undefined);
    vi.spyOn(console, 'error').mockReturnValue(undefined);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    performance.clearMarks();
    // Whatever the page sends, the Worker knows it.
    const statuses = (await Promise.all(answers)).map(({ status }) => status);
    expect(statuses).toEqual(sent.map(() => 204));
  });

  const open = async (
    address: string,
    startEngine: StartEngine = () => Promise.resolve(engine),
    file: () => Observable<Catalogue> = () => of(catalogue),
  ) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: { load: () => file(), latest: () => NEVER } },
        {
          provide: BuildRepository,
          useValue: { save: () => of({ state: 'saved', build: stored }), open: () => NEVER },
        },
        { provide: START_ENGINE, useValue: startEngine },
        { provide: ErrorHandler, useExisting: UnexpectedErrors },
        {
          provide: Reload,
          useValue: { happened: false, bringsNewer: () => Promise.resolve(false) },
        },
      ],
    });
    TestBed.inject(Notes).start();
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
  const firstPicture = async () => {
    performance.mark(MARKS.files, { startTime: 1432 });
    performance.mark(MARKS.shown, { startTime: 1874 });
    engine.say('quality', { level: 'high', reason: 'start' });
    await say('arrived', { at: 'hall', position: 0 });
  };
  /** The browser has nothing else to do for a moment. */
  const idle = () => forLater.splice(0).forEach((work) => work());
  /** The visitor goes to another tab, or comes back. */
  const look = (away: boolean) => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(away);
    document.dispatchEvent(new Event('visibilitychange'));
  };

  describe('about the first picture', () => {
    it('say when it stood, when its last file had come, where the visit began and on which level', async () => {
      await open('/hall');
      await firstPicture();
      idle();

      expect(sent).toEqual([shown]);
    });

    it('go out only when it stands and the browser is idle, so that they hold up nothing', async () => {
      await open('/hall');
      const waited = forLater.length;

      await firstPicture();

      expect([waited, forLater.length, sent]).toEqual([0, 1, []]);
    });

    it.each([
      ['/', 'street'],
      ['/hall', 'hall'],
      ['/cars/bmw-m3-1986', 'car'],
      [CONFIGURATOR, 'configure'],
      ['/b/7kq2m9xt', 'link'],
      // The picture shows a car there too.
      ['/about/rows', 'car'],
    ])('say of a visit that began at %s: %s', async (address, place) => {
      await open(address);
      // Wherever the visitor has gone until it stands.
      await go('/hall');
      await firstPicture();
      idle();

      expect(sent).toEqual([{ ...shown, place }]);
    });

    it('have no times for a visit that began on a page without the hall, which was asked for later', async () => {
      await open('/about');
      idle();
      expect(sent).toEqual([]);

      await go('/hall');
      await firstPicture();
      idle();

      expect(sent).toEqual([{ kind: 'shown', place: 'page', level: 'high', before: false }]);
    });

    it('have no times when the visitor was at another tab meanwhile, where a browser draws nothing', async () => {
      await open('/hall');
      look(true);
      look(false);

      await firstPicture();
      idle();

      expect(sent).toEqual([{ kind: 'shown', place: 'hall', level: 'high', before: false }]);
    });

    it('know a visitor who was in the hall on an earlier visit, and who starts there again', async () => {
      localStorage.setItem('longhall.been-in-the-hall', 'yes');

      await open('/');
      await firstPicture();
      idle();

      expect(sent).toEqual([{ ...shown, before: true }]);
    });

    it('do not take this visit for an earlier one, although the hall remembers it at once', async () => {
      await open('/hall');
      performance.mark(MARKS.files, { startTime: 1432 });
      performance.mark(MARKS.shown, { startTime: 1874 });
      await say('arrived', { at: 'hall', position: 0 });
      expect(localStorage.getItem('longhall.been-in-the-hall')).toBe('yes');

      await say('quality', { level: 'high', reason: 'start' });
      idle();

      expect(sent).toEqual([shown]);
    });

    it('go out once, however often the picture comes', async () => {
      await open('/hall');
      await firstPicture();
      await go('/cars/bmw-m3-1986');
      await say('departed', { at: 'hall', position: 0 });
      await say('quality', { level: 'medium', reason: 'slow' });
      await firstPicture();
      idle();

      expect(sent).toEqual([shown]);
    });
  });

  describe('about how far the visitor goes', () => {
    /** What a visitor does who goes all the way. */
    const configure = async () => {
      const build = TestBed.inject(BuildStore);
      await go(CONFIGURATOR);
      build.choose('paint', 'paint-lagoon-blue');
      build.makeShortLink('side');
      TestBed.inject(Notes).linkShared();
      await app.whenStable();
    };

    it('name each step once', async () => {
      await open('/hall');
      await firstPicture();
      await configure();
      await go('/hall');
      await configure();
      idle();

      expect(sent).toEqual([
        shown,
        { kind: 'configure' },
        { kind: 'chosen' },
        { kind: 'saved' },
        { kind: 'shared' },
      ]);
    });

    it('do not take the options of a link for a choice', async () => {
      await open(`${CONFIGURATOR}?o=paint-lagoon-blue`);
      await firstPicture();
      idle();

      expect(sent).toEqual([{ ...shown, place: 'configure' }, { kind: 'configure' }]);
    });

    it('wait for the first picture, without which a visit does not count', async () => {
      await open(CONFIGURATOR);
      await configure();
      idle();
      look(true);

      expect(sent).toEqual([]);
    });

    it('go on after a graphics card that has given up, because the visit counts already', async () => {
      await open('/hall');
      await firstPicture();
      await say('problem', { kind: 'context-lost', detail: 'high' });
      await say('problem', { kind: 'context-gone', detail: 'high' });
      await configure();
      idle();

      expect(sent).toEqual([
        shown,
        { kind: 'failed', failure: 'card-lost', detail: 'high' },
        { kind: 'failed', failure: 'card-gone', detail: 'high' },
        { kind: 'configure' },
        { kind: 'chosen' },
        { kind: 'saved' },
        { kind: 'shared' },
      ]);
    });

    it('do not come from a browser that cannot draw the hall, which is told instead', async () => {
      await open(CONFIGURATOR, () => Promise.resolve(null));
      await configure();
      idle();

      expect(sent).toEqual([{ kind: 'failed', failure: 'webgl', detail: '' }]);
    });
  });

  describe('about a failure', () => {
    const mistake = (stack: string, more?: ErrorOptions) =>
      Object.assign(new TypeError("Cannot read properties of null (reading 'rims')", more), {
        stack,
      });
    const hear = (error: unknown) => TestBed.inject(ErrorHandler).handleError(error);

    it.each([
      ['model-failed', 'model'],
      ['missing-target', 'part'],
      ['flaw', 'flaw'],
      ['context-lost', 'card-lost'],
      ['context-gone', 'card-gone'],
    ] as const)('of the engine, %s, say %s and why', async (kind, failure) => {
      await open('/hall');
      await firstPicture();

      await say('problem', { kind, detail: 'bmw/v1/far.glb: Error: 404' });
      idle();

      expect(sent).toEqual([
        shown,
        { kind: 'failed', failure, detail: 'bmw/v1/far.glb: Error: 404' },
      ]);
    });

    it('say that the engine did not come', async () => {
      await open('/hall', () => Promise.reject(new TypeError('Failed to fetch')));
      idle();

      const detail = 'It did not come: TypeError: Failed to fetch';
      expect(sent).toEqual([{ kind: 'failed', failure: 'engine', detail }]);
    });

    it('say that the engine did not start, and nothing of a browser without WebGL 2', async () => {
      const refused = new EngineDidNotStart(new Error('Error creating WebGL context.'));
      await open('/hall', () => Promise.reject(refused));
      idle();

      const detail = 'It did not start: Error: Error creating WebGL context.';
      expect(sent).toEqual([{ kind: 'failed', failure: 'engine', detail }]);
    });

    it.each([
      [
        'once, and the browser gives no WebGL 2 since',
        1,
        'no WebGL 2 since the graphics card gave up',
      ],
      ['twice', 2, 'the graphics card gave up twice'],
    ])(
      'say why no engine starts after the graphics card has given up %s',
      async (_, losses, why) => {
        for (let loss = 0; loss < losses; loss++) {
          new LostCard().gaveUp();
        }

        await open('/hall', () => Promise.resolve(null));
        idle();

        const detail = `It did not start: ${why}`;
        expect(sent).toEqual([{ kind: 'failed', failure: 'engine', detail }]);
      },
    );

    it('wait for the first picture although a car did not come, because the hall goes on', async () => {
      await open('/hall');
      const detail = 'cars/bmw-m3-1986/v1/far.glb: Error: 404';
      await say('problem', { kind: 'model-failed', detail });
      const waited = forLater.length;

      await firstPicture();
      idle();

      expect(waited).toBe(0);
      expect(sent).toEqual([{ kind: 'failed', failure: 'model', detail }, shown]);
    });

    it('say that the cars did not come', async () => {
      await open('/hall', undefined, () => throwError(() => new Error('offline')));
      idle();

      expect(sent).toMatchObject([{ kind: 'failed', failure: 'catalogue' }]);
      expect(sent[0]).toHaveProperty('detail', expect.stringContaining('Error: offline'));
    });

    it('say what is wrong in the page, and where', async () => {
      await open('/about');

      hear(mistake('TypeError\n    at t.rims (https://longhall.example/main-7K2Q9XTB.js:3:11820)'));
      idle();

      expect(sent).toEqual([
        {
          kind: 'failed',
          failure: 'page',
          detail:
            "main-7K2Q9XTB.js:3:11820: TypeError: Cannot read properties of null (reading 'rims')",
        },
      ]);
    });

    it('keep to the page: a browser adds programs of others, and has remarks of its own', async () => {
      await open('/about');

      hear(mistake('TypeError\n    at chrome-extension://hood/content.js:1:20'));
      hear(mistake('TypeError', { cause: new ErrorEvent('error') }));
      idle();

      expect(sent).toEqual([]);
    });

    it('come once for each kind of failure', async () => {
      await open('/hall');
      await firstPicture();
      await say('problem', { kind: 'model-failed', detail: 'bmw/v1/far.glb: Error: 404' });
      await say('problem', { kind: 'model-failed', detail: 'mazda/v1/far.glb: Error: 404' });
      await say('problem', { kind: 'flaw', detail: 'the sign: Error: no canvas' });
      idle();
      await say('problem', { kind: 'model-failed', detail: 'mazda/v1/far.glb: Error: 404' });
      idle();

      expect(sent.slice(1)).toMatchObject([
        { failure: 'model', detail: 'bmw/v1/far.glb: Error: 404' },
        { failure: 'flaw' },
      ]);
    });

    it('wait while the first picture is on its way, but not for a visitor who leaves', async () => {
      await open('/hall');
      await say('problem', { kind: 'flaw', detail: 'the first shaders: Error: refused' });
      const waited = forLater.length;

      look(true);

      expect(waited).toBe(0);
      expect(sent).toMatchObject([{ failure: 'flaw' }]);
    });

    it('are short enough for the Worker, however long the words of the browser are', async () => {
      await open('/hall');
      await firstPicture();
      await say('problem', { kind: 'model-failed', detail: '\u0001'.repeat(5000) });
      idle();

      // The Worker has taken it, as after every test.
      expect(sent).toHaveLength(2);
    });
  });

  describe('do not go out', () => {
    /** A visit with everything that there is to tell. */
    const visit = async (address = '/hall') => {
      await open(address);
      await firstPicture();
      await say('problem', { kind: 'flaw', detail: 'the sign: Error: no canvas' });
      await go(CONFIGURATOR);
      idle();
    };

    it.each(['localhost', '127.0.0.1', '[::1]'])(
      'from the computer of a developer: %s',
      async (hostname) => {
        vi.stubGlobal('location', { hostname });

        await visit();

        expect(sent).toEqual([]);
      },
    );

    it('from a browser that a program steers, as in a test', async () => {
      browse({ webdriver: true });

      await visit();

      expect(sent).toEqual([]);
    });

    it.each(['/hall?perf', '/?bench'])('while %s measures', async (address) => {
      await visit(address);

      expect(sent).toEqual([]);
    });

    it('where the browser cannot send them', async () => {
      browse({ sendBeacon: undefined });

      await visit();

      expect(sent).toEqual([]);
    });

    it('where it refuses to, and the visitor hears nothing of it', async () => {
      const refuse = vi.fn(() => {
        throw new TypeError('refused');
      });
      browse({ sendBeacon: refuse });

      await visit();

      expect(refuse).toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalled();
    });

    it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])(
      'for the counts of a visitor who asks not to be tracked, %o, but a failure does',
      async (wish) => {
        browse(wish);

        await visit();

        expect(sent).toEqual([
          { kind: 'failed', failure: 'flaw', detail: 'the sign: Error: no canvas' },
        ]);
      },
    );
  });

  it('go out a second later in Safari, which cannot be asked for an idle moment', async () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    await open('/hall');
    vi.useFakeTimers();

    engine.say('quality', { level: 'high', reason: 'start' });
    engine.say('arrived', { at: 'hall', position: 0 });
    TestBed.tick();
    vi.advanceTimersByTime(900);
    const early = sent.length;
    vi.advanceTimersByTime(200);
    vi.useRealTimers();

    expect([early, sent.length]).toEqual([0, 1]);
  });

  it('are written by nobody until they are started', async () => {
    vi.spyOn(Notes.prototype, 'start').mockReturnValue(undefined);
    await open('/hall');
    await firstPicture();

    TestBed.inject(Notes).linkShared();
    await app.whenStable();
    idle();

    expect(sent).toEqual([]);
  });
});
