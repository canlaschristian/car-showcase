import { Camera, Scene, WebGLRenderer } from 'three';
import { DrawingSize } from './drawing-size';

/**
 * Puts the picture on the canvas. The real one uses the graphics card through WebGL. Tests that run without
 * a browser use one that only counts.
 */
export interface Painter {
  resize(size: DrawingSize): void;
  paint(scene: Scene, camera: Camera): void;
  /** How many shapes and pictures the graphics card holds at this moment. */
  memory(): { geometries: number; textures: number };
  dispose(): void;
}

export function webglPainter(canvas: HTMLCanvasElement): Painter {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  return {
    resize({ width, height, pixelRatio }) {
      renderer.setPixelRatio(pixelRatio);
      // "false": the page decides how large the canvas is shown. Only the number of pixels is set here.
      renderer.setSize(width, height, false);
    },
    paint: (scene, camera) => renderer.render(scene, camera),
    memory: () => ({ ...renderer.info.memory }),
    dispose: () => renderer.dispose(),
  };
}
