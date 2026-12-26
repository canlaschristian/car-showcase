import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CarDto, CreditDto } from './api/models';
import { catalogue } from './catalogue.testing';
import { CatalogueStore } from './catalogue-store';

const file = '/catalogue/catalogue.json';
const [porsche, bmw, mazda] = catalogue.cars;

/** Takes a field away from a car, or from the last entry of one of its lists. */
const without = (field: string, list?: 'views' | 'optionGroups') => (car: CarDto) => {
  const copy = structuredClone(car);
  Reflect.deleteProperty(list ? copy[list].at(-1)! : copy, field);
  return copy;
};

describe('CatalogueStore', () => {
  let http: HttpTestingController;
  let store: CatalogueStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(CatalogueStore);
    TestBed.tick();
  });

  afterEach(() => http.verify());

  const open = async () => {
    http.expectOne(file).flush(catalogue);
    await settled();
  };
  const settled = () => TestBed.inject(ApplicationRef).whenStable();

  it('holds the cars of the file, in the order of the bays', async () => {
    expect(store.state()).toBe('loading');
    expect(store.cars()).toEqual([]);

    await open();

    expect(store.state()).toBe('ready');
    expect(store.cars()).toEqual([porsche, bmw, mazda]);
  });

  it('knows how large the files of the models are, which the build writes into the file', async () => {
    const before = store.sizes();

    http.expectOne(file).flush({ ...catalogue, sizes: { 'hall/v3/hall.glb': 312_000 } });
    await settled();

    expect(before).toBeUndefined();
    expect(store.sizes()).toEqual({ 'hall/v3/hall.glb': 312_000 });
  });

  it("knows no sizes where no build has written them, as on a developer's computer", async () => {
    await open();

    expect(store.sizes()).toBeUndefined();
  });

  it('says that the file did not come and why, and can try again', async () => {
    http.expectOne(file).error(new ProgressEvent('error'));
    await settled();
    expect(store.state()).toBe('failed');
    expect(store.cause()?.message).toContain('Http failure response for /catalogue/catalogue.json');
    expect(store.cars()).toEqual([]);

    store.reload();
    TestBed.tick();
    expect(store.state()).toBe('loading');
    await open();

    expect(store.state()).toBe('ready');
    expect(store.cause()).toBeUndefined();
    expect(store.cars()).toEqual([porsche, bmw, mazda]);
  });

  it('holds every credit of the file for the Credits page, and those that every page shows', async () => {
    const standIn: CreditDto = {
      carSlug: null,
      title: 'Car Concept',
      author: 'Eric Chadwick, Darmstadt Graphics Group GmbH',
      sourceUrl: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
      licence: 'CC-BY-4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changesMade: 'Parts renamed, logos removed.',
    };
    const ofPorsche: CreditDto = {
      ...standIn,
      carSlug: porsche.card.slug,
      title: 'FREE 1975 Porsche 911 (930) Turbo',
      author: 'Lionsharp Studios',
    };
    expect(store.credits()).toEqual([]);

    http.expectOne(file).flush({ ...catalogue, credits: [ofPorsche, standIn] });
    await settled();

    expect(store.credits()).toEqual([ofPorsche, standIn]);
    expect(store.sharedCredits()).toEqual([standIn]);
  });

  it('knows in which bay each car stands', async () => {
    expect(store.bays()).toEqual([]);

    await open();

    expect(store.bays().map(({ anchor, car }) => `${car.slug} at ${anchor}`)).toEqual([
      'porsche-911-turbo-1975 at Bay_01',
      'bmw-m3-1986 at Bay_02',
      'mazda-rx7-1992 at Bay_03',
    ]);
  });

  it('finds a car by its name in the address', async () => {
    await open();

    expect(store.find('bmw-m3-1986')).toEqual(bmw);
    expect(store.find('unknown')).toBeUndefined();
  });

  it('replaces a car when the API sends it with a new price', async () => {
    await open();
    const dearer = { ...bmw, card: { ...bmw.card, basePrice: 93000 } };

    const states: string[] = [];
    store.refresh('bmw-m3-1986').subscribe(({ state }) => states.push(state));
    http
      .expectOne('/api/v1/cars/bmw-m3-1986')
      .flush(dearer, { headers: { 'X-Api-Commit': '3ff66f4' } });

    expect(states).toEqual(['asking', 'here']);
    expect(store.find('bmw-m3-1986')).toEqual(dearer);
    expect(store.cars()).toEqual([porsche, dearer, mazda]);
    expect(store.bays()[1].car).toEqual(dearer.card);
  });

  it('keeps the model that came online with this page, while a deploy has already named the next one', async () => {
    await open();
    const card = { ...bmw.card, basePrice: 93000 };
    const next = { ...bmw, card: { ...card, assetFolder: 'cars/bmw-m3-1986/v2' } };

    store.refresh('bmw-m3-1986').subscribe();
    http
      .expectOne('/api/v1/cars/bmw-m3-1986')
      .flush(next, { headers: { 'X-Api-Commit': '3ff66f4' } });

    expect(store.find('bmw-m3-1986')).toEqual({ ...bmw, card });
    expect(store.bays()[1].car).toEqual(card);
  });

  // For a moment during a deploy, and for longer when somebody has gone back to an earlier version of the API.
  it.each([
    ['a view', without('alongM', 'views')],
    ['a group of options', without('shownIn', 'optionGroups')],
    ['the car', without('specs')],
  ])(
    'keeps the car of the file when %s lacks something in the answer',
    async (_, ofAnOldVersion) => {
      await open();
      const dearer = { ...bmw, card: { ...bmw.card, basePrice: 93000 } };

      const states: string[] = [];
      store.refresh('bmw-m3-1986').subscribe(({ state }) => states.push(state));
      http
        .expectOne('/api/v1/cars/bmw-m3-1986')
        .flush(ofAnOldVersion(dearer), { headers: { 'X-Api-Commit': 'a75db61' } });

      expect(store.find('bmw-m3-1986')).toEqual(bmw);
      // It has not left the showroom.
      expect(states).not.toContain('gone');
    },
  );
});
