import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, of, Subject } from 'rxjs';
import { routes } from '../../app.routes';
import { PREFERS_REDUCED_MOTION } from '../../core/reduced-motion';
import { BuildDto, CarDto, OptionDto, SaveBuildRequest } from '../../data/api/models';
import { BuildRepository, Saving } from '../../data/build-repository';
import { BuildStore } from '../../data/build-store';
import { Catalogue, CatalogueRepository } from '../../data/catalogue-repository';
import { PAGE_COMMIT } from '../../data/page-commit';
import { SEED_CARS, SEED_CATALOGUE } from '../../data/seed.testing';

const PORSCHE = '/cars/porsche-911-turbo-1975/configure';
const DEFAULTS =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

describe('The panel of the configurator', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  let build: BuildStore;
  /** What the page sent to the database, and the answers that a test gives. */
  let sent: { id: string; build: SaveBuildRequest; answer: Subject<Saving> }[];

  /** Opens an address with the cars of the seed files, or with these. The API does not answer. */
  const go = async (address: string, catalogue: Catalogue = SEED_CATALOGUE) => {
    sent = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        {
          provide: CatalogueRepository,
          useValue: { load: () => of(catalogue), latest: () => NEVER },
        },
        {
          provide: BuildRepository,
          useValue: {
            save: (id: string, build: SaveBuildRequest) => {
              const answer = new Subject<Saving>();
              sent.push({ id, build, answer });
              return answer;
            },
          },
        },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
        { provide: PREFERS_REDUCED_MOTION, useValue: signal(false) },
      ],
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
    build = TestBed.inject(BuildStore);
    await harness.navigateByUrl(address);
    await harness.fixture.whenStable();
  };
  const settled = () => harness.fixture.whenStable();
  const page = () => harness.routeNativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (selector: string) => [...page().querySelectorAll<HTMLElement>(selector)];
  /** A term and its value, as a screen reader reads them: one after the other. */
  const row = (pair: Element) => [...pair.children].map(words).join(' ');
  /** The radio button of an option, by what a screen reader reads for it. */
  const radio = (name: string) =>
    all('input[type=radio]').find((input) => words(input.closest('label')) === name);
  const button = (name: string) =>
    all('button').find((each) => words(each)?.startsWith(name)) as HTMLButtonElement;
  const shown = (group: string) =>
    build.choices().find((choice) => choice.group.code === group)?.option.code;
  const total = () => page().querySelector('.total');

  it('names the car, and says to a screen reader what the panel is for', async () => {
    await go(PORSCHE);

    expect(words(page().querySelector('.panel h1'))).toBe('Configure the Porsche 911 Turbo');
  });

  it('shows a control for every group of options, of the kind that the group names, in its order', async () => {
    await go(PORSCHE);

    expect(
      all('app-swatch-group, app-segmented-control, app-toggle').map(
        (control) =>
          `${control.tagName.toLowerCase()} ${words(control.querySelector('legend, .label'))}`,
      ),
    ).toEqual([
      'app-swatch-group Paint',
      'app-segmented-control Finish',
      'app-segmented-control Rims',
      'app-swatch-group Brake calipers',
      'app-toggle Headlights',
      'app-toggle Tail lights',
      'app-swatch-group Light around the car',
      'app-segmented-control Light wall',
    ]);
  });

  it('changes the car at the click, then writes every choice into the address without a new step in the history', async () => {
    await go(`${PORSCHE}?v=side`);
    const navigate = vi.spyOn(router, 'navigate');

    radio('Lagoon blue + $650')?.click();

    // At once: the bridge hands the new effects to the engine in the same frame.
    expect(shown('paint')).toBe('paint-lagoon-blue');
    await settled();
    expect(router.url).toBe(`${PORSCHE}?v=side&o=${DEFAULTS.replace('signal-red', 'lagoon-blue')}`);
    expect(navigate.mock.calls.at(-1)?.[1]).toEqual(expect.objectContaining({ replaceUrl: true }));
  });

  it('switches the headlights off and on again', async () => {
    await go(PORSCHE);

    button('Headlights').click();
    await settled();
    expect(shown('headlights')).toBe('headlights-off');
    expect(router.url).toContain('.headlights-off.');

    button('Headlights').click();
    await settled();
    expect(shown('headlights')).toBe('headlights-on');
  });

  it('sums up the base price, every chosen option with its price, and the total', async () => {
    await go(`${PORSCHE}?o=paint-lagoon-blue.finish-metallic.rims-mesh.caliper-red`);

    expect(all('.summary dl > div').map(row)).toEqual([
      'Base price $148,000',
      'Paint Lagoon blue + $650',
      'Finish Metallic + $900',
      'Rims Mesh + $1,800',
      'Brake calipers Red + $350',
      'Headlights On included',
      'Tail lights On included',
      'Light around the car White included',
      'Light wall Match the paint included',
    ]);
    // The first price example of shared/price-cases.json, which the API gives as well.
    expect(words(total())).toBe('Total $151,700');
  });

  it('lets a screen reader announce the new total', async () => {
    await go(PORSCHE);

    radio('Matte + $2,100')?.click();
    await settled();

    expect(total()?.getAttribute('aria-live')).toBe('polite');
    expect(total()?.getAttribute('aria-atomic')).toBe('true');
    expect(words(total())).toBe('Total $150,100');
  });

  it('goes back to the standard options, and offers that only when an option differs', async () => {
    await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
    const reset = button('Standard options');
    expect(reset.getAttribute('aria-disabled')).toBeNull();

    reset.click();
    await settled();

    expect(router.url).toBe(`${PORSCHE}?v=side&o=${DEFAULTS}`);
    expect(words(total())).toBe('Total $148,000');
    // It says that it has nothing to do, but keeps the focus, so that a keyboard does not lose its place.
    expect(reset.getAttribute('aria-disabled')).toBe('true');
    expect(reset.disabled).toBe(false);

    const navigate = vi.spyOn(router, 'navigate');
    reset.click();
    await settled();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the specifications of the car and where they come from', async () => {
    await go(PORSCHE);

    expect(all('.figures dl > div').map(row)).toEqual([
      'Engine 3.0 flat six, turbo',
      'Power 260 PS',
      'Torque 343 Nm',
      '0 to 100 km/h 5.5 s',
      'Top speed 250 km/h',
      'Weight 1,140 kg',
    ]);
    expect(words(page().querySelector('.sources'))).toBe('Source: auto-data.net');
  });

  describe('saving', () => {
    const BLUE = DEFAULTS.replace('signal-red', 'lagoon-blue');
    /** The blue Porsche from its side, as the database holds it. */
    const saved: BuildDto = {
      shareCode: '7kq2m9xt',
      carSlug: 'porsche-911-turbo-1975',
      viewCode: 'side',
      lines: BLUE.split('.').map((optionCode) => ({
        groupCode: optionCode.slice(0, optionCode.indexOf('-')),
        optionCode,
        label: optionCode === 'paint-lagoon-blue' ? 'Lagoon blue' : optionCode,
        price: optionCode === 'paint-lagoon-blue' ? 600 : 0,
      })),
      basePrice: 140_000,
      totalPrice: 140_600,
      savedAtUtc: '2026-11-03T11:30:00Z',
    };
    const save = () => button('Save');
    const press = async (element: HTMLElement) => {
      element.click();
      await settled();
    };
    /** The last word about the build that was sent last. */
    const answer = async (saving: Saving) => {
      sent.at(-1)!.answer.next(saving);
      await settled();
    };
    const says = () => words(page().querySelector('app-save-status [aria-live]'));
    const link = () => page().querySelector<HTMLAnchorElement>('app-save-status a')!;
    const here = `${location.origin}${PORSCHE}?v=side&o=`;

    it('sends the car with its options and its view, and shows the short link', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      expect(says()).toBe('');
      expect(link()).toBeNull();

      await press(save());

      expect(sent.map((each) => each.build)).toEqual([
        { carSlug: 'porsche-911-turbo-1975', optionCodes: BLUE.split('.'), viewCode: 'side' },
      ]);
      await answer({ state: 'asking' });
      expect(says()).toBe('Saving your build.');

      await answer({ state: 'saved', build: saved });

      expect(says()).toBe('Saved on 3 November 2026 at $140,600.');
      expect(words(link())).toBe(`${location.host}/b/7kq2m9xt`);
      expect(link().href).toBe(`${location.origin}/b/7kq2m9xt`);
    });

    it('says what it waits for, and offers the long link meanwhile', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      await press(save());

      for (const state of ['waking', 'database-waking'] as const) {
        await answer({ state });
        expect(says()).toBe('Waking the database, this can take two minutes.');
      }
      expect(words(link())).toBe('The long link works now');
      expect(link().href).toBe(`${here}${BLUE}`);

      await answer({ state: 'unreachable' });
      expect(says()).toBe('The API does not answer yet. Trying again.');
      await answer({ state: 'limit' });
      expect(says()).toBe('Ten saves a minute is the limit. This one follows in a minute.');
      // There is nothing to press.
      expect(save().getAttribute('aria-disabled')).toBe('true');
    });

    it.each([
      [{ state: 'gave-up' }, 'The API does not answer. Press Save to try again.'],
      [
        { state: 'refused', why: "The 911 Turbo does not offer the option 'rims-mesh'." },
        "This build cannot be saved. The 911 Turbo does not offer the option 'rims-mesh'.",
      ],
      [
        { state: 'used-up' },
        'The database is off until 1 January, because its free month is used up.',
      ],
    ] as [Saving, string][])(
      'says why it did not save, and still offers the long link: %o',
      async (last, expected) => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T20:00:00Z') });
        await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
        await press(save());

        await answer(last);

        expect(says()).toBe(expected);
        expect(link().href).toBe(`${here}${BLUE}`);
        // The same button tries again.
        expect(save().getAttribute('aria-disabled')).toBeNull();
        vi.useRealTimers();
      },
    );

    it('has nothing to save until the visitor changes an option or the view', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      const idle = () => save().getAttribute('aria-disabled');
      expect(idle()).toBeNull();

      await press(save());
      await answer({ state: 'waking' });
      expect(idle()).toBe('true');
      await press(save());
      await answer({ state: 'saved', build: saved });
      expect(idle()).toBe('true');
      await press(save());
      expect(sent).toHaveLength(1);
      // A keyboard keeps its place.
      expect(save().disabled).toBe(false);

      await press(button('Front'));
      expect(idle()).toBeNull();
      await press(button('Side'));
      expect(idle()).toBe('true');
      await press(radio('Night black')!);
      expect(idle()).toBeNull();
    });

    it('says that the link does not hold what the visitor changed since', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      await press(save());
      await answer({ state: 'waking' });

      await press(radio('Matte + $2,100')!);
      expect(link().href).toBe(`${here}${BLUE.replace('gloss', 'matte')}`);
      await answer({ state: 'saved', build: saved });

      expect(says()).toBe('Saved before your changes, at $140,600.');
      expect(link().href).toBe(`${location.origin}/b/7kq2m9xt`);
    });

    it('says which view the link opens while the visitor looks at another one', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      await press(save());
      await answer({ state: 'saved', build: saved });

      await press(button('Front'));
      expect(says()).toBe('Saved on 3 November 2026 at $140,600. The link opens the view Side.');

      await press(button('Side'));
      expect(says()).toBe('Saved on 3 November 2026 at $140,600.');
    });

    it('goes away when the visitor closes it, and comes back with the button', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      await press(save());
      await answer({ state: 'saved', build: saved });

      await press(page().querySelector<HTMLElement>('app-save-status button[aria-label=Close]')!);

      expect(says()).toBe('');
      expect(link()).toBeNull();
      // The button that had the focus is gone, and a keyboard goes on from here.
      expect(document.activeElement).toBe(save());

      await press(save());

      expect(says()).toBe('Saved on 3 November 2026 at $140,600.');
      expect(sent).toHaveLength(1);
    });

    it('goes away while the save is on its way, and comes back by itself with the link', async () => {
      await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
      await press(save());
      await answer({ state: 'waking' });

      await press(page().querySelector<HTMLElement>('app-save-status button[aria-label=Close]')!);
      await answer({ state: 'database-waking' });

      expect(says()).toBe('');
      expect(link()).toBeNull();
      expect(document.activeElement).toBe(save());
      // It can show what it said again.
      expect(save().getAttribute('aria-disabled')).toBeNull();

      await answer({ state: 'saved', build: saved });

      expect(says()).toBe('Saved on 3 November 2026 at $140,600.');
      expect(link().href).toBe(`${location.origin}/b/7kq2m9xt`);
      expect(sent).toHaveLength(1);
      // The visitor goes on where they are.
      expect(document.activeElement).toBe(save());
    });

    describe('its button to copy', () => {
      const clipboard = (writeText: (text: string) => Promise<void>) =>
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      afterEach(() => vi.unstubAllGlobals());

      it('puts the link on the clipboard, and says so until there is another link', async () => {
        const copied: string[] = [];
        clipboard(async (text) => void copied.push(text));
        await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
        await press(save());
        await answer({ state: 'waking' });

        await press(button('Copy'));

        expect(words(button('Cop'))).toBe('Copied');
        await answer({ state: 'saved', build: saved });
        expect(words(button('Cop'))).toBe('Copy the link');
        await press(button('Copy'));
        expect(copied).toEqual([`${here}${BLUE}`, `${location.origin}/b/7kq2m9xt`]);
      });

      it('says how to copy it by hand when the browser does not allow it', async () => {
        clipboard(() => Promise.reject(new DOMException('No', 'NotAllowedError')));
        await go(`${PORSCHE}?v=side&o=paint-lagoon-blue`);
        await press(save());
        await answer({ state: 'saved', build: saved });

        await press(button('Copy'));

        expect(says()).toBe('Your browser refused to copy. Hold the link or right-click it.');
      });
    });

    it('shows a saved build with the prices of its day until the visitor changes something', async () => {
      await go('/hall');
      build.openSaved(saved);
      await harness.navigateByUrl(`${PORSCHE}?v=side&o=${BLUE}`);
      await settled();
      const summary = () => all('.summary dl > div').slice(0, 2).map(row);

      expect(words(page().querySelector('.news'))).toBe(
        'Saved on 3 November 2026, at the price of that day.',
      );
      expect(summary()).toEqual(['Base price $140,000', 'Paint Lagoon blue + $600']);
      expect(words(total())).toBe('Total $140,600');

      await press(radio('Matte + $2,100')!);

      expect(words(page().querySelector('.news'))).toBe('Asking for the prices of today.');
      expect(summary()).toEqual(['Base price $148,000', 'Paint Lagoon blue + $650']);
      expect(words(total())).toBe('Total $150,750');
    });
  });

  it('takes a paint that the seed file adds, without a change of the code', async () => {
    const [porsche, ...others] = SEED_CARS;
    const green: OptionDto = {
      code: 'paint-racing-green',
      label: 'Racing green',
      swatchHex: '#1F4D3A',
      price: 400,
      isDefault: false,
      effects: [
        {
          targetKind: 'material',
          targetName: 'Body_Paint',
          action: 'color',
          color: '#1F4D3A',
          number: null,
          property: null,
          assetPath: null,
        },
      ],
    };
    const greener: CarDto = {
      ...porsche,
      optionGroups: porsche.optionGroups.map((group) =>
        group.code === 'paint' ? { ...group, options: [...group.options, green] } : group,
      ),
    };
    await go(PORSCHE, { ...SEED_CATALOGUE, cars: [greener, ...others] });

    radio('Racing green + $400')?.click();
    await settled();

    expect(router.url).toContain('o=paint-racing-green.');
    expect(build.effects()).toContainEqual(green.effects[0]);
    expect(words(total())).toBe('Total $148,400');
  });

  it('still takes the numbers of the views and Escape right after a choice, when an option has the focus', async () => {
    await go(`${PORSCHE}?v=side`);
    const paint = radio('Lagoon blue + $650')!;
    paint.click();
    await settled();
    const press = async (key: string) => {
      paint.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await settled();
    };

    await press('2');
    expect(router.url).toBe(
      `${PORSCHE}?v=front&o=${DEFAULTS.replace('signal-red', 'lagoon-blue')}`,
    );
    await press('ArrowRight');
    expect(router.url).toContain('/cars/porsche-911-turbo-1975/configure?v=front');
    await press('Escape');
    expect(router.url).toBe('/cars/porsche-911-turbo-1975');
  });

  it('leaves the arrow keys to the panel, where they move between options or scroll it', async () => {
    await go(`${PORSCHE}?v=side`);
    const before = router.url;

    button('Headlights').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    await settled();

    expect(router.url).toBe(before);
  });
});
