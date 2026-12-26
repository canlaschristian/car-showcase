import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { WayUp } from './way-up';

@Component({ template: '' })
class Page {}

describe('WayUp', () => {
  let router: Router;
  let location: Location;
  let way: WayUp;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Page }])],
    });
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    way = TestBed.inject(WayUp);
    router.initialNavigation();
  });

  /** The browser goes back or forward, and the page follows a moment later. */
  const moved = async (move: () => void) => {
    const there = new Promise<void>((resolve) => {
      const heard = router.events.subscribe((event) => {
        if (event.constructor.name === 'NavigationEnd') {
          heard.unsubscribe();
          resolve();
        }
      });
    });
    move();
    await there;
  };
  /** How often Back leads to another place before the visitor is at this address. */
  const stepsBackTo = async (address: string) => {
    for (let steps = 1; steps < 10; steps++) {
      await moved(() => location.back());
      if (router.url === address) {
        return steps;
      }
    }
    return null;
  };

  it('goes back in the history when the hall is the page that the visitor came from', async () => {
    await router.navigateByUrl('/');
    await router.navigateByUrl('/hall');
    await router.navigateByUrl('/cars/a');

    await moved(() => way.go('/hall'));

    expect(router.url).toBe('/hall');
    // Otherwise Back would walk to and fro between the hall and the car.
    expect(await stepsBackTo('/')).toBe(1);
  });

  it('adds a step when the visitor came from another car, or from outside the site', async () => {
    await router.navigateByUrl('/hall');
    await router.navigateByUrl('/cars/a');
    await router.navigateByUrl('/cars/b');

    await moved(() => way.go('/hall'));

    expect(router.url).toBe('/hall');
    expect(await stepsBackTo('/cars/b')).toBe(1);
  });

  it('knows the way also after a change of the address that adds no step, such as another view', async () => {
    await router.navigateByUrl('/');
    await router.navigateByUrl('/hall?a=1');
    await router.navigateByUrl('/cars/a/configure');
    await router.navigateByUrl('/cars/a/configure?v=side', { replaceUrl: true });
    await router.navigateByUrl('/cars/a/configure?v=rear', { replaceUrl: true });

    await moved(() => way.go('/hall'));

    expect(router.url).toBe('/hall?a=1');
    expect(await stepsBackTo('/')).toBe(1);
  });

  it('knows the way of every step of the history, also after Back and Forward', async () => {
    await router.navigateByUrl('/');
    await router.navigateByUrl('/hall');
    await router.navigateByUrl('/cars/a');
    await router.navigateByUrl('/cars/b');
    await moved(() => location.back());
    expect(router.url).toBe('/cars/a');

    await moved(() => way.go('/hall'));

    expect(router.url).toBe('/hall');
    expect(await stepsBackTo('/')).toBe(1);
  });

  it('leaves alone what the router keeps with a step', async () => {
    await router.navigateByUrl('/hall');
    await router.navigateByUrl('/cars/a', { state: { more: 'of it' } });

    expect(location.getState()).toMatchObject({ more: 'of it', navigationId: expect.any(Number) });
  });
});
