import { TestBed } from '@angular/core/testing';
import { Turned, Turn } from '../../showroom/contract';
import { catalogue } from '../data/catalogue.testing';
import { openTheSite, Site } from '../features/car/car-page.testing';
import { SidePanels } from './side-panel';

const BMW = '/cars/bmw-m3-1986';
const PORSCHE = '/cars/porsche-911-turbo-1975';

describe('PictureFloor', () => {
  let site: Site;
  const stored: Turned = { azimuthDeg: 34, elevationDeg: 5, zoom: 0 };

  /** The engine says that the camera stands before the car. */
  const arrive = async (ends: Turn[] = ['farther']) => {
    site.scene.arriveAt(site.place.now()!);
    site.scene.seeFrom({ ...stored, byHand: false, ends });
    await site.settled();
  };
  const turnButton = () => site.all<HTMLButtonElement>('[aria-label="Turn and zoom"]')[0];
  const pad = () => site.all('app-turn-pad')[0];
  const isOpen = () => [turnButton().getAttribute('aria-expanded'), !pad().hidden];
  const padButton = (name: string) => pad().querySelector<HTMLElement>(`[aria-label="${name}"]`)!;

  beforeEach(async () => {
    site = await openTheSite(catalogue);
  });

  describe('has buttons that turn the car, for whoever cannot drag it', () => {
    it('which one more button beside the views opens and closes', async () => {
      await site.go(BMW);
      const before = isOpen();
      await site.click(turnButton());
      const open = isOpen();
      await site.click(turnButton());

      expect([before, open, isOpen()]).toEqual([
        ['false', false],
        ['true', true],
        ['false', false],
      ]);
      expect(turnButton().getAttribute('aria-controls')).toBe(pad().id);
      // Whoever speaks to the page says the word that they see (WCAG 2.5.3).
      expect(turnButton().textContent?.trim()).toBe('Turn');
      expect(turnButton().title).toBe('Turn and zoom');
    });

    it('which stay open from tab to tab, from car to car and after a walk through the hall', async () => {
      await site.go(BMW);
      await site.click(turnButton());

      await site.click(site.tab('Options'));
      const options = isOpen();
      await site.go(PORSCHE);
      const next = isOpen();
      await site.go('/hall');
      await site.go(BMW);

      expect([options, next, isOpen()]).toEqual(Array(3).fill(['true', true]));
    });

    it('which close with Escape from inside, and from the button, which gets the focus back', async () => {
      await site.go(BMW);
      const opened = [];
      for (const from of [() => padButton('Come closer'), turnButton]) {
        turnButton().click();
        await site.settled();
        from().focus();
        await site.press('Escape', from());
        opened.push([...isOpen(), document.activeElement === turnButton(), site.router.url]);
      }

      expect(opened).toEqual(Array(2).fill(['false', false, true, BMW]));
    });

    it('which leave Escape to the page everywhere else, and once they are closed', async () => {
      await site.go(`${BMW}/configure`);
      await site.click(turnButton());
      site.view('Side')!.focus();
      await site.press('Escape', site.view('Side'));
      const up = [site.router.url, ...isOpen()];

      await site.click(turnButton());
      await site.press('Escape', turnButton());

      expect(up).toEqual([BMW, 'true', true]);
      expect(site.router.url).toBe('/hall');
    });

    it('which send each step to the picture', async () => {
      await site.go(BMW);
      await arrive();
      const steps: unknown[] = [];
      site.scene.turns.subscribe((step) => steps.push(step));

      await site.click(turnButton());
      await site.click(padButton('Turn left'));
      await site.press('ArrowUp', padButton('Turn left'));

      expect(steps).toEqual([
        { way: 'left', share: 1 },
        { way: 'higher', share: 1 },
      ]);
    });

    it('which know where the car goes no further, and keep it while the camera is on its way', async () => {
      const off = () =>
        [...pad().querySelectorAll('[aria-disabled=true]')].map((each) =>
          each.getAttribute('title'),
        );
      await site.go(BMW);
      const early = off();
      await arrive(['lower', 'farther']);
      const there = off();
      site.scene.depart({ at: 'hall', position: 0 });
      await site.settled();

      expect([early, there, off()]).toEqual([
        [],
        ['Look from lower', 'Go back'],
        ['Look from lower', 'Go back'],
      ]);
    });

    it('which make room for "Try again" when the hall did not load, and are back when it comes', async () => {
      await site.go(BMW);
      await site.click(turnButton());
      site.scene.report({ kind: 'model-failed', detail: 'hall/v3/hall.glb' });
      await site.settled();
      const without = [turnButton().getAttribute('aria-disabled'), ...isOpen()];
      await site.click(turnButton());

      site.scene.tryAgain();
      await site.settled();

      expect(without).toEqual(['true', 'false', false]);
      expect([turnButton().getAttribute('aria-disabled'), ...isOpen()]).toEqual([
        null,
        'true',
        true,
      ]);
    });

    it('and none in a browser that cannot draw in 3D, whose picture nobody can turn', async () => {
      site.scene.drawNothing();
      await site.go(BMW);
      await arrive();

      expect(site.all('app-picture-floor *')).toEqual([]);
    });

    it('and which nobody hears any more once the visitor has left the car', async () => {
      await site.go(BMW);
      const atTheCar = site.scene['turnSteps'].observed;
      await site.go('/hall');

      expect([atTheCar, site.scene['turnSteps'].observed]).toEqual([true, false]);
    });
  });

  describe('belongs to the picture', () => {
    const root = document.documentElement;
    /** The test lays the page out, because its browser does not: a window of 900 by 600, and the floor at its foot. */
    beforeEach(() => {
      Object.defineProperty(root, 'clientWidth', { value: 900, configurable: true });
      Object.defineProperty(root, 'clientHeight', { value: 600, configurable: true });
      HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
        return this.matches('app-picture-floor') ? new DOMRect(0, 500, 900, 100) : new DOMRect();
      };
    });

    afterEach(() => {
      Reflect.deleteProperty(root, 'clientWidth');
      Reflect.deleteProperty(root, 'clientHeight');
      Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect');
    });

    it('as a part of its lower edge, so that the car stands clear of it', async () => {
      await site.go(BMW);

      expect(site.scene.covered().bottom).toBe(100);
    });

    it('and gives way to a side panel that lies over it, as everything there does', async () => {
      await site.go(BMW);
      const panels = TestBed.inject(SidePanels);
      const panel = document.createElement('div');
      const gaveWay = [];
      for (const [left, isOpen] of [
        [600, true],
        [900, true],
        [600, false],
      ] as const) {
        panel.getBoundingClientRect = () => new DOMRect(left, 50, 300, 550);
        panels.tell(panel, isOpen);
        await site.settled();
        gaveWay.push(site.all('app-picture-floor')[0].inert);
      }

      expect(gaveWay).toEqual([true, false, false]);
    });
  });

  describe('says quietly from where the car is seen', () => {
    const status = () => site.text('app-picture-floor > [role=status]');

    beforeEach(async () => {
      await site.go(BMW);
      await arrive();
      await site.click(turnButton());
      vi.useFakeTimers();
    });

    afterEach(() => vi.useRealTimers());

    /** The engine turns the car by a step of a button. */
    const step = (turned: Partial<Turned>) => {
      padButton('Turn right').click();
      site.scene.seeFrom({ ...stored, ...turned, byHand: true, ends: [] });
      TestBed.tick();
    };
    const wait = (ms: number) => {
      vi.advanceTimersByTime(ms);
      TestBed.tick();
      return status();
    };

    it('once the visitor pauses after a press of a button', () => {
      const early = status();
      step({ azimuthDeg: 19 });
      const soon = wait(700);
      step({ azimuthDeg: 4, elevationDeg: 20, zoom: 0.6 });

      expect([early, soon, wait(700), wait(400)]).toEqual([
        '',
        '',
        '',
        'From the side, from above, close.',
      ]);
    });

    it('with its wheels, where the view shows only these', () => {
      site.view('Detail')!.click();
      TestBed.tick();
      step({ azimuthDeg: 10 });

      expect(wait(1100)).toBe('From the side, close to its wheels.');
    });

    it('again after the next press, also when the words are the same', () => {
      step({ azimuthDeg: 10 });
      const first = wait(1100);
      step({ azimuthDeg: 0 });

      expect([first, status(), wait(1100)]).toEqual(['From the side.', '', 'From the side.']);
    });

    it('and not after a drag, whose end the visitor sees', () => {
      site.scene.seeFrom({ ...stored, azimuthDeg: 0, byHand: true, ends: [] });

      expect(wait(2000)).toBe('');
    });

    it('and not when the visitor has gone on to another place meanwhile', () => {
      step({ azimuthDeg: 10 });
      site.scene.depart({ at: 'hall', position: 0 });

      expect(wait(1100)).toBe('');
    });

    it('and no longer once they go on to another view', () => {
      step({ azimuthDeg: 10 });
      const words = wait(1100);
      site.view('Rear')!.click();
      TestBed.tick();

      expect([words, status()]).toEqual(['From the side.', '']);
    });
  });

  describe('says on the picture how to turn the car', () => {
    const hint = () => site.text('app-picture-floor app-hint .with-mouse');

    it('with the words for a mouse and those for a finger, once the camera stands there', async () => {
      await site.go(BMW);
      const onTheWay = hint();
      await arrive();

      expect(onTheWay).toBeUndefined();
      expect([hint(), site.text('app-picture-floor app-hint .with-finger')]).toEqual([
        'Drag to rotate',
        'Swipe to rotate',
      ]);
    });

    // The camera sets off only once the page is there. What it teaches in the hall would come and go in the same moment.
    it('and nothing about the hall, in which the camera still stands', async () => {
      await site.go('/hall');
      site.scene.arriveAt(site.place.now()!);
      await site.go(BMW);

      expect([site.scene.hint(), hint()]).toEqual(['walk', undefined]);
    });

    it('and once they have turned it, how to come closer', async () => {
      await site.go(BMW);
      await arrive();
      const byHand = (zoom: number) =>
        site.scene.seeFrom({ ...stored, azimuthDeg: 0, zoom, byHand: true, ends: [] });
      const hints: (string | undefined)[] = [];

      for (const zoom of [stored.zoom, stored.zoom + 0.2]) {
        byHand(zoom);
        await site.settled();
        hints.push(hint());
      }

      expect(hints).toEqual(['Scroll to zoom', undefined]);
    });

    it('until the visitor has turned a car, and never again in this visit', async () => {
      await site.go(BMW);
      await arrive();
      site.scene.lookAround();
      await site.settled();
      const after = hint();
      await site.go(PORSCHE);
      await arrive();

      expect([after, hint()]).toEqual([undefined, undefined]);
    });

    it.each([
      ['pressed a view', () => site.view('Rear')],
      ['opened the buttons that turn it', turnButton],
    ])('until the visitor has %s', async (_, button) => {
      await site.go(BMW);
      await arrive();

      await site.click(button());

      expect([site.scene.hint(), hint()]).toEqual([null, undefined]);
    });
  });
});
