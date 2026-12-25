import { BuildDto, CarDto, OptionDto } from '../../data/api/models';
import { Saving } from '../../data/build-repository';
import { Catalogue } from '../../data/catalogue-repository';
import { SEED_CARS, SEED_CATALOGUE } from '../../data/seed.testing';
import { openTheSite, Site, words } from './car-page.testing';

const PORSCHE = '/cars/porsche-911-turbo-1975';
const OPTIONS = `${PORSCHE}/configure`;
const DEFAULTS =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';
const BLUE = DEFAULTS.replace('signal-red', 'lagoon-blue');

describe('The panel of a car', () => {
  let site: Site;
  const open = async (address: string, file: Catalogue = SEED_CATALOGUE) => {
    site = await openTheSite(file);
    await site.go(address);
  };
  /** A term and its value, as a screen reader reads them: one after the other. */
  const rows = (selector: string) =>
    site.all(selector).map((pair) => [...pair.children].map(words).join(' '));
  const shown = (group: string) =>
    site.build.choices().find((choice) => choice.group.code === group)?.option.code;
  const total = () => site.page().querySelector('.total [aria-live]');
  const sum = () => site.text('.sum');

  describe('on the page that tells about the car', () => {
    it('names it with its year and its version, and tells its story', async () => {
      await open(PORSCHE);

      expect(site.text('h1')).toBe(
        `Porsche 911 Turbo 1975, ${SEED_CARS[0].card.variant}`.replace(/\s+/g, ' '),
      );
      expect(site.text('.story')).toContain(SEED_CARS[0].card.blurb);
    });

    it('shows three figures large, and the others in rows', async () => {
      await open(PORSCHE);

      expect(rows('.figures > div')).toEqual([
        'Power 260 PS 256 hp',
        '0 to 100 km/h 5.5 s',
        'Weight 1,140 kg',
      ]);
      expect(rows('.rows > div')).toEqual([
        'Engine 3.0 flat six, turbo',
        'Torque 343 Nm',
        'Top speed 250 km/h, 155 mph',
      ]);
    });

    it('says where the figures come from, and who made the model', async () => {
      const credit = {
        title: 'Porsche 911 Turbo 1975',
        author: 'Lionsharp Studios',
        sourceUrl: 'https://sketchfab.com/3d-models/porsche',
        licence: 'CC-BY-4.0',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
        changesMade: 'Prepared for the hall.',
        carSlug: 'porsche-911-turbo-1975',
      };
      const others = { ...credit, author: 'Somebody else', carSlug: 'bmw-m3-1986' };
      await open(PORSCHE, { ...SEED_CATALOGUE, credits: [others, credit] });

      expect(site.text('.sources')).toBe(
        'Figures: auto-data.net. 3D model: Porsche 911 Turbo 1975 by Lionsharp Studios, CC BY 4.0.',
      );
      expect(site.all('.sources a').map((link) => link.getAttribute('href'))).toEqual([
        SEED_CARS[0].specs[0].sourceUrl,
        credit.sourceUrl,
        credit.licenceUrl,
      ]);
    });

    it('lets the visitor paint it, and leads to all options', async () => {
      await open(PORSCHE);

      await site.click(site.radio('Lagoon blue + $650'));

      expect(shown('paint')).toBe('paint-lagoon-blue');
      expect(site.all('app-option-tiles')).toHaveLength(1);
      expect(site.button('All options')?.getAttribute('href')).toBe(OPTIONS);
    });
  });

  describe('with the options', () => {
    it('says to a screen reader what it is for', async () => {
      await open(OPTIONS);

      expect(site.text('h1')).toBe('Configure the Porsche 911 Turbo');
    });

    it('shows every group of options in its part, as tiles or as a switch', async () => {
      await open(OPTIONS);

      const parts = site
        .all('app-car-options [role=group]')
        .map((part) => [
          part.getAttribute('aria-label'),
          ...[...part.querySelectorAll('h2 .whole, [role=switch] .name')].map(words),
        ]);
      expect(parts).toEqual([
        ['Paint', 'Paint', 'Finish'],
        ['Wheels', 'Rims', 'Brake calipers'],
        ['Light', 'Headlights', 'Tail lights', 'Light around the car', 'Light wall'],
      ]);
    });

    it('changes the car at the click, and every choice stands in the address', async () => {
      await open(`${OPTIONS}?v=side`);

      const click = site.click(site.radio('Lagoon blue + $650'));

      // At once: the bridge hands the new effects to the engine in the same frame.
      expect(shown('paint')).toBe('paint-lagoon-blue');
      await click;
      expect(site.router.url).toBe(`${OPTIONS}?v=side&o=${BLUE}`);
    });

    it('shows the finishes and the light wall in the paint that the car has now', async () => {
      await open(OPTIONS);
      const colors = () =>
        ['Metallic + $900', 'Matching'].map((name) =>
          site
            .radio(name)
            ?.closest('label')
            ?.querySelector<HTMLElement>('.look')
            ?.style.getPropertyValue('--color'),
        );
      const red = colors();

      await site.click(site.radio('Lagoon blue + $650'));

      expect([red, colors()]).toEqual([
        ['#B5121B', '#D8232D'],
        ['#0B4F8A', '#1E78D2'],
      ]);
    });

    it('switches the headlights off and on again', async () => {
      await open(OPTIONS);
      const headlights = () => site.button('Headlights')!;
      expect(headlights().getAttribute('aria-checked')).toBe('true');
      // It costs nothing, so there is no price.
      expect(words(headlights())).toBe('Headlights');

      await site.click(headlights());
      expect(shown('headlights')).toBe('headlights-off');
      expect(headlights().getAttribute('aria-checked')).toBe('false');
      expect(site.router.url).toContain('.headlights-off.');

      await site.click(headlights());
      expect(shown('headlights')).toBe('headlights-on');
    });

    it('says of each group what it shows instead of an option that the car does not have', async () => {
      await open(`${OPTIONS}?o=paint-gold.finish-velvet`);

      expect(site.text('.notice')).toBe(
        'This link asks for paint-gold and finish-velvet, which the 911 Turbo does not have.' +
          ' Paint shows Signal red, its standard option. Finish shows Gloss, its standard option.',
      );
    });

    it('still takes Escape right after a choice, when an option has the focus', async () => {
      await open(`${OPTIONS}?v=side`);
      const paint = site.radio('Lagoon blue + $650')!;
      await site.click(paint);

      await site.press('Escape', paint);

      expect(site.router.url).toBe(PORSCHE);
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
      await open(OPTIONS, { ...SEED_CATALOGUE, cars: [greener, ...others] });

      await site.click(site.radio('Racing green + $400'));

      expect(site.router.url).toContain('o=paint-racing-green.');
      expect(site.build.effects()).toContainEqual(green.effects[0]);
      expect(words(total())).toBe('Total $148,400');
    });
  });

  describe('its price', () => {
    it('is that of the car with its options, and says how much of it these are', async () => {
      await open(`${OPTIONS}?o=paint-lagoon-blue.finish-metallic.rims-mesh.caliper-red`);

      // The first price example of shared/price-cases.json, which the API gives as well.
      expect(words(total())).toBe('Total $151,700');
      expect(sum()).toBe('$148,000 + $3,700 options');
    });

    it('is the one of the car alone with its standard options, and with others that cost nothing', async () => {
      await open(OPTIONS);
      expect([words(total()), sum()]).toEqual(['Total $148,000', 'All standard, nothing extra']);

      await site.click(site.radio('Night black'));
      expect([words(total()), sum()]).toEqual([
        'Total $148,000',
        'Your options cost nothing extra',
      ]);

      await site.go(PORSCHE);
      await site.click(site.radio('Signal red'));
      expect([words(total()), sum()]).toEqual(['Total $148,000', 'Standard options included']);
    });

    it('is read out when it changes, without the words below it', async () => {
      await open(OPTIONS);

      await site.click(site.radio('Matte + $2,100'));

      expect(total()?.getAttribute('aria-live')).toBe('polite');
      expect(total()?.getAttribute('aria-atomic')).toBe('true');
      expect(words(total())).toBe('Total $150,100');
    });
  });

  describe('its way back to the standard car', () => {
    const says = () => site.text('app-car-foot [role=status]');

    it('is there only when an option differs', async () => {
      await open(OPTIONS);
      expect(site.button('Reset')).toBeUndefined();

      await site.click(site.radio('Night black'));

      expect(site.button('Reset')).toBeDefined();
    });

    it('can be taken back until the next choice, on the same button', async () => {
      await open(`${OPTIONS}?v=side&o=${BLUE}`);
      const button = site.button('Reset')!;
      button.focus();

      await site.click(button);

      expect(site.router.url).toBe(`${OPTIONS}?v=side&o=${DEFAULTS}`);
      expect([words(total()), words(button), says()]).toEqual([
        'Total $148,000',
        'Undo',
        'The standard car.',
      ]);

      await site.click(button);

      expect(site.router.url).toBe(`${OPTIONS}?v=side&o=${BLUE}`);
      expect([words(total()), words(button), says()]).toEqual([
        'Total $148,650',
        'Reset',
        'Your car again.',
      ]);
      // A keyboard keeps its place.
      expect(document.activeElement).toBe(button);
    });

    it('is gone after the next choice of a standard option, and offers no way back to what was before', async () => {
      await open(`${OPTIONS}?o=${BLUE}`);
      await site.click(site.button('Reset'));

      await site.click(site.radio('Night black'));
      expect(site.button('Undo')).toBeUndefined();
      await site.click(site.radio('Signal red'));

      expect(site.button('Reset')).toBeUndefined();
      expect(says()).toBe('');
    });
  });

  describe('saving', () => {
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

    it('leaves the price of that day on a car that somebody has saved, until the visitor changes something', async () => {
      await open('/hall');
      site.build.openSaved(saved);
      await site.go(`${OPTIONS}?v=side&o=${BLUE}`);

      expect(words(total())).toBe('Total $140,600');
      expect(sum()).toBe('Price of 3 November 2026. Today it is $148,650.');

      await site.click(site.radio('Matte + $2,100'));

      expect(words(total())).toBe('Total $150,750');
      expect(sum()).toBe('$148,000 + $2,750 options');
    });

    it('says so too when the car costs less today', async () => {
      await open('/hall');
      site.build.openSaved({ ...saved, basePrice: 150_000, totalPrice: 150_600 });

      await site.go(`${OPTIONS}?v=side&o=${BLUE}`);

      expect(words(total())).toBe('Total $150,600');
      expect(sum()).toBe('Price of 3 November 2026. Today it is $148,650.');
    });

    it('says nothing about that day when the car costs the same today', async () => {
      const same = { ...saved, basePrice: 148_000, totalPrice: 148_650 };
      await open('/hall');
      site.build.openSaved(same);

      await site.go(`${OPTIONS}?v=side&o=${BLUE}`);

      expect(sum()).toBe('$148,000 + $650 options');
    });

    const save = () => site.button('Save')!;
    /** The last word about the build that was sent last. */
    const answer = async (saving: Saving) => {
      site.sent.at(-1)!.answer.next(saving);
      await site.settled();
    };
    const says = () => site.text('app-save-status [aria-live]');
    const link = () => site.page().querySelector<HTMLAnchorElement>('app-save-status a')!;
    const here = `${location.origin}${OPTIONS}?v=side&o=`;

    it('sends the car with its options and its view, and shows the short link', async () => {
      await open(`${OPTIONS}?v=side&o=paint-lagoon-blue`);
      expect(says()).toBe('');
      expect(link()).toBeNull();

      await site.click(save());

      expect(site.sent.map((each) => each.build)).toEqual([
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
      await open(`${OPTIONS}?v=side&o=paint-lagoon-blue`);
      await site.click(save());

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
  });
});
