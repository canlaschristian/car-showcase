import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { EngineEvents } from '../../showroom/contract';
import { CarViewDto } from '../data/api/models';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { effectsOf } from '../data/chosen-effects';
import { SceneStore } from '../data/scene-store';
import { PerfPanel } from './perf-panel';

/** The five views of the Porsche's seed file. */
const views: CarViewDto[] = [
  {
    code: 'three-quarter',
    label: 'Three-quarter',
    azimuthDeg: 34,
    elevationDeg: 5,
    distanceM: 7.4,
    targetHeightM: 1,
    fovDeg: 42,
  },
  {
    code: 'front',
    label: 'Front',
    azimuthDeg: 70,
    elevationDeg: 5,
    distanceM: 6.4,
    targetHeightM: 0.85,
    fovDeg: 42,
  },
  {
    code: 'side',
    label: 'Side',
    azimuthDeg: 0,
    elevationDeg: 4,
    distanceM: 7,
    targetHeightM: 1.1,
    fovDeg: 42,
  },
  {
    code: 'rear',
    label: 'Rear',
    azimuthDeg: -60,
    elevationDeg: 7,
    distanceM: 6.8,
    targetHeightM: 1,
    fovDeg: 42,
  },
  {
    code: 'top',
    label: 'Top',
    azimuthDeg: 0,
    elevationDeg: 80,
    distanceM: 4.6,
    targetHeightM: 0.4,
    fovDeg: 55,
  },
];

/** The catalogue of the tests, in which only the Porsche has views. */
const withViews: Catalogue = {
  ...catalogue,
  cars: catalogue.cars.map((car) =>
    car.card.slug === 'porsche-911-turbo-1975' ? { ...car, views } : car,
  ),
};

const second: EngineEvents['measured'] = {
  frameMs: 6.94,
  slowestFrameMs: 8.33,
  graphicsMs: 2.4,
  drawCalls: 187,
  triangles: 402_113,
};

describe('PerfPanel', () => {
  let panel: ComponentFixture<PerfPanel>;
  let scene: SceneStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogueRepository, useValue: { load: () => of(withViews) } }],
    });
    scene = TestBed.inject(SceneStore);
    panel = TestBed.createComponent(PerfPanel);
    await panel.whenStable();
  });

  const element = () => panel.nativeElement as HTMLElement;
  const words = (node: Element | null) => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  /** Each value of the list, with its name. */
  const values = () =>
    [...element().querySelectorAll('dt')].map(
      (name) => `${words(name)}: ${words(name.nextElementSibling)}`,
    );
  const groups = () =>
    [...element().querySelectorAll('[role=group]')].map((group) =>
      group.getAttribute('aria-label'),
    );
  const buttons = (group: string) => [
    ...element().querySelectorAll<HTMLButtonElement>(`[role=group][aria-label="${group}"] button`),
  ];
  const pressed = (group: string) =>
    buttons(group)
      .filter((button) => button.getAttribute('aria-pressed') === 'true')
      .map(words);
  const click = async (button: HTMLButtonElement | undefined) => {
    button?.click();
    await panel.whenStable();
  };
  const named = (label: string) => (button: HTMLButtonElement) => words(button) === label;

  it('says that it measures until the first second is over', () => {
    expect(words(element())).toContain('Measuring…');
    expect(values()).toEqual([]);
  });

  it('shows the four values of section 3.6', async () => {
    scene.measured.set(second);
    await panel.whenStable();

    expect(values()).toEqual([
      'Frame: 6.9 ms, slowest 8.3 ms',
      'Graphics: 2.4 ms',
      'Draw calls: 187',
      'Triangles: 402,113',
    ]);
  });

  it('says so when this browser cannot time the graphics card', async () => {
    scene.measured.set({ ...second, graphicsMs: null });
    await panel.whenStable();

    expect(values()).toContain('Graphics: not available');
  });

  it('switches between High and Low, and marks the level that the engine is on', async () => {
    scene.quality.set('low');
    await panel.whenStable();
    expect(buttons('Level').map(words)).toEqual(['High', 'Low']);
    expect(pressed('Level')).toEqual(['Low']);

    await click(buttons('Level').find(named('High')));

    expect(scene.chosenQuality()).toBe('high');
    // The mark moves only when the engine reports the new level.
    expect(pressed('Level')).toEqual(['Low']);
  });

  it('offers the views of every car that has them', () => {
    expect(groups()).toEqual([
      'Level',
      'Porsche 911 Turbo',
      'Paint of the Porsche 911 Turbo',
      'Wall text of the Porsche 911 Turbo',
      'Light walls',
      'Places',
    ]);
    expect(buttons('Porsche 911 Turbo').map(words)).toEqual([
      'Three-quarter',
      'Front',
      'Side',
      'Rear',
      'Top',
    ]);
  });

  it('cuts to a view of a car', async () => {
    await click(buttons('Porsche 911 Turbo').find(named('Front')));

    expect(scene.destination()).toEqual({
      at: 'car',
      slug: 'porsche-911-turbo-1975',
      view: views[1],
    });
  });

  it('offers the paints of those cars, to try them on the car', () => {
    expect(buttons('Paint of the Porsche 911 Turbo').map(words)).toEqual([
      'Signal red',
      'Lagoon blue',
    ]);
  });

  it('tries a paint on the car, together with the default options of its other groups', async () => {
    await click(buttons('Paint of the Porsche 911 Turbo').find(named('Lagoon blue')));

    const [porsche] = withViews.cars;
    expect(scene.tried()).toEqual({
      slug: 'porsche-911-turbo-1975',
      effects: effectsOf(porsche, { paint: 'paint-lagoon-blue' }),
    });
  });

  it('offers the name of the car for its light wall, and the widest name that a wall must hold', () => {
    expect(buttons('Wall text of the Porsche 911 Turbo').map(words)).toEqual([
      '911 TURBO',
      'WWWWWWWWWWWWWWWW',
    ]);
  });

  it('tries a name on the light wall, and the name of the car again', async () => {
    const wall = 'Wall text of the Porsche 911 Turbo';

    await click(buttons(wall).find(named('WWWWWWWWWWWWWWWW')));
    const widest = scene.triedWallText();
    await click(buttons(wall).find(named('911 TURBO')));

    expect([widest, scene.triedWallText()]).toEqual([
      { slug: 'porsche-911-turbo-1975', text: 'WWWWWWWWWWWWWWWW' },
      { slug: 'porsche-911-turbo-1975', text: '911 TURBO' },
    ]);
  });

  it('fades the light walls down and up, and marks what they do', async () => {
    const lit = pressed('Light walls');

    await click(buttons('Light walls').find(named('Fade down')));
    const down = [scene.wallsLit(), pressed('Light walls')];
    await click(buttons('Light walls').find(named('Fade up')));

    expect(lit).toEqual(['Fade up']);
    expect(down).toEqual([false, ['Fade down']]);
    expect([scene.wallsLit(), pressed('Light walls')]).toEqual([true, ['Fade up']]);
  });

  it('goes back to the hall, where the visitor left it', async () => {
    scene.hallPosition.set(2);
    await click(buttons('Porsche 911 Turbo').find(named('Front')));

    await click([...element().querySelectorAll('button')].find(named('Hall')));

    expect(scene.destination()).toEqual({ at: 'hall', position: 2 });
  });

  it('cuts to the point outside, before the doors, next to the way back into the hall', async () => {
    expect(buttons('Places').map(words)).toEqual(['Hall', 'Outside']);

    await click(buttons('Places').find(named('Outside')));

    expect(scene.destination()).toEqual({ at: 'entrance' });
  });
});
