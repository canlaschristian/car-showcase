import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, of } from 'rxjs';
import { routes } from '../../app.routes';
import { PREFERS_REDUCED_MOTION } from '../../core/reduced-motion';
import { CarDto, OptionDto } from '../../data/api/models';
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

  /** Opens an address with the cars of the seed files, or with these. The API does not answer. */
  const go = async (address: string, catalogue: Catalogue = SEED_CATALOGUE) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        {
          provide: CatalogueRepository,
          useValue: { load: () => of(catalogue), latest: () => NEVER },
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
      'app-swatch-group Paint Signal red',
      'app-segmented-control Finish',
      'app-segmented-control Rims',
      'app-swatch-group Brake calipers Black',
      'app-toggle Headlights',
      'app-toggle Tail lights',
      'app-swatch-group Accent light White',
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
      'Accent light White included',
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
