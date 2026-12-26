import { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Destination } from '../../showroom/contract';
import { BuildStore } from '../data/build-store';
import { catalogue, VIEWS, withoutTheBmw } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { choicesOf } from '../data/choices';
import { PlaceOfPage } from '../data/place';
import { openPageAt } from '../data/place.testing';
import { SceneStore } from '../data/scene-store';
import { PictureWords } from './picture-words';

describe('PictureWords', () => {
  let scene: SceneStore;
  let build: BuildStore;
  let words: PictureWords;
  let page: WritableSignal<PlaceOfPage>;

  const open = (file = catalogue) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogueRepository, useValue: { load: () => of(file) } }],
    });
    scene = TestBed.inject(SceneStore);
    build = TestBed.inject(BuildStore);
    words = TestBed.inject(PictureWords);
    page = openPageAt();
    TestBed.tick();
  };

  // The browser keeps what a visitor makes, and each test is a visitor of its own.
  beforeEach(() => {
    localStorage.clear();
    open();
  });

  afterEach(() => localStorage.clear());

  const at = (place: Destination | null) => {
    page.set(place);
    return words.now();
  };
  const [threeQuarter, , side, , , detail] = VIEWS;

  it('are empty on a page without the picture', () => {
    expect(at(null)).toBe('');
  });

  it('show the street, with the gate that leads into the hall', () => {
    expect(at({ at: 'entrance' })).toMatch(/^The street before the hall at night: .* gate/);
  });

  it('show the hall from its doorway, with as many cars as it has', () => {
    expect(at({ at: 'hall', position: 0 })).toMatch(/^The hall from its doorway: .* 3 cars/);
  });

  it('follow the visitor through the hall, to the car where they stand', () => {
    at({ at: 'hall', position: 0 });

    scene.moveNeedle(1.4);
    expect(words.now()).toBe('The hall, before the Porsche 911 Turbo, car 1 of 3.');

    scene.moveNeedle(1.6);
    expect(words.now()).toBe('The hall, before the BMW M3, car 2 of 3.');
  });

  it('say of a bay that it is empty when its car has left, and count only the cars that are here', () => {
    open(withoutTheBmw);
    expect(at({ at: 'hall', position: 0 })).toMatch(/^The hall from its doorway: .* 2 cars/);

    scene.moveNeedle(2);
    expect(words.now()).toBe('The hall, before an empty bay.');

    scene.moveNeedle(3);
    expect(words.now()).toBe('The hall, before the Mazda RX-7, car 2 of 2.');
  });

  it('name a car, the view, and every option that it shows', () => {
    const place: Destination = { at: 'car', slug: 'bmw-m3-1986', view: threeQuarter };

    expect(at(place)).toBe('BMW M3, three-quarter view, before its light wall. Paint: Signal red.');
  });

  it('say what a close view shows, and not only that it is close', () => {
    const place: Destination = { at: 'configure', slug: 'bmw-m3-1986', view: detail };

    expect(at(place)).toMatch(/^BMW M3, close view of its wheels, before its light wall\./);
  });

  describe('of a car that the visitor has turned', () => {
    const turned = { azimuthDeg: -47, elevationDeg: 33, zoom: 0.2 };
    const place: Destination = { at: 'configure', slug: 'bmw-m3-1986', view: threeQuarter };
    const seen =
      'BMW M3, from the rear corner, from above, a little closer, before its light wall.';

    it('say from where one sees it, and not the view from which they began', () => {
      at(place);
      scene.seeFrom({ ...turned, byHand: true, ends: [] });
      const byHand = words.now();
      scene.seeFrom({ ...turned, byHand: false, ends: [] });

      expect(byHand).toBe(`${seen} Paint: Signal red.`);
      expect(words.now()).toMatch(/^BMW M3, three-quarter view, before its light wall\./);
    });

    it('say it on the way back to it as well', () => {
      expect(at({ ...place, turned })).toContain(seen);
    });

    it('say in the close view that one is at its wheels', () => {
      at({ ...place, view: detail });
      scene.seeFrom({ ...turned, byHand: true, ends: [] });

      expect(words.now()).toMatch(
        /^BMW M3, from the rear corner, from above, close to its wheels, before its light wall\./,
      );
    });
  });

  it('follow the choices of the visitor, also when they have left the configurator', () => {
    build.open('bmw-m3-1986', undefined);
    at({ at: 'configure', slug: 'bmw-m3-1986', view: side });

    build.choose('paint', 'paint-lagoon-blue');
    expect(words.now()).toBe('BMW M3, side view, before its light wall. Paint: Lagoon blue.');

    build.close();
    expect(at({ at: 'car', slug: 'bmw-m3-1986', view: threeQuarter })).toContain('Lagoon blue');
  });

  it('name what somebody only tries on the car, as long as they do', () => {
    const [, bmw] = catalogue.cars;
    const blue = choicesOf(bmw, { paint: 'paint-lagoon-blue' });
    at({ at: 'car', slug: 'bmw-m3-1986', view: threeQuarter });

    scene.tryOn({ slug: 'porsche-911-turbo-1975', choices: blue });
    const another = words.now();
    scene.tryOn({ slug: 'bmw-m3-1986', choices: blue });
    const tried = words.now();
    scene.tryOn(null);

    expect(another).toContain('Paint: Signal red.');
    expect(tried).toContain('Paint: Lagoon blue.');
    expect(words.now()).toContain('Paint: Signal red.');
  });

  describe('about what did not load', () => {
    const fails = (file: string) => {
      scene.report({ kind: 'model-failed', detail: `${file}: TypeError: Failed to fetch` });
      return words.missing();
    };

    it('name the cars that lack a file, in the order of the hall', () => {
      expect(words.missing()).toBe('');
      expect(fails('cars/mazda-rx7-1992/v1/hero.glb')).toBe(
        'The Mazda RX-7 did not load completely.',
      );
      expect(fails('cars/bmw-m3-1986/v1/lite.glb')).toBe(
        'The BMW M3 and Mazda RX-7 did not load completely.',
      );
      // Its bay is empty, until the visitor comes near and its detailed model stands there.
      expect(fails('cars/porsche-911-turbo-1975/v1/far.glb')).toBe(
        'The Porsche 911 Turbo, BMW M3 and Mazda RX-7 did not load completely.',
      );
    });

    it.each(['hall/v3/light.webp', 'rims/mesh/v1/rim.glb'])(
      'name no car for %s, which belongs to none',
      (file) => {
        expect(fails(file)).toBe('Part of the showroom did not load.');
      },
    );
  });
});
