import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { BuildStore } from '../data/build-store';
import { catalogue, VIEWS } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { openPageAt } from '../data/place.testing';
import { SceneStore } from '../data/scene-store';
import { letPopoversWork } from '../ui/popover.testing';
import { TopBar } from './top-bar';
import { WayUp } from './way-up';

describe('TopBar', () => {
  let bar: ComponentFixture<TopBar>;
  let router: Router;
  let scene: SceneStore;
  let end: () => void;

  beforeEach(async () => {
    end = letPopoversWork();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', pathMatch: 'full', children: [] },
          { path: 'hall', children: [] },
          { path: 'cars/:slug', children: [] },
          { path: 'cars/:slug/configure', children: [] },
          { path: 'about', children: [] },
          { path: '**', children: [] },
        ]),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
      ],
    });
    bar = TestBed.createComponent(TopBar);
    document.body.append(bar.nativeElement);
    router = TestBed.inject(Router);
    scene = TestBed.inject(SceneStore);
    await bar.whenStable();
  });

  afterEach(() => end());

  const element = () => bar.nativeElement as HTMLElement;
  const find = (selector: string) => element().querySelector<HTMLElement>(selector);
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const [PORSCHE, BMW, MAZDA] = catalogue.cars.map(({ card }) => card.slug);

  /** Opens an address, and does what its page does: it says where in the hall the visitor is. */
  const go = async (address: string) => {
    await router.navigateByUrl(address);
    const [, kind, slug, configure] = address.split(/[/?]/);
    openPageAt(
      kind === 'cars'
        ? { at: configure ? 'configure' : 'car', slug, view: VIEWS[2] }
        : kind === 'hall'
          ? { at: 'hall', position: 0 }
          : null,
    );
    await bar.whenStable();
  };
  /** What stands on the button that opens the list of cars, and what a screen reader says for it. */
  const which = () => {
    const button = find('[popovertarget=cars]');
    return [words(button), button?.getAttribute('aria-label') ?? null];
  };
  const beside = () =>
    ['prev', 'next'].map((rel) => {
      const link = find(`a[rel=${rel}]`);
      return [link?.getAttribute('aria-label'), link?.getAttribute('href')];
    });
  const press = async (key: string, on: Element = document.body) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    on.dispatchEvent(event);
    await bar.whenStable();
    return event.defaultPrevented;
  };

  it('is on every page but the street, where the name of the showroom stands on the building', async () => {
    const seen: [string, boolean][] = [];
    for (const address of ['/', '/hall', `/cars/${BMW}`, '/about', '/garage', '/']) {
      await go(address);
      seen.push([address, find('header') !== null]);
    }

    expect(seen).toEqual([
      ['/', false],
      ['/hall', true],
      [`/cars/${BMW}`, true],
      ['/about', true],
      ['/garage', true],
      ['/', false],
    ]);
  });

  it('names the car, its place among the others, and the ways to those beside it', async () => {
    await go(`/cars/${BMW}`);

    expect(which()).toEqual(['BMW M3 2 of 3', 'BMW M3, 2 of 3. All cars']);
    expect(beside()).toEqual([
      ['Previous car: Porsche 911 Turbo', `/cars/${PORSCHE}`],
      ['Next car: Mazda RX-7', `/cars/${MAZDA}`],
    ]);
  });

  it.each([
    ['prev', 'Previous car', PORSCHE],
    ['next', 'Next car', MAZDA],
  ])(
    'keeps the place of the way "%s" where it leads nowhere, at an end of the hall, and with it the focus',
    async (rel, name, last) => {
      await go(`/cars/${BMW}`);
      const way = find(`a[rel=${rel}]`)!;
      const facts = () =>
        ['aria-label', 'href', 'role', 'aria-disabled', 'tabindex'].map((fact) =>
          way.getAttribute(fact),
        );
      way.focus();

      await go(`/cars/${last}`);

      expect(find(`a[rel=${rel}]`)).toBe(way);
      expect(document.activeElement).toBe(way);
      expect(facts()).toEqual([name, null, 'link', 'true', '0']);
      await go(`/cars/${BMW}`);
      expect(facts().slice(3)).toEqual([null, null]);
    },
  );

  it('leads from one configurator to the next, in the same view and with the choices of this visit', async () => {
    TestBed.inject(BuildStore).open(MAZDA, 'paint-lagoon-blue');

    await go(`/cars/${BMW}/configure?v=side`);

    expect(beside()[1][1]).toBe(`/cars/${MAZDA}/configure?v=side&o=paint-lagoon-blue`);
  });

  it('opens the car beside it with the arrow keys, and does nothing with them on a page without a car', async () => {
    await go(`/cars/${BMW}/configure?v=side`);
    await press('ArrowRight');
    const next = router.url;
    await go(`/cars/${PORSCHE}`);
    await press('ArrowLeft');
    const atTheFirst = router.url;
    await go('/about');

    expect([next, atTheFirst]).toEqual([
      `/cars/${MAZDA}/configure?v=side&o=paint-signal-red`,
      `/cars/${PORSCHE}`,
    ]);
    expect(await press('ArrowRight')).toBe(false);
  });

  it('leaves the arrow keys to a field that has the focus', async () => {
    await go(`/cars/${BMW}`);
    const field = document.body.appendChild(document.createElement('input'));

    const taken = await press('ArrowRight', field);
    field.remove();

    expect([taken, router.url]).toEqual([false, `/cars/${BMW}`]);
  });

  it('closes the menu when another page opens, such as with Back in the browser', async () => {
    await go(`/cars/${BMW}`);
    find('[popovertarget=cars]')?.click();
    const isOpen = () => find('#cars')!.matches(':popover-open');
    const before = isOpen();

    await go(`/cars/${MAZDA}`);

    expect([before, isOpen()]).toEqual([true, false]);
  });

  it('has a menu with every car on every page, and names no car where there is none', async () => {
    await go('/hall');

    expect(which()).toEqual(['All cars', null]);
    expect(beside()).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ]);
    expect(find('#cars')?.getAttribute('popover')).toBe('auto');
    expect(element().querySelectorAll('#cars a')).toHaveLength(3);
  });

  it('closes the menu when a car is chosen in it, also the one that is open already', async () => {
    await go(`/cars/${BMW}`);
    const isOpen = () => find('#cars')!.matches(':popover-open');
    const choose = async (car: number, init: MouseEventInit = {}) => {
      find('[popovertarget=cars]')?.click();
      const opened = isOpen();
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
      element().querySelectorAll('#cars a').item(car).dispatchEvent(click);
      await bar.whenStable();
      const after = isOpen();
      find('#cars')!.hidePopover();
      return [opened, after];
    };

    expect(await choose(1)).toEqual([true, false]);
    expect(await choose(2)).toEqual([true, false]);
    expect(router.url).toBe(`/cars/${MAZDA}`);
  });

  it('leads up with the name of the showroom: to the street from the hall, and to the hall from anywhere else', async () => {
    const goUp = vi.spyOn(TestBed.inject(WayUp), 'go');
    const seen: (string | null)[][] = [];
    for (const address of ['/hall', `/cars/${BMW}/configure`, '/about']) {
      await go(address);
      const name = find('.wordmark')!;
      seen.push([name.getAttribute('href'), name.getAttribute('aria-label')]);
    }

    find('.wordmark')?.click();

    expect(seen).toEqual([
      ['/', 'Longhall, back to the street'],
      ['/hall', 'Longhall, to the hall'],
      ['/hall', 'Longhall, to the hall'],
    ]);
    // It may go back in the history, which only this one knows.
    expect(goUp).toHaveBeenCalledExactlyOnceWith('/hall');
  });

  it('leaves a click with a key to the browser, which opens another tab with it', async () => {
    await go('/about');
    const goUp = vi.spyOn(TestBed.inject(WayUp), 'go');
    const taken: boolean[] = [];
    // After the bar has seen it, so that nothing opens here.
    const last = (event: Event) => {
      taken.push(event.defaultPrevented);
      event.preventDefault();
    };
    document.addEventListener('click', last);

    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      find('.wordmark')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, ...init }),
      );
    }
    document.removeEventListener('click', last);

    expect(taken).toEqual([false, false, false, false]);
    expect(goUp).not.toHaveBeenCalled();
  });

  it('leads to how it works and to the settings, which only a page with a 3D picture has', async () => {
    await go('/about');
    const tools = () =>
      [...element().querySelectorAll('.tools > *')].map((tool) => [
        words(tool),
        tool.getAttribute('aria-current'),
      ]);
    const before = tools();

    scene.drawNothing();
    await bar.whenStable();

    expect(before).toEqual([
      ['How it works', 'page'],
      ['Settings', null],
    ]);
    expect(tools()).toEqual([['How it works', 'page']]);
  });

  it('waits until the opening has ended, and keeps its place meanwhile', async () => {
    await go('/hall');
    const waits = () => element().classList.contains('waits');
    const seen = [waits()];

    scene.playOpening('waiting');
    await bar.whenStable();
    seen.push(waits());
    scene.playOpening('over');
    await bar.whenStable();

    expect([...seen, waits()]).toEqual([false, true, false]);
  });
});
