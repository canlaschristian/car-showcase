import { InjectionToken } from '@angular/core';
import { Quality, ShowroomEngine } from '../../showroom/contract';

/**
 * Makes the engine for a canvas, on a quality level, and measuring the frames for the ?perf panel if asked to.
 * The answer is empty when this browser cannot draw 3D.
 */
export type StartEngine = (
  canvas: HTMLCanvasElement,
  start: {
    quality?: Quality;
    measure?: boolean;
    /**
     * A hall to try, by the name of its folder below /models/hall/designs/. The engine loads the hall of the
     * site for a name that is not one of small letters, digits and dashes. Temporary, for the design round of
     * milestone 4: task 7 removes it.
     */
    design?: string;
    /** A floor to try instead of the polished one. Temporary as well. */
    floor?: 'matte' | 'cars';
  },
) => Promise<ShowroomEngine | null>;

export const START_ENGINE = new InjectionToken<StartEngine>('START_ENGINE', {
  providedIn: 'root',
  factory: () => async (canvas, start) => {
    if (!canDraw()) {
      return null;
    }
    // Three.js is by far the largest part of the page. Asked for here, it is a file of its own
    // that the browser fetches only when a page shows the hall.
    const { ThreeShowroom } = await import('../../showroom/three-showroom');
    return new ThreeShowroom(canvas, start);
  },
});

/** WebGL 2 is the way to the graphics card. Asked on a canvas of its own, because a canvas keeps its first answer. */
function canDraw(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  // Given back at once, because a browser allows only a few at a time.
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}
