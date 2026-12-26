import { InjectionToken } from '@angular/core';
import { Quality, ShowroomEngine } from '../../showroom/contract';

/**
 * Makes the engine for a canvas: on a quality level that it keeps, or on one where it starts to look for the right one,
 * and measuring the frames for the ?perf panel if asked to. The answer is empty when this browser cannot draw 3D. It
 * fails with EngineDidNotStart when the engine cannot start, and with any other error when its program did not come.
 */
export type StartEngine = (
  canvas: HTMLCanvasElement,
  start: {
    quality?: Quality;
    startOn?: Quality;
    measure?: boolean;
  },
) => Promise<ShowroomEngine | null>;

/**
 * The program of the engine has come, but it cannot start here, as when the browser refuses the canvas its way to the
 * graphics card. Fetched again, it would end the same way.
 */
export class EngineDidNotStart extends Error {
  constructor(cause: unknown) {
    super(`${cause}`, { cause });
  }
}

export const START_ENGINE = new InjectionToken<StartEngine>('START_ENGINE', {
  providedIn: 'root',
  factory: () => async (canvas, start) => {
    if (!canDraw()) {
      return null;
    }
    // Three.js is by far the largest part of the page. Asked for here, it is a file of its own
    // that the browser fetches only when a page shows the hall.
    const { ThreeShowroom } = await import('../../showroom/three-showroom');
    try {
      return new ThreeShowroom(canvas, start);
    } catch (cause) {
      throw new EngineDidNotStart(cause);
    }
  },
});

/** WebGL 2 is the way to the graphics card. Asked on a canvas of its own, because a canvas keeps its first answer. */
function canDraw(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  // Given back at once, because a browser allows only a few at a time.
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}
