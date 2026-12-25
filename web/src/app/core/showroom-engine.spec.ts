import { TestBed } from '@angular/core/testing';
import { EngineDidNotStart, START_ENGINE } from './showroom-engine';

describe('START_ENGINE', () => {
  const canvas = document.createElement('canvas');
  const start = () => TestBed.inject(START_ENGINE)(canvas, {});

  afterEach(() => vi.restoreAllMocks());

  /** A browser that gives each canvas what this function says. Three.js names its error in the console as well. */
  const browser = (context: (canvas: HTMLCanvasElement) => object | null) => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return context(this) as null;
    });
  };

  it('has no engine for a browser that cannot draw in 3D', async () => {
    browser(() => null);

    expect(await start()).toBeNull();
  });

  it('says that the engine did not start, and why, when the browser refuses the canvas of the page', async () => {
    browser((asked) => (asked === canvas ? null : { getExtension: () => null }));

    const failure = await start().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(EngineDidNotStart);
    expect((failure as EngineDidNotStart).message).toContain('Error creating WebGL context.');
  });
});
