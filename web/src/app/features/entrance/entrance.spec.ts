import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../app.routes';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { Place } from '../../data/place';
import { SceneStore } from '../../data/scene-store';

describe('Entrance', () => {
  let harness: RouterTestingHarness;
  let scene: SceneStore;
  let place: Place;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
      ],
    });
    harness = await RouterTestingHarness.create();
    scene = TestBed.inject(SceneStore);
    place = TestBed.inject(Place);
  });

  afterEach(() => localStorage.clear());

  const go = async (address: string) => {
    await harness.navigateByUrl(address);
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;

  it('asks for the street before the hall', async () => {
    await go('/');

    expect(place.now()).toEqual({ at: 'entrance' });
    expect(page().querySelector('h1')?.textContent.replaceAll('\u00a0', ' ')).toBe(
      'Walk in, pick a car, make it yours.',
    );
  });

  it('says what is special about this showroom, who made it, and where to read how it works', async () => {
    await go('/');
    const words = (selector: string) =>
      page().querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();

    expect(words('.idea')).toBe(
      'Five cars stand in a 3D hall. Every paint, rim and price in it is a row in a database.',
    );
    expect(words('.maker')).toBe(
      'Made by Christian Canlas, .NET and Angular developer. How it works',
    );
    page().querySelector<HTMLAnchorElement>('.maker a')?.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/about');
  });

  it('says below its button how much of the hall has come, as long as somebody waits for it', async () => {
    const line = () =>
      [...page().querySelectorAll('a.button ~ app-loading-screen span')].map(
        ({ textContent }) => textContent,
      );
    await go('/');
    scene.showProgress({ loaded: 512_345, total: 812_345 });
    await harness.fixture.whenStable();
    const loading = line();

    scene.letWait(false);
    await harness.fixture.whenStable();

    expect(loading).toEqual(['Loading the hall', '0.5 of 0.8 MB']);
    expect(line()).toEqual([]);
  });

  it('leads into the doorway of the hall, wherever the visitor left it', async () => {
    await go('/hall');
    place.standAt(3);
    await go('/');

    page().querySelector<HTMLAnchorElement>('a.button')?.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/hall');
    expect(place.now()).toEqual({ at: 'hall', position: 0 });
  });

  it('asks for no street any more when a page without the hall opens', async () => {
    await go('/');

    await go('/credits');

    expect(place.now()).toBeNull();
  });
});
