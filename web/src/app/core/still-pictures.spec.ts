import { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, of } from 'rxjs';
import { Destination } from '../../showroom/contract';
import { OptionGroupDto } from '../data/api/models';
import { BuildStore } from '../data/build-store';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { CatalogueStore } from '../data/catalogue-store';
import { catalogue } from '../data/catalogue.testing';
import { choicesOf } from '../data/choices';
import { PAGE_COMMIT } from '../data/page-commit';
import { PlaceOfPage } from '../data/place';
import { openPageAt } from '../data/place.testing';
import { SceneStore } from '../data/scene-store';
import { viewOf } from '../data/views';
import { StillPictures } from './still-pictures';

const BMW = 'bmw-m3-1986';
const RED = 'paint-signal-red';
const BLUE = 'paint-lagoon-blue';

const rims: OptionGroupDto = {
  ...catalogue.cars[0].optionGroups[0],
  code: 'rims',
  label: 'Rims',
  options: ['rims-own', 'rims-mesh'].map((code, index) => ({
    ...catalogue.cars[0].optionGroups[0].options[0],
    code,
    label: code,
    isDefault: index === 0,
  })),
};
const withRims: Catalogue = {
  ...catalogue,
  cars: catalogue.cars.map((car) => ({ ...car, optionGroups: [...car.optionGroups, rims] })),
};

describe('StillPictures', () => {
  let scene: SceneStore;
  let build: BuildStore;
  let stills: StillPictures;
  let page: WritableSignal<PlaceOfPage>;

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  const start = () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CatalogueRepository,
          useValue: { load: () => of(withRims), latest: () => NEVER },
        },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
      ],
    });
    TestBed.inject(CatalogueStore);
    TestBed.tick();
    scene = TestBed.inject(SceneStore);
    build = TestBed.inject(BuildStore);
    stills = TestBed.inject(StillPictures);
    page = openPageAt();
  };

  const street: Destination = { at: 'entrance' };
  const doorway: Destination = { at: 'hall', position: 0 };
  const car = (view = 'three-quarter', slug = BMW): Destination => ({
    at: 'car',
    slug,
    view: viewOf(withRims.cars[1], view)!,
  });

  /** What shows now: "hall", or for a car the end of its file name. "?" stands for one that shows something else. */
  const shows = () => {
    const shown = stills.shown();
    if (!shown) {
      return null;
    }
    const { picture, isSame } = shown;
    const name =
      picture.kind === 'car' ? picture.address.replace(/^.*\/|\.webp$/g, '') : picture.kind;
    return isSame ? name : `${name}?`;
  };
  const goTo = (place: Destination | null) => {
    page.set(place);
    return shows();
  };
  /** The first 3D picture is there. Its light walls are still dark, and its car is the light model. */
  const arrive = () => {
    scene.arriveAt(page() as Destination);
    return shows();
  };
  const complete = () => {
    scene.settle();
    return shows();
  };
  const choose = (group: string, option: string) => {
    build.choose(group, option);
    return shows();
  };

  it('shows the street, the hall from its doorway, or a car in its paint', () => {
    start();

    expect(shows()).toBeNull();
    expect([street, doorway, car()].map(goTo)).toEqual(['street', 'hall', `${BMW}-${RED}`]);
  });

  it('stays until the 3D picture is complete, and never comes back', () => {
    start();
    goTo(car());

    expect([arrive(), complete()]).toEqual([`${BMW}-${RED}`, null]);

    // The camera goes away and comes back, and no picture stands there again.
    scene.depart(doorway);
    expect([arrive(), goTo(car('side')), goTo(car()), goTo(doorway)]).toEqual(Array(4).fill(null));
  });

  it('gives way at once to a visitor who does something to the 3D picture', () => {
    const away: Record<string, () => void> = {
      'goes on': () => scene.depart(doorway),
      'turns the car': () =>
        scene.seeFrom({ azimuthDeg: 1, elevationDeg: 1, zoom: 0, ends: [], byHand: true }),
      'chooses another paint': () => build.choose('paint', BLUE),
      'chooses other rims': () => build.choose('rims', 'rims-mesh'),
    };
    const left = Object.entries(away).map(([what, does]) => {
      TestBed.resetTestingModule();
      localStorage.clear();
      start();
      build.open(BMW, undefined);
      goTo(car());
      const before = arrive();
      does();
      return [what, before, shows()];
    });

    expect(left).toEqual(Object.keys(away).map((what) => [what, `${BMW}-${RED}`, null]));
  });

  it('gives way to a visitor who walks, and not to the camera that has come to rest', () => {
    start();
    goTo(doorway);
    arrive();
    scene.seeFrom({ azimuthDeg: 1, elevationDeg: 1, zoom: 0, ends: [], byHand: false });
    const before = shows();

    scene.moveNeedle(0.1);

    expect([before, shows()]).toEqual(['hall', null]);
  });

  it('is the hall where no picture shows what will come, and goes as soon as there is a 3D picture', () => {
    start();
    build.open(BMW, `${BLUE}.rims-mesh`);

    expect([goTo(car()), arrive()]).toEqual(['hall?', null]);
  });

  it.each<[string, Destination]>([
    ['another view', car('side')],
    [
      'a view as somebody has turned it',
      { ...car(), turned: { azimuthDeg: 9, elevationDeg: 9, zoom: 0 } } as Destination,
    ],
    ['another place in the hall', { at: 'hall', position: 2 }],
  ])('is the hall for %s', (_, place) => {
    start();

    expect(goTo(place)).toBe('hall?');
  });

  it('follows the paint of a car that has not come yet, and keeps the car when something else changes on it', () => {
    start();
    build.open(BMW, undefined);
    goTo(car());

    expect([choose('paint', BLUE), choose('rims', 'rims-mesh')]).toEqual([
      `${BMW}-${BLUE}`,
      `${BMW}-${BLUE}?`,
    ]);
  });

  it('keeps a car that somebody wants to see from elsewhere meanwhile, but not for another car', () => {
    start();
    goTo(car());

    expect([goTo(car('side')), goTo(car('side', 'mazda-rx7-1992'))]).toEqual([
      `${BMW}-${RED}?`,
      'hall?',
    ]);
  });

  it('shows no other car than their own to a visitor who has made one', () => {
    localStorage.setItem('longhall.cars', JSON.stringify({ [BMW]: `${BLUE}.rims-own` }));
    start();

    expect([doorway, car(), car('side'), car('three-quarter', 'mazda-rx7-1992')].map(goTo)).toEqual(
      [null, `${BMW}-${BLUE}`, `${BMW}-${BLUE}?`, `mazda-rx7-1992-${RED}`],
    );
  });

  it('shows what somebody tries on a car only where it is a paint that the car has', () => {
    start();
    const [blue, ...others] = choicesOf(withRims.cars[1], { paint: BLUE });
    scene.tryOn({ slug: BMW, choices: [blue, ...others] });
    const asItIs = goTo(car());

    scene.tryOn({ slug: BMW, choices: [{ ...blue, option: { ...blue.option } }, ...others] });

    expect([asItIs, shows()]).toEqual([`${BMW}-${BLUE}`, `${BMW}-${BLUE}?`]);
  });

  it('stays on the street until the opening plays', () => {
    start();
    goTo(street);
    scene.playOpening('waiting');
    const waits = goTo(doorway);

    scene.playOpening('playing');

    expect([waits, shows()]).toEqual(['street', null]);
  });

  it('is only there where a visitor waits for a 3D picture', () => {
    start();
    goTo(doorway);

    const onAPageToRead = goTo(null);
    const again = goTo(doorway);
    scene.report({ kind: 'context-lost', detail: 'high' });
    const lost = shows();
    scene.drawOn({ level: 'medium', reason: 'lost' });
    const back = shows();
    scene.report({ kind: 'model-failed', detail: 'hall/v1/hall.glb' });

    expect([onAPageToRead, again, lost, back, shows()]).toEqual([null, 'hall', null, 'hall', null]);
  });

  describe.each([
    ['this browser cannot draw one', () => scene.drawNothing()],
    ['it is gone for good', () => scene.giveUp()],
  ])('when there is no 3D picture, because %s', (_, end) => {
    it('shows each place all the same, and follows the paint of a car alone', () => {
      start();
      end();
      build.open(BMW, 'rims-mesh');

      expect(
        [street, doorway, { at: 'hall', position: 2 } as const, car('side')].map(goTo),
      ).toEqual(['street', 'hall', 'hall', `${BMW}-${RED}`]);
      expect(choose('paint', BLUE)).toBe(`${BMW}-${BLUE}`);
      expect(goTo(null)).toBeNull();
    });

    it('shows the paint that somebody tries, with the colours that it has in the database', () => {
      start();
      end();
      const [blue, ...others] = choicesOf(withRims.cars[1], { paint: BLUE });
      const inOtherColours = { ...blue, option: { ...blue.option, effects: [] } };
      scene.tryOn({ slug: BMW, choices: [inOtherColours, ...others] });

      expect([goTo(car()), goTo(car('three-quarter', 'mazda-rx7-1992'))]).toEqual([
        `${BMW}-${BLUE}`,
        `mazda-rx7-1992-${RED}`,
      ]);
    });

    it('stays when the engine that draws nothing says that it is there', () => {
      start();
      end();
      goTo(car());

      expect([arrive(), complete()]).toEqual([`${BMW}-${RED}`, `${BMW}-${RED}`]);
      expect(stills.standIn()).toBe(true);
    });
  });
});
