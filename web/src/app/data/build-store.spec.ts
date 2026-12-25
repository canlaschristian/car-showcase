import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BuildDto, CarDto } from './api/models';
import { BuildStore } from './build-store';
import { CatalogueStore } from './catalogue-store';
import { SEED_CARS, SEED_CATALOGUE } from './seed.testing';
import { ShortLinks } from './short-links';

const PORSCHE = 'porsche-911-turbo-1975';
const BMW = 'bmw-m3-1986';
const DEFAULTS =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

describe('BuildStore', () => {
  let http: HttpTestingController;
  let build: BuildStore;

  beforeEach(async () => {
    localStorage.clear();
    await visit();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  /** Opens the site, which knows only what this browser has kept, with these cars. */
  const visit = async (cars = SEED_CATALOGUE.cars) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    build = TestBed.inject(BuildStore);
    TestBed.tick();
    http.expectOne('/catalogue/catalogue.json').flush({ ...SEED_CATALOGUE, cars });
    await TestBed.inject(ApplicationRef).whenStable();
  };

  /** The code of the option that the car shows in a group. */
  const shown = (group: string) =>
    build.choices().find((choice) => choice.group.code === group)?.option.code;
  /** The codes that the visitor asked for and the car does not have, each with the group it was meant for. */
  const unknown = () => build.unknown().map(({ code, group }) => `${code} in ${group?.code}`);
  /** The API sends the Porsche as it is now. */
  const answer = (porsche: CarDto) => {
    TestBed.inject(CatalogueStore).refresh(PORSCHE).subscribe();
    http
      .expectOne(`/api/v1/cars/${PORSCHE}`)
      .flush(porsche, { headers: { 'X-Api-Commit': '3ff66f4' } });
  };

  it('shows the default of every group when the address names no choice, at the base price', () => {
    build.open(PORSCHE, undefined);

    expect(build.slug()).toBe(PORSCHE);
    expect(build.link()).toBe(DEFAULTS);
    expect(build.price()).toBe(148_000);
  });

  it('takes the choices of the address, with their price and their effects', () => {
    build.open(PORSCHE, 'paint-lagoon-blue.finish-metallic.rims-mesh.caliper-red');

    // The first price example of shared/price-cases.json.
    expect(build.price()).toBe(151_700);
    expect(build.link()).toBe(
      'paint-lagoon-blue.finish-metallic.rims-mesh.caliper-red.headlights-on.taillights-on.accent-white.wall-match',
    );
    expect(build.effects()).toEqual(build.choices().flatMap(({ option }) => option.effects));
  });

  it('names the codes of the address that the car does not offer, and shows the default instead', () => {
    build.open(PORSCHE, 'paint-lagoon-blue.rims-turbo');

    expect(unknown()).toEqual(['rims-turbo in rims']);
    expect(shown('rims')).toBe('rims-original');
    expect(shown('paint')).toBe('paint-lagoon-blue');
  });

  describe('when the API knows other options than the file', () => {
    /** The API's answer for the Porsche, with the rims that only the BMW has in the seed files. */
    const withTurboRims = () => {
      const [porsche, bmw] = SEED_CARS;
      const turbo = bmw.optionGroups
        .flatMap(({ options }) => options)
        .find(({ code }) => code === 'rims-turbo')!;
      return answer({
        ...porsche,
        optionGroups: porsche.optionGroups.map((group) =>
          group.code === 'rims' ? { ...group, options: [...group.options, turbo] } : group,
        ),
      });
    };
    /** The API's answer for the Porsche, without an option that the file still has. */
    const without = (code: string) => {
      const [porsche] = SEED_CARS;
      return answer({
        ...porsche,
        optionGroups: porsche.optionGroups.map((group) => ({
          ...group,
          options: group.options.filter((option) => option.code !== code),
        })),
      });
    };

    it('shows an option of the address that only the API has', () => {
      build.open(PORSCHE, 'paint-lagoon-blue.rims-turbo');

      withTurboRims();

      expect(shown('rims')).toBe('rims-turbo');
      expect(unknown()).toEqual([]);
    });

    it('still does after the page has written its own address and read it back', () => {
      build.open(PORSCHE, 'paint-lagoon-blue.rims-turbo');
      build.open(PORSCHE, build.link());

      withTurboRims();

      expect(shown('rims')).toBe('rims-turbo');
    });

    it('keeps what the visitor has chosen in that group meanwhile', () => {
      build.open(PORSCHE, 'rims-turbo');
      build.choose('rims', 'rims-mesh');

      withTurboRims();

      expect(shown('rims')).toBe('rims-mesh');
      expect(unknown()).toEqual([]);
    });

    it('stays with the standard options that the visitor has gone back to meanwhile', () => {
      build.open(PORSCHE, 'rims-turbo');
      build.reset();

      withTurboRims();

      expect(shown('rims')).toBe('rims-original');
    });

    it('names an option that the API has withdrawn, whether a link or a click asked for it', () => {
      build.open(PORSCHE, 'paint-lagoon-blue');
      build.choose('rims', 'rims-mesh');
      without('rims-mesh');

      expect(unknown()).toEqual(['rims-mesh in rims']);
      expect(shown('rims')).toBe('rims-original');

      without('paint-lagoon-blue');

      expect(unknown()).toEqual(['paint-lagoon-blue in paint']);
      expect(shown('paint')).toBe('paint-signal-red');
    });
  });

  it('changes one group at a time, and goes back to the standard options', () => {
    build.open(PORSCHE, undefined);

    build.choose('rims', 'rims-mesh');
    build.choose('paint', 'paint-night-black');

    expect(shown('rims')).toBe('rims-mesh');
    expect(shown('paint')).toBe('paint-night-black');
    expect(build.price()).toBe(149_800);

    build.reset();

    expect(build.link()).toBe(DEFAULTS);
    expect(build.price()).toBe(148_000);
  });

  describe('back to the standard car', () => {
    it('can be taken back, also after the page has written its new address and read it back', () => {
      build.open(PORSCHE, 'paint-lagoon-blue.rims-mesh');
      const before = build.link();

      build.reset();
      build.open(PORSCHE, build.link());
      const standard = [build.link(), build.canUndoReset()];
      build.undoReset();

      expect(standard).toEqual([DEFAULTS, true]);
      expect([build.link(), build.canUndoReset()]).toEqual([before, false]);
    });

    it('brings back a code that only the API knows, too', () => {
      build.open(PORSCHE, 'paint-lagoon-blue.rims-turbo');

      build.reset();
      build.undoReset();

      expect(unknown()).toEqual(['rims-turbo in rims']);
    });

    it('cannot be taken back any more once the visitor has chosen something', () => {
      build.open(PORSCHE, 'paint-lagoon-blue');
      build.reset();

      build.choose('rims', 'rims-mesh');
      const can = build.canUndoReset();
      build.undoReset();

      expect(can).toBe(false);
      expect([shown('paint'), shown('rims')]).toEqual(['paint-signal-red', 'rims-mesh']);
    });

    it('waits at its own car while the visitor is at another one', () => {
      build.open(PORSCHE, 'paint-lagoon-blue');
      build.reset();

      build.open(BMW, undefined);
      const atTheBmw = build.canUndoReset();
      build.undoReset();
      build.open(PORSCHE, undefined);
      build.undoReset();

      expect(atTheBmw).toBe(false);
      expect(shown('paint')).toBe('paint-lagoon-blue');
    });
  });

  it('knows whether the visitor has chosen something by hand, which a link has not', () => {
    build.open(PORSCHE, 'paint-lagoon-blue');
    build.reset();
    const before = build.hasChosen();

    build.choose('rims', 'rims-mesh');
    build.open(BMW, undefined);

    expect([before, build.hasChosen()]).toEqual([false, true]);
  });

  it('keeps the choices of every car of this visit, when the visitor goes to the next car and back', () => {
    build.open(PORSCHE, 'paint-lagoon-blue');
    build.open(BMW, undefined);

    // The BMW shows its own default.
    expect(shown('paint')).toBe('paint-paper-white');
    expect(build.linkFor(PORSCHE)).toContain('paint-lagoon-blue');

    build.open(PORSCHE, undefined);

    expect(shown('paint')).toBe('paint-lagoon-blue');
  });

  it('gives the address of a car that this visit has not opened with its defaults', () => {
    expect(build.linkFor(PORSCHE)).toBe(DEFAULTS);
    expect(build.linkFor('no-such-car')).toBe('');
  });

  it('knows what any car costs as it stands in the hall, for a list of them', () => {
    const [porsche] = SEED_CARS;
    const before = build.priceFor(PORSCHE);
    build.open(PORSCHE, 'rims-mesh');
    build.open(BMW, undefined);

    expect(before).toBe(porsche.card.basePrice);
    expect(build.priceFor(PORSCHE)).toBe(porsche.card.basePrice + 1_800);
    expect(build.priceFor('no-such-car')).toBeNull();
  });

  it('works out the price with the prices of the API once they came', () => {
    build.open(PORSCHE, 'rims-mesh');
    const [porsche] = SEED_CARS;

    answer({ ...porsche, card: { ...porsche.card, basePrice: 150_000 } });

    expect(build.price()).toBe(151_800);
  });

  describe('what the visitor has made of a car', () => {
    const kept = (slug = PORSCHE) => build.linkFor(slug);

    it('is there again on the next visit, on its page and in the hall', async () => {
      build.open(PORSCHE, undefined);
      build.choose('paint', 'paint-lagoon-blue');
      build.choose('rims', 'rims-mesh');
      const made = kept();

      await visit();

      expect(kept()).toBe(made);
      expect(kept(BMW)).toContain('paint-paper-white');
      expect(build.priceFor(PORSCHE)).toBe(150_450);
      build.open(PORSCHE, undefined);
      expect([shown('paint'), shown('rims')]).toEqual(['paint-lagoon-blue', 'rims-mesh']);
      // They have not chosen anything on this visit yet.
      expect(build.hasChosen()).toBe(false);
    });

    it('gives way to a link, and is there again on the next visit', async () => {
      build.open(PORSCHE, undefined);
      build.choose('paint', 'paint-lagoon-blue');
      build.open(PORSCHE, 'paint-night-black.rims-mesh');
      const linked = [shown('paint'), shown('rims')];

      await visit();

      expect(linked).toEqual(['paint-night-black', 'rims-mesh']);
      expect(kept()).toContain('paint-lagoon-blue.finish-gloss.rims-original');
    });

    it('is the car of a link from the first choice on', async () => {
      build.open(PORSCHE, 'paint-night-black.rims-mesh');
      build.choose('caliper', 'caliper-red');

      await visit();

      expect(kept()).toContain('paint-night-black.finish-gloss.rims-mesh.caliper-red');
    });

    describe('and an address that the browser has kept', () => {
      /** The address of the car with these choices, as the page writes it. */
      const addressOf = (...choices: string[]) =>
        choices.reduce(
          (codes, choice) =>
            codes.replace(new RegExp(`${choice.split('-')[0]}-[^.]+`), () => choice),
          DEFAULTS,
        );
      const BLUE = addressOf('paint-lagoon-blue');
      const BLACK = addressOf('paint-night-black');
      const WHITE = addressOf('paint-paper-white');
      const openAt = (codes: string) => build.open(PORSCHE, codes);
      const make = (paint: string) => {
        build.open(PORSCHE, undefined);
        build.choose('paint', paint);
        openAt(build.link());
      };

      it('counts for as long as they have not changed the car by hand', () => {
        openAt(BLUE);
        openAt(BLACK);

        expect(build.bringsBack(PORSCHE, BLUE)).toBe(true);
        // It shows this one already.
        expect(build.bringsBack(PORSCHE, BLACK)).toBe(false);
      });

      it('does not count when it is older than what they have made since', () => {
        openAt(BLUE);
        make('paint-night-black');
        make('paint-paper-white');

        expect([BLUE, BLACK, WHITE].map((codes) => build.bringsBack(PORSCHE, codes))).toEqual([
          false,
          false,
          false,
        ]);
      });

      it('brings back what they had made before a link, and then the car of the link', () => {
        make('paint-night-black');
        openAt(BLUE);
        expect(build.bringsBack(PORSCHE, BLACK)).toBe(true);

        openAt(BLACK);

        expect(shown('paint')).toBe('paint-night-black');
        expect(build.bringsBack(PORSCHE, BLUE)).toBe(true);
      });

      it('does not count any more once they have changed the car of the link', () => {
        make('paint-night-black');
        openAt(BLUE);
        make('paint-paper-white');

        expect(build.bringsBack(PORSCHE, BLACK)).toBe(false);
        expect(build.bringsBack(PORSCHE, BLUE)).toBe(false);
      });

      it.each<[string, () => void]>([
        ['gone back to the standard car', () => build.reset()],
        [
          'taken that back',
          () => {
            build.reset();
            build.undoReset();
          },
        ],
      ])('does not count when they have %s since', (_, change) => {
        openAt(BLUE);
        openAt(BLACK);

        change();

        expect([BLUE, DEFAULTS].map((codes) => build.bringsBack(PORSCHE, codes))).toEqual([
          false,
          false,
        ]);
      });

      it('is measured by what they made on an earlier visit too', async () => {
        make('paint-night-black');
        await visit();

        openAt(BLUE);

        expect(build.bringsBack(PORSCHE, BLACK)).toBe(true);
        expect(build.bringsBack(PORSCHE, WHITE)).toBe(false);
      });
    });

    it.each([
      ['has gone back to it', () => build.reset()],
      ['has chosen it again', () => build.choose('paint', 'paint-signal-red')],
    ])('is the standard car once the visitor %s', async (_, back) => {
      build.open(PORSCHE, undefined);
      build.choose('paint', 'paint-lagoon-blue');

      back();
      await visit();

      expect(kept()).toBe(DEFAULTS);
      expect(localStorage.getItem('longhall.cars')).toBeNull();
    });

    it('is what it was before a way back to the standard car that the visitor takes back', async () => {
      build.open(PORSCHE, undefined);
      build.choose('paint', 'paint-lagoon-blue');
      build.reset();
      build.undoReset();
      build.open(BMW, undefined);
      build.choose('paint', 'paint-night-black');
      // Somebody else has made this one.
      build.open(BMW, 'paint-lagoon-blue');
      build.reset();
      build.undoReset();
      const now = kept(BMW);

      await visit();

      expect(kept()).toContain('paint-lagoon-blue');
      expect(now).toContain('paint-lagoon-blue');
      expect(kept(BMW)).toContain('paint-night-black');
    });

    it('shows the standard option in place of one that has left the car since, and says nothing of a link', async () => {
      build.open(PORSCHE, undefined);
      build.choose('paint', 'paint-lagoon-blue');
      build.choose('rims', 'rims-mesh');
      const [porsche, ...others] = SEED_CARS;

      await visit([
        {
          ...porsche,
          optionGroups: porsche.optionGroups.map((group) => ({
            ...group,
            options: group.options.filter(({ code }) => code !== 'rims-mesh'),
          })),
        },
        ...others,
      ]);
      build.open(PORSCHE, undefined);
      const before = [shown('paint'), shown('rims'), unknown()];
      build.choose('caliper', 'caliper-red');

      expect(before).toEqual(['paint-lagoon-blue', 'rims-original', []]);
      expect(unknown()).toEqual([]);
    });
  });

  describe('the short link of what it shows', () => {
    const made = () => http.expectOne(({ method }) => method === 'PUT').request.body;

    it('is there for the car and the view for which the visitor has asked for one', () => {
      build.open(PORSCHE, 'paint-lagoon-blue');
      const before = build.shortLinkIn('side');

      build.makeShortLink('side');

      expect(before).toBeNull();
      expect(made()).toEqual({
        carSlug: PORSCHE,
        optionCodes: DEFAULTS.replace('signal-red', 'lagoon-blue').split('.'),
        viewCode: 'side',
      });
      expect(build.shortLinkIn('side')?.now).toEqual({ state: 'asking' });
      expect(build.shortLinkIn('front')).toBeNull();
      build.choose('rims', 'rims-mesh');
      expect(build.shortLinkIn('side')).toBeNull();
    });

    it('is none outside the pages of a car', () => {
      build.makeShortLink('side');

      http.expectNone(({ method }) => method === 'PUT');
      expect(build.shortLinkIn('side')).toBeNull();
    });
  });

  describe('a saved build', () => {
    const line = (groupCode: string, optionCode: string, price: number) => ({
      groupCode,
      optionCode,
      label: optionCode,
      price,
    });
    /** Saved when the car and its paint cost less than in the seed files. */
    const saved: BuildDto = {
      shareCode: '7kq2m9xt',
      carSlug: PORSCHE,
      viewCode: 'side',
      lines: [
        line('paint', 'paint-lagoon-blue', 600),
        ...DEFAULTS.split('.')
          .slice(1)
          .map((code) => line(code.slice(0, code.indexOf('-')), code, 0)),
      ],
      basePrice: 140_000,
      totalPrice: 140_600,
      savedAtUtc: '2026-11-03T09:00:00Z',
    };
    const codes = saved.lines.map(({ optionCode }) => optionCode).join('.');
    const paint = () => build.lines().find(({ code }) => code === 'paint')?.price;

    it('shows the prices of its day until the visitor changes something', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);

      expect(shown('paint')).toBe('paint-lagoon-blue');
      expect([build.price(), build.basePrice(), paint()]).toEqual([140_600, 140_000, 600]);
      expect(build.saved()).toEqual(saved);

      build.choose('rims', 'rims-mesh');

      expect([build.price(), build.basePrice(), paint()]).toEqual([150_450, 148_000, 650]);
      expect(build.saved()).toBeNull();
    });

    it('comes back with them when the visitor takes a way back to the standard car back', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);

      build.reset();
      const standard = [build.price(), build.saved()];
      build.undoReset();

      expect(standard).toEqual([148_000, null]);
      expect([build.price(), build.saved()]).toEqual([140_600, saved]);
    });

    it('shows them also when the car has other options now, and to the page that writes its address again', () => {
      const [, ...others] = saved.lines;
      build.openSaved({
        ...saved,
        lines: [
          { ...line('paint', 'paint-racing-green', 700), label: 'Racing green' },
          ...others,
          { ...line('sunroof', 'sunroof-open', 900), label: 'Open' },
        ],
        totalPrice: 141_600,
      });
      build.open(PORSCHE, `${codes.replace('lagoon-blue', 'racing-green')}.sunroof-open`);
      build.open(PORSCHE, build.link());

      expect(unknown()).toEqual(['paint-racing-green in paint', 'sunroof-open in undefined']);
      // The lines make up the total, although the car shows its standard paint and has no sunroof.
      const lines = build.lines();
      expect(lines[0]).toEqual({
        code: 'paint',
        group: 'Paint',
        option: 'Racing green',
        price: 700,
      });
      expect(lines.at(-1)).toEqual({
        code: 'sunroof',
        group: 'sunroof',
        option: 'Open',
        price: 900,
      });
      expect(build.basePrice()! + lines.reduce((sum, { price }) => sum + price, 0)).toBe(141_600);
      expect(build.price()).toBe(141_600);
    });

    it.each([
      ['goes back to the standard options', () => build.reset()],
      ['opens another address of the car', () => build.open(PORSCHE, 'paint-night-black')],
    ])('shows the prices of today once the visitor %s', (_, change) => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);

      change();

      expect(build.basePrice()).toBe(148_000);
    });

    it('lends its prices to no other car', () => {
      build.openSaved(saved);

      build.open(BMW, undefined);

      expect(build.price()).toBe(92_000);
      expect(build.saved()).toBeNull();
      // A short link of that car leaves the saved one as it is.
      build.makeShortLink('side');
      http.expectOne(({ method }) => method === 'PUT');
      build.open(PORSCHE, undefined);
      expect(build.price()).toBe(140_600);
    });

    it('has its link already, which this visit has not made', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);

      expect(build.shortLinkIn('side')?.now).toEqual({ state: 'saved', build: saved });
      expect(TestBed.inject(ShortLinks).hasMadeOne()).toBe(false);
    });

    it('is another build at the prices of today, once the visitor has changed it and gone back', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);
      build.choose('paint', 'paint-night-black');
      build.choose('paint', 'paint-lagoon-blue');
      expect(build.price()).toBe(148_650);
      expect(build.shortLinkIn('side')).toBeNull();

      build.makeShortLink('side');

      const { request } = http.expectOne(({ method }) => method === 'PUT');
      expect(request.body.optionCodes).toEqual(codes.split('.'));
      expect(build.shortLinkIn('side')?.now).toEqual({ state: 'asking' });
    });

    it('has the prices of today once the visitor asks for a link of their own, from another side', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);

      build.makeShortLink('front');

      http.expectOne(({ method }) => method === 'PUT');
      expect(build.saved()).toBeNull();
      expect(build.price()).toBe(148_650);
    });
  });

  it('has no car, no price and no effects outside the configurator', () => {
    build.open(PORSCHE, 'paint-lagoon-blue');

    build.close();

    expect(build.slug()).toBeNull();
    expect(build.price()).toBeNull();
    expect(build.effects()).toEqual([]);
    expect(build.link()).toBe('');
    // The visit keeps the choices for the next time.
    expect(build.linkFor(PORSCHE)).toContain('paint-lagoon-blue');
  });
});
