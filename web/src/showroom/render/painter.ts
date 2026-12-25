import {
  BlendFunction,
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import {
  Camera,
  Color,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoToneMapping,
  Object3D,
  PMREMGenerator,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { StatsProfiler } from 'stats-gl';
import { Work } from './chores';
import { DrawingSize } from './drawing-size';

/**
 * Puts the picture on the canvas. The real one uses the graphics card through WebGL. Tests that run without
 * a browser use one that only counts.
 */
export interface Painter {
  resize(size: DrawingSize): void;
  /** Whether very bright things get a glow around them. Off on Low, where it costs too much. */
  setBloom(on: boolean): void;
  /**
   * How far the camera opens up: every colour of the picture is multiplied by it, after the glow and before the
   * tone mapping, so that the glow follows the lamps.
   */
  setExposure(factor: number): void;
  /** Draws a picture. The painter always draws the same scene through the same camera. */
  paint(scene: Scene, camera: Camera): void;
  /**
   * Makes the picture that lights the hall or a car (an environment map). In Three.js a glowing shape lights
   * nothing around it. So the lamps are drawn once in all directions, as seen from one point, and every
   * surface then mirrors that picture, sharply or blurred, as its material says.
   *
   * @param lamps A scene with nothing but lamps in it. For a hall whose light Blender baked, that hall in its
   *   light.
   * @param from The point from which they are seen.
   */
  makeLight(lamps: Scene, from: Vector3): Light;
  /**
   * Draws a scene once into a picture of its own, which stays until it is disposed: for example, where a car hides
   * its bay's lamps from the floor. The picture starts black and see-through, with nothing in its depth yet, and
   * keeps plain numbers: no colour space and no tone mapping.
   */
  paintPicture(scene: Scene, camera: Camera, width: number, height: number): Picture;
  /**
   * Has the graphics card compile the shaders of these shapes, in pieces and beside the page, as they are drawn in the
   * scene. A shader that was not made when its shape is drawn for the first time holds the whole page.
   */
  compile(shapes: readonly Mesh[], scene: Scene, camera: Camera): Work;
  /**
   * Gets a model ready to be drawn without a stop, in pieces. First the graphics card compiles the shaders of its
   * materials, as they are drawn in the scene, beside the page. Then it gets the model's pictures, and then its shapes,
   * each of which is drawn once into a picture that nobody sees. The first picture of the model would wait for all of
   * that otherwise: a detailed car held a frame for 100 ms.
   *
   * @param model The scene itself, a part of it, or a model that is in no scene yet.
   */
  getReady(model: Object3D, scene: Scene, camera: Camera): Work;
  /** How many shapes and pictures the graphics card holds at this moment. */
  memory(): { geometries: number; textures: number };
  /** From now on the time of the graphics card is measured too. It costs a little, so only the ?perf panel asks. */
  startTiming(): void;
  /** What the last picture took. */
  cost(): PictureCost;
  dispose(): void;
}

/** What a picture takes. */
export interface PictureCost {
  /** All passes of the picture together. */
  drawCalls: number;
  triangles: number;
  /** The graphics card's time for one picture, over the last ones. Empty until it is known, or where it cannot be. */
  graphicsMs: number | null;
}

/** A picture on the graphics card. It holds memory there until it is disposed. */
export interface Picture {
  texture: Texture;
  dispose(): void;
}

/** A picture of lamps, ready to light surfaces. */
export type Light = Picture;

/**
 * The glow of the hall's design (docs/hall-brief.md). The lamps glow as brightly as their light is, hundreds of
 * times brighter than white, so a small share of their light makes the glow, as in the lens of a camera. Only
 * what is brighter than twice white glows before the exposure: the lamps, and no surface, as bake.py checks.
 */
const BLOOM = {
  blendFunction: BlendFunction.ADD,
  mipmapBlur: true,
  luminanceThreshold: 2,
  luminanceSmoothing: 0.5,
  intensity: 0.02,
  radius: 0.85,
};

/** Each pixel is drawn so many times over, which smooths the edges. */
const SAMPLES = 4;
/** A piece of the way to the graphics card holds at least so many pixels of pictures, or corners of triangles. */
const PIECE = { pixels: 500_000, corners: 60_000 };
/** The layer on which a shape is drawn alone. Everything else is on layer 0. */
const ALONE = 31;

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
  // A picture takes several passes, and Three.js would count only the last one. So the counts are reset once
  // for each picture instead, before its first pass (section 3.6 of PLAN.md).
  renderer.info.autoReset = false;
  // Half floats keep brightness above 1, which bloom needs.
  const composer = new EffectComposer(renderer, {
    frameBufferType: HalfFloatType,
    multisampling: SAMPLES,
  });

  let bloom = true;
  /** The pass that finishes the picture, and whether it has bloom. Made with the first picture. */
  let last: { pass: EffectPass; bloom: boolean } | null = null;
  /** Made with the first light. The first use takes about a quarter of a second, so it happens while loading. */
  let lightMaker: PMREMGenerator | null = null;
  /** What the last picture drew. */
  let drawn = { drawCalls: 0, triangles: 0 };
  /** Times the graphics card, once the ?perf panel has asked for it. */
  let timer: StatsProfiler | null = null;
  /**
   * One pixel like those of the composer's buffer, where a model is drawn that nobody shall see yet. Three.js compiles
   * another shader for a buffer than for the canvas, and some graphics cards another one for each kind of buffer: one
   * for anything else would be compiled for nothing.
   */
  let aside: WebGLRenderTarget | null = null;
  /** Lets something draw there, and puts back what was bound before. */
  const drawAside = <T>(draw: () => T): T => {
    aside ??= new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: SAMPLES });
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(aside);
    try {
      return draw();
    } finally {
      renderer.setRenderTarget(before);
    }
  };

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

  const compile = function* (shapes: readonly Mesh[], scene: Scene, camera: Camera): Work {
    /** One shape for each shader: it depends on the material, and on what the shape says at its corners. */
    const looks = new Map<string, Mesh>();
    for (const shape of shapes) {
      for (const material of [shape.material].flat()) {
        looks.set(`${material.id} ${Object.keys(shape.geometry.attributes).join(' ')}`, shape);
      }
    }
    const compiling: Promise<unknown>[] = [];
    for (const shape of looks.values()) {
      compiling.push(drawAside(() => renderer.compileAsync(shape, camera, scene)));
      yield;
    }
    yield Promise.all(compiling);
  };

  return {
    compile,
    resize({ width, height, pixelRatio }) {
      renderer.setPixelRatio(pixelRatio);
      // "false": the page decides how large the canvas is shown. Only the number of pixels is set here.
      composer.setSize(width, height, false);
    },
    setBloom(on) {
      bloom = on;
    },
    setExposure(factor) {
      // The tone mapping pass multiplies by it, as Three.js' own tone mapping does.
      renderer.toneMappingExposure = factor;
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
      renderer.info.reset();
      timer?.begin();
      composer.render();
      timer?.end();
      // Takes in the times of earlier pictures: the graphics card answers a few pictures late.
      timer?.update();
      drawn = { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    makeLight(lamps, from) {
      lightMaker ??= new PMREMGenerator(renderer);
      // No extra blur, everything from 10 cm to 200 m, and 256 pixels along each side of the picture. The sky
      // reaches 130 m around the middle of the hall.
      const made = lightMaker.fromScene(lamps, 0, 0.1, 200, { size: 256, position: from });
      return { texture: made.texture, dispose: () => made.dispose() };
    },
    paintPicture(scene, camera, width, height) {
      const target = new WebGLRenderTarget(width, height, {
        depthBuffer: true,
        stencilBuffer: false,
        generateMipmaps: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        // Without them the edge of a shadow is a saw from close by.
        samples: 4,
      });
      const before = {
        target: renderer.getRenderTarget(),
        colour: renderer.getClearColor(new Color()),
        alpha: renderer.getClearAlpha(),
        autoClear: renderer.autoClear,
      };
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.autoClear = false;
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.autoClear = before.autoClear;
        renderer.setClearColor(before.colour, before.alpha);
        renderer.setRenderTarget(before.target);
      }
      return { texture: target.texture, dispose: () => target.dispose() };
    },
    *getReady(model, scene, camera) {
      const shapes: Mesh[] = [];
      const pictures = new Set<Texture>();
      model.traverseVisible((part) => {
        if (part instanceof Mesh) {
          shapes.push(part);
          for (const material of [part.material].flat()) {
            for (const [name, value] of Object.entries(material)) {
              // The picture of light that it mirrors was made there.
              if (value instanceof Texture && name !== 'envMap') {
                pictures.add(value);
              }
            }
          }
        }
      });
      yield* compile(shapes, scene, camera);
      let pixels = 0;
      for (const picture of pictures) {
        renderer.initTexture(picture);
        const { width, height } = picture.image as { width: number; height: number };
        pixels += width * height;
        if (pixels >= PIECE.pixels) {
          pixels = 0;
          yield;
        }
      }
      // A model that stands in no scene yet is drawn in one of its own, in the same light.
      const alone = model !== scene && !model.parent;
      const shown = alone ? new Scene().add(model) : scene;
      const nobody = new Camera();
      nobody.layers.set(ALONE);
      let corners = 0;
      try {
        for (const shape of shapes) {
          // Between two pieces the scene may have got a new picture of light.
          shown.environment = scene.environment;
          shown.environmentIntensity = scene.environmentIntensity;
          const { frustumCulled } = shape;
          shape.frustumCulled = false;
          shape.layers.enable(ALONE);
          drawAside(() => renderer.render(shown, nobody));
          shape.layers.disable(ALONE);
          shape.frustumCulled = frustumCulled;
          corners += shape.geometry.getIndex()?.count ?? 0;
          if (corners >= PIECE.corners) {
            corners = 0;
            yield;
          }
        }
      } finally {
        if (alone) {
          shown.remove(model);
        }
      }
    },
    memory: () => ({ ...renderer.info.memory }),
    startTiming() {
      // stats-gl comes only now, as a file of its own: no visitor needs it.
      void import('stats-gl').then(async ({ StatsProfiler }) => {
        const profiler = new StatsProfiler({ trackGPU: true });
        await profiler.init(renderer.getContext());
        timer = profiler;
      });
    },
    cost() {
      // Without the browser's timer extension there are no times. Most phones and the browser of the tests lack it.
      const times = timer?.ext ? timer.averageGpu.logs : [];
      // One number for each picture, 0 for one in which no time came back. Their average is the time per picture.
      const graphicsMs =
        times.length > 0 ? times.reduce((sum, time) => sum + time, 0) / times.length : null;
      return { ...drawn, graphicsMs };
    },
    dispose() {
      timer?.dispose();
      aside?.dispose();
      composer.dispose();
      lightMaker?.dispose();
      renderer.dispose();
    },
  };
}
