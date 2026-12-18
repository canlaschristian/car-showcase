import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../app.routes';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { SceneStore } from '../../data/scene-store';

describe('Hall', () => {
  let harness: RouterTestingHarness;
  let scene: SceneStore;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
      ],
    });
    harness = await RouterTestingHarness.create();
    scene = TestBed.inject(SceneStore);
  });

  const go = async (address: string) => {
    await harness.navigateByUrl(address);
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;

  it('asks for the hall, and starts in the doorway', async () => {
    await go('/hall');

    expect(scene.destination()).toEqual({ at: 'hall', position: 0 });
    expect(TestBed.inject(Title).getTitle()).toBe('The hall · Longhall');
    expect(page().querySelector('h1')?.textContent).toBe('The hall');
  });

  it('comes back to where the visitor left the hall', async () => {
    await go('/hall');
    scene.hallPosition.set(2);

    await go('/');
    await go('/hall');

    expect(scene.destination()).toEqual({ at: 'hall', position: 2 });
  });

  it('asks for no hall any more when another page opens', async () => {
    await go('/hall');

    await go('/');

    expect(scene.destination()).toBeNull();
  });

  it('leads back to the list of cars', async () => {
    await go('/hall');

    const link = page().querySelector('a');
    expect(link?.textContent.trim()).toBe('All cars');
    expect(link?.getAttribute('href')).toBe('/');
  });
});
