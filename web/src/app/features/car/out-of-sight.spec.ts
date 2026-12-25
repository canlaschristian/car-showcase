import { effect, untracked } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Destination, Turned } from '../../../showroom/contract';
import { SEED_CARS, SEED_CATALOGUE } from '../../data/seed.testing';
import { viewOf } from '../../data/views';
import { openTheSite, Site } from './car-page.testing';

const [, bmw] = SEED_CARS;
const BMW = '/cars/bmw-m3-1986';
const OPTIONS = `${BMW}/configure`;

describe('What a visitor chooses and does not see from where they look', () => {
  let site: Site;

  // The browser keeps what a visitor makes, and each test is a visitor of its own.
  beforeEach(async () => {
    localStorage.clear();
    site = await openTheSite(SEED_CATALOGUE);
    // The engine sets off as soon as the page asks for another place, and says from where the car is seen when it lands.
    TestBed.runInInjectionContext(() =>
      effect(() => {
        site.scene.destination();
        site.scene.viewPresses();
        untracked(() => {
          site.scene.arrived.set(null);
          site.scene.turned.set(null);
        });
      }),
    );
  });

  afterEach(() => localStorage.clear());

  const camera = () => site.scene.destination() as Extract<Destination, { slug: string }>;
  const at = (view: string, turned?: Turned) => ({
    at: 'configure',
    slug: bmw.card.slug,
    view: viewOf(bmw, view),
    ...(turned && { turned }),
  });
  /** The engine says that the camera stands where the page has sent it. */
  const land = async () => {
    const place = camera();
    const { azimuthDeg, elevationDeg } = place.view;
    const turned = place.turned ?? { azimuthDeg, elevationDeg, zoom: 0 };
    site.scene.arrived.set(place);
    site.scene.turned.set({ ...turned, byHand: !!place.turned, ends: [] });
    await site.settled();
  };
  const open = async (view: string) => {
    await site.go(`${OPTIONS}?v=${view}`);
    await land();
  };
  /** The visitor turns the car, and the engine says so. */
  const turn = async (turned: Turned) => {
    site.scene.turned.set({ ...turned, byHand: true, ends: [] });
    site.scene.ownTurns.update((turns) => turns + 1);
    await site.settled();
  };

  const red = () => site.radio('Red + $220');
  const black = () => site.radio('Black');
  const headlights = () => site.button('Headlights');
  const tailLights = () => site.button('Tail lights');
  /** The words on the picture and those of their button, one after the other. */
  const line = () => site.text('app-car-views .line');
  const button = () => site.all<HTMLButtonElement>('app-car-views .line button')[0];
  /** The visitor presses it, and the camera goes there. */
  const follow = async () => {
    await site.click(button());
    await land();
  };
  const BACK = 'Back to where you were';

  it.each([
    ['three-quarter', red, 'Red calipers: behind the rims. Look closer'],
    ['three-quarter', tailLights, 'Tail lights off: at the back. See the rear'],
    ['side', headlights, 'Headlights off: at the front. See the front'],
    ['top', () => site.radio('Turbo + $1,100'), 'Turbo rims: at the sides. See the side'],
    ['top', () => site.radio('Striped'), 'Striped wall: behind the car. See the side'],
  ])('gets a line on the picture in the view "%s"', async (view, option, words) => {
    await open(view);
    const before = line();

    await site.click(option());

    expect([before, line()]).toEqual([undefined, words]);
  });

  it('gets none for what the view shows', async () => {
    await open('three-quarter');
    for (const option of [
      site.radio('Lagoon blue + $650'),
      site.radio('Turbo + $1,100'),
      headlights(),
      site.radio('Striped'),
    ]) {
      await site.click(option);
      expect(line()).toBeUndefined();
    }

    await open('detail');
    await site.click(red());
    expect(line()).toBeUndefined();
  });

  it('gets none when no row says where it is, because half a sentence helps nobody', async () => {
    TestBed.resetTestingModule();
    const silent = bmw.optionGroups.map((group) => ({ ...group, hiddenHint: null }));
    const cars = SEED_CATALOGUE.cars.map((car) =>
      car === bmw ? { ...bmw, optionGroups: silent } : car,
    );
    site = await openTheSite({ ...SEED_CATALOGUE, cars });
    await site.go(`${OPTIONS}?v=three-quarter`);

    await site.click(red());

    expect(line()).toBeUndefined();
  });

  it('gets none in a browser that cannot draw in 3D, whose picture shows no choice at all', async () => {
    site.scene.canDraw.set(false);
    await open('three-quarter');

    await site.click(red());

    expect(line()).toBeUndefined();
  });

  it('gets none as long as the hall did not load, and gets it when the hall comes after all', async () => {
    await open('three-quarter');
    site.scene.report({ kind: 'model-failed', detail: 'hall/v3/hall.glb' });
    await site.click(red());
    const without = line();

    site.scene.tryAgain();
    await site.settled();

    expect([without, line()]).toEqual([undefined, 'Red calipers: behind the rims. Look closer']);
  });

  describe('has a button on that line', () => {
    it('without which the camera stays, and which leaves the view of the visitor in the address', async () => {
      await open('three-quarter');
      const before = camera();

      await site.click(red());
      const chosen = camera();
      await site.click(button());

      expect(chosen).toBe(before);
      expect(camera()).toEqual(at('detail'));
      expect(site.router.url).toMatch(/\?v=three-quarter&o=.*caliper-red/);
      expect(line()).toBe(BACK);
    });

    it('which then leads back to exactly the place, with the car as the visitor had turned it', async () => {
      const turned: Turned = { azimuthDeg: -20, elevationDeg: 12, zoom: 0.4 };
      await open('three-quarter');
      await turn(turned);
      await site.click(red());
      button().focus();

      await follow();
      await site.click(button());

      expect(camera()).toEqual(at('three-quarter', turned));
      // The line stands there again, so that the visitor can compare, and the focus has never left the button.
      expect(line()).toBe('Red calipers: behind the rims. Look closer');
      expect(document.activeElement).toBe(button());
      await land();
      expect(document.activeElement).toBe(button());

      // As often as they like, also when they have turned the car further meanwhile.
      const further = { ...turned, azimuthDeg: -25 };
      await turn(further);
      await site.click(black());
      await follow();
      await site.click(button());
      expect(camera()).toEqual(at('three-quarter', further));
    });

    it('which moves the camera also when the visitor has turned the car away in the view that shows it', async () => {
      const turned: Turned = { azimuthDeg: -60, elevationDeg: 5, zoom: 0 };
      await open('front');
      await turn(turned);
      await site.click(headlights());
      const presses = site.scene.viewPresses();
      expect(line()).toBe('Headlights off: at the front. See the front');

      await site.click(button());
      expect(camera()).toEqual(at('front'));
      // The address says "front" all the time, and the engine is told again.
      expect(site.scene.viewPresses()).toBe(presses + 1);
      await land();
      expect(line()).toBe(BACK);

      button().focus();
      await site.click(button());
      expect(camera()).toEqual(at('front', turned));
      // Already on the way back it knows that the headlights do not show from there.
      expect(line()).toBe('Headlights off: at the front. See the front');
      expect(document.activeElement).toBe(button());
    });

    it('which keeps the way back while the visitor compares there what they see', async () => {
      await open('three-quarter');
      await site.click(red());
      await follow();

      for (const option of [black(), red(), site.radio('Lagoon blue + $650')]) {
        await site.click(option);
        expect(line()).toBe(BACK);
      }
    });

    it('which leads on from there to something else, and back to the first place in one step', async () => {
      const turned: Turned = { azimuthDeg: 30, elevationDeg: 20, zoom: 0 };
      await open('three-quarter');
      await turn(turned);
      await site.click(red());
      await follow();

      await site.click(tailLights());
      expect(line()).toBe('Tail lights off: at the back. See the rear');
      await follow();
      expect(line()).toBe(BACK);
      await site.click(button());

      expect(camera()).toEqual(at('three-quarter', turned));
    });

    it('which leads back also to a car that they have turned where it has led them before', async () => {
      const [own, there]: Turned[] = [
        { azimuthDeg: 30, elevationDeg: 20, zoom: 0 },
        { azimuthDeg: 45, elevationDeg: 10, zoom: 0.5 },
      ];
      await open('three-quarter');
      await turn(own);
      await site.click(red());
      await follow();
      await turn(there);

      await site.click(black());
      await follow();
      expect(camera()).toEqual(at('detail'));
      await follow();
      expect(camera()).toEqual(at('detail', there));

      // Their own view waits as they have left it.
      await site.click(site.tab('Light'));
      expect(camera()).toEqual(at('three-quarter', own));
    });

    it('which hands its focus to the view that shows, when it has nothing more to say', async () => {
      await open('three-quarter');
      await site.click(red());
      await follow();
      await site.click(site.radio('Lagoon blue + $650'));
      button().focus();

      await site.click(button());

      expect(line()).toBeUndefined();
      expect(document.activeElement).toBe(site.view('Three-quarter'));
    });

    it('and to the button that turns the car, when the visitor had turned it', async () => {
      await open('three-quarter');
      await turn({ azimuthDeg: 30, elevationDeg: 20, zoom: 0 });
      await site.click(red());
      await follow();
      await site.click(site.radio('Lagoon blue + $650'));
      button().focus();

      await site.click(button());

      expect(document.activeElement?.getAttribute('aria-label')).toBe('Turn and zoom');
    });

    it('which takes no focus from anywhere else', async () => {
      await open('three-quarter');
      await site.click(red());
      await follow();
      await site.click(site.radio('Lagoon blue + $650'));
      red()!.focus();

      await site.click(button());

      expect(document.activeElement).toBe(red());
    });
  });

  describe('loses its line and the way back', () => {
    /** And the view that the camera shows then, when it stood in the one behind the button. */
    const ways: [string, () => Promise<void>, string][] = [
      ['when they press a view', () => site.click(site.view('Side')), 'side'],
      [
        'when they turn the car',
        () => turn({ azimuthDeg: 40, elevationDeg: 5, zoom: 0 }),
        'detail',
      ],
      [
        'on the way to the next car',
        () => site.go('/cars/porsche-911-turbo-1975/configure'),
        'three-quarter',
      ],
      ['on the page about the car', () => site.click(site.tab('The car')), 'three-quarter'],
      ['with the tab of another part', () => site.click(site.tab('Light')), 'three-quarter'],
    ];

    it.each(ways)('%s', async (_, go) => {
      await open('three-quarter');
      await site.click(red());
      const chosen = line();

      await go();

      expect([chosen !== undefined, line()]).toEqual([true, undefined]);
    });

    it.each(ways)('%s from the view that shows it', async (_, go, view) => {
      await open('three-quarter');
      await site.click(red());
      await follow();

      await go();

      expect([line(), camera().view.code]).toEqual([undefined, view]);
    });

    it('with the next choice that they see', async () => {
      await open('three-quarter');
      await site.click(red());

      await site.click(headlights());

      expect(line()).toBeUndefined();
    });

    it('with a reset, which takes the choice back', async () => {
      await open('three-quarter');
      await site.click(red());

      await site.click(site.button('Reset'));
      const reset = line();
      await site.click(site.button('Undo'));

      // The visitor has just heard of it, and an undo is no choice.
      expect([reset, line()]).toEqual([undefined, undefined]);
    });
  });

  it('is left behind with its view on the way to the next car, which stands in the view of the visitor', async () => {
    await open('side');
    await site.click(red());
    await follow();

    await site.go('/cars/porsche-911-turbo-1975/configure?v=side');

    expect(camera()).toMatchObject({ slug: 'porsche-911-turbo-1975', view: { code: 'side' } });
  });

  describe('is judged by the view nearest to where they look from, once they have turned the car', () => {
    it('so that the rear of a car shows its tail lights and hides its headlights', async () => {
      await open('three-quarter');
      await turn({ azimuthDeg: -48, elevationDeg: 9, zoom: 0.2 });

      await site.click(tailLights());
      const seen = line();
      await site.click(headlights());

      expect([seen, line()]).toEqual([undefined, 'Headlights off: at the front. See the front']);
    });

    it('and never by the close one, as near as they may be to it', async () => {
      await open('side');
      await turn({ azimuthDeg: 12, elevationDeg: 3, zoom: 1 });

      await site.click(red());

      expect(line()).toBe('Red calipers: behind the rims. Look closer');
    });

    it('unless they stand in it, and have only come closer', async () => {
      await open('detail');
      const [azimuthDeg, elevationDeg] = [12, 3];
      await turn({ azimuthDeg, elevationDeg, zoom: 0.5 });
      await site.click(red());
      const closer = line();

      await turn({ azimuthDeg: azimuthDeg + 30, elevationDeg, zoom: 0.5 });
      await site.click(black());
      expect([closer, line()]).toEqual([undefined, 'Black calipers: behind the rims. Look closer']);

      await site.click(button());
      expect(camera()).toEqual(at('detail'));
    });
  });

  describe('on a phone, where a tab has brought the camera to its part', () => {
    const own: Turned = { azimuthDeg: 20, elevationDeg: 10, zoom: 0.4 };

    it('leads back to that view as the visitor has turned it there, and from there to their own', async () => {
      const there: Turned = { azimuthDeg: 50, elevationDeg: 20, zoom: 0 };
      await open('three-quarter');
      await turn(own);
      await site.click(site.tab('Wheels'));
      await land();
      await turn(there);
      await site.click(red());

      await follow();
      expect(camera()).toEqual(at('detail'));
      await follow();
      expect(camera()).toEqual(at('detail', there));

      await site.click(site.tab('Paint'));
      expect(camera()).toEqual(at('three-quarter', own));
    });

    it('leads on from the view of the tab, and back to it', async () => {
      // From above neither the headlights nor the wall can be seen, so the tab leads to a view that shows both.
      await open('top');
      await site.click(site.tab('Light'));
      await land();
      expect(camera()).toEqual(at('three-quarter'));

      await site.click(tailLights());
      await follow();
      expect(camera()).toEqual(at('rear'));
      await follow();
      expect(camera()).toEqual(at('three-quarter'));
    });

    it('leads to their own view with the next tab as well', async () => {
      await open('three-quarter');
      await turn(own);
      await site.click(site.tab('Light'));
      await site.click(tailLights());
      await follow();
      expect(camera()).toEqual(at('rear'));

      await site.click(site.tab('Paint'));

      expect(camera()).toEqual(at('three-quarter', own));
    });

    it('forgets where they stood once they are back, and have turned the car again', async () => {
      await open('three-quarter');
      await turn(own);
      await site.click(site.tab('Light'));
      await site.click(tailLights());
      await follow();
      await follow();
      const again: Turned = { ...own, azimuthDeg: 5 };
      await turn(again);

      await site.click(site.tab('Wheels'));
      await land();
      await site.click(site.tab('Paint'));

      expect(camera()).toEqual(at('three-quarter', again));
    });
  });

  describe('is said to a screen reader', () => {
    const status = () => site.text('app-car-views .above [role=status]');
    const wait = (ms: number) => {
      vi.advanceTimersByTime(ms);
      TestBed.tick();
      return status();
    };
    const press = (target: HTMLElement | null | undefined) => {
      target!.click();
      TestBed.tick();
    };

    beforeEach(async () => {
      await open('three-quarter');
      vi.useFakeTimers();
    });

    afterEach(() => vi.useRealTimers());

    it('once, after the new total, which is read out at the choice itself', () => {
      press(red());
      const words = [status(), wait(700), wait(400)];

      expect(words).toEqual(['', '', 'Red calipers: behind the rims.']);
    });

    it('with the last of several quick choices, and with none that shows', () => {
      press(red());
      wait(700);
      press(tailLights());
      const last = [wait(700), wait(400)];
      press(red());
      press(headlights());

      expect(last).toEqual(['', 'Tail lights off: at the back.']);
      expect([status(), wait(1500)]).toEqual(['', '']);
    });

    it('and no longer once the line has gone, as with a reset', () => {
      press(red());
      const words = wait(1100);
      press(site.button('Reset'));

      expect([words, status()]).toEqual(['Red calipers: behind the rims.', '']);
    });

    it('and not again when the visitor comes back from there', () => {
      press(red());
      wait(1100);
      press(button());
      const there = [status(), wait(1500)];
      press(button());

      expect(there).toEqual(['', '']);
      expect(wait(1500)).toBe('');
    });

    it('beside its button, whose words alone do not say what is closer', () => {
      press(red());

      const described = button().getAttribute('aria-describedby')!;
      expect(site.text(`#${described}`)).toBe('Red calipers: behind the rims.');

      press(button());
      expect(button().hasAttribute('aria-describedby')).toBe(false);
    });
  });

  it('takes the place of the hint, which comes back when the line has gone', async () => {
    const hint = () => site.text('app-car-views .hint') !== undefined;
    await open('three-quarter');
    const before = hint();

    await site.click(red());
    const beside = [hint(), line() !== undefined];
    await site.click(headlights());

    expect([before, beside, hint()]).toEqual([true, [false, true], true]);
  });
});
