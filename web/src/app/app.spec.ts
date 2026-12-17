import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('shows the name of the project, what it is and the status line', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const app = TestBed.createComponent(App);
    await app.whenStable();
    const page = app.nativeElement as HTMLElement;

    expect(page.querySelector('h1')?.textContent).toBe('Shorthall');
    expect(page.textContent).toContain('3D car showroom');
    expect(page.querySelector('app-status-line dl')).not.toBeNull();
  });
});
