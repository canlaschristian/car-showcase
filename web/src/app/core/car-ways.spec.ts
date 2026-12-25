import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { BuildStore } from '../data/build-store';
import { catalogue, VIEWS, withoutTheBmw } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { CarWays } from './car-ways';

describe('CarWays', () => {
  let ways: CarWays;
  let scene: SceneStore;

  const start = async (file = catalogue) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'cars/:slug/configure', children: [] }]),
        { provide: CatalogueRepository, useValue: { load: () => of(file) } },
      ],
    });
    ways = TestBed.inject(CarWays);
    scene = TestBed.inject(SceneStore);
    await TestBed.inject(BuildStore);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(ways.cars().length).toBeGreaterThan(0);
    });
  };
  const addresses = () =>
    ways.cars().map(({ link, address }) => [link.join('/'), address].filter(Boolean));

  it('lead from the hall and from a page to read to the page of each car, and none of them is here', async () => {
    await start();

    expect(ways.cars().map(({ name }) => name)).toEqual([
      'Porsche 911 Turbo',
      'BMW M3',
      'Mazda RX-7',
    ]);
    expect(addresses()).toEqual([
      ['/cars/porsche-911-turbo-1975'],
      ['/cars/bmw-m3-1986'],
      ['/cars/mazda-rx7-1992'],
    ]);
    scene.destination.set({ at: 'hall', position: 2 });
    expect([ways.here(), ways.previous(), ways.next()]).toEqual([undefined, undefined, undefined]);
  });

  it('know the cars beside the one where the visitor is, which are fewer at the ends of the hall', async () => {
    await start();
    const beside: (string | undefined)[][] = [];

    for (const { card } of catalogue.cars) {
      scene.destination.set({ at: 'car', slug: card.slug, view: VIEWS[0] });
      beside.push([ways.previous()?.model, ways.here()?.model, ways.next()?.model]);
    }

    expect(beside).toEqual([
      [undefined, '911 Turbo', 'M3'],
      ['911 Turbo', 'M3', 'RX-7'],
      ['M3', 'RX-7', undefined],
    ]);
    expect(ways.place()).toBe(3);
  });

  it('lead to the page of each car from the options of one that has left the showroom', async () => {
    await start(withoutTheBmw);

    await TestBed.inject(Router).navigateByUrl('/cars/bmw-m3-1986/configure?v=side');

    expect(addresses()).toEqual([['/cars/porsche-911-turbo-1975'], ['/cars/mazda-rx7-1992']]);
  });

  it('count the cars that are here, also where one has left', async () => {
    await start(withoutTheBmw);
    scene.destination.set({ at: 'car', slug: 'mazda-rx7-1992', view: VIEWS[0] });

    expect([ways.previous()?.model, ways.place(), ways.cars().length]).toEqual(['911 Turbo', 2, 2]);
  });

  it('lead from the options of a car to those of the others, in the same view, with the choices of this visit and at the same part', async () => {
    await start();
    const build = TestBed.inject(BuildStore);
    build.open('bmw-m3-1986', 'paint-lagoon-blue');
    build.open('porsche-911-turbo-1975', undefined);

    const here = '/cars/porsche-911-turbo-1975/configure';
    await TestBed.inject(Router).navigateByUrl(`${here}?v=side&part=wheels&quality=low`);
    // The camera shows the wheels from close by, because their part is open. The visitor's own view is another one.
    scene.destination.set({ at: 'configure', slug: 'porsche-911-turbo-1975', view: VIEWS[5] });

    expect(addresses()).toEqual([
      [here, { v: 'side', o: 'paint-signal-red', part: 'wheels' }],
      ['/cars/bmw-m3-1986/configure', { v: 'side', o: 'paint-lagoon-blue', part: 'wheels' }],
      ['/cars/mazda-rx7-1992/configure', { v: 'side', o: 'paint-signal-red', part: 'wheels' }],
    ]);
  });
});
