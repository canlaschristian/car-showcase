import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { catalogue } from './data/catalogue.testing';
import { CatalogueRepository } from './data/catalogue-repository';
import { PAGE_COMMIT } from './data/page-commit';

describe('App', () => {
  const load = vi.fn();

  beforeEach(() => load.mockReset().mockReturnValue(of(catalogue)));

  const open = async (address: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: CatalogueRepository, useValue: { load } },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
      ],
    });
    const app = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(address);
    await app.whenStable();
    settled = () => app.whenStable();
    return app.nativeElement as HTMLElement;
  };
  let settled: () => Promise<unknown>;

  it('opens with the name of the project and the list of cars', async () => {
    const page = await open('/');

    expect(page.querySelector('h1')?.textContent).toBe('Longhall');
    expect(page.textContent).toContain('3D car showroom');
    expect(page.textContent).toContain('BMW M3');
  });

  it('says on every page who is behind it, and which version is live', async () => {
    const footer = (await open('/')).querySelector('footer');

    expect(footer?.textContent).toContain('non-commercial');
    expect(footer?.textContent).toContain('not affiliated with or endorsed by any car maker');
    expect(footer?.textContent).toContain('Prices are invented');
    expect(footer?.querySelector('a')?.href).toBe(
      'https://github.com/canlaschristian/car-showcase/issues',
    );
    expect(footer?.textContent).toContain('3ff66f4');
  });

  it('says when the cars did not load, and tries again on a click', async () => {
    load.mockReturnValueOnce(throwError(() => new Error('no network')));
    const page = await open('/');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('The cars did not load.');

    page.querySelector('button')?.click();
    await settled();

    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(page.textContent).toContain('BMW M3');
  });

  it('leads back from an address that does not exist', async () => {
    const page = await open('/garage');

    expect(page.textContent).toContain('There is nothing at this address.');
    expect(page.querySelector('main a')?.getAttribute('href')).toBe('/');
  });
});
