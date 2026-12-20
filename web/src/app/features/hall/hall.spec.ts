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

  it('comes back to where the visitor stood in the hall, not to where the needle went with them', async () => {
    await go('/hall');
    scene.standingInHall.set(2);
    scene.hallPosition.set(4);

    await go('/credits');
    await go('/hall');

    expect(scene.destination()).toEqual({ at: 'hall', position: 2 });
  });

  it('asks for no hall any more when another page opens', async () => {
    await go('/hall');

    await go('/credits');

    expect(scene.destination()).toBeNull();
  });

  it('shows the dial with every car, each leading to its page', async () => {
    await go('/hall');

    const links = [...page().querySelectorAll('app-dial a')];
    expect(links.map((link) => link.textContent.trim())).toEqual([
      'Porsche 911 Turbo',
      'BMW M3',
      'Mazda RX-7',
    ]);
    expect(links[1].getAttribute('href')).toBe('/cars/bmw-m3-1986');
  });
});
