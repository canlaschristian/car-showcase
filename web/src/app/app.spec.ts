import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { PAGE_COMMIT } from './data/page-commit';

describe('App', () => {
  const minute = 60_000;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const open = () => {
    const app = TestBed.createComponent(App);
    app.detectChanges();
    return app.nativeElement as HTMLElement;
  };

  it('shows the name of the project, what it is and which version is live', () => {
    const page = open();

    expect(page.querySelector('h1')?.textContent).toBe('Longhall');
    expect(page.textContent).toContain('3D car showroom');
    expect(page.textContent).toContain('3ff66f4');
  });

  it('never asks the API, because every call could wake the free database', () => {
    open();
    vi.advanceTimersByTime(60 * minute);

    const calls = TestBed.inject(HttpTestingController).match(() => true);
    expect(calls.map(({ request }) => request.url)).toEqual([]);
  });
});
