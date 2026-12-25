import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Destination } from '../../showroom/contract';
import { BuildStore } from '../data/build-store';
import { catalogue, VIEWS } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { PictureWords } from './picture-words';

describe('PictureWords', () => {
  let scene: SceneStore;
  let build: BuildStore;
  let words: PictureWords;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogueRepository, useValue: { load: () => of(catalogue) } }],
    });
    scene = TestBed.inject(SceneStore);
    build = TestBed.inject(BuildStore);
    words = TestBed.inject(PictureWords);
    TestBed.tick();
  });

  const at = (place: Destination | null) => {
    scene.destination.set(place);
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

    scene.hallPosition.set(1.4);
    expect(words.now()).toBe('The hall, before the Porsche 911 Turbo, car 1 of 3.');

    scene.hallPosition.set(1.6);
    expect(words.now()).toBe('The hall, before the BMW M3, car 2 of 3.');
  });

  it('name a car, the view, and every option that it shows', () => {
    const place: Destination = { at: 'car', slug: 'bmw-m3-1986', view: threeQuarter };

    expect(at(place)).toBe('BMW M3, three-quarter view, before its light wall. Paint: Signal red.');
  });

  it('say what a close view shows, and not only that it is close', () => {
    const place: Destination = { at: 'configure', slug: 'bmw-m3-1986', view: detail };

    expect(at(place)).toMatch(/^BMW M3, close view of its wheels, before its light wall\./);
  });

  it('follow the choices of the visitor, also when they have left the configurator', () => {
    build.open('bmw-m3-1986', undefined);
    at({ at: 'configure', slug: 'bmw-m3-1986', view: side });

    build.choose('paint', 'paint-lagoon-blue');
    expect(words.now()).toBe('BMW M3, side view, before its light wall. Paint: Lagoon blue.');

    build.close();
    expect(at({ at: 'car', slug: 'bmw-m3-1986', view: threeQuarter })).toContain('Lagoon blue');
  });
});
