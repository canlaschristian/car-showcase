import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BuildStore } from './build-store';
import { Catalogue } from './catalogue-repository';
import { CatalogueStore } from './catalogue-store';
import { SEED_CARS } from './seed.testing';

const PORSCHE = 'porsche-911-turbo-1975';
const BMW = 'bmw-m3-1986';
const DEFAULTS =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

/** The catalogue file with the cars of the seed files. */
const seedCatalogue: Catalogue = {
  showroom: {
    bays: SEED_CARS.map(({ card }, index) => ({
      anchor: `Bay_0${index + 1}`,
      sequence: index + 1,
      car: card,
    })),
  },
  cars: SEED_CARS,
  credits: [],
};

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
    http.expectOne('/catalogue/catalogue.json').flush(seedCatalogue);
    await TestBed.inject(ApplicationRef).whenStable();
  });

  afterEach(() => http.verify());

  /** The code of the option that the car shows in a group. */
  const shown = (group: string) =>
    build.choices().find((choice) => choice.group.code === group)?.option.code;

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
    const unknown = build.open(PORSCHE, 'paint-lagoon-blue.rims-turbo');

    expect(unknown.map(({ code, group }) => `${code} in ${group?.code}`)).toEqual([
      'rims-turbo in rims',
    ]);
    expect(shown('rims')).toBe('rims-original');
    expect(shown('paint')).toBe('paint-lagoon-blue');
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

  it('keeps the choices of every car of this visit, when the visitor goes to the next car and back', () => {
    build.open(PORSCHE, 'paint-lagoon-blue');
    build.open(BMW, undefined);

    expect(shown('paint')).toBe('paint-signal-red');
    expect(build.linkFor(PORSCHE)).toContain('paint-lagoon-blue');

    build.open(PORSCHE, undefined);

    expect(shown('paint')).toBe('paint-lagoon-blue');
  });

  it('gives the address of a car that this visit has not opened with its defaults', () => {
    expect(build.linkFor(PORSCHE)).toBe(DEFAULTS);
    expect(build.linkFor('no-such-car')).toBe('');
  });

  it('works out the price with the prices of the API once they came', () => {
    build.open(PORSCHE, 'rims-mesh');
    const [porsche] = SEED_CARS;
    const dearer = {
      ...porsche,
      card: { ...porsche.card, basePrice: 150_000 },
    };

    TestBed.inject(CatalogueStore).refresh(PORSCHE).subscribe();
    http
      .expectOne(`/api/v1/cars/${PORSCHE}`)
      .flush(dearer, { headers: { 'X-Api-Commit': '3ff66f4' } });

    expect(build.price()).toBe(151_800);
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
