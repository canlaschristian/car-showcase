import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import {
  Camera,
  HalfFloatType,
  NoToneMapping,
  PMREMGenerator,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { DrawingSize } from './drawing-size';

/**
 * Puts the picture on the canvas. The real one uses the graphics card through WebGL. Tests that run without
 * a browser use one that only counts.
 */
export interface Painter {
  resize(size: DrawingSize): void;
  /** Whether very bright things get a glow around them. Off on Low, where it costs too much. */
  setBloom(on: boolean): void;
  /** Draws a picture. The painter always draws the same scene through the same camera. */
  paint(scene: Scene, camera: Camera): void;
  /**
   * Makes the picture that lights the hall or a car (an environment map). In Three.js a glowing shape lights
   * nothing around it. So the lamps are drawn once in all directions, as seen from one point, and every
   * surface then mirrors that picture, sharply or blurred, as its material says.
   *
   * @param lamps A scene with nothing but lamps in it.
   * @param from The point from which they are seen.
   */
  makeLight(lamps: Scene, from: Vector3): Light;
  /** How many shapes and pictures the graphics card holds at this moment. */
  memory(): { geometries: number; textures: number };
  dispose(): void;
}

/** A picture of lamps, ready to light surfaces. It holds memory on the graphics card until it is disposed. */
export interface Light {
  texture: Texture;
  dispose(): void;
}

/** The settings of section 2.4 of PLAN.md, which worked in the test page. */
const BLOOM = {
  mipmapBlur: true,
  // Only what is brighter than white glows: the lamps, and nothing else.
  luminanceThreshold: 1,
  luminanceSmoothing: 0.15,
  intensity: 0.8,
  radius: 0.65,
};

export function webglPainter(canvas: HTMLCanvasElement): Painter {
  // No smoothing, depth or stencil on the canvas itself: the picture is drawn into the buffers of the
  // composer, which have their own, and only the last pass draws on the canvas.
  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    stencil: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  // The last pass does the tone mapping, so that bloom still sees how bright each pixel really is.
  renderer.toneMapping = NoToneMapping;
  // Half floats keep brightness above 1, which bloom needs. 4 samples smooth the edges.
  const composer = new EffectComposer(renderer, {
    frameBufferType: HalfFloatType,
    multisampling: 4,
  });

  let bloom = true;
  /** The pass that finishes the picture, and whether it has bloom. Made with the first picture. */
  let last: { pass: EffectPass; bloom: boolean } | null = null;
  /** Made with the first light. The first use takes about a quarter of a second, so it happens while loading. */
  let lightMaker: PMREMGenerator | null = null;

  const finish = (camera: Camera): EffectPass => {
    // Tone mapping turns brightness above 1 into colours a screen can show, and dark colours much darker.
    const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    const pass = bloom
      ? new EffectPass(camera, new BloomEffect(BLOOM), toneMapping)
      : new EffectPass(camera, toneMapping);
    // Otherwise dark gradients show steps.
    pass.dithering = true;
    return pass;
  };

  return {
    resize({ width, height, pixelRatio }) {
      renderer.setPixelRatio(pixelRatio);
      // "false": the page decides how large the canvas is shown. Only the number of pixels is set here.
      composer.setSize(width, height, false);
    },
    setBloom(on) {
      bloom = on;
    },
    paint(scene, camera) {
      if (!last) {
        composer.addPass(new RenderPass(scene, camera));
      }
      if (last?.bloom !== bloom) {
        // A new level: the old last pass gives its memory back before the new one is made.
        if (last) {
          composer.removePass(last.pass);
          last.pass.dispose();
        }
        last = { pass: finish(camera), bloom };
        composer.addPass(last.pass);
      }
      composer.render();
    },
    makeLight(lamps, from) {
      lightMaker ??= new PMREMGenerator(renderer);
      // No extra blur, everything from 10 cm to 100 m, and 256 pixels along each side of the picture.
      const made = lightMaker.fromScene(lamps, 0, 0.1, 100, { size: 256, position: from });
      return { texture: made.texture, dispose: () => made.dispose() };
    },
    memory: () => ({ ...renderer.info.memory }),
    dispose() {
      composer.dispose();
      lightMaker?.dispose();
      renderer.dispose();
    },
  };
}
