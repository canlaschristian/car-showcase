import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { App } from '../app';
import { routes } from '../app.routes';
import { BuildRepository } from '../data/build-repository';
import { catalogue, withoutTheBmw } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { letPopoversWork } from '../ui/popover.testing';
import { START_ENGINE, StartEngine } from './showroom-engine';

describe('PageFocus', () => {
  let page: HTMLElement;
  let scene: SceneStore;
  let settled: () => Promise<unknown>;

  beforeEach(() => localStorage.clear());
  afterAll(() => localStorage.clear());

  /** A page whose 3D engine never comes, so that only the test moves the visitor in the hall, or one with another engine. */
  const open = async (
    address: string,
    file = catalogue,
    startEngine: StartEngine = () => new Promise(() => undefined),
  ) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        {
          provide: CatalogueRepository,
          useValue: { load: () => of(file), latest: () => NEVER },
        },
        { provide: BuildRepository, useValue: { open: () => NEVER } },
        { provide: START_ENGINE, useValue: startEngine },
      ],
    });
    const app = TestBed.createComponent(App);
    page = app.nativeElement;
    scene = TestBed.inject(SceneStore);
    settled = async () => {
      // The engine is a task that never ends, so the app never says by itself that it is done.
      await new Promise((shown) => setTimeout(shown, 20));
      app.detectChanges();
    };
    await go(address);
  };
  const go = async (address: string) => {
    await TestBed.inject(Router).navigateByUrl(address);
    await settled();
  };
  const words = (element: Element | null | undefined) =>
    element?.textContent.replace(/\s+/g, ' ').trim();
  /** What has the focus: its tag and its words. */
  const focused = () => {
    const { activeElement } = document;
    return activeElement === document.body
      ? 'nothing'
      : `${activeElement?.tagName.toLowerCase()} ${words(activeElement)}`;
  };
  /** What a screen reader reads out, in the line for it that is always there. */
  const says = () => words(page.querySelector('main > .for-screen-readers[aria-live]'));
  /** What the keyboard does on a link. */
  const enter = async (link: HTMLElement | null | undefined) => {
    link?.focus();
    link?.click();
    await settled();
  };

  it.each([
    ['/', '/hall', 'The hall'],
    ['/hall', '/', 'Walk in, pick a car, make it yours.'],
    ['/hall', '/cars/bmw-m3-1986', 'BMW M3 1986'],
    ['/hall', '/cars/bmw-m3-1986/configure', 'Configure the BMW M3'],
    ['/cars/bmw-m3-1986', '/cars/mazda-rx7-1992/configure', 'Configure the Mazda RX-7'],
    ['/cars/bmw-m3-1986', '/hall', 'The hall'],
    ['/hall', '/credits', 'Credits'],
    ['/credits', '/garage', 'There is nothing at this address'],
  ])('puts the focus from %s to %s on the new heading', async (from, to, heading) => {
    await open(from);

    await go(to);

    expect(focused()).toBe(`h1 ${heading}`);
    // Only the page puts it there: Tab passes by a heading.
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });

  it('puts it on the tab that is open now, between the two pages of a car', async () => {
    await open('/cars/bmw-m3-1986');
    const ring = () => (document.activeElement as HTMLElement).style.outlineStyle;

    await go('/cars/bmw-m3-1986/configure');
    const options = focused();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await go('/cars/bmw-m3-1986');

    expect([options, focused()]).toEqual(['a Options', 'a The car']);
    // It shows no ring to a visitor who has used the mouse, until something else puts the focus there again.
    const tab = document.activeElement as HTMLElement;
    expect(ring()).toBe('none');
    tab.blur();
    tab.focus();
    expect(ring()).toBe('');
  });

  it('takes the focus along from a link in the last line, which lies far below the new page', async () => {
    await open('/hall');

    await enter(page.querySelector<HTMLElement>('footer a[href="/about"]'));

    expect(focused()).toBe('h1 How it works');
  });

  it('lets the ring show around the heading only for a visitor who has used the keyboard last', async () => {
    await open('/hall');
    const ring = () => (document.activeElement as HTMLElement).style.outlineStyle;

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await go('/about');
    expect([focused(), ring()]).toEqual(['h1 How it works', 'none']);

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await go('/credits');
    expect([focused(), ring()]).toEqual(['h1 Credits', '']);

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await go('/about');
    expect([focused(), ring()]).toEqual(['h1 How it works', 'none']);
  });

  it('leaves the first page to the browser, which has just loaded it', async () => {
    await open('/hall');

    expect(focused()).toBe('nothing');
  });

  it.each(['', '/configure'])(
    'leaves the focus on the link to the next car at /cars/…%s, and says which car has come',
    async (end) => {
      await open(`/cars/porsche-911-turbo-1975${end}`);
      const next = page.querySelector<HTMLElement>('a[rel=next]');
      expect(says()).toBe('');

      await enter(next);

      expect(document.activeElement).toBe(next);
      expect(says()).toBe('BMW M3, 1986. Car 2 of 3.');

      await enter(page.querySelector<HTMLElement>('a[rel=prev]'));

      expect(says()).toBe('Porsche 911 Turbo, 1975. Car 1 of 3.');
    },
  );

  it('counts the cars that are here, also when one has left and its bay is empty', async () => {
    await open('/cars/porsche-911-turbo-1975', withoutTheBmw);

    await enter(page.querySelector<HTMLElement>('a[rel=next]'));

    expect(says()).toBe('Mazda RX-7, 1992. Car 2 of 2.');
  });

  it('does not say twice what the heading says already, nor anything about another view or option', async () => {
    await open('/cars/porsche-911-turbo-1975');
    await go('/cars/bmw-m3-1986');
    expect(says()).toBe('BMW M3, 1986. Car 2 of 3.');

    await go('/cars/bmw-m3-1986/configure');
    expect(says()).toBe('');

    await go('/cars/bmw-m3-1986/configure?v=side');
    expect(says()).toBe('');
    expect(focused()).toBe('a Options');
  });

  it('says on the way in that the gate opens, and then where the visitor stands', async () => {
    await open('/');
    await enter(page.querySelector<HTMLElement>('main a.button'));
    // The hall still loads, and the loading screen says so.
    expect([scene.opening(), says()]).toEqual([true, '']);

    scene.playOpening('playing');
    await settled();
    expect(says()).toBe('The gate opens. Escape or "Skip the opening" goes straight in.');

    scene.playOpening('over');
    scene.arriveAt({ at: 'hall', position: 0 });
    await settled();
    expect(says()).toBe('You stand in the doorway. 3 cars, the first is the Porsche 911 Turbo.');
    expect(focused()).toBe('h1 The hall');
  });

  it('says that a press on "Walk on" counts while the hall still loads', async () => {
    await open('/hall');
    const before = says();

    await enter(page.querySelector<HTMLElement>('app-dial [aria-label="Walk on"]'));

    expect([before, says()]).toEqual(['', 'You will walk in after the hall has loaded.']);
  });

  it('says nothing of loading about a step that waits for the camera on its way back', async () => {
    await open('/hall');
    scene.arriveAt({ at: 'hall', position: 0 });
    scene.depart({ at: 'hall', position: 0 });

    await enter(page.querySelector<HTMLElement>('app-dial [aria-label="Walk on"]'));

    expect([scene.stepAhead(), says()]).toEqual([1, '']);
  });

  it('says in the hall before which car the visitor stands, and nothing while they walk', async () => {
    await open('/hall', withoutTheBmw);
    scene.arriveAt({ at: 'hall', position: 0 });
    const heard: (string | undefined)[] = [];

    for (const position of [0.4, 1, 1.05, 1.5, 2, 3]) {
      scene.moveNeedle(position);
      await settled();
      heard.push(says());
    }

    expect(heard).toEqual([
      '',
      'Porsche 911 Turbo, 1975. Car 1 of 2.',
      // The camera slides to its stop, and must not say the same car again on the way.
      'Porsche 911 Turbo, 1975. Car 1 of 2.',
      '',
      // The BMW has left.
      'An empty bay.',
      'Mazda RX-7, 1992. Car 2 of 2.',
    ]);
  });

  it('names no doorway where there is no picture of one, only the cars that the visitor goes to', async () => {
    await open('/hall', catalogue, () => Promise.resolve(null));
    // The message in the place of the picture speaks now.
    const heard = [says()];

    for (const way of ['Walk on', 'Walk back']) {
      await enter(page.querySelector<HTMLElement>(`app-dial [aria-label="${way}"]`));
      heard.push(says());
    }

    expect(heard).toEqual(['', 'Porsche 911 Turbo, 1975. Car 1 of 3.', '']);
  });

  describe('when the 3D picture is gone, and the controls for it go too', () => {
    let engine: ScriptedShowroom;
    /** The browser of these tests has no popovers. */
    let takeThemAway: () => void;

    beforeEach(() => {
      sessionStorage.clear();
      engine = new ScriptedShowroom();
      takeThemAway = letPopoversWork();
    });
    afterEach(() => {
      takeThemAway();
      sessionStorage.clear();
    });

    const openWithPicture = (address: string) =>
      open(address, catalogue, () => Promise.resolve(engine));
    /** The graphics card gives up. The page hears of it between two pictures, as from the real engine. */
    const lose = async () => {
      engine.say('problem', { kind: 'context-gone', detail: 'low' });
      await settled();
    };

    it.each([
      ['in the hall', '/hall'],
      ['at a car', '/cars/bmw-m3-1986'],
      ['on the street', '/'],
    ])('gives the focus from "Settings" to the heading %s', async (_, address) => {
      await openWithPicture(address);
      page.querySelector<HTMLElement>('[popovertarget=settings]')?.focus();
      const before = focused();

      await lose();

      expect(before).toBe('button Settings');
      expect(document.activeElement).toBe(page.querySelector('h1'));
    });

    it('does so from the open panel too', async () => {
      await openWithPicture('/hall');
      page.querySelector<HTMLElement>('[popovertarget=settings]')?.click();
      await settled();
      const before = focused();

      await lose();

      expect([before, focused()]).toEqual(['h2 Settings', 'h1 The hall']);
    });

    it('leaves the focus on what stays', async () => {
      await openWithPicture('/hall');
      page.querySelector<HTMLElement>('app-top-bar a[href="/about"]')?.focus();

      await lose();

      expect(focused()).toBe('a How it works');
    });

    it('gives the heading no focus when nothing else had it', async () => {
      await openWithPicture('/hall');

      await lose();

      expect(focused()).toBe('nothing');
    });
  });

  it('says nothing about the hall at a car, on the street and on the page of a short link', async () => {
    await open('/b/7kq2m9xt');
    // That page shows the hall while it asks for the build, and says so itself.
    scene.arriveAt({ at: 'hall', position: 0 });
    await settled();
    expect(says()).toBe('');

    await go('/cars/bmw-m3-1986');
    expect(says()).toBe('');

    await go('/');
    scene.arriveAt({ at: 'entrance' });
    await settled();
    expect(says()).toBe('');
  });
});
