import { createEnvironmentInjector, EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Destination } from '../../showroom/contract';
import { catalogue, VIEWS } from './catalogue.testing';
import { CatalogueRepository } from './catalogue-repository';
import { Place, PlaceOfPage } from './place';

describe('Place', () => {
  let place: Place;
  const atTheBmw: Destination = { at: 'car', slug: 'bmw-m3-1986', view: VIEWS[2] };

  /** Opens a page that says where the visitor is. What it returns closes it. */
  const open = (says: () => PlaceOfPage) => {
    const page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    page.runInContext(() => place.leadTo(says));
    return () => page.destroy();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogueRepository, useValue: { load: () => of(catalogue) } }],
    });
    place = TestBed.inject(Place);
    // The catalogue comes, which knows where a car stands.
    TestBed.tick();
  });

  it('is where the open page says, for as long as that page is open', () => {
    const heard = () => [place.now()?.at ?? null, place.overHall()];
    const toRead = heard();

    const closeTheStreet = open(() => ({ at: 'entrance' }));
    const street = heard();
    closeTheStreet();
    const closed = heard();
    open(() => ({ at: 'hall', position: 0 }));

    expect([toRead, street, closed, heard()]).toEqual([
      [null, false],
      ['entrance', true],
      [null, false],
      ['hall', true],
    ]);
  });

  it('stays where the next page says when the one before closes after it', () => {
    const closeTheStreet = open(() => ({ at: 'entrance' }));
    open(() => atTheBmw);

    closeTheStreet();

    expect(place.now()).toEqual(atTheBmw);
  });

  it('lies over the hall already while the catalogue is on its way that has to tell it', () => {
    const says = signal<PlaceOfPage>('comes');
    open(says);
    const waits = [place.now(), place.overHall()];

    says.set(atTheBmw);
    const known = [place.now(), place.overHall()];
    says.set(null);

    expect([waits, known, [place.now(), place.overHall()]]).toEqual([
      [null, true],
      [atTheBmw, true],
      [null, false],
    ]);
  });

  it('does not change when a page only repeats it', () => {
    const says = signal<PlaceOfPage>(atTheBmw);
    open(says);
    const before = place.now();

    says.set({ ...atTheBmw });

    expect(place.now()).toBe(before);
  });

  it('counts how often the camera is sent back to it, because it stays the same', () => {
    const before = place.repeats();

    place.repeat();
    place.repeat();

    expect(place.repeats() - before).toBe(2);
  });

  it('remembers where the visitor stands in the hall', () => {
    const doorway = place.standingInHall();

    place.standAt(2.4);

    expect([doorway, place.standingInHall()]).toEqual([0, 2.4]);
  });

  it('lets the hall open before the car that the visitor comes from, and in its doorway after the street', () => {
    const stood: number[] = [];

    for (const from of [
      { at: 'configure', slug: 'mazda-rx7-1992', view: VIEWS[0] },
      { at: 'car', slug: 'porsche-911-turbo-1975', view: VIEWS[0] },
      // One that has left the showroom, and one that never came.
      { at: 'car', slug: 'trabant-601', view: VIEWS[0] },
      null,
      'comes',
      { at: 'entrance' },
    ] as const) {
      open(() => from)();
      stood.push(place.standingInHall());
    }

    expect(stood).toEqual([3, 1, 1, 1, 1, 0]);
  });

  it('keeps the place in the hall for whoever comes back from a page to read', () => {
    const leaveTheHall = open(() => ({ at: 'hall', position: 0 }));
    place.standAt(3);

    leaveTheHall();

    expect(place.standingInHall()).toBe(3);
  });
});
