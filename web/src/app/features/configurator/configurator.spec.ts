import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../app.routes';
import { PREFERS_REDUCED_MOTION } from '../../core/reduced-motion';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { SceneStore } from '../../data/scene-store';
import { viewOf } from '../../data/views';

describe('Configurator', () => {
  let harness: RouterTestingHarness;
  let scene: SceneStore;
  let router: Router;
  const [, bmw] = catalogue.cars;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
        { provide: PREFERS_REDUCED_MOTION, useValue: signal(false) },
      ],
    });
    harness = await RouterTestingHarness.create();
    scene = TestBed.inject(SceneStore);
    router = TestBed.inject(Router);
  });

  const go = async (address: string) => {
    await harness.navigateByUrl(address);
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const views = () => [...page().querySelectorAll<HTMLButtonElement>('[aria-label=Views] button')];
  const view = (label: string) => views().find((button) => words(button) === label);
  const click = async (element: HTMLElement | undefined) => {
    element?.click();
    await harness.fixture.whenStable();
  };
  const press = async (key: string) => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    await harness.fixture.whenStable();
  };

  it('stops the camera at the car in the view that the address names', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');

    expect(scene.destination()).toEqual({
      at: 'configure',
      slug: 'bmw-m3-1986',
      view: viewOf(bmw, 'side'),
    });
    expect(TestBed.inject(Title).getTitle()).toBe('Configure the BMW M3 · Longhall');
  });

  it('starts in the first view when the address names none, or one that the car does not have', async () => {
    await go('/cars/bmw-m3-1986/configure');
    const none = scene.destination();
    await go('/cars/bmw-m3-1986/configure?v=underneath');

    expect(none).toEqual({
      at: 'configure',
      slug: 'bmw-m3-1986',
      view: viewOf(bmw, 'three-quarter'),
    });
    expect(scene.destination()).toEqual(none);
  });

  it('shows only the buttons of the views until milestone 7, and marks the view that it shows', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');

    expect(views().map(words)).toEqual(['Three-quarter', 'Front', 'Side', 'Rear', 'Top']);
    expect(
      views()
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map(words),
    ).toEqual(['Side']);
  });

  it('changes the view in the address, without a new step in the history', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');
    const navigate = vi.spyOn(router, 'navigate');

    await click(view('Front'));

    expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=front');
    expect(navigate.mock.calls[0][1]).toEqual(expect.objectContaining({ replaceUrl: true }));
  });

  it('takes the camera back to the view when its button is pressed again', async () => {
    await go('/cars/bmw-m3-1986/configure?v=side');
    const before = scene.viewPresses();

    await click(view('Side'));

    expect(scene.viewPresses()).toBe(before + 1);
    expect(router.url).toBe('/cars/bmw-m3-1986/configure?v=side');
  });

  it('chooses the views with the keys 1 to 5', async () => {
    await go('/cars/bmw-m3-1986/configure');
    const visited: string[] = [];

    for (const key of ['2', '5', '1']) {
      await press(key);
      visited.push(router.url);
    }

    expect(visited).toEqual([
      '/cars/bmw-m3-1986/configure?v=front',
      '/cars/bmw-m3-1986/configure?v=top',
      '/cars/bmw-m3-1986/configure?v=three-quarter',
    ]);
  });

  it('opens the configurator of the neighbouring car in the same view, also with the arrow keys', async () => {
    await go('/cars/bmw-m3-1986/configure?v=rear');

    expect(page().querySelector('a[rel=next]')?.getAttribute('href')).toBe(
      '/cars/mazda-rx7-1992/configure?v=rear',
    );
    await press('ArrowLeft');

    expect(router.url).toBe('/cars/porsche-911-turbo-1975/configure?v=rear');
    expect(page().querySelector('a[rel=prev]')).toBeNull();
    expect(words(page().querySelector('[aria-disabled=true]'))).toBe('Previous car');
  });

  it('goes back to the car with Escape, and with its link', async () => {
    await go('/cars/bmw-m3-1986/configure?v=rear');
    const back = [...page().querySelectorAll('a')].find(
      (anchor) => words(anchor) === 'Back to the car',
    );

    await press('Escape');

    expect(back?.getAttribute('href')).toBe('/cars/bmw-m3-1986');
    expect(router.url).toBe('/cars/bmw-m3-1986');
  });

  it('says so for a car that is not in the showroom, also behind an old share link', async () => {
    await go('/cars/lada-niva-1977/configure?v=side&o=paint-signal-red');

    expect(words(page().querySelector('h1'))).toBe('This car is not in the showroom.');
    expect(scene.destination()).toBeNull();
  });
});
