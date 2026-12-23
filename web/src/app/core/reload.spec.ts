import { TestBed } from '@angular/core/testing';
import { Reload } from './reload';

describe('Reload', () => {
  const asked = vi.fn<typeof fetch>();
  const program = document.createElement('script');

  beforeEach(() => {
    program.type = 'module';
    program.src = '/main-OLD.js';
    document.head.append(program);
    asked.mockReset();
    vi.stubGlobal('fetch', asked);
  });

  afterEach(() => {
    program.remove();
    vi.unstubAllGlobals();
  });

  const bringsNewer = () => TestBed.inject(Reload).bringsNewer();

  it('brings a newer version when the program of this page is gone from the server', async () => {
    asked.mockResolvedValue(new Response(null, { status: 404 }));

    expect(await bringsNewer()).toBe(true);
    expect(asked).toHaveBeenCalledWith(program.src, { method: 'HEAD', cache: 'no-store' });
  });

  it('brings nothing new while the program is still there', async () => {
    asked.mockResolvedValue(new Response(null, { status: 200 }));

    expect(await bringsNewer()).toBe(false);
  });

  it('brings nothing without a connection, and would take away the page that is there', async () => {
    asked.mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await bringsNewer()).toBe(false);
  });
});
