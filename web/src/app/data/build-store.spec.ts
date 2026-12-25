import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BuildDto, CarDto } from './api/models';
import { BuildStore } from './build-store';
import { CatalogueStore } from './catalogue-store';
import { SEED_CARS, SEED_CATALOGUE } from './seed.testing';

const PORSCHE = 'porsche-911-turbo-1975';
const BMW = 'bmw-m3-1986';
const DEFAULTS =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

describe('BuildStore', () => {
  let http: HttpTestingController;
  let build: BuildStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    build = TestBed.inject(BuildStore);
    TestBed.tick();
    http.expectOne('/catalogue/catalogue.json').flush(SEED_CATALOGUE);
    await TestBed.inject(ApplicationRef).whenStable();
  });

  afterEach(() => http.verify());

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

  describe('saving', () => {
    const second = 1000;
    const problem = (status: number, headers: Record<string, string> = {}) => ({
      status,
      statusText: 'Error',
      headers: { 'Content-Type': 'application/problem+json', ...headers },
    });
    const asleep = problem(503, { 'Retry-After': '10' });

    /** The build that the page asks to save now. The test fails when there is none, or more than one. */
    const request = () => http.expectOne(({ method }) => method === 'PUT');
    const nothingSent = () => http.expectNone(({ method }) => method === 'PUT');
    const idOf = ({ request: { url } }: TestRequest) => url.replace('/api/v1/builds/', '');
    /** The database stores the build and answers with its link. */
    const store = (sent: TestRequest, shareCode = '7kq2m9xt') => {
      const { carSlug, viewCode, optionCodes } = sent.request.body;
      const build: BuildDto = {
        shareCode,
        carSlug,
        viewCode,
        lines: (optionCodes as string[]).map((optionCode) => ({
          groupCode: optionCode.slice(0, optionCode.indexOf('-')),
          optionCode,
          label: optionCode,
          price: 0,
        })),
        basePrice: 148_000,
        totalPrice: 148_650,
        savedAtUtc: '2026-12-22T11:30:00Z',
      };
      sent.flush(build, { headers: { 'X-Api-Commit': '3ff66f4' } });
      return build;
    };
    const state = () => build.saving()?.now.state;

    beforeEach(() => {
      vi.useFakeTimers();
      build.open(PORSCHE, 'paint-lagoon-blue');
    });
    afterEach(() => vi.useRealTimers());

    it('sends one option of every group and the view, and no price', () => {
      expect(build.saving()).toBeNull();

      build.save('side');

      const sent = request();
      expect(sent.request.body).toEqual({
        carSlug: PORSCHE,
        optionCodes: DEFAULTS.replace('signal-red', 'lagoon-blue').split('.'),
        viewCode: 'side',
      });
      expect(idOf(sent)).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
      expect(state()).toBe('asking');

      const stored = store(sent);

      expect(build.saving()?.now).toEqual({ state: 'saved', build: stored });
      expect(build.changedSinceSave()).toBe(false);
    });

    it('sends it once, however often the visitor presses the button', () => {
      build.save('side');
      build.save('side');
      expect(build.hasSaved('side')).toBe(true);
      store(request());

      build.save('side');

      nothingSent();
      expect(build.hasSaved('side')).toBe(true);
      // Another view is another build, because the link opens in its view.
      expect(build.hasSaved('front')).toBe(false);
    });

    it('knows that a build has been saved, also when the visitor has closed the words about it', () => {
      build.save('side');
      const before = build.hasSavedOne();

      store(request());
      build.closeSave();

      expect([before, build.hasSavedOne()]).toEqual([false, true]);
    });

    it('goes on with the same build while the visitor changes the car', () => {
      build.save('side');
      const first = request();
      first.flush({}, asleep);
      build.choose('paint', 'paint-night-black');

      vi.advanceTimersByTime(10 * second);

      const again = request();
      expect(idOf(again)).toBe(idOf(first));
      expect(again.request.body).toEqual(first.request.body);
      store(again);
      expect(state()).toBe('saved');
      expect(build.changedSinceSave()).toBe(true);
      expect(build.hasSaved('side')).toBe(false);
    });

    it('gives a changed build an id of its own, and lets the one before go', () => {
      build.save('side');
      const first = request();
      first.flush({}, asleep);
      build.choose('paint', 'paint-night-black');

      build.save('side');

      const changed = request();
      expect(idOf(changed)).not.toBe(idOf(first));
      expect(changed.request.body.optionCodes[0]).toBe('paint-night-black');
      vi.advanceTimersByTime(10 * second);
      nothingSent();
      store(changed);
      expect(build.changedSinceSave()).toBe(false);
    });

    it('keeps the id of a build that nobody answered for, because the database may hold it', () => {
      build.save('side');
      const id = idOf(http.match(({ method }) => method === 'PUT')[0]);
      vi.advanceTimersByTime(180 * second);
      expect(state()).toBe('gave-up');
      expect(build.hasSaved('side')).toBe(false);

      build.save('side');

      const again = request();
      expect(idOf(again)).toBe(id);
      store(again);
    });

    it('shows the link of a build that it has saved before, without asking again', () => {
      build.save('side');
      const blue = store(request(), 'aaaaaaaa');
      build.choose('paint', 'paint-night-black');
      build.save('side');
      store(request(), 'bbbbbbbb');
      build.choose('paint', 'paint-lagoon-blue');

      build.save('side');

      nothingSent();
      expect(build.saving()?.now).toEqual({ state: 'saved', build: blue });
    });

    it('keeps the link with its car, also while the visitor is at another one', () => {
      build.save('side');
      const sent = request();
      build.close();
      build.open(BMW, undefined);
      expect(build.saving()).toBeNull();
      expect(build.hasSaved('side')).toBe(false);

      store(sent);
      build.open(PORSCHE, undefined);

      expect(state()).toBe('saved');
    });

    it('goes on with the save of one car while the visitor saves another', () => {
      build.save('side');
      const porsche = request();
      porsche.flush({}, asleep);
      build.open(BMW, undefined);
      build.save('front');
      const bmw = store(request(), 'bbbbbbbb');

      vi.advanceTimersByTime(10 * second);

      const again = request();
      expect(idOf(again)).toBe(idOf(porsche));
      const blue = store(again, 'aaaaaaaa');
      // Each car tells of its own save.
      expect(build.saving()?.now).toEqual({ state: 'saved', build: bmw });
      build.open(PORSCHE, undefined);
      expect(build.saving()?.now).toEqual({ state: 'saved', build: blue });
      build.closeSave();
      expect(build.saving()).toBeNull();
      build.open(BMW, undefined);
      expect(build.saving()?.now).toEqual({ state: 'saved', build: bmw });
    });

    it('goes on when the visitor closes what it says, and says so again when the link is there', () => {
      build.save('side');
      const first = request();
      first.flush({}, asleep);

      build.closeSave();

      expect(build.saving()).toBeNull();
      vi.advanceTimersByTime(10 * second);
      const again = request();
      expect(idOf(again)).toBe(idOf(first));
      // It is still on its way, which is nothing new.
      again.flush({}, asleep);
      expect(build.saving()).toBeNull();
      vi.advanceTimersByTime(10 * second);
      const stored = store(request());
      expect(build.saving()?.now).toEqual({ state: 'saved', build: stored });
    });

    it('says why a save failed whose words the visitor had closed', () => {
      build.save('side');
      http.match(({ method }) => method === 'PUT');
      build.closeSave();

      vi.advanceTimersByTime(180 * second);

      expect(state()).toBe('gave-up');
    });

    it('shows again what it said when the visitor presses the button, and sends the build only once', () => {
      build.save('side');
      request().flush({}, asleep);
      build.closeSave();
      // So the button has something to do.
      expect(build.hasSaved('side')).toBe(false);

      build.save('side');

      nothingSent();
      expect(state()).toBe('database-waking');
      expect(build.hasSaved('side')).toBe(true);
    });

    it('speaks about another build of the car, also after the visitor closed the words about the first', () => {
      build.save('side');
      request().flush({}, asleep);
      build.closeSave();
      build.choose('paint', 'paint-night-black');

      build.save('side');

      expect(state()).toBe('asking');
      store(request());
      expect(state()).toBe('saved');
    });

    it('stays silent about a link that the visitor has closed', () => {
      build.save('side');
      store(request());

      build.closeSave();

      expect(build.saving()).toBeNull();
      vi.advanceTimersByTime(60 * second);
      nothingSent();
      expect(build.saving()).toBeNull();
    });

    it('has nothing to save outside the configurator', () => {
      build.close();

      build.save('side');

      nothingSent();
      expect(build.saving()).toBeNull();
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
      // Saving that car leaves the saved one as it is.
      build.save('side');
      http.expectOne(({ method }) => method === 'PUT');
      build.open(PORSCHE, undefined);
      expect(build.price()).toBe(140_600);
    });

    it('is not one that this visit has saved', () => {
      build.openSaved(saved);
      build.open(PORSCHE, undefined);

      build.save(saved.viewCode);

      expect(build.saving()?.now.state).toBe('saved');
      expect(build.hasSavedOne()).toBe(false);
    });

    it('has a link already, which the button only shows', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);
      expect(build.saving()).toBeNull();

      build.save('side');

      http.expectNone(({ method }) => method === 'PUT');
      expect(build.saving()?.now).toEqual({ state: 'saved', build: saved });
      expect(build.price()).toBe(140_600);
    });

    it('is another build at the prices of today, once the visitor has changed it and gone back', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);
      build.choose('paint', 'paint-night-black');
      build.choose('paint', 'paint-lagoon-blue');
      expect(build.price()).toBe(148_650);

      build.save('side');

      const { request } = http.expectOne(({ method }) => method === 'PUT');
      expect(request.body.optionCodes).toEqual(codes.split('.'));
      expect(build.saving()?.now).toEqual({ state: 'asking' });
    });

    it('has the prices of today once the visitor saves it anew, from another side', () => {
      build.openSaved(saved);
      build.open(PORSCHE, codes);

      build.save('front');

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
