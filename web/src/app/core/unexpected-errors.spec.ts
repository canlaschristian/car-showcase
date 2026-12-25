import { Component, ErrorHandler } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  withComponentInputBinding,
  withNavigationErrorHandler,
} from '@angular/router';
import { NEVER, of } from 'rxjs';
import { NullShowroom } from '../../showroom/null-showroom';
import { App } from '../app';
import { routes, toNotFound } from '../app.routes';
import { catalogue } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { Reload } from './reload';
import { START_ENGINE } from './showroom-engine';
import { UnexpectedErrors } from './unexpected-errors';

/** A page with a mistake that keeps Angular from drawing it to its end, however often it tries. */
@Component({
  template: `<h1>Options</h1>
    <p>{{ options().length }} for this car</p>`,
})
class Mistaken {
  protected options(): string[] {
    throw new TypeError("Cannot read properties of undefined (reading 'length')");
  }
}

/** A page whose mistake comes before there is anything to draw. */
@Component({ template: `<h1>Rims</h1>` })
class MistakenFromTheStart {
  constructor() {
    throw new TypeError("Cannot read properties of undefined (reading 'rims')");
  }
}

describe('an error that nobody expected', () => {
  let app: ComponentFixture<App>;
  let reloads: number;
  /** What comes when the page asks for its cars. */
  let load: CatalogueRepository['load'];
  const heard = vi.spyOn(console, 'error');

  beforeEach(() => {
    localStorage.clear();
    reloads = 0;
    load = () => of(catalogue);
    heard.mockReset().mockReturnValue(undefined);
  });

  afterAll(() => {
    localStorage.clear();
    heard.mockRestore();
  });

  const open = async (address: string) => {
    TestBed.configureTestingModule({
      // As in a browser: the errors go to the page, and not to the test.
      rethrowApplicationErrors: false,
      providers: [
        provideRouter(
          [
            { path: 'options', component: Mistaken },
            { path: 'rims', component: MistakenFromTheStart },
            ...routes,
          ],
          withComponentInputBinding(),
          withNavigationErrorHandler(toNotFound),
        ),
        { provide: ErrorHandler, useExisting: UnexpectedErrors },
        { provide: CatalogueRepository, useValue: { load: () => load(), latest: () => NEVER } },
        { provide: START_ENGINE, useValue: () => Promise.resolve(new NullShowroom()) },
        { provide: Reload, useValue: { now: () => reloads++ } },
      ],
    });
    app = TestBed.createComponent(App);
    await go(address);
  };
  /** As the first address of a page and a click on a link do: an error on the way goes to the page. */
  const go = (address: string) =>
    TestBed.inject(Router)
      .navigateByUrl(address)
      .catch((error: unknown) => TestBed.inject(ErrorHandler).handleError(error));
  const page = () => app.nativeElement as HTMLElement;
  /** What the page says about it, and what it offers. */
  const says = () =>
    [...(page().querySelector('[role=alert]')?.childNodes ?? [])]
      .map(({ textContent }) => textContent?.trim())
      .filter(Boolean);
  const sentence = ['Something went wrong.', 'Reload the page', 'Go to the hall'];
  /** An error somewhere else, and the round of drawing after it, which finds the page whole. */
  const failsElsewhere = async () => {
    const { stuck } = TestBed.inject(UnexpectedErrors);
    TestBed.inject(ErrorHandler).handleError(new Error('of a program that the browser has added'));
    await Promise.resolve();
    expect(stuck()).toBe(true);
    await vi.waitFor(() => expect(stuck()).toBe(false));
  };

  it.each([
    ['keeps a page from being drawn to its end', '/options'],
    ['leaves no page at all', '/rims'],
  ])('is said when it %s, with two ways on', async (_, address) => {
    await open(address);

    await vi.waitFor(() => expect(says()).toEqual(sentence));

    expect(page().querySelector('[role=alert] a')?.getAttribute('href')).toBe('/hall');
    page().querySelector<HTMLElement>('[role=alert] button')?.click();
    expect(reloads).toBe(1);
  });

  it('stays in the console, for whoever looks for its cause', async () => {
    await open('/options');

    await vi.waitFor(() =>
      expect(heard).toHaveBeenCalledWith('ERROR', expect.any(TypeError) as TypeError),
    );
  });

  it('is handed on to whoever listens, whether the page says so or not', async () => {
    const listened: string[] = [];
    await open('/about');
    TestBed.inject(UnexpectedErrors).heard.subscribe((error) => listened.push(String(error)));

    await failsElsewhere();
    await go('/rims');

    expect(listened).toEqual([
      'Error: of a program that the browser has added',
      "TypeError: Cannot read properties of undefined (reading 'rims')",
    ]);
  });

  it('is not said on a page that still stands, because a browser can add programs with mistakes of their own', async () => {
    await open('/about');

    await failsElsewhere();

    expect(says()).toEqual([]);
  });

  it('is not said either while a page of a car is empty because the cars are still on their way', async () => {
    load = () => NEVER;
    await open('/cars/bmw-m3-1986');
    expect(page().querySelector('h1')).toBeNull();

    await failsElsewhere();

    expect(says()).toEqual([]);
  });

  it.each(['/options', '/rims'])('is over on the next page after %s', async (address) => {
    await open(address);
    await vi.waitFor(() => expect(says()).toEqual(sentence));

    await go('/credits');

    await vi.waitFor(() => expect(says()).toEqual([]));
    expect(page().querySelector('h1')?.textContent).toBe('Credits');
  });
});

describe('an address that the router cannot read', () => {
  it('leads to the page for an unknown address', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withNavigationErrorHandler(toNotFound)),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
      ],
    });
    const app = TestBed.createComponent(App);

    // Brackets name a second place on a page, and this site has only one.
    await TestBed.inject(Router).navigateByUrl('/hall(menu:cars)');
    await app.whenStable();

    const page = app.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('There is nothing at this address');
  });
});
