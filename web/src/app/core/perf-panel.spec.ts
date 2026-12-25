import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { EngineEvents } from '../../showroom/contract';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { choicesOf } from '../data/choices';
import { DeveloperTools } from '../data/developer-tools';
import { SceneStore } from '../data/scene-store';
import { PerfPanel } from './perf-panel';

/** The catalogue of the tests, in which only the Porsche has views. */
const withViews: Catalogue = {
  ...catalogue,
  cars: catalogue.cars.map((car) =>
    car.card.slug === 'porsche-911-turbo-1975' ? car : { ...car, views: [] },
  ),
};

const second: EngineEvents['measured'] = {
  frameMs: 6.94,
  slowestFrameMs: 8.33,
  graphicsMs: 2.4,
  drawCalls: 187,
  triangles: 402_113,
  pixels: { width: 1920, height: 1080 },
};

describe('PerfPanel', () => {
  let panel: ComponentFixture<PerfPanel>;
  let scene: SceneStore;
  let tools: DeveloperTools;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogueRepository, useValue: { load: () => of(withViews) } },
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
    scene = TestBed.inject(SceneStore);
    tools = TestBed.inject(DeveloperTools);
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

  it('shows what a frame takes, in four values', async () => {
    tools.measure(second);
    await panel.whenStable();

    expect(values()).toEqual([
      'Frame: 6.9 ms, slowest 8.3 ms',
      'Graphics: 2.4 ms',
      'Draw calls: 187',
      'Triangles: 402,113',
    ]);
  });

  it('says so when this browser cannot time the graphics card', async () => {
    tools.measure({ ...second, graphicsMs: null });
    await panel.whenStable();

    expect(values()).toContain('Graphics: not available');
  });

  it('switches between the three levels, and marks the one that the engine is on', async () => {
    scene.drawOn({ level: 'low', reason: 'start' });
    await panel.whenStable();
    expect(buttons('Level').map(words)).toEqual(['High', 'Medium', 'Low']);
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
      'Graphics card',
    ]);
    expect(buttons('Porsche 911 Turbo').map(words)).toEqual([
      'Three-quarter',
      'Front',
      'Side',
      'Rear',
      'Top',
      'Detail',
    ]);
  });

  it('opens a view of a car in the configurator, whose address says so', async () => {
    await click(buttons('Porsche 911 Turbo').find(named('Front')));

    expect(TestBed.inject(Router).url).toBe('/cars/porsche-911-turbo-1975/configure?v=front');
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
      choices: choicesOf(porsche, { paint: 'paint-lagoon-blue' }),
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
    const widest = tools.triedWallText();
    await click(buttons(wall).find(named('911 TURBO')));

    expect([widest, tools.triedWallText()]).toEqual([
      { slug: 'porsche-911-turbo-1975', text: 'WWWWWWWWWWWWWWWW' },
      { slug: 'porsche-911-turbo-1975', text: '911 TURBO' },
    ]);
  });

  it('fades the light walls down and up, and marks what they do', async () => {
    const lit = pressed('Light walls');

    await click(buttons('Light walls').find(named('Fade down')));
    const down = [tools.wallsLit(), pressed('Light walls')];
    await click(buttons('Light walls').find(named('Fade up')));

    expect(lit).toEqual(['Fade up']);
    expect(down).toEqual([false, ['Fade down']]);
    expect([tools.wallsLit(), pressed('Light walls')]).toEqual([true, ['Fade up']]);
  });

  it('goes back to the hall', async () => {
    await click(buttons('Porsche 911 Turbo').find(named('Front')));

    await click([...element().querySelectorAll('button')].find(named('Hall')));

    expect(TestBed.inject(Router).url).toBe('/hall');
  });

  it('drops the picture, as a phone does that runs out of memory, and lets it come back after 2 s', () => {
    const did: string[] = [];
    const card = { loseContext: () => did.push('lost'), restoreContext: () => did.push('back') };
    const canvas = document.createElement('canvas');
    canvas.getContext = (() => ({ getExtension: () => card })) as never;
    document.body.append(canvas);
    vi.useFakeTimers();
    try {
      buttons('Graphics card').find(named('Drop the picture'))?.click();
      vi.advanceTimersByTime(1900);
      const early = [...did];
      vi.advanceTimersByTime(200);

      expect(early).toEqual(['lost']);
      expect(did).toEqual(['lost', 'back']);
    } finally {
      vi.useRealTimers();
      canvas.remove();
    }
  });

  it('goes out to the street, next to the way into the hall, which plays the opening', async () => {
    expect(buttons('Places').map(words)).toEqual(['Hall', 'Outside']);
    await click(buttons('Places').find(named('Hall')));

    await click(buttons('Places').find(named('Outside')));

    expect(TestBed.inject(Router).url).toBe('/');
  });
});
