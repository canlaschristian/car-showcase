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

describe('CarPage', () => {
  let harness: RouterTestingHarness;
  let scene: SceneStore;
  let router: Router;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
        // The counter shows its number at once, so the test need not wait for it.
        { provide: PREFERS_REDUCED_MOTION, useValue: signal(true) },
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
  const link = (name: string) =>
    [...page().querySelectorAll('a')].find((anchor) => words(anchor)?.startsWith(name));
  const press = async (
    key: string,
    more: KeyboardEventInit = {},
    target: Element = document.body,
  ) => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }),
    );
    await harness.fixture.whenStable();
  };

  it('stops the camera at the car in its first view, the three-quarter view', async () => {
    await go('/cars/bmw-m3-1986');

    expect(scene.destination()).toEqual({
      at: 'car',
      slug: 'bmw-m3-1986',
      view: viewOf(catalogue.cars[1], 'three-quarter'),
    });
    expect(TestBed.inject(Title).getTitle()).toBe('BMW M3 · Longhall');
  });

  it('shows the maker, the power counting up, three figures and Configure', async () => {
    await go('/cars/bmw-m3-1986');

    expect(words(page().querySelector('h1'))).toBe('BMW M3');
    expect(words(page().querySelector('app-rolling-counter .for-screen-readers'))).toBe('260 PS');
    expect(
      [...page().querySelectorAll('dl div')].map(
        (figure) => `${words(figure.querySelector('dt'))}: ${words(figure.querySelector('dd'))}`,
      ),
    ).toEqual(['0 to 100 km/h: 5.5 s', 'Top speed: 250 km/h', 'Weight: 1,140 kg']);
    expect(link('Configure')?.getAttribute('href')).toBe('/cars/bmw-m3-1986/configure');
  });

  it('leads to the cars before and after it, and back to the hall', async () => {
    await go('/cars/bmw-m3-1986');

    expect(page().querySelector('a[rel=prev]')?.getAttribute('href')).toBe(
      '/cars/porsche-911-turbo-1975',
    );
    expect(page().querySelector('a[rel=next]')?.getAttribute('href')).toBe('/cars/mazda-rx7-1992');
    expect(link('Back to the hall')?.getAttribute('href')).toBe('/hall');
  });

  /** One of the two links to the neighbouring cars. */
  const way = (rel: 'prev' | 'next') => page().querySelector<HTMLElement>(`a[rel=${rel}]`)!;

  it('has no previous car at the start of the hall, and no next one at its end', async () => {
    const facts = (link: HTMLElement) => ({
      words: words(link),
      leadsTo: link.getAttribute('href'),
      role: link.getAttribute('role'),
      disabled: link.getAttribute('aria-disabled'),
      keyboard: link.tabIndex,
    });
    const without = { leadsTo: null, role: 'link', disabled: 'true', keyboard: 0 };

    await go('/cars/porsche-911-turbo-1975');
    expect(facts(way('prev'))).toEqual({ words: 'Previous car', ...without });
    expect(way('next').getAttribute('aria-disabled')).toBeNull();

    await go('/cars/mazda-rx7-1992');
    expect(facts(way('next'))).toEqual({ words: 'Next car', ...without });
    expect(way('prev').getAttribute('aria-disabled')).toBeNull();
  });

  it('leaves the focus on the way that the visitor took, also where it ends', async () => {
    await go('/cars/bmw-m3-1986');
    const previous = way('prev');
    previous.focus();

    await go('/cars/porsche-911-turbo-1975');

    expect(document.activeElement).toBe(previous);
  });

  it('shows the dial of the hall, with every car on it', async () => {
    await go('/cars/bmw-m3-1986');

    expect([...page().querySelectorAll('app-dial a')].map(words)).toEqual([
      'Porsche 911 Turbo',
      'BMW M3',
      'Mazda RX-7',
    ]);
  });

  it('goes to the neighbouring car with the arrow keys, and back to the hall with Escape', async () => {
    await go('/cars/bmw-m3-1986');
    const visited: string[] = [];

    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'Escape']) {
      await press(key);
      visited.push(router.url);
    }

    expect(visited).toEqual([
      '/cars/mazda-rx7-1992',
      '/cars/bmw-m3-1986',
      '/cars/mazda-rx7-1992',
      '/cars/bmw-m3-1986',
      '/cars/porsche-911-turbo-1975',
      '/hall',
    ]);
  });

  it('stays at the end of the hall when there is no car after it', async () => {
    await go('/cars/mazda-rx7-1992');

    await press('ArrowRight');

    expect(router.url).toBe('/cars/mazda-rx7-1992');
  });

  it('leaves the arrow keys to a field that has the focus, and to the browser with Alt', async () => {
    await go('/cars/bmw-m3-1986');
    const field = document.createElement('input');
    document.body.append(field);

    await press('ArrowRight', {}, field);
    await press('ArrowLeft', { altKey: true });
    field.remove();

    expect(router.url).toBe('/cars/bmw-m3-1986');
  });

  it('says so for a car that is not in the showroom, and asks for no place in the hall', async () => {
    await go('/cars/lada-niva-1977');

    expect(words(page().querySelector('h1'))).toBe('This car is not in the showroom');
    expect(TestBed.inject(Title).getTitle()).toBe('No such car · Longhall');
    expect(scene.destination()).toBeNull();
  });

  it('asks for no car any more when another page opens', async () => {
    await go('/cars/bmw-m3-1986');

    await go('/credits');

    expect(scene.destination()).toBeNull();
  });
});
