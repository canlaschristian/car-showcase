import {
  Box3,
  BoxGeometry,
  Camera,
  Color,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderLib,
  ShaderMaterial,
  ShapeGeometry,
  Texture,
  Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  BayCar,
  CarView,
  Destination,
  EngineEvents,
  FileSizes,
  MARKS,
  OptionEffect,
  Quality,
} from './contract';
import { Work } from './render/chores';
import { DrawingSize } from './render/drawing-size';
import { HandClock } from './render/hand-clock.testing';
import { Light, Painter, PictureCost } from './render/painter';
import { WHEELS } from './camera/camera.testing';
import { OPENING } from './camera/opening';
import { DrawSign, SignPattern } from './stage/front-sign';
import {
  ALL_OF_A_CAR,
  madeUpCar,
  madeUpCarOnRims,
  madeUpRim,
  watchFreed,
} from './stage/made-up-car.testing';
import {
  madeUpHall,
  withBayLamps,
  withSky,
  withSpotlights,
  without,
} from './stage/made-up-hall.testing';
import { SMALLEST_NAME } from './stage/name-place';
import { DrawWall, STRIPE_SHARE, WallPattern } from './stage/wall-pattern';
import { ShowroomParts, ThreeShowroom } from './three-showroom';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);

/** What a light wall shows, exactly as its shader gets it: how far it has faded up, its colour, and its looks. */
const shownBy = ({ material: { uniforms } }: Mesh<PlaneGeometry, ShaderMaterial>) => [
  uniforms['open'].value as number,
  ...(uniforms['color'].value as Color).toArray(),
  ...(uniforms['looks'].value as Vector3).toArray(),
];

/** Counts what a real painter would draw with WebGL, which these tests do not have. */
class CountingPainter implements Painter {
  readonly sizes: DrawingSize[] = [];
  /**
   * Every picture that lights the hall: what it showed, seen from where, in which light and how strong, whether
   * it was freed, and which of the shapes it showed were freed since.
   */
  readonly lights: {
    lamps: string[];
    from: number[];
    litBy: Texture | null;
    strength: number;
    texture: Texture;
    freed: boolean;
    freedShapes: string[];
    lampColours: number[];
    /** The size of the name on each light wall that the picture showed. */
    nameScales: number[];
    /** How brightly each of them glowed in it, from 0 to 1, to a tenth. */
    glows: number[];
    /** How far each of them had stepped back behind its car, from 0 to 1. */
    behind: number[];
    /** All that each of them showed in it, exactly. */
    walls: number[][];
  }[] = [];
  /** Every picture painted once, such as the shadows of a car: how large, how many shapes, and whether it was freed. */
  readonly pictures: {
    width: number;
    height: number;
    shapes: number;
    texture: Texture;
    freed: boolean;
  }[] = [];
  painted = 0;
  disposed = 0;
  /** Whether the finished picture gets a glow around very bright things. Empty until it is told. */
  bloom: boolean | null = null;
  /** How far the camera opens up, as the engine last said. Empty until it is told. */
  exposure: number | null = null;
  /** Whether the engine asked to time the graphics card. */
  timing = false;
  /** What every picture costs, as a real painter would measure it. */
  costs: PictureCost = { drawCalls: 0, triangles: 0, graphicsMs: null };
  /** The scene of the last picture. */
  scene: Scene | null = null;
  /** The camera of the last picture. */
  camera: Camera | null = null;
  /** What the last picture showed. */
  view: {
    from: number[];
    looks: number[];
    /** The lens in degrees, as the projection of the camera has it. */
    lens: number;
    /** The meshes that the graphics card would draw. */
    shapes: string[];
    litBy: Texture | null;
    lightStrength: number;
    /** The mirror images in the scene, each of which would draw it a second time. */
    mirrors: number;
  } | null = null;

  resize(size: DrawingSize): void {
    this.sizes.push(size);
  }

  setBloom(on: boolean): void {
    this.bloom = on;
  }

  setExposure(factor: number): void {
    this.exposure = factor;
  }

  paint(scene: Scene, camera: Camera): void {
    this.painted++;
    this.scene = scene;
    this.camera = camera;
    // As WebGLRenderer does with every picture. A click is looked up from where the last picture was seen.
    camera.updateMatrixWorld();
    const shapes: string[] = [];
    scene.traverseVisible((thing) => {
      if (thing instanceof Mesh) shapes.push(thing.name);
    });
    let mirrors = 0;
    scene.traverse((thing) => {
      if (thing instanceof Reflector) mirrors++;
    });
    this.view = {
      from: round(camera.position.toArray()),
      looks: round(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).toArray()),
      lens: round([MathUtils.radToDeg(2 * Math.atan(1 / camera.projectionMatrix.elements[5]))])[0],
      shapes: shapes.sort(),
      litBy: scene.environment,
      lightStrength: scene.environmentIntensity,
      mirrors,
    };
  }

  /** What was made ready early, and the pictures of light, in the order in which they came: names of shapes. */
  readonly early: string[] = [];

  *compile(shapes: readonly Mesh[]): Work {
    this.early.push(`shaders of ${[...new Set(shapes.map(({ name }) => name))].sort().join(', ')}`);
    yield;
  }

  makeLight(lamps: Scene, from: Vector3): Light {
    this.early.push(`picture of ${lamps.children.length > 0 ? 'the hall' : 'nothing'}`);
    if (lamps.children.length === 0) {
      return { texture: new Texture(), dispose: () => undefined };
    }
    const bank = lamps.getObjectByName('Lamps') as Mesh | undefined;
    const walls = lamps.children.filter(
      (shown): shown is Mesh<PlaneGeometry, ShaderMaterial> => shown.name === 'Light_Wall',
    );
    const made = {
      lamps: lamps.children.map((lamp) => lamp.name).sort(),
      from: round(from.toArray()),
      // How bright each corner of the lamps is while the picture is made.
      lampColours: Array.from(bank?.geometry.getAttribute('color').array ?? []),
      litBy: lamps.environment,
      strength: lamps.environmentIntensity,
      texture: new Texture(),
      freed: false,
      freedShapes: [] as string[],
      nameScales: walls.map((wall) => wall.material.uniforms['nameScale'].value as number),
      glows: walls.map(
        (wall) => Math.round((wall.material.uniforms['open'].value as number) * 10) / 10,
      ),
      behind: walls.map((wall) => wall.material.uniforms['behind'].value as number),
      walls: walls.map(shownBy),
    };
    for (const shown of lamps.children) {
      if (shown instanceof Mesh) {
        shown.geometry.addEventListener('dispose', () => made.freedShapes.push(shown.name));
      }
    }
    this.lights.push(made);
    return { texture: made.texture, dispose: () => (made.freed = true) };
  }

  paintPicture(scene: Scene, _camera: Camera, width: number, height: number): Light {
    let shapes = 0;
    scene.traverse((thing) => {
      if (thing instanceof Mesh) shapes++;
    });
    const made = { width, height, shapes, texture: new Texture(), freed: false };
    this.pictures.push(made);
    return { texture: made.texture, dispose: () => (made.freed = true) };
  }

  /**
   * Every model that was made ready to be drawn, or begun, with the scene and the camera it is drawn with, and the files
   * of cars in it: a hidden one is not made ready.
   */
  readonly prepared: { model: Object3D; scene: Scene; camera: Camera; cars: string[] }[] = [];
  /** How many pieces that takes for a model, and how many of all models are done. */
  pieces = 1;
  piecesDone = 0;

  *getReady(model: Object3D, scene: Scene, camera: Camera): Work {
    const cars: string[] = [];
    model.traverseVisible(({ name }) => {
      if (name.endsWith('.glb')) cars.push(name);
    });
    this.prepared.push({ model, scene, camera, cars: cars.sort() });
    for (let piece = 0; piece < this.pieces; piece++) {
      this.piecesDone++;
      yield;
    }
  }

  memory(): { geometries: number; textures: number } {
    return { geometries: 4, textures: 2 };
  }

  startTiming(): void {
    this.timing = true;
  }

  cost(): PictureCost {
    return this.costs;
  }

  dispose(): void {
    this.disposed++;
  }
}

describe('ThreeShowroom', () => {
  let clock: HandClock;
  let painter: CountingPainter;
  /** Whether the graphics card has dropped everything at this moment, so that no painter can begin on it. */
  let cardIsGone = false;
  let engine: ThreeShowroom;
  let canvas: HTMLCanvasElement;
  /** What the page reports when the canvas gets a new size. */
  let canvasIs: (width: number, height: number) => void;
  let watching: boolean;
  let heard: string[];
  /** The files that the engine asked for. */
  let asked: string[];
  /** How the hall's file comes. A test may put its own answer here. */
  let fetchHall: (progress: (loaded: number, total: number) => void) => Promise<Group>;
  /** How the file of a car comes. */
  let fetchCar: (
    url: string,
    progress: (loaded: number, total: number) => void,
    signal?: AbortSignal,
  ) => Promise<Group>;
  /** How a picture comes: the picture of light of a hall whose light Blender baked. */
  let fetchPicture: (
    progress: (loaded: number, total: number) => void,
    url: string,
  ) => Promise<Texture>;
  /** How the picture of a light wall is drawn. A browser waits for the typeface; here it comes at once. */
  let drawWall: DrawWall;
  /** How the picture of the sign over the gate is drawn. */
  let drawSign: DrawSign;
  /** Every name that a light wall was drawn with, and the size of its wall. */
  let drawn: string[];

  /** Starts the engine with what the page asks for: a level, and whether it measures. And on a computer or a phone. */
  const start = (
    fromThePage: Partial<Pick<ShowroomParts, 'quality' | 'startOn' | 'measure' | 'touch'>> = {},
  ) => {
    canvas = document.createElement('canvas');
    engine = new ThreeShowroom(canvas, {
      ...fromThePage,
      painter: () => {
        if (cardIsGone) {
          throw new Error('Nothing can be made on a graphics card that is gone.');
        }
        return painter;
      },
      clock,
      deviceRatio: () => 1,
      watchSize: (_canvas, report) => {
        watching = true;
        canvasIs = report;
        return () => (watching = false);
      },
      loadModel: (url, progress, signal) => {
        asked.push(url);
        return url.startsWith('/models/hall/')
          ? fetchHall(progress)
          : fetchCar(url, progress, signal);
      },
      loadPicture: (url, progress) => {
        asked.push(url);
        return fetchPicture(progress, url);
      },
      drawWall: (text, size) => {
        drawn.push(`${text} on ${size.widthM} × ${size.heightM} m`);
        return drawWall(text, size);
      },
      drawSign: (text, size) => drawSign(text, size),
    });
  };
  const listen = <K extends keyof EngineEvents>(
    type: K,
    words: (event: EngineEvents[K]) => string,
  ) => engine.on(type, (event) => heard.push(`${type} ${words(event)}`));
  const place = (destination: Destination) =>
    destination.at === 'hall' ? `hall ${destination.position}` : destination.at;
  /** Lets everything that waits for a file that has come go on. A timer would take up to 16 ms on Windows. */
  const settle = () =>
    new Promise<void>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        resolve();
      };
      port2.postMessage(null);
    });
  /**
   * Lets the engine do its work in frames that take no time, until nothing waits any more. While a file does not come,
   * it stops after so many frames.
   */
  const work = async () => {
    for (let frame = 0, idle = 0; frame < 40 && idle < 3; frame++) {
      await settle();
      clock.tick(0);
      idle = window.__showroom?.waiting === 0 ? idle + 1 : 0;
    }
  };
  /** Loads the cars, and the detailed models that the visitor needs where they are. */
  const load = async (cars: readonly BayCar[]) => {
    let loading = true;
    const loaded = engine.load(cars).finally(() => (loading = false));
    while (loading) {
      await work();
    }
    await loaded;
    await work();
  };
  /** Lets the frames run until nothing moves any more. */
  const untilItRests = () => {
    for (let frame = 0; frame < 600 && clock.waiting > 0; frame++) {
      clock.tick();
    }
  };

  beforeEach(() => {
    clock = new HandClock();
    painter = new CountingPainter();
    watching = false;
    heard = [];
    asked = [];
    fetchHall = () => Promise.resolve(madeUpHall());
    fetchCar = () => Promise.resolve(madeUpCar());
    fetchPicture = () => Promise.resolve(new Texture());
    drawn = [];
    drawWall = (): Promise<WallPattern> =>
      Promise.resolve({
        texture: new Texture(),
        nameShare: 0.6,
        nameHeightShare: 0.17,
        typeface: 'Mona Sans Wide',
      });
    drawSign = () => Promise.resolve({ texture: new Texture(), typeface: 'Mona Sans Wide' });
    start();
  });

  afterEach(() => engine.dispose());

  describe('drawing', () => {
    it('draws its first picture when it knows how large the canvas is', () => {
      canvasIs(1280, 720);
      clock.tick();

      expect(painter.sizes).toEqual([{ width: 1280, height: 720, pixelRatio: 1 }]);
      expect(painter.painted).toBe(1);
    });

    it('draws nothing while the canvas is hidden', () => {
      canvasIs(0, 0);
      clock.tick();

      expect(painter.sizes).toEqual([]);
      expect(painter.painted).toBe(0);
    });

    it('draws a hall that stands still only once', () => {
      canvasIs(1280, 720);

      clock.tick();
      clock.tick();
      clock.tick();

      expect(painter.painted).toBe(1);
      expect(clock.waiting).toBe(0);
    });

    it('draws again when the canvas changes its size', () => {
      canvasIs(1280, 720);
      clock.tick();

      canvasIs(640, 360);
      clock.tick();

      expect(painter.sizes.at(-1)).toEqual({ width: 640, height: 360, pixelRatio: 1 });
      expect(painter.painted).toBe(2);
    });

    it('draws the new place after a move', () => {
      canvasIs(1280, 720);
      clock.tick();

      engine.goTo({ at: 'hall', position: 1 });
      clock.tick();

      expect(painter.painted).toBe(2);
    });
  });

  describe('quality', () => {
    /** Loads the hall and draws it on a canvas of 1280 by 720. */
    const inTheHall = async () => {
      canvasIs(1280, 720);
      await load([]);
      clock.tick();
    };

    it('gives the picture a glow around very bright things on High', async () => {
      await inTheHall();

      expect(painter.bloom).toBe(true);
      expect(painter.view?.shapes).not.toContain('Lamps_Glow');
    });

    it('turns that glow off on Low, and paints one around the lamps instead', async () => {
      engine.dispose();
      start({ quality: 'low' });
      await inTheHall();

      expect(painter.bloom).toBe(false);
      expect(painter.view?.shapes).toContain('Lamps_Glow');
    });

    it('turns it back on when the visitor goes back to High', async () => {
      await inTheHall();

      engine.setQuality('low');
      clock.tick();
      engine.setQuality('high');
      clock.tick();

      expect(painter.bloom).toBe(true);
      expect(painter.view?.shapes).not.toContain('Lamps_Glow');
    });

    it('draws fewer pixels on Low, and says that the visitor asked for it', () => {
      listen('quality', ({ level, reason }) => `${level} by ${reason}`);
      canvasIs(1920, 1080);

      engine.setQuality('low');
      clock.tick();

      expect(painter.sizes.at(-1)?.pixelRatio).toBeCloseTo(0.6588, 4);
      expect(heard).toEqual(['quality low by visitor']);
    });

    it('starts on the level that the page asks for, and says so when it loads', async () => {
      engine.dispose();
      start({ quality: 'low' });
      listen('quality', ({ level, reason }) => `${level} by ${reason}`);

      canvasIs(1920, 1080);
      await load([]);
      clock.tick();

      expect(painter.sizes.at(-1)?.pixelRatio).toBeCloseTo(0.6588, 4);
      expect(heard).toEqual(['quality low by start']);
    });

    it('starts on High when the page asks for nothing', async () => {
      listen('quality', ({ level, reason }) => `${level} by ${reason}`);

      await load([]);

      expect(heard).toEqual(['quality high by start']);
    });

    it('starts on Medium on a touch device, with the lighter cars', async () => {
      engine.dispose();
      start({ touch: true });
      listen('quality', ({ level, reason }) => `${level} by ${reason}`);
      canvasIs(390, 664);
      engine.goTo({ at: 'hall', position: 1 });

      await load([
        {
          anchor: 'Bay_01',
          slug: 'porsche-911-turbo-1975',
          assetFolder: 'stand-in/v1',
          wallText: '911 TURBO',
          effects: [],
        },
      ]);

      expect(heard).toEqual(['quality medium by start']);
      expect(asked).toContain('/models/stand-in/v1/lite.glb');
      expect(asked).not.toContain('/models/stand-in/v1/hero.glb');
    });

    describe('on a device that draws too slowly', () => {
      /** Goes along the hall and back for so long, in frames of this length. A hall that rests draws none. */
      const walkAbout = async (seconds: number, frameMs: number) => {
        let position = 0;
        for (let ms = 0; ms < seconds * 1000; ms += frameMs) {
          if (window.__showroom!.arrived || clock.waiting === 0) {
            // The work that follows a landing ends first: its frames say nothing about the level.
            await work();
            position = 1 - position;
            engine.goTo({ at: 'hall', position });
          }
          clock.tick(frameMs);
        }
      };

      beforeEach(() => listen('quality', ({ level, reason }) => `${level} by ${reason}`));

      it('goes past a level that would not help: in a small window Medium has as many pixels as High', async () => {
        await inTheHall();

        await walkAbout(3, 50);

        expect(heard).toEqual(['quality high by start', 'quality low by slow']);
        expect(painter.bloom).toBe(false);
      });

      it('drops one level after another by itself, and says so', async () => {
        await inTheHall();
        canvasIs(2560, 1440);

        await walkAbout(3, 50);
        expect(heard).toEqual(['quality high by start', 'quality medium by slow']);
        expect(painter.sizes.at(-1)?.pixelRatio).toBeCloseTo(0.638, 3);

        // Five seconds have to pass before the next step, which then helps again.
        for (let second = 0; second < 10 && heard.length < 3; second++) {
          await walkAbout(1, 40);
        }
        await walkAbout(5, 30);
        expect(heard.slice(2)).toEqual(['quality low by slow']);
        expect(painter.bloom).toBe(false);
      });

      it('goes back to the level that it came from when no lower one is faster', async () => {
        await inTheHall();

        await walkAbout(30, 33);

        expect(heard).toEqual([
          'quality high by start',
          'quality low by slow',
          'quality high by slow',
        ]);
      });

      describe('on the street, where nothing moves while the visitor reads', () => {
        /** The street as a visitor finds it, once everything has come. */
        const onTheStreet = async (fromThePage: Parameters<typeof start>[0] = {}) => {
          engine.dispose();
          heard = [];
          start(fromThePage);
          listen('quality', ({ level, reason }) => `${level} by ${reason}`);
          canvasIs(1280, 720);
          engine.goTo({ at: 'entrance' });
          await load([]);
        };
        /** Lets time go by, in frames of this length, for as long as the engine asks for them. */
        const wait = (seconds: number, frameMs: number) => {
          let ms = 0;
          for (; ms < seconds * 1000 && clock.waiting > 0; ms += frameMs) {
            clock.tick(frameMs);
          }
          return ms / 1000;
        };

        it('finds the level before the opening begins, and then rests', async () => {
          await onTheStreet();

          const seconds = wait(60, 40);

          expect(heard).toEqual([
            'quality high by start',
            'quality low by slow',
            // It is no quicker there: something else sets the pace.
            'quality high by slow',
          ]);
          expect(seconds).toBeLessThan(6);
          expect(clock.waiting).toBe(0);
        });

        it('draws for two seconds only where the frames are in time', async () => {
          await onTheStreet();

          const seconds = wait(60, 16);

          expect(heard).toEqual(['quality high by start']);
          expect(seconds).toBeGreaterThan(1.9);
          expect(seconds).toBeLessThan(2.5);
          // And never again, however often the visitor comes back to the street.
          engine.goTo({ at: 'hall', position: 0 }, 'cut');
          wait(60, 16);
          engine.goTo({ at: 'entrance' }, 'cut');
          expect(wait(60, 16)).toBeLessThan(1);
        });

        it('learns nothing from frames without a picture, while a page to read hides the canvas', async () => {
          await onTheStreet();

          canvasIs(0, 0);
          wait(60, 40);
          const behindThePage = [...heard];
          const rests = clock.waiting === 0;
          canvasIs(1280, 720);
          wait(60, 40);

          expect(behindThePage).toEqual(['quality high by start']);
          expect(rests).toBe(true);
          // Back on the street it goes on looking.
          expect(heard).toContain('quality low by slow');
        });

        it('draws nothing more for a visitor who has chosen the level, or whose address names one', async () => {
          await onTheStreet({ quality: 'high' });
          expect(wait(60, 40)).toBeLessThan(1);

          await onTheStreet();
          engine.setQuality('medium');
          expect(wait(60, 40)).toBeLessThan(1);
        });
      });

      it('starts on the level that this device needed before, and goes on choosing', async () => {
        engine.dispose();
        heard = [];
        start({ startOn: 'medium' });
        listen('quality', ({ level, reason }) => `${level} by ${reason}`);
        await inTheHall();

        await walkAbout(4, 40);

        expect(heard).toEqual(['quality medium by start', 'quality low by slow']);
      });

      it('starts no higher than its kind of device does, whatever it was told', async () => {
        engine.dispose();
        heard = [];
        start({ startOn: 'high', touch: true });
        listen('quality', ({ level, reason }) => `${level} by ${reason}`);
        await inTheHall();

        expect(heard).toEqual(['quality medium by start']);
      });

      it('keeps the level that the visitor chose', async () => {
        await inTheHall();
        engine.setQuality('high');

        await walkAbout(10, 50);

        expect(heard).toEqual(['quality high by start', 'quality high by visitor']);
      });

      it('chooses again by itself when the visitor asks for that', async () => {
        await inTheHall();
        engine.setQuality('low');

        engine.setQuality('auto');
        await walkAbout(3, 50);

        expect(heard).toEqual([
          'quality high by start',
          'quality low by visitor',
          'quality high by start',
          'quality low by slow',
        ]);
      });

      it('keeps the level that the address asks for', async () => {
        engine.dispose();
        start({ quality: 'high' });
        listen('quality', ({ level, reason }) => `${level} by ${reason}`);
        await inTheHall();

        await walkAbout(10, 50);

        expect(heard).toEqual(['quality high by start']);
      });

      it('keeps its level while it measures', async () => {
        engine.dispose();
        start({ measure: true });
        listen('quality', ({ level, reason }) => `${level} by ${reason}`);
        await inTheHall();

        await walkAbout(10, 50);

        expect(heard).toEqual(['quality high by start']);
      });

      it('counts no frame while a detailed model is on its way, or while other work waits', async () => {
        fetchCar = (url) =>
          url.endsWith('/hero.glb') ? new Promise(() => undefined) : Promise.resolve(madeUpCar());
        canvasIs(1280, 720);
        engine.goTo({ at: 'hall', position: 1 });
        await load([
          {
            anchor: 'Bay_01',
            slug: 'porsche-911-turbo-1975',
            assetFolder: 'stand-in/v1',
            wallText: '911 TURBO',
            effects: [],
          },
        ]);
        expect(window.__showroom!.waiting).toBe(1);

        await walkAbout(5, 50);

        expect(heard).toEqual(['quality high by start']);
      });
    });
  });

  describe('the baked light of the hall', () => {
    /** The picture of light that comes for it. */
    let light: Texture;
    /** Starts with that hall, loads it and draws it on a canvas of 1280 by 720. */
    const inTheFactory = async (fromThePage: { quality?: Quality } = {}, file = madeUpHall()) => {
      engine.dispose();
      asked = [];
      fetchHall = () => Promise.resolve(file);
      start(fromThePage);
      canvasIs(1280, 720);
      await load([]);
      clock.tick();
    };
    const materialOf = (name: string) =>
      (painter.scene?.getObjectByName(name) as Mesh).material as MeshBasicMaterial;

    beforeEach(() => {
      light = new Texture();
      fetchPicture = () => Promise.resolve(light);
    });

    it('fetches the picture of light that its file names, from the folder of the file', async () => {
      await inTheFactory();

      expect(asked).toEqual([
        '/models/hall/v3/hall.glb',
        '/models/hall/v3/light.webp',
        '/models/hall/v3/walls.webp',
      ]);
      expect(window.__showroom?.problems).toEqual([]);
    });

    it('counts its pictures on the loading screen from the start, so that the total never grows', async () => {
      engine.dispose();
      fetchHall = (progress) => {
        progress(300, 300);
        return Promise.resolve(madeUpHall());
      };
      fetchPicture = (progress, url) => {
        if (url.endsWith('light.webp')) {
          progress(100, 200);
          progress(200, 200);
        } else {
          progress(50, 50);
        }
        return Promise.resolve(new Texture());
      };
      start();
      listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

      await load([]);

      // Their sizes are unknown until they come after the hall: until then, so is the total.
      expect(heard).toEqual([
        'progress 300 of 0',
        'progress 400 of 0',
        'progress 500 of 0',
        'progress 550 of 550',
      ]);
    });

    it('shows each part with baked light in the light of that picture', async () => {
      await inTheFactory();

      expect(materialOf('Hall_Shell_1').lightMap).toBe(light);
      expect(materialOf('Floor').lightMap).toBe(light);
      // The steel has none: it is lit by the picture of the hall, as the cars are.
      expect(materialOf('Hall_Steelwork')).toBeInstanceOf(MeshStandardMaterial);
    });

    it('draws the parts of its file, its own floor among them, and all its lamps as one mesh', async () => {
      await inTheFactory();

      expect(painter.view?.shapes).toEqual([
        'Door_01',
        'Door_02',
        'Door_03',
        'Door_04',
        'Floor',
        'Front_Sign',
        'Ground',
        'Ground_Far',
        'Hall_Ceiling',
        'Hall_Lamps',
        'Hall_Outside',
        'Hall_Shell_1',
        'Hall_Shell_2',
        'Hall_Steelwork',
        'Lamps',
        'Neighbours',
      ]);
    });

    it('is lit by a picture of itself in its baked light from Probe_Hall, and mirrors the street from Probe_Outside', async () => {
      await inTheFactory();

      const [around, street] = painter.lights;
      expect(painter.lights).toHaveLength(2);
      // Steel, shades and glass have no light of their own in those pictures, so they are left out of them.
      expect(street.lamps).toEqual(around.lamps);
      expect(around.lamps).toEqual([
        'Floor',
        'Ground',
        'Ground_Far',
        'Hall_Ceiling',
        'Hall_Outside',
        'Hall_Shell_1',
        'Hall_Shell_2',
        'Lamps',
        'Neighbours',
      ]);
      expect(around.from).toEqual([0, 2, -34]);
      expect(street.from).toEqual([0, 2.5, 6]);
      expect(painter.view?.litBy).toBe(around.texture);
      // The steel, shades and glass mirror both, each fitted to its box.
      const shades = (painter.scene?.getObjectByName('Hall_Lamps') as Mesh)
        .material as MeshStandardMaterial;
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: ShaderLib.physical.vertexShader,
        fragmentShader: ShaderLib.physical.fragmentShader,
      };
      shades.onBeforeCompile(shader as never, {} as never);
      expect(shades.envMap).toBe(around.texture);
      expect(shader.uniforms['probeStreet'].value).toBe(street.texture);
      expect(shader.uniforms['probeStreetShown'].value).toBe(true);
    });

    it('makes its picture in the middle of its floor, at the height of the eye, when the file has no point for it', async () => {
      await inTheFactory({}, without(madeUpHall(), 'Probe_Hall', 'Probe_Outside'));

      expect(window.__showroom?.problems).toEqual([
        'missing-target: Probe_Hall',
        'missing-target: Probe_Outside',
      ]);
      // The floor reaches 0.6 m out of the hall, into the doorway.
      expect(painter.lights.map(({ from }) => from)).toEqual([[0, 1.9, -33.7]]);
    });

    it('shows the sky and the trees, which glow by themselves, in its pictures of light', async () => {
      await inTheFactory({}, withSky(madeUpHall()));

      expect(
        painter.lights.map(({ lamps }) => lamps.filter((name) => ['Sky', 'Trees'].includes(name))),
      ).toEqual([
        ['Sky', 'Trees'],
        ['Sky', 'Trees'],
      ]);
    });

    it('lights the cars and the steel as brightly as that picture is, and no brighter', async () => {
      await inTheFactory();

      // Blender worked that light out. With 2, a car would outshine the wall behind it.
      expect(painter.view?.lightStrength).toBe(1);
    });

    it('reports a picture of light that does not come, and is then lit by its lamps alone', async () => {
      const wallsLight = new Texture();
      let freed = false;
      wallsLight.addEventListener('dispose', () => (freed = true));
      fetchPicture = (_progress, url) =>
        url.endsWith('light.webp')
          ? Promise.reject(new Error('Not Found'))
          : Promise.resolve(wallsLight);

      await inTheFactory();

      expect(window.__showroom?.problems).toEqual([
        'model-failed: hall/v3/light.webp: Error: Not Found',
      ]);
      expect(materialOf('Hall_Shell_1')).toBeInstanceOf(MeshStandardMaterial);
      expect(painter.lights.map((picture) => picture.lamps)).toEqual([['Lamps'], ['Lamps']]);
      // The light walls' light adds to the light of that picture, so without it it is not needed.
      expect(freed).toBe(true);
    });

    it("reports a picture of the light walls' light that does not come, and shows the hall in its light", async () => {
      fetchPicture = (_progress, url) =>
        url.endsWith('walls.webp')
          ? Promise.reject(new Error('Not Found'))
          : Promise.resolve(light);

      await inTheFactory();

      expect(window.__showroom?.problems).toEqual([
        'model-failed: hall/v3/walls.webp: Error: Not Found',
      ]);
      expect(materialOf('Floor').lightMap).toBe(light);
      expect(materialOf('Floor').customProgramCacheKey()).not.toBe('walls-light');
    });

    describe('when a picture of it did not come, and the visitor tries again', () => {
      const LIGHT = '/models/hall/v3/light.webp';
      const WALLS = '/models/hall/v3/walls.webp';
      let wallsLight: Texture;
      /** Loads the hall without these files, and then again, when every file comes. */
      const again = async (...missing: string[]) => {
        wallsLight = new Texture();
        let online = false;
        fetchPicture = (_progress, url) =>
          !online && missing.includes(url)
            ? Promise.reject(new Error('offline'))
            : Promise.resolve(url === LIGHT ? light : wallsLight);
        await inTheFactory();
        listen('solved', ({ file }) => file);
        online = true;
        asked = [];
        await load([]);
        untilItRests();
      };
      const programOf = (name: string) => materialOf(name).customProgramCacheKey();

      it('fetches both when the light of the lamps is missing, and shows the hall in them', async () => {
        await again(LIGHT);

        // The other one lies on that light, and was given back without it.
        expect(asked).toEqual([LIGHT, WALLS]);
        for (const part of ['Floor', 'Hall_Shell_1', 'Hall_Ceiling']) {
          expect(materialOf(part).lightMap, part).toBe(light);
        }
        // The shadows of the lamps take away from all the light that lies on the floor, so they come last.
        expect(programOf('Floor')).toBe('walls-light+lamp-shadows');
      });

      it('says that this picture has come now', async () => {
        await again(LIGHT);

        expect(heard).toEqual(['solved hall/v3/light.webp']);
      });

      it('fetches only that of the light walls when that one is missing', async () => {
        await again(WALLS);

        expect(asked).toEqual([WALLS]);
        expect(materialOf('Floor').lightMap).toBe(light);
        expect(programOf('Floor')).toBe('walls-light+lamp-shadows');
      });

      it('makes the pictures anew that light the cars and the steel, and frees the old ones', async () => {
        await again(LIGHT);

        const kept = painter.lights.filter(({ freed }) => !freed);
        expect(kept.map(({ from }) => from)).toEqual([
          [0, 2, -34],
          [0, 2.5, 6],
        ]);
        for (const { lamps } of kept) {
          expect(lamps).toContain('Floor');
        }
        expect(painter.view?.litBy).toBe(kept[0].texture);
      });

      it('lets a light wall that glows already shine on the floor', async () => {
        const wall: BayCar = {
          anchor: 'Bay_01',
          slug: 'porsche-911-turbo-1975',
          assetFolder: 'stand-in/v1',
          wallText: '911 TURBO',
          effects: [],
        };
        const shining = () => {
          const shader = {
            uniforms: {} as Record<string, { value: Vector3[] }>,
            vertexShader: ShaderLib.basic.vertexShader,
            fragmentShader: ShaderLib.basic.fragmentShader,
          };
          materialOf('Floor').onBeforeCompile(shader as never, {} as never);
          return shader.uniforms['wallTints'].value.map((tint) => round(tint.toArray()));
        };
        const inTheLight = async (missing: string[]) => {
          let online = false;
          fetchPicture = (_progress, url) =>
            !online && missing.includes(url)
              ? Promise.reject(new Error('offline'))
              : Promise.resolve(new Texture());
          engine.dispose();
          fetchHall = () => Promise.resolve(madeUpHall());
          start();
          canvasIs(1280, 720);
          engine.goTo({ at: 'hall', position: 1 });
          await load([wall]);
          untilItRests();
          online = true;
          await load([wall]);
          untilItRests();
          return shining();
        };

        const asUsual = await inTheLight([]);

        expect(asUsual.flat().some((part) => part > 0)).toBe(true);
        expect(await inTheLight([WALLS])).toEqual(asUsual);
        expect(await inTheLight([LIGHT])).toEqual(asUsual);
      });

      it('asks once more also while the hall itself is still on its way', async () => {
        let hallComes!: () => void;
        let online = false;
        engine.dispose();
        asked = [];
        fetchHall = () => new Promise((resolve) => (hallComes = () => resolve(madeUpHall())));
        fetchPicture = () =>
          online ? Promise.resolve(light) : Promise.reject(new Error('offline'));
        start();
        canvasIs(1280, 720);
        // The page has named the pictures, so they are asked for at once, and do not come.
        const sizes = { 'hall/v3/hall.glb': 6, 'hall/v3/light.webp': 2, 'hall/v3/walls.webp': 1 };
        void engine.load([], sizes);
        await work();
        online = true;
        void engine.load([], sizes);
        hallComes();
        await work();
        await work();

        expect(asked).toEqual(['/models/hall/v3/hall.glb', LIGHT, WALLS, LIGHT, WALLS]);
        expect(materialOf('Floor').lightMap).toBe(light);
      });

      it('gives them back when the visitor has left before they came', async () => {
        const freed: string[] = [];
        let deliver!: () => void;
        await again();
        engine.dispose();
        asked = [];
        fetchPicture = () => Promise.reject(new Error('offline'));
        fetchHall = () => Promise.resolve(madeUpHall());
        start();
        canvasIs(1280, 720);
        await load([]);
        fetchPicture = (_progress, url) =>
          new Promise((resolve) => {
            const before = deliver;
            deliver = () => {
              before?.();
              const picture = new Texture();
              picture.addEventListener('dispose', () => freed.push(url));
              resolve(picture);
            };
          });
        const loading = engine.load([]);
        await settle();

        engine.dispose();
        deliver();
        await loading;

        expect(freed.sort()).toEqual([LIGHT, WALLS]);
      });

      it('asks for nothing when the hall has all of its light', async () => {
        await again();

        expect(asked).toEqual([]);
      });
    });

    it('lies on its own floor in that light, which mirrors nothing: the scene is drawn once', async () => {
      await inTheFactory();
      expect(materialOf('Floor').lightMap).toBe(light);
      expect(painter.view?.mirrors).toBe(0);

      engine.setQuality('low');
      clock.tick();

      expect(painter.view?.mirrors).toBe(0);
    });

    it('adds no floor of its own when the file brings none, and reports it', async () => {
      await inTheFactory({}, without(madeUpHall(), 'Floor'));

      expect(window.__showroom?.problems).toEqual(['missing-target: Floor']);
      expect(painter.scene?.getObjectByName('Floor')).toBeUndefined();
    });

    it('leaves the painted glow out of the picture that lights the cars', async () => {
      await inTheFactory({ quality: 'low' });

      expect(painter.view?.shapes).toContain('Lamps_Glow');
      expect(painter.lights[0].lamps).not.toContain('Lamps_Glow');
    });

    it('gives back its pictures of light, and the pictures of itself and of the street that light the rest', async () => {
      const wallsLight = new Texture();
      fetchPicture = (_progress, url) =>
        Promise.resolve(url.endsWith('light.webp') ? light : wallsLight);
      await inTheFactory();
      const freed: string[] = [];
      light.addEventListener('dispose', () => freed.push('light'));
      wallsLight.addEventListener('dispose', () => freed.push("light walls' light"));

      engine.dispose();

      expect(freed.sort()).toEqual(['light', "light walls' light"]);
      expect(painter.lights.map((picture) => picture.freed)).toEqual([true, true]);
    });

    it('gives back pictures of light that arrive after the visitor has left the page', async () => {
      const waiting: ((picture: Texture) => void)[] = [];
      const fetched = new Promise<void>((called) => {
        fetchPicture = () =>
          new Promise((resolve) => {
            waiting.push(resolve);
            if (waiting.length === 2) called();
          });
      });
      const deliver = (picture: Texture) => {
        const wallsLight = new Texture();
        wallsLight.addEventListener('dispose', () => freed.push("light walls' light"));
        waiting[0](picture);
        waiting[1](wallsLight);
      };
      engine.dispose();
      const hall = madeUpHall();
      const freed: string[] = [];
      (hall.getObjectByName('Hall_Shell_1') as Mesh).geometry.addEventListener('dispose', () =>
        freed.push('walls'),
      );
      light.addEventListener('dispose', () => freed.push('light'));
      fetchHall = () => Promise.resolve(hall);
      start();
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });
      const loading = engine.load([]);
      await fetched;

      engine.dispose();
      deliver(light);
      await loading;

      expect(freed.sort()).toEqual(['light', "light walls' light", 'walls']);
      expect(painter.lights).toEqual([]);
      expect(heard).toEqual([]);
    });
  });

  describe('places', () => {
    it('reports that it left, and arrives only when everything is loaded', async () => {
      listen('departed', place);
      listen('arrived', place);

      engine.goTo({ at: 'hall', position: 0 });
      expect(heard).toEqual(['departed hall 0']);

      await load([]);
      expect(heard).toEqual(['departed hall 0', 'arrived hall 0']);
    });

    it('arrives at once when everything is loaded already', async () => {
      await load([]);
      listen('departed', place);
      listen('arrived', place);

      engine.goTo({ at: 'hall', position: 1 });

      expect(heard).toEqual(['departed hall 1', 'arrived hall 1']);
    });

    it('says where in the hall the visitor stands, for the dial', () => {
      listen('hallPosition', String);

      engine.goTo({ at: 'hall', position: 3 });

      expect(heard).toEqual(['hallPosition 3']);
    });

    it('cuts to the point outside: the camera stands where the file says, and looks where it looks', async () => {
      const hall = madeUpHall();
      hall.rotation.y = Math.PI / 2;
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);
      await load([]);
      listen('arrived', place);

      engine.goTo({ at: 'entrance' });
      clock.tick();

      // Turned by 90°, the point 24 m before the doors lies at (24, 1.7, 0). It looks up 6°, towards -X.
      expect(painter.view?.from).toEqual([24, 1.7, 0]);
      expect(painter.view?.looks).toEqual([-0.995, 0.105, 0]);
      expect(painter.view?.lens).toBe(38);
      expect(heard).toEqual(['arrived entrance']);
    });

    it('stands outside at the usual place when the file has no such point, and reports it', async () => {
      fetchHall = () => Promise.resolve(without(madeUpHall(), 'Cam_Outside'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      canvasIs(1280, 720);
      engine.goTo({ at: 'entrance' });

      await load([]);
      clock.tick();

      expect(heard).toEqual(['problem missing-target Cam_Outside']);
      expect(painter.view?.from).toEqual([0, 1.7, 18]);
      expect(painter.view?.looks).toEqual([0, 0.087, -0.996]);
    });
  });

  describe('window.__showroom', () => {
    it('shows the tests where the engine is', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 2 });
      await load([]);
      clock.tick();

      expect(window.__showroom).toEqual({
        place: { at: 'hall', position: 2 },
        arrived: true,
        hallPosition: 2,
        rig: 'hall',
        eye: [0, 1.9, -16],
        gate: 1,
        lens: 38,
        exposure: 2,
        covered: { top: 0, right: 0, bottom: 0 },
        quality: 'high',
        frames: painter.painted,
        memory: { geometries: 4, textures: 2 },
        models: ['hall/v3/hall.glb'],
        waiting: 0,
        colors: {},
        walls: [],
        problems: [],
      });
    });

    it('can only be read', () => {
      engine.goTo({ at: 'hall', position: 2 });

      const copy = window.__showroom?.place as { position: number };
      copy.position = 5;

      expect(Object.getOwnPropertyDescriptor(window, '__showroom')?.set).toBeUndefined();
      expect(window.__showroom?.place).toEqual({ at: 'hall', position: 2 });
    });
  });

  describe('the hall', () => {
    it('is fetched once, with its picture of light, also when the cars are loaded a second time', async () => {
      await load([]);
      await load([]);

      expect(asked).toEqual([
        '/models/hall/v3/hall.glb',
        '/models/hall/v3/light.webp',
        '/models/hall/v3/walls.webp',
      ]);
    });

    it('is fetched once when the second call comes before the file', async () => {
      await Promise.all([load([]), load([])]);

      expect(asked).toEqual([
        '/models/hall/v3/hall.glb',
        '/models/hall/v3/light.webp',
        '/models/hall/v3/walls.webp',
      ]);
    });

    it('lets the visitor arrive only when it is there', async () => {
      let deliver!: (hall: Group) => void;
      fetchHall = () => new Promise((resolve) => (deliver = resolve));
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      void engine.load([]);
      await work();
      expect(heard).toEqual([]);

      deliver(madeUpHall());
      await work();
      expect(heard).toEqual(['arrived hall 0']);
    });

    it('has the shaders made that need no file while its files are on their way', async () => {
      fetchHall = () => new Promise(() => undefined);

      void engine.load([]);
      await work();

      expect(painter.early).toEqual(['shaders of Lamp_Shadows, Light_Wall', 'picture of nothing']);
    });

    it('has the shaders of all its parts made beside the page, before its first picture of light needs them', async () => {
      await load([]);

      const [, , parts, picture] = painter.early;
      expect(parts).toMatch(/^shaders of .*Floor.*Hall_Steel.*Lamps/);
      expect(picture).toBe('picture of the hall');
    });

    it('marks once on the clock of the browser when its files are here and when it is shown', async () => {
      performance.clearMarks();
      const marked = () =>
        [MARKS.files, MARKS.shown].map((name) => performance.getEntriesByName(name).length);
      canvasIs(1280, 720);
      clock.tick();
      canvasIs(0, 0);
      const seen = [marked()];

      await load([]);
      seen.push(marked());
      canvasIs(1280, 720);
      clock.tick();
      seen.push(marked());
      await load([]);
      clock.tick();
      seen.push(marked());

      expect(seen).toEqual([
        [0, 0],
        [1, 0],
        [1, 1],
        [1, 1],
      ]);
    });

    it('says how much of its file and of its pictures of light has come, for the loading screen', async () => {
      fetchHall = (progress) => {
        progress(5_000, 20_000);
        progress(20_000, 20_000);
        return Promise.resolve(madeUpHall());
      };
      fetchPicture = (progress, url) => {
        progress(
          ...((url.endsWith('light.webp') ? [1_000, 1_000] : [500, 500]) as [number, number]),
        );
        return Promise.resolve(new Texture());
      };
      listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

      await load([]);

      // The file names its pictures, whose sizes are unknown until then, and with them the total.
      expect(heard).toEqual([
        'progress 5000 of 0',
        'progress 20000 of 0',
        'progress 21000 of 0',
        'progress 21500 of 21500',
      ]);
    });

    it('shows the doorway at position 0: the camera looks along the hall', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      await load([]);
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, 0]);
      expect(painter.view?.looks).toEqual([0, 0, -1]);
    });

    it('opens up 2 times in the doorway and inside, as its file says', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      await load([]);
      clock.tick();
      const doorway = painter.exposure;

      engine.goTo({ at: 'hall', position: 2 });
      clock.tick();

      expect([doorway, painter.exposure]).toEqual([2, 2]);
    });

    it('opens up 8 times before its doors, at blue hour, also when the hall is turned', async () => {
      const hall = madeUpHall();
      hall.rotation.y = Math.PI / 2;
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);
      engine.goTo({ at: 'entrance' });

      await load([]);
      clock.tick();

      expect(painter.exposure).toBe(8);
    });

    it('opens up 1 time for a file that does not say how far, and reports it', async () => {
      const hall = madeUpHall();
      delete hall.userData['exposure'];
      fetchHall = () => Promise.resolve(hall);
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      canvasIs(1280, 720);
      engine.goTo({ at: 'entrance' });

      await load([]);
      clock.tick();

      expect(heard).toEqual(['problem missing-target exposure']);
      expect(painter.exposure).toBe(1);
    });

    it('stands 12 m before the second car at position 2, turned 16° to the left', async () => {
      canvasIs(1280, 720);
      await load([]);

      engine.goTo({ at: 'hall', position: 2 });
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, -16]);
      expect(painter.view?.looks).toEqual([-0.276, 0, -0.961]);
    });

    it('remembers a place that was asked for before the hall came', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 3 });

      await load([]);
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, -26]);
    });

    it('goes no further than the last car, and tells the dial where it really stands', async () => {
      engine.goTo({ at: 'hall', position: 9 });
      listen('hallPosition', String);

      await load([]);

      expect(heard).toEqual(['hallPosition 5']);
      expect(window.__showroom?.hallPosition).toBe(5);
    });

    it('reports a point that is missing in the file, and still shows the hall', async () => {
      fetchHall = () => Promise.resolve(without(madeUpHall(), 'Cam_Hall_End'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await load([]);

      expect(heard).toEqual(['problem missing-target Cam_Hall_End', 'arrived hall 0']);
      expect(window.__showroom?.problems).toEqual(['missing-target: Cam_Hall_End']);
    });

    it('says that the file did not come and why, and does not pretend to have arrived', async () => {
      fetchHall = () => Promise.reject(new Error('404'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await load([]);

      expect(heard).toEqual(['problem model-failed hall/v3/hall.glb: Error: 404']);
      expect(window.__showroom?.arrived).toBe(false);
    });

    it('fetches the file again when it is asked again, and arrives then', async () => {
      fetchHall = () => Promise.reject(new Error('offline'));
      engine.goTo({ at: 'hall', position: 0 });
      await load([]);
      listen('arrived', place);

      fetchHall = () => Promise.resolve(madeUpHall());
      await load([]);

      expect(asked).toEqual([
        '/models/hall/v3/hall.glb',
        '/models/hall/v3/hall.glb',
        '/models/hall/v3/light.webp',
        '/models/hall/v3/walls.webp',
      ]);
      expect(heard).toEqual(['arrived hall 0']);
    });
  });

  describe('cars', () => {
    const porsche: BayCar = {
      anchor: 'Bay_01',
      slug: 'porsche-911-turbo-1975',
      assetFolder: 'stand-in/v1',
      wallText: '911 TURBO',
      effects: [],
    };
    /** A second car, in the second bay, at (-3.5, 0, -28). */
    const bmw: BayCar = {
      ...porsche,
      anchor: 'Bay_02',
      slug: 'bmw-m3-1986',
      assetFolder: 'bmw/v1',
      wallText: 'M3',
    };
    const HALL_FILE = '/models/hall/v3/hall.glb';
    const LIGHT = '/models/hall/v3/light.webp';
    const WALLS = '/models/hall/v3/walls.webp';
    const FAR = '/models/stand-in/v1/far.glb';
    const HERO = '/models/stand-in/v1/hero.glb';
    const LITE = '/models/stand-in/v1/lite.glb';
    /** What stands at a point of the hall, in the last picture. */
    const thingsAt = (anchor: string) => painter.scene?.getObjectByName(anchor)?.children ?? [];
    /** The models that stand at a point of the hall, in the last picture, shown or not. */
    const carsAt = (anchor: string) => thingsAt(anchor).filter(({ name }) => name.endsWith('.glb'));
    /** The files of the models that are shown there. */
    const modelsAt = (anchor: string) =>
      carsAt(anchor)
        .filter((model) => model.visible)
        .map((model) => model.name)
        .sort();
    /**
     * The pictures of light that the models shown at a point of the hall mirror, as the graphics card gets them:
     * a material's own picture, or else the scene's. For each, where it was made, whether it was freed since, and
     * how strongly it lights.
     */
    const mirroredAt = (anchor: string) => {
      const found = new Map<string, { from: number[]; freed: boolean; strength: number }>();
      for (const model of carsAt(anchor).filter(({ visible }) => visible)) {
        model.traverse((part) => {
          if (!(part instanceof Mesh)) {
            return;
          }
          for (const material of [part.material].flat()) {
            if (material instanceof MeshStandardMaterial) {
              const own = material.envMap;
              const texture = own ?? painter.scene?.environment;
              const light = painter.lights.find((made) => made.texture === texture);
              const seen = {
                from: light?.from ?? [],
                freed: light?.freed ?? true,
                strength: own ? material.envMapIntensity : painter.scene!.environmentIntensity,
              };
              found.set(JSON.stringify(seen), seen);
            }
          }
        });
      }
      return [...found.values()];
    };
    /** What a car mirrors in the hall once the picture of its bay is made: that picture, which is not freed. */
    const ABOVE_BAY_01 = { from: [3.5, 1.6, -18], freed: false, strength: 0.5 };
    const ABOVE_BAY_02 = { from: [-3.5, 1.6, -28], freed: false, strength: 0.5 };
    /** The paint of the bodywork of the model of a file, in the last picture. */
    const paintOf = (file: string) =>
      (
        painter.scene?.getObjectByName(file)?.getObjectByName('Body') as Mesh<
          BoxGeometry,
          MeshPhysicalMaterial
        >
      ).material;
    /** The shadows that lie at a point of the hall, in the last picture. */
    const shadowsAt = (anchor: string) =>
      thingsAt(anchor).filter(({ name }) => name === 'Contact_Shadow') as Mesh<
        PlaneGeometry,
        MeshBasicMaterial
      >[];
    /** A file that does not come, as when the network blocks it. */
    const blocked = (file: string) => (url: string) =>
      url === file ? Promise.reject(new Error('blocked')) : Promise.resolve(madeUpCar());

    describe('in the light of its bay', () => {
      beforeEach(() => {
        fetchHall = () => Promise.resolve(withSpotlights(madeUpHall()));
        canvasIs(1280, 720);
      });
      /** Each lamp of the made-up hall has 6 corners of 3 colours, so 18 numbers. */
      const lampIn = (colours: number[], lamp: number) => colours.slice(lamp * 18, lamp * 18 + 18);

      it('mirrors a picture of the hall from above its bay, with its spotlights as discs of the same strength', async () => {
        await load([porsche]);
        clock.tick();

        const [hall, , bay] = painter.lights;
        expect(painter.lights).toHaveLength(3);
        // 1.6 m above the floor of the bay: about 1 m above the middle of a car.
        expect(bay.from).toEqual([3.5, 1.6, -18]);
        // Its light wall stands behind it by then, still dark.
        expect(bay.lamps).toEqual([...hall.lamps, 'Key_Discs', 'Light_Wall'].sort());
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
      });

      it('lets each car mirror the picture of its own bay, and not that of the car that came last', async () => {
        await load([porsche, bmw]);
        clock.tick();

        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(mirroredAt('Bay_02')).toEqual([ABOVE_BAY_02]);
        // The scene keeps the picture of the hall, for a car whose bay has no picture yet.
        expect(painter.view?.litBy).toBe(painter.lights[0].texture);
      });

      it('makes the picture of a bay whose car comes on the way once the camera stands, and the car mirrors the hall until then', async () => {
        // The BMW came neither with the hall nor with the first "Try again" of the page, and now it does while the
        // camera flies to the Porsche.
        fetchCar = (url) =>
          url.includes('/bmw/')
            ? Promise.reject(new Error('blocked'))
            : Promise.resolve(madeUpCar());
        const side: CarView = {
          code: 'side',
          azimuthDeg: 0,
          elevationDeg: 4,
          distanceM: 7,
          targetHeightM: 1.1,
          fovDeg: 42,
          alongM: 0,
        };
        engine.goTo({ at: 'hall', position: 1 });
        await load([porsche, bmw]);
        untilItRests();
        const before = painter.lights.length;

        fetchCar = () => Promise.resolve(madeUpCar());
        engine.goTo({ at: 'car', slug: porsche.slug, view: side });
        clock.tick(16);
        void engine.load([porsche, bmw]);
        for (let frame = 0; frame < 10; frame++) {
          await settle();
          clock.tick(16);
        }

        // A picture takes longer than a frame, and a fast screen would show a picture of the move twice.
        expect(window.__showroom!.arrived).toBe(false);
        expect(modelsAt('Bay_02')).toEqual(['bmw/v1/far.glb']);
        expect(painter.lights.length).toBe(before);
        const from = (anchor: string) => mirroredAt(anchor).map(({ from }) => from);
        expect([from('Bay_01'), from('Bay_02')]).toEqual([
          [ABOVE_BAY_01.from],
          [painter.lights[0].from],
        ]);
        untilItRests();

        // At a car the light on the cars is twice as strong, because the camera has closed down by a stop.
        expect(mirroredAt('Bay_01')).toEqual([{ ...ABOVE_BAY_01, strength: 1 }]);
        expect(mirroredAt('Bay_02')).toEqual([{ ...ABOVE_BAY_02, strength: 1 }]);
      });

      it('switches the spotlights of the bay off while that picture is made, and on again', async () => {
        await load([porsche]);
        clock.tick();

        const [hall, , bay] = painter.lights;
        const now = Array.from(
          (painter.scene?.getObjectByName('Lamps') as Mesh).geometry.getAttribute('color').array,
        );
        // Lamps 1 and 2 are the spotlights of bay 1, and lamp 3 is not.
        expect([0, 1, 2].map((lamp) => Math.max(...lampIn(bay.lampColours, lamp)))).toEqual([
          0, 0, 1,
        ]);
        expect(now).toEqual(hall.lampColours);
      });

      it('keeps the picture of the whole hall on its steel, shades and glass', async () => {
        await load([porsche]);
        clock.tick();

        const [hall] = painter.lights;
        for (const name of ['Hall_Steelwork', 'Hall_Lamps', 'Door_01']) {
          const material = (painter.scene?.getObjectByName(name) as Mesh)
            .material as MeshStandardMaterial;
          expect(material.envMap, name).toBe(hall.texture);
        }
      });

      it('makes the picture of a bay once, for all models of its car and every level', async () => {
        await load([porsche]);
        engine.setQuality('low');
        await work();

        expect(painter.lights).toHaveLength(3);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
      });

      it('gives back the picture of the bay with everything else, and its discs once the picture is made', async () => {
        await load([porsche]);
        clock.tick();
        const [, , bay] = painter.lights;
        expect(bay.freedShapes).toContain('Key_Discs');

        engine.dispose();

        expect(painter.lights.map((picture) => picture.freed)).toEqual([true, true, true]);
      });

      it('keeps the picture of a bay when a model in it is freed, as when the level changes', async () => {
        await load([porsche]);
        clock.tick();
        const bay = painter.lights.find(({ from }) => from[1] === 1.6)!;
        let freed = false;
        bay.texture.addEventListener('dispose', () => (freed = true));

        engine.setQuality('low');
        await work();

        // The detailed model of High is freed, and the one of Low mirrors the same picture.
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
        expect(freed).toBe(false);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
      });

      it('gives back the picture of every bay with everything else', async () => {
        await load([porsche, bmw]);
        clock.tick();

        engine.dispose();

        expect(painter.lights.filter(({ freed }) => !freed).map(({ from }) => from)).toEqual([]);
      });
    });

    describe("in the shadows of its bay's lamps", () => {
      beforeEach(() => {
        fetchHall = () => Promise.resolve(withBayLamps(madeUpHall()));
        canvasIs(1280, 720);
      });
      /** What three.js hands the shader of the floor, as it is drawn now. */
      const floorUniforms = () => {
        const shader = {
          uniforms: {} as Record<string, { value: unknown }>,
          vertexShader: ShaderLib.basic.vertexShader,
          fragmentShader: ShaderLib.basic.fragmentShader,
        };
        const floor = painter.scene?.getObjectByName('Floor') as Mesh<
          PlaneGeometry,
          MeshBasicMaterial
        >;
        floor.material.onBeforeCompile(shader as never, {} as never);
        return { key: floor.material.customProgramCacheKey(), uniforms: shader.uniforms };
      };
      /**
       * The shadows that the floor shows, in the order of the bays from the doors: where each bay stands, which of the
       * painter's pictures holds its shadows, and the red light of its three lamps.
       */
      const floorShadows = () => {
        const { uniforms } = floorUniforms();
        const froms = uniforms['lampShadowsFrom'].value as Matrix4[];
        const powers = uniforms['shadowLampPower'].value as Vector3[];
        return (uniforms['lampShadows'].value as (Texture | null)[])
          .flatMap((texture, place) =>
            texture
              ? [
                  {
                    bay: round(
                      new Vector3().setFromMatrixPosition(froms[place].clone().invert()).toArray(),
                    ),
                    picture: painter.pictures.findIndex((picture) => picture.texture === texture),
                    powers: powers.slice(3 * place, 3 * place + 3).map(({ x }) => x),
                  },
                ]
              : [],
          )
          .sort((one, other) => other.bay[2] - one.bay[2]);
      };
      /** The hall with lamps in two bays: the second spotlight lights the second bay. */
      const twoBaysLit = () => {
        const hall = withBayLamps(madeUpHall());
        hall.getObjectByName('Light_02')!.userData['bay'] = 2;
        return hall;
      };

      it('lets the car cast its shadows on the floor once, with its light model, which has the outline of the detailed one', async () => {
        await load([porsche]);

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(painter.pictures.map(({ shapes, freed }) => ({ shapes, freed }))).toEqual([
          { shapes: 1, freed: false },
        ]);
        expect(floorUniforms().key).toBe('walls-light+lamp-shadows');
        // The bay's two spotlights and its pendant.
        expect(floorShadows()).toEqual([
          { bay: [3.5, 0, -18], picture: 0, powers: [3000, 3000, 135] },
        ]);
      });

      it('keeps them when the level changes', async () => {
        await load([porsche]);
        engine.setQuality('low');
        await work();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
        expect(painter.pictures.map(({ freed }) => freed)).toEqual([false]);
      });

      it('casts those of the detailed model when the light one did not come, and of another car in the bay', async () => {
        fetchCar = blocked(FAR);
        await load([porsche]);
        const ofTheFirst = painter.pictures.length;

        await load([{ ...bmw, anchor: 'Bay_01' }]);

        expect(ofTheFirst).toBe(1);
        expect(painter.pictures.map(({ freed }) => freed)).toEqual([true, false]);
      });

      it("lets each car cast the shadows of its own bay's lamps, and keeps those of the car that came first", async () => {
        fetchHall = () => Promise.resolve(twoBaysLit());

        await load([porsche, bmw]);
        clock.tick();

        // Each bay shows the shadows of its own car, which its light model has cast, beside the other bay's.
        const kept = painter.pictures.flatMap(({ freed }, index) => (freed ? [] : [index]));
        expect(kept.length).toBe(2);
        const shown = floorShadows();
        expect(shown.map(({ bay, powers }) => ({ bay, powers }))).toEqual([
          { bay: [3.5, 0, -18], powers: [3000, 135, 0] },
          { bay: [-3.5, 0, -28], powers: [3000, 0, 0] },
        ]);
        expect(shown.map(({ picture }) => picture).sort((one, other) => one - other)).toEqual(kept);
      });

      it('shows a detailed model that comes while the visitor drags the car or the camera flies, and makes nothing else for it', async () => {
        // A frame that works out shadows takes 45 ms: in the middle of a drag the car would jump, and a fast screen would
        // show a picture of a move several times.
        const press = (type: string, x: number) =>
          canvas.dispatchEvent(
            new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: 360 }),
          );
        canvas.setPointerCapture = () => undefined;
        const side: CarView = {
          code: 'side',
          azimuthDeg: 0,
          elevationDeg: 4,
          distanceM: 7,
          targetHeightM: 1.1,
          fovDeg: 42,
          alongM: 0,
        };
        const coming = new Map<string, (car: Group) => void>();
        fetchCar = (url) =>
          url.endsWith('/hero.glb')
            ? new Promise((resolve) => coming.set(url, resolve))
            : Promise.resolve(madeUpCar());
        engine.goTo({ at: 'configure', slug: porsche.slug, view: side });
        await load([porsche, bmw]);
        untilItRests();
        const made = () => [painter.pictures.length, painter.lights.length];
        const before = made();

        press('pointerdown', 640);
        coming.get(HERO)!(madeUpCar());
        for (let frame = 0; frame < 10; frame++) {
          press('pointermove', 641 + frame);
          await settle();
          clock.tick(16);
        }
        const held = { shown: modelsAt('Bay_01'), made: made() };
        press('pointerup', 660);

        engine.goTo({ at: 'car', slug: bmw.slug, view: side });
        clock.tick(16);
        coming.get('/models/bmw/v1/hero.glb')!(madeUpCar());
        for (let frame = 0; frame < 10; frame++) {
          await settle();
          clock.tick(16);
        }
        const flying = {
          shown: modelsAt('Bay_02'),
          made: made(),
          arrived: window.__showroom!.arrived,
        };

        expect(held).toEqual({ shown: ['stand-in/v1/hero.glb'], made: before });
        // It is shown while the camera still moves: then nobody notices (docs/engine.md). It mirrors the
        // picture of its own bay, which its light model mirrored.
        expect(flying).toEqual({ shown: ['bmw/v1/hero.glb'], made: before, arrived: false });
        expect(mirroredAt('Bay_02')).toEqual([{ ...ABOVE_BAY_02, strength: 1 }]);
      });

      it('casts none in a bay without such lamps', async () => {
        fetchHall = () => Promise.resolve(madeUpHall());

        await load([porsche]);
        clock.tick();

        expect(painter.pictures).toEqual([]);
      });

      it('gives back the pictures of the shadows of every bay with everything else', async () => {
        fetchHall = () => Promise.resolve(twoBaysLit());
        await load([porsche, bmw]);
        clock.tick();

        engine.dispose();

        expect(painter.pictures.length).toBeGreaterThan(1);
        expect(painter.pictures.filter(({ freed }) => !freed)).toEqual([]);
      });
    });

    describe('a picture that is complete', () => {
      /** Keeps the detailed models back, until the test hands them over. */
      let deliver: () => Promise<void>;
      const holdTheDetailedOnes = () => {
        const waiting: (() => void)[] = [];
        fetchCar = (url) =>
          url.endsWith('/far.glb')
            ? Promise.resolve(madeUpCar())
            : new Promise((resolve) => waiting.push(() => resolve(madeUpCar())));
        deliver = async () => {
          waiting.splice(0).forEach((handOver) => handOver());
          await work();
        };
      };
      const lit = () => window.__showroom!.walls.map(({ open }) => open === 1);

      beforeEach(() => {
        canvasIs(1280, 720);
        listen('complete', place);
      });

      it('has the detailed car at the visitor’s stop, and its light walls are as bright as they get', async () => {
        holdTheDetailedOnes();
        let walls: boolean[] = [];
        engine.on('complete', () => (walls = lit()));
        engine.goTo({ at: 'hall', position: 0 });
        await load([porsche, bmw]);
        untilItRests();
        const before = { heard: [...heard], lit: lit() };

        await deliver();
        untilItRests();

        expect(before).toEqual({ heard: [], lit: [true, true] });
        expect(heard).toEqual(['complete hall 0']);
        expect(walls).toEqual([true, true]);
      });

      it('waits for the light walls when the detailed car is there first', async () => {
        engine.goTo({ at: 'hall', position: 0 });
        await load([porsche]);
        const before = { heard: [...heard], lit: lit(), models: modelsAt('Bay_01') };

        untilItRests();

        expect(before).toEqual({ heard: [], lit: [false], models: ['stand-in/v1/hero.glb'] });
        expect(heard).toEqual(['complete hall 0']);
      });

      it('waits for no detailed model that does not come', async () => {
        fetchCar = blocked(HERO);
        engine.goTo({ at: 'hall', position: 0 });

        await load([porsche]);
        untilItRests();

        expect(heard).toEqual(['complete hall 0']);
      });

      it('waits for none of which it hears late that it does not come', async () => {
        let fail!: () => void;
        fetchCar = (url) =>
          url === HERO
            ? new Promise((_, reject) => (fail = () => reject(new Error('blocked'))))
            : Promise.resolve(madeUpCar());
        engine.goTo({ at: 'hall', position: 0 });
        await load([porsche]);
        untilItRests();
        const before = [...heard];

        fail();
        await work();

        expect([before, heard]).toEqual([[], ['complete hall 0']]);
      });

      it('waits for the detailed car of the level that the visitor has just chosen', async () => {
        engine.goTo({ at: 'hall', position: 1 });
        await load([porsche]);
        untilItRests();
        holdTheDetailedOnes();

        engine.setQuality('low');
        engine.goTo({ at: 'hall', position: 0 }, 'cut');
        untilItRests();
        await work();
        const before = { heard: [...heard], models: modelsAt('Bay_01') };
        await deliver();
        untilItRests();

        expect(before).toEqual({ heard: ['complete hall 1'], models: ['stand-in/v1/hero.glb'] });
        expect(heard).toEqual(['complete hall 1', 'complete hall 0']);
      });

      it('needs no car on the street, through whose gate nobody sees a detail', async () => {
        holdTheDetailedOnes();
        engine.goTo({ at: 'entrance' });

        await load([porsche]);
        untilItRests();

        expect(heard).toEqual(['complete entrance']);
      });

      it('is told of once at each place, and again when the visitor goes on', async () => {
        engine.goTo({ at: 'hall', position: 1 });
        await load([porsche, bmw]);
        untilItRests();

        engine.goTo({ at: 'hall', position: 2 }, 'cut');
        const leaving = [...heard];
        for (let tries = 0; tries < 3; tries++) {
          untilItRests();
          await work();
        }

        expect(leaving).toEqual(['complete hall 1']);
        expect(heard).toEqual(['complete hall 1', 'complete hall 2']);
      });
    });

    describe('its two models', () => {
      beforeEach(() => canvasIs(1280, 720));

      it('fetches the light model together with the hall, and the detailed one after it', async () => {
        await load([porsche]);

        expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO]);
      });

      it('shows the light model as soon as it is there, and lets the visitor arrive then', async () => {
        let deliver!: (car: Group) => void;
        fetchCar = (url) =>
          url === HERO
            ? new Promise((resolve) => (deliver = resolve))
            : Promise.resolve(madeUpCar());
        listen('arrived', place);
        engine.goTo({ at: 'hall', position: 0 });

        await load([porsche]);

        expect(heard).toEqual(['arrived hall 0']);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
        expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/far.glb']);
        deliver(madeUpCar());
        await work();
        expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/hero.glb']);
      });

      it('shows the detailed model in its place once it has come, and keeps the light one hidden for later', async () => {
        await load([porsche]);
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(carsAt('Bay_01').map(({ name }) => name)).toEqual([
          'stand-in/v1/far.glb',
          'stand-in/v1/hero.glb',
        ]);
        expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/hero.glb']);
      });

      it('gets the detailed model ready to be drawn before it shows it, and shows the light one until then', async () => {
        painter.pieces = 100;
        await load([porsche]);
        const meanwhile = { shown: modelsAt('Bay_01'), pieces: painter.piecesDone };
        await work();
        await work();

        expect(meanwhile.shown).toEqual(['stand-in/v1/far.glb']);
        // All of the scene, and some of the detailed model.
        expect(meanwhile.pieces).toBeGreaterThan(100);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        // As it is drawn: in the scene of the hall, through the camera of the visitor.
        const { scene, camera } = painter;
        const model = painter.scene?.getObjectByName('stand-in/v1/hero.glb');
        expect(painter.prepared.at(-1)).toMatchObject({ model, scene, camera });
      });

      it('gets nothing ready for the graphics card once the page has closed it', async () => {
        let deliver!: (car: Group) => void;
        fetchCar = (url) =>
          url === HERO
            ? new Promise((resolve) => (deliver = resolve))
            : Promise.resolve(madeUpCar());
        await load([porsche]);
        const before = painter.prepared.length;

        engine.dispose();
        deliver(madeUpCar());
        await settle();

        expect(painter.prepared.length).toBe(before);
      });

      it('keeps the light model when the detailed one does not come, and says which file did not', async () => {
        fetchCar = blocked(HERO);
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);

        await load([porsche]);
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
        expect(heard).toEqual(['problem model-failed stand-in/v1/hero.glb: Error: blocked']);
      });

      it('fetches only the detailed model when it is asked again after that', async () => {
        fetchCar = blocked(HERO);
        await load([porsche]);

        fetchCar = () => Promise.resolve(madeUpCar());
        await load([porsche]);
        clock.tick();

        expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO, HERO]);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      });

      it('shows the detailed model also when the light one did not come', async () => {
        fetchCar = blocked(FAR);

        await load([porsche]);
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      });

      it('fetches the light model too when it is asked again after it did not come, and keeps it hidden', async () => {
        fetchCar = blocked(FAR);
        await load([porsche]);

        fetchCar = () => Promise.resolve(madeUpCar());
        await load([porsche]);
        clock.tick();

        expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO, FAR]);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(carsAt('Bay_01')).toHaveLength(2);
      });

      it('lays the soft shadow once, under the light model, and keeps it for the detailed one', async () => {
        const small = madeUpCar();
        small.scale.setScalar(0.5);
        fetchCar = (url) => Promise.resolve(url === FAR ? small : madeUpCar());

        await load([porsche]);

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(shadowsAt('Bay_01')).toHaveLength(1);
        const shadow = new Box3().setFromObject(shadowsAt('Bay_01')[0]);
        expect(round([shadow.getSize(new Vector3()).x])).toEqual([2.115]);
      });
    });

    describe('its detailed models, which follow the visitor', () => {
      /** Five cars, one in each bay. */
      const five = [1, 2, 3, 4, 5].map((bay) => ({
        ...porsche,
        anchor: `Bay_0${bay}`,
        slug: `car-${bay}`,
        assetFolder: `car-${bay}/v1`,
        wallText: `CAR ${bay}`,
      }));
      /** The bays whose light or detailed models are among some files. */
      const baysOf = (kind: 'far' | 'hero', files: readonly string[]) =>
        files.flatMap((file) => {
          const [, bay, model] = /car-(\d)\/v1\/(\w+)\.glb$/.exec(file) ?? [];
          return model === kind ? [Number(bay)] : [];
        });
      const shown = () => baysOf('hero', window.__showroom!.models);
      /** Lets time pass until nothing moves, nothing waits and nothing is on its way. */
      const untilItIsQuiet = async () => {
        for (let frame = 0; frame < 600 && (clock.waiting || window.__showroom!.waiting); frame++) {
          await settle();
          clock.tick();
        }
      };

      beforeEach(() => canvasIs(1280, 720));

      it('come after the light models of all cars, of which that of the nearest bay is fetched first', async () => {
        engine.goTo({ at: 'hall', position: 4 });
        await load(five);

        expect(baysOf('far', asked)).toEqual([4, 3, 5, 2, 1]);
        expect(baysOf('hero', asked)).toEqual([4]);
        expect(asked.findIndex((url) => url.endsWith('/hero.glb'))).toBe(asked.length - 1);
      });

      it('come for the neighbours one after another, once the hall is quiet', async () => {
        let onTheirWay = 0;
        const most: number[] = [];
        fetchCar = async () => {
          most.push(++onTheirWay);
          await settle();
          onTheirWay--;
          return madeUpCar();
        };
        engine.goTo({ at: 'hall', position: 3 });
        await load(five);
        const whileTheWallsFadeUp = baysOf('hero', asked);
        most.length = 0;
        await untilItIsQuiet();

        expect(whileTheWallsFadeUp).toEqual([3]);
        expect(baysOf('hero', asked)).toEqual([3, 4, 2]);
        expect(most).toEqual([1, 1]);
        expect(shown()).toEqual([2, 3, 4]);
        // Then the hall rests.
        expect(clock.waiting).toBe(0);
      });

      it('hide the light one for good, also when they come while its shadows are still worked out', async () => {
        const late = new Map<string, () => void>();
        fetchCar = (url) =>
          url.includes('/car-2/')
            ? new Promise((resolve) => late.set(url, () => resolve(madeUpCar())))
            : Promise.resolve(madeUpCar());
        const two = five.slice(0, 2);
        const at = ({ slug }: BayCar): Destination => ({ at: 'car', slug, view: WHEELS });
        engine.goTo(at(two[0]));
        void engine.load(two);
        await work();
        late.get('/models/car-2/v1/far.glb')!();
        // Until its soft shadow lies there, which is the first piece of that work. The others wait for the camera.
        for (let frame = 0; frame < 40 && shadowsAt('Bay_02').length === 0; frame++) {
          await settle();
          clock.tick(0);
        }
        expect(shadowsAt('Bay_02')).toHaveLength(1);

        engine.goTo(at(two[1]));
        for (let frame = 0; frame < 5; frame++) {
          await settle();
          clock.tick();
        }
        late.get('/models/car-2/v1/hero.glb')!();
        await untilItIsQuiet();

        expect(modelsAt('Bay_02')).toEqual(['car-2/v1/hero.glb']);
      });

      it('come after "Try again" when they did not come at first, also in a hall that stands still', async () => {
        fetchCar = (url) =>
          url.endsWith('car-1/v1/hero.glb')
            ? Promise.reject(new Error('blocked'))
            : Promise.resolve(madeUpCar());
        engine.goTo({ at: 'hall', position: 0 });
        await load(five);
        await untilItIsQuiet();
        expect(shown()).toEqual([2]);

        fetchCar = () => Promise.resolve(madeUpCar());
        await engine.load(five);
        await untilItIsQuiet();

        expect(shown()).toEqual([1, 2]);
      });

      it('are given up when the visitor goes on, without a report, and fetched again when they come back', async () => {
        fetchCar = (url, _progress, signal) =>
          url.endsWith('/hero.glb')
            ? new Promise((_, fail) =>
                signal?.addEventListener('abort', () => fail(new Error('given up'))),
              )
            : Promise.resolve(madeUpCar());
        engine.goTo({ at: 'hall', position: 1 });
        await load(five);

        engine.goTo({ at: 'hall', position: 4 });
        await untilItRests();
        await work();
        const goneOn = window.__showroom!.waiting;
        engine.goTo({ at: 'hall', position: 1 });
        await work();

        expect(goneOn).toBe(1);
        expect(baysOf('hero', asked)).toEqual([1, 4, 1]);
        expect(window.__showroom?.problems).toEqual([]);
      });

      it('are freed two cars away, once the camera stands, and the light ones are shown again', async () => {
        const freed = new Map<string, string[]>();
        fetchCar = (url) => {
          const car = madeUpCar();
          freed.set(url, watchFreed(car));
          return Promise.resolve(car);
        };
        engine.goTo({ at: 'hall', position: 1 });
        await load(five);
        await untilItIsQuiet();
        const first = shown();

        engine.goTo({ at: 'hall', position: 3 });
        clock.tick();
        const onTheWay: number[][] = [];
        while (!window.__showroom!.arrived) {
          await settle();
          clock.tick();
          onTheWay.push(shown());
        }
        await untilItIsQuiet();

        expect(first).toEqual([1, 2]);
        // No car changes before the eyes of a visitor who flies away from it.
        for (const bays of onTheWay) {
          expect(bays).toContain(1);
        }
        expect(shown()).toEqual([2, 3, 4]);
        expect(modelsAt('Bay_01')).toEqual(['car-1/v1/far.glb']);
        expect(freed.get('/models/car-1/v1/hero.glb')?.sort()).toEqual(ALL_OF_A_CAR);
        // Of the light model only the paint of its file is gone, which the paint of the app replaced.
        expect(freed.get('/models/car-1/v1/far.glb')).toEqual(['material Body_Paint']);
      });

      it('take no more memory on the second tour of all cars than on the first', async () => {
        const held = new Set<string>();
        let made = 0;
        fetchCar = (url) => {
          const car = madeUpCar();
          const name = `${url} ${++made}`;
          held.add(name);
          const body = car.getObjectByName('Body') as Mesh;
          body.geometry.addEventListener('dispose', () => held.delete(name));
          return Promise.resolve(car);
        };
        engine.goTo({ at: 'hall', position: 1 });
        await load(five);
        const tour = async () => {
          const models: number[] = [];
          for (const position of [1, 2, 3, 4, 5]) {
            engine.goTo({ at: 'hall', position });
            await untilItIsQuiet();
            models.push(held.size);
          }
          return models;
        };

        // Five light models, and the detailed ones of the car at hand and of its neighbours.
        expect(await tour()).toEqual([7, 8, 8, 8, 7]);
        expect(await tour()).toEqual([7, 8, 8, 8, 7]);
      });

      it('go to the graphics card one piece in each frame while the camera moves', async () => {
        engine.goTo({ at: 'hall', position: 1 });
        await load(five);
        await untilItIsQuiet();
        painter.pieces = 20;
        const done: number[] = [];

        engine.goTo({ at: 'hall', position: 4 });
        clock.tick();
        while (!window.__showroom!.arrived) {
          await settle();
          const before = painter.piecesDone;
          clock.tick();
          done.push(painter.piecesDone - before);
        }

        expect(Math.max(...done)).toBe(1);
        expect(painter.piecesDone).toBeGreaterThan(20);
        expect(shown()).toContain(4);
      });
    });

    describe('its options', () => {
      beforeEach(() => canvasIs(1280, 720));
      /** A row of OptionEffects that gives a material a colour, as the seed data has it. */
      const colour = (
        color: string,
        targetName = 'Body_Paint',
        targetKind: OptionEffect['targetKind'] = 'material',
      ): OptionEffect => ({
        targetKind,
        targetName,
        action: 'color',
        property: null,
        color,
        number: null,
        assetPath: null,
      });
      const red = colour('#B5121B');
      const white = colour('#F2F1EC');

      it('dresses the bodywork of both models in the paint of the app, which has a clear coat', async () => {
        await load([porsche]);
        clock.tick();

        for (const file of ['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']) {
          expect(paintOf(file), file).toBeInstanceOf(MeshPhysicalMaterial);
          expect(paintOf(file).clearcoat, file).toBe(1);
        }
      });

      it('shows each model at once in the colours of the options that came with its car', async () => {
        await load([{ ...porsche, effects: [white] }]);
        clock.tick();

        expect(paintOf('stand-in/v1/far.glb').color.getHexString()).toBe('f2f1ec');
        expect(paintOf('stand-in/v1/hero.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('dresses the detailed model in the chosen options before it gets it ready, so that its shaders fit', async () => {
        const paintWhenReady: string[] = [];
        const getReady = painter.getReady.bind(painter);
        painter.getReady = (model, scene, camera) => {
          if (model !== scene) {
            const body = model.getObjectByName('Body') as Mesh<BoxGeometry, MeshStandardMaterial>;
            paintWhenReady.push(body.material.color.getHexString());
          }
          return getReady(model, scene, camera);
        };
        engine.applyEffects(porsche.slug, [white]);

        await load([porsche]);

        expect(paintWhenReady).toEqual(['f2f1ec']);
      });

      describe('its rims', () => {
        const MESH = 'rims/mesh/v1/rim.glb';
        const HERO_FILE = 'stand-in/v1/hero.glb';
        /** The rims of an option on all four wheels: the car's own for "self". */
        const rims = (assetPath: string): OptionEffect => ({
          targetKind: 'slot',
          targetName: 'Wheel_Slots',
          action: 'model-swap',
          property: null,
          color: null,
          number: null,
          assetPath,
        });
        /** Whether the front left wheel of a model shows the car's own rim, and the rim of the file. */
        const wears = (model: string) => {
          const wheel = painter.scene?.getObjectByName(model)?.getObjectByName('Wheel_FL');
          return {
            own: wheel?.getObjectByName('Rim_FL')?.visible,
            other: wheel?.getObjectByName(MESH)?.visible ?? null,
          };
        };
        /** A car on four rims, and the rim's file, which comes when `rim` says so. */
        const carAndRim = (rim: () => Promise<Group>) => (url: string) =>
          url === `/models/${MESH}` ? rim() : Promise.resolve(madeUpCarOnRims());

        it('puts the rims of an option on the detailed model, which comes with them on', async () => {
          let deliver!: (rim: Group) => void;
          fetchCar = carAndRim(() => new Promise((resolve) => (deliver = resolve)));
          engine.applyEffects(porsche.slug, [rims(MESH)]);

          await load([porsche]);

          expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
          deliver(madeUpRim());
          await work();

          expect(modelsAt('Bay_01')).toEqual([HERO_FILE]);
          expect(wears(HERO_FILE)).toEqual({ own: false, other: true });
          expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', MESH, HERO_FILE]);
          // The light model has no wheels of its own, and takes no rims.
          expect(asked.filter((url) => url.includes('/rims/'))).toEqual([`/models/${MESH}`]);
        });

        it('changes the rims when the visitor chooses others, and shows the car\'s own again for "self"', async () => {
          fetchCar = carAndRim(() => Promise.resolve(madeUpRim()));
          await load([porsche]);

          engine.applyEffects(porsche.slug, [rims(MESH)]);
          await work();

          expect(wears(HERO_FILE)).toEqual({ own: false, other: true });

          engine.applyEffects(porsche.slug, [rims('self')]);
          clock.tick();

          expect(wears(HERO_FILE)).toEqual({ own: true, other: false });
          expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', HERO_FILE]);
        });

        it('frees a rim that comes after the page closed, and gets nothing ready for it', async () => {
          let deliver!: (rim: Group) => void;
          fetchCar = carAndRim(() => new Promise((resolve) => (deliver = resolve)));
          await load([porsche]);
          engine.applyEffects(porsche.slug, [rims(MESH)]);
          await settle();

          engine.dispose();
          const rim = madeUpRim();
          const freed = watchFreed(rim);
          deliver(rim);
          await settle();

          expect(freed.sort()).toEqual(['material Rim_Metal', 'picture of Rim_Metal', 'shape ']);
          expect(painter.prepared.map(({ model }) => model.name)).toEqual(['', HERO_FILE]);
        });

        it('reports an option for rims on a car whose wheels have none of their own, once', async () => {
          fetchCar = (url) => Promise.resolve(url.includes('/rims/') ? madeUpRim() : madeUpCar());
          listen('problem', ({ kind, detail }) => `${kind} ${detail}`);

          await load([{ ...porsche, effects: [rims('self')] }]);
          engine.applyEffects(porsche.slug, [rims(MESH)]);
          await work();

          expect(heard).toEqual([`problem missing-target Wheel_Slots in ${HERO_FILE}`]);
        });

        it('fetches a rim that did not come once more when the page tries again', async () => {
          let blocking = true;
          fetchCar = carAndRim(() =>
            blocking ? Promise.reject(new Error('blocked')) : Promise.resolve(madeUpRim()),
          );
          listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
          engine.applyEffects(porsche.slug, [rims(MESH)]);

          await load([porsche]);
          clock.tick();

          expect(heard).toEqual([`problem model-failed ${MESH}: Error: blocked`]);
          expect(wears(HERO_FILE)).toEqual({ own: true, other: null });

          blocking = false;
          await load([porsche]);
          await settle();
          clock.tick();

          expect(wears(HERO_FILE)).toEqual({ own: false, other: true });
        });
      });

      it('lets the paint glide to a colour that the visitor chooses, and draws until it is there', async () => {
        await load([{ ...porsche, effects: [red] }]);
        clock.tick();
        const paint = paintOf('stand-in/v1/hero.glb');

        engine.applyEffects(porsche.slug, [white]);
        clock.tick();
        clock.tick(300);
        const halfway = paint.color.getHexString();
        untilItRests();

        expect(halfway).not.toBe('b5121b');
        expect(halfway).not.toBe('f2f1ec');
        expect(paint.color.getHexString()).toBe('f2f1ec');
        expect(clock.waiting).toBe(0);
      });

      it('shows the tests the colours that the options give its materials, also while they glide', async () => {
        await load([{ ...porsche, effects: [red] }]);
        clock.tick();
        expect(window.__showroom?.colors).toEqual({ [porsche.slug]: { Body_Paint: '#b5121b' } });

        engine.applyEffects(porsche.slug, [white]);
        clock.tick();
        clock.tick(300);
        const halfway = window.__showroom?.colors[porsche.slug]?.['Body_Paint'];
        untilItRests();

        expect(halfway).not.toBe('#b5121b');
        expect(halfway).not.toBe('#f2f1ec');
        expect(window.__showroom?.colors).toEqual({ [porsche.slug]: { Body_Paint: '#f2f1ec' } });
      });

      it('remembers what was chosen for a car, and shows its detailed model so when it comes', async () => {
        let deliver!: (car: Group) => void;
        fetchCar = (url) =>
          url === HERO
            ? new Promise((resolve) => (deliver = resolve))
            : Promise.resolve(madeUpCar());
        await load([{ ...porsche, effects: [red] }]);

        engine.applyEffects(porsche.slug, [white]);
        untilItRests();
        deliver(madeUpCar());
        await work();

        expect(paintOf('stand-in/v1/hero.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('keeps what was chosen when the cars are loaded again, and when the level changes', async () => {
        await load([{ ...porsche, effects: [red] }]);
        engine.applyEffects(porsche.slug, [white]);
        untilItRests();

        await load([{ ...porsche, effects: [red] }]);
        engine.setQuality('low');
        await work();

        expect(paintOf('stand-in/v1/far.glb').color.getHexString()).toBe('f2f1ec');
        expect(paintOf('stand-in/v1/lite.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('remembers a choice for a car that is not in the hall yet', async () => {
        engine.applyEffects(porsche.slug, [white]);

        await load([{ ...porsche, effects: [red] }]);
        clock.tick();

        expect(paintOf('stand-in/v1/hero.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('reports a part that an option of the car names and its detailed model lacks, once', async () => {
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
        const callipers = colour('#C8102E', 'Caliper_Paint');

        await load([{ ...porsche, effects: [callipers] }]);
        engine.applyEffects(porsche.slug, [callipers]);

        expect(heard).toEqual(['problem missing-target Caliper_Paint in stand-in/v1/hero.glb']);
      });

      it('reports an effect that can change nothing on a part, on the wall or on the accent light, once', async () => {
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
        const effects: OptionEffect[] = [
          // No model of a car takes the picture of an option yet.
          { ...red, action: 'texture', color: null, assetPath: 'liveries/dots/v1.webp' },
          { ...red, action: 'number', property: 'stripes', color: null, number: 3 },
          {
            ...colour('#FFFFFF', 'Light_Wall', 'wall'),
            action: 'number',
            property: 'height',
            number: 3,
          },
          { ...colour('#FFFFFF', 'Accent_Glow', 'light'), action: 'number', property: 'width' },
        ];

        await load([{ ...porsche, effects }]);
        engine.applyEffects(porsche.slug, effects);

        expect([...heard].sort()).toEqual([
          'problem missing-target Accent_Glow.width in the hall',
          'problem missing-target Body_Paint.stripes in stand-in/v1/hero.glb',
          'problem missing-target Body_Paint.texture in stand-in/v1/hero.glb',
          'problem missing-target Light_Wall.height in the hall',
        ]);
      });

      it('looks in the file for nothing that it makes itself: the light wall, the accent light, the wheel slots', async () => {
        fetchCar = () => Promise.resolve(madeUpCarOnRims());
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
        const rims: OptionEffect = {
          ...colour('#000000', 'Wheel_Slots', 'slot'),
          action: 'model-swap',
          color: null,
          assetPath: 'self',
        };

        await load([
          {
            ...porsche,
            effects: [
              colour('#B5121B', 'Light_Wall', 'wall'),
              colour('#FFFFFF', 'Accent_Glow', 'light'),
              rims,
            ],
          },
        ]);

        expect(heard).toEqual([]);
      });

      it('gives back the paint that it made for each model', async () => {
        await load([porsche]);
        clock.tick();
        const freed: string[] = [];
        for (const file of ['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']) {
          paintOf(file).addEventListener('dispose', () => freed.push(file));
        }

        engine.dispose();

        expect(freed.sort()).toEqual(['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']);
      });
    });

    describe('its light wall', () => {
      beforeEach(() => canvasIs(1280, 720));
      /** A row of OptionEffects that gives the light wall a colour, as each paint of the seed data has one. */
      const wallColour = (color: string): OptionEffect => ({
        targetKind: 'wall',
        targetName: 'Light_Wall',
        action: 'color',
        property: null,
        color,
        number: null,
        assetPath: null,
      });
      /** The look of the option "Light wall": 0 the paint's colour, 1 white, 2 stripes. */
      const wallLook = (mode: number): OptionEffect => ({
        targetKind: 'wall',
        targetName: 'Light_Wall',
        action: 'number',
        property: 'mode',
        color: null,
        number: mode,
        assetPath: null,
      });
      const red = { ...porsche, effects: [wallColour('#D8232D')] };
      /** The light walls as the tests see them. */
      const walls = () => window.__showroom?.walls ?? [];
      /** The light wall that stands at a point of the hall, in the last picture. */
      const wallAt = (anchor: string) =>
        thingsAt(anchor).find(({ name }) => name === 'Light_Wall') as
          Mesh<PlaneGeometry, ShaderMaterial> | undefined;
      /** The pictures of light that were made, the last first: what each showed, from where. */
      const pictures = () => painter.lights.map(({ lamps, from }) => ({ lamps, from })).reverse();

      it('stands behind the car with its name, on the point of the hall, and faces the hall', async () => {
        await load([porsche]);
        clock.tick();

        const wall = wallAt('Wall_Bay_01');
        expect(drawn).toEqual(['911 TURBO on 8.8 × 4.7 m']);
        expect(wall?.getWorldDirection(new Vector3()).toArray().map(Math.round)).toEqual([
          -1, 0, 0,
        ]);
        expect(walls()).toEqual([
          {
            bay: 'Bay_01',
            text: '911 TURBO',
            nameShare: 0.6,
            typeface: 'Mona Sans Wide',
            open: 0,
            behind: 0,
            color: '#ffffff',
            name: { scale: 1, offsetM: 0 },
            nameSeen: 1,
          },
        ]);
      });

      it('glows in the colour of the paint from the start', async () => {
        await load([red]);

        expect(walls().map(({ color }) => color)).toEqual(['#d8232d']);
      });

      it('fades up in 1.1 s, while frames follow one another, and then rests', async () => {
        // Its first pictures pass while the engine loads, in frames that take no time.
        await load([porsche]);

        // As the shader gets it: the state of the tests rounds it.
        const brightness: number[] = [];
        for (let frame = 0; frame < 80; frame++) {
          clock.tick(16);
          brightness.push(wallAt('Wall_Bay_01')?.material.uniforms['open'].value as number);
        }

        // After 544 ms, almost half; and 69 frames of 16 ms are the first to reach 1.1 s.
        expect(brightness[33]).toBeCloseTo(0.49, 2);
        expect(brightness.indexOf(1)).toBe(68);
        expect(clock.waiting).toBe(0);
      });

      it('fades up before the eyes of the visitor, also when its first picture holds the browser', async () => {
        void engine.load([porsche]);
        // The first picture that shows the hall.
        while (!painter.view?.shapes.includes('Floor')) {
          await settle();
          clock.tick();
        }

        // The graphics card gets its shaders ready, and the next picture comes almost a second later.
        clock.tick(950);
        expect(walls()[0].open).toBe(0);

        // From here on every moment counts, however many pictures the computer draws in it.
        clock.tick(550);
        expect(walls()[0].open).toBeCloseTo(0.5, 2);
        clock.tick(550);
        expect(walls()[0].open).toBe(1);
      });

      it('fades and takes a new colour as quickly on a computer that needs a second for each picture', async () => {
        await load([red]);
        untilItRests();

        engine.setLightWalls(false);
        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        clock.tick();
        // This one might be a single late one, which counts for less.
        clock.tick(1000);
        clock.tick(1000);
        expect(walls().map(({ color }) => color)).toEqual(['#f0b400']);
        clock.tick(1000);
        expect(walls().map(({ open }) => open)).toEqual([0]);
      });

      it('lets the car and the steel mirror the wall once it has faded up', async () => {
        await load([porsche]);
        untilItRests();

        const lastFrom = (x: number, y: number, z: number) =>
          painter.lights.filter(({ from }) => from.join(' ') === `${x} ${y} ${z}`).at(-1)!;
        const bay = lastFrom(3.5, 1.6, -18);
        const hall = lastFrom(0, 2, -34);
        expect(hall.lamps).toContain('Light_Wall');
        expect(bay.lamps).toContain('Light_Wall');
        expect([bay.glows, hall.glows]).toEqual([[1], [1]]);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(painter.view?.litBy).toBe(hall.texture);
        // The pictures of the dark wall are freed. The street's stays: the walls hardly reach it.
        expect(
          painter.lights
            .filter((light) => !light.freed && light !== bay && light !== hall)
            .map(({ from }) => from),
        ).toEqual([[0, 2.5, 6]]);
      });

      it('glides to the colour of a new paint with the car, and the light on the car follows a few times on High', async () => {
        await load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();

        expect(walls().map(({ color }) => color)).toEqual(['#f0b400']);
        // At 256 ms, at 512 ms and at the end, each time the picture of the bay and then the one of the hall.
        expect(painter.lights.length - before).toBe(6);
        expect(
          pictures()
            .slice(0, 2)
            .map(({ from }) => from),
        ).toEqual([
          [0, 2, -34],
          [3.5, 1.6, -18],
        ]);
      });

      it('makes the picture of every bay again when a wall changes, and each car goes on mirroring its own', async () => {
        await load([red, bmw]);
        untilItRests();

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();

        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(mirroredAt('Bay_02')).toEqual([ABOVE_BAY_02]);
        // That of the street, and then those of the bay in front of the visitor, of the hall and of the other bay: the
        // older ones are freed.
        expect(painter.lights.filter(({ freed }) => !freed).map(({ from }) => from)).toEqual([
          [0, 2.5, 6],
          [3.5, 1.6, -18],
          painter.lights[0].from,
          [-3.5, 1.6, -28],
        ]);
      });

      it('makes one picture of light in a frame at most, and none in the frame after it', async () => {
        await load([red, bmw]);
        untilItRests();

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        const made: number[] = [];
        for (let frame = 0; frame < 80; frame++) {
          const before = painter.lights.length;
          clock.tick(16);
          made.push(painter.lights.length - before);
        }

        const when = made.flatMap((count, frame) => (count > 0 ? [frame] : []));
        expect(clock.waiting).toBe(0);
        // Two while the wall glides, twice, and at the end one more, for the other bay.
        expect(when.length).toBe(7);
        expect(Math.max(...made)).toBe(1);
        expect(Math.min(...when.slice(1).map((frame, k) => frame - when[k]))).toBe(2);
      });

      it.each([
        { what: 'its fade', lastsMs: 1100, change: () => engine.setLightWalls(true) },
        {
          what: 'the way to a new colour',
          lastsMs: 600,
          change: () => engine.applyEffects(porsche.slug, [wallColour('#F0B400')]),
        },
        {
          what: 'the way to another look',
          lastsMs: 600,
          change: () => engine.applyEffects(porsche.slug, [wallColour('#D8232D'), wallLook(1)]),
        },
      ])(
        'is mirrored as it rests, also when a picture of light was made 5 ms before the end of $what',
        async ({ what, lastsMs, change }) => {
          await load([red]);
          untilItRests();
          if (what === 'its fade') {
            engine.setLightWalls(false);
            untilItRests();
          }
          const before = painter.lights.length;

          change();
          // The first frame starts the clock, and of the third, a single late one, 100 ms count.
          [0, 95, 1000, lastsMs - 200].forEach((ms) => clock.tick(ms));
          untilItRests();

          const atRest = shownBy(wallAt('Wall_Bay_01')!);
          const [early] = painter.lights.slice(before);
          const mirrored = painter.lights.filter(({ from, freed }) => from[2] < 0 && !freed);
          expect(early.walls).not.toEqual([atRest]);
          expect(mirrored.map(({ walls }) => walls)).toEqual([[atRest], [atRest]]);
        },
      );

      it('makes the light on the car again only once, at the end, on Low', async () => {
        engine.setQuality('low');
        await load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();

        expect(painter.lights.length - before).toBe(2);
      });

      it('makes no picture of light again for a paint that leaves the wall as it is', async () => {
        await load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#D8232D')]);
        untilItRests();

        expect(painter.lights.length).toBe(before);
      });

      it('fades down and up again for the ?perf panel', async () => {
        await load([porsche]);
        untilItRests();

        engine.setLightWalls(false);
        untilItRests();
        const down = walls()[0].open;
        engine.setLightWalls(true);
        untilItRests();

        expect([down, walls()[0].open]).toEqual([0, 1]);
      });

      /**
       * The colour of the light that the floor's shader gets from the first wall: the wall's colour times its
       * brightness of 0.5 and its fade.
       */
      const onTheFloor = () => {
        const floor = painter.scene?.getObjectByName('Floor') as Mesh<
          BoxGeometry,
          MeshBasicMaterial
        >;
        const shader = {
          uniforms: {} as Record<string, { value: unknown }>,
          vertexShader: ShaderLib.basic.vertexShader,
          fragmentShader: ShaderLib.basic.fragmentShader,
        };
        floor.material.onBeforeCompile(shader as never, {} as never);
        const [tint] = shader.uniforms['wallTints'].value as Vector3[];
        return tint.toArray().map((value) => Math.round(value * 1000) / 1000);
      };
      /** A colour of the seed as the shader gets it: without the brightening of a screen, times the wall's 0.5. */
      const halfOf = (hex: string) =>
        new Color(hex).toArray().map((value) => Math.round(value * 500) / 1000);

      it('lights the floor, the brick and the boards around it in its colour as it fades up', async () => {
        await load([red]);
        clock.tick();
        const dark = onTheFloor();
        // Halfway through its fade, a wall glows half as bright, and so does its light.
        for (let frame = 0; frame < 34; frame++) clock.tick(16);
        const [halfway] = onTheFloor();

        untilItRests();

        expect(dark).toEqual([0, 0, 0]);
        expect(halfway).toBeCloseTo(halfOf('#D8232D')[0] / 2, 1);
        expect(onTheFloor()).toEqual(halfOf('#D8232D'));
      });

      it('changes the light around it with the paint, and fades it with the wall', async () => {
        await load([red]);
        untilItRests();

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();
        const amber = onTheFloor();
        engine.setLightWalls(false);
        untilItRests();

        expect(amber).toEqual(halfOf('#F0B400'));
        expect(onTheFloor()).toEqual([0, 0, 0]);
      });

      it('lights the hall in white for the white wall, and with less of its colour for the striped one', async () => {
        await load([red]);
        untilItRests();

        engine.applyEffects(porsche.slug, [wallColour('#D8232D'), wallLook(1)]);
        untilItRests();
        const white = onTheFloor();
        engine.applyEffects(porsche.slug, [wallColour('#D8232D'), wallLook(2)]);
        untilItRests();

        expect(white).toEqual(halfOf('#F2F2F2'));
        // A third of the striped wall lies in bands at 30% of its colour.
        expect(onTheFloor()[0]).toBeCloseTo(halfOf('#D8232D')[0] * (1 - STRIPE_SHARE * 0.7), 3);
      });

      it('makes the pictures of light again when the wall takes another look', async () => {
        await load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#D8232D'), wallLook(2)]);
        untilItRests();

        expect(painter.lights.length).toBeGreaterThan(before);
      });

      it('stays dark when it comes after the walls were faded down', async () => {
        engine.setLightWalls(false);
        await load([porsche]);
        untilItRests();

        expect(walls()[0].open).toBe(0);
      });

      it('is missing when it cannot be drawn, and its car stands there without it', async () => {
        drawWall = () => Promise.reject(new Error('no canvas'));

        await load([porsche]);
        untilItRests();

        expect(walls()).toEqual([]);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(window.__showroom?.problems).toEqual([
          `flaw: the light wall of ${porsche.slug}: Error: no canvas`,
        ]);
      });

      it('takes a new name, and frees the picture of the old one', async () => {
        await load([porsche]);
        untilItRests();
        const old = wallAt('Wall_Bay_01')?.material.uniforms['pattern'].value as Texture;
        let freed = false;
        old.addEventListener('dispose', () => (freed = true));

        const before = painter.lights.length;
        await load([{ ...porsche, wallText: 'WWWWWWWWWWWWWWWW' }]);
        untilItRests();

        expect(drawn).toEqual(['911 TURBO on 8.8 × 4.7 m', 'WWWWWWWWWWWWWWWW on 8.8 × 4.7 m']);
        expect(walls().map(({ text, open }) => [text, open])).toEqual([['WWWWWWWWWWWWWWWW', 1]]);
        expect(freed).toBe(true);
        // The car and the steel mirror the new name: the picture of the hall, then the one of the bay.
        expect(painter.lights.length - before).toBe(2);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
      });

      it('lists the walls by their bay, whichever name is drawn first', async () => {
        const waiting = new Map<string, (pattern: WallPattern) => void>();
        drawWall = (text) => new Promise((resolve) => waiting.set(text, resolve));
        const pattern = () => ({
          texture: new Texture(),
          nameShare: 0.6,
          nameHeightShare: 0.17,
          typeface: 'Mona Sans Wide',
        });
        const second: BayCar = {
          ...porsche,
          anchor: 'Bay_02',
          slug: 'bmw-m3-1986',
          wallText: 'M3',
        };

        void engine.load([porsche, second]);
        await work();
        waiting.get('M3')!(pattern());
        await work();
        waiting.get('911 TURBO')!(pattern());
        await work();

        expect(walls().map(({ bay }) => bay)).toEqual(['Bay_01', 'Bay_02']);
      });

      it('shows only the last name, when the page asks for another while the first is drawn', async () => {
        const waiting: ((pattern: WallPattern) => void)[] = [];
        drawWall = () => new Promise((resolve) => waiting.push(resolve));
        const first = {
          texture: new Texture(),
          nameShare: 0.6,
          nameHeightShare: 0.17,
          typeface: 'Mona Sans Wide',
        };
        let freed = false;
        first.texture.addEventListener('dispose', () => (freed = true));

        void engine.load([porsche]);
        void engine.load([{ ...porsche, wallText: 'M3' }]);
        await work();
        waiting[0](first);
        await work();
        waiting[1]({ ...first, texture: new Texture() });
        await work();

        expect(walls().map(({ text }) => text)).toEqual(['M3']);
        expect(freed).toBe(true);
      });

      it('is not put up where the hall has no point for it, and the hall says so', async () => {
        fetchHall = () => Promise.resolve(without(madeUpHall(), 'Wall_Bay_01'));

        await load([porsche]);
        clock.tick();

        expect(walls()).toEqual([]);
        expect(window.__showroom?.problems).toContain('missing-target: Wall_Bay_01');
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      });

      it('is freed with the engine', async () => {
        await load([porsche]);
        clock.tick();
        const wall = wallAt('Wall_Bay_01');
        const picture = wall?.material.uniforms['pattern'].value as Texture;
        const freed: string[] = [];
        wall?.geometry.addEventListener('dispose', () => freed.push('shape'));
        wall?.material.addEventListener('dispose', () => freed.push('material'));
        picture.addEventListener('dispose', () => freed.push('picture'));

        engine.dispose();

        expect(freed.sort()).toEqual(['material', 'picture', 'shape']);
      });
    });

    it('fetches the lighter detailed model on Low', async () => {
      engine.dispose();
      start({ quality: 'low' });

      await load([porsche]);

      expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, LITE]);
    });

    it('puts it where the middle of the bay is, turned as the hall is turned', async () => {
      const hall = madeUpHall();
      hall.rotation.y = Math.PI / 2;
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);

      await load([porsche]);
      clock.tick();

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      for (const model of carsAt('Bay_01')) {
        // Turned by 90°, the bay at (3.5, 0, -18) lies at (-18, 0, -3.5), and the nose points to +X.
        const nose = new Vector3(0, 0, 1).applyQuaternion(
          model.getWorldQuaternion(new Quaternion()),
        );
        expect(round(model.getWorldPosition(new Vector3()).toArray())).toEqual([-18, 0, -3.5]);
        expect(round(nose.toArray())).toEqual([1, 0, 0]);
      }
    });

    it('lays a soft shadow under the car', async () => {
      canvasIs(1280, 720);

      await load([porsche]);
      clock.tick();

      expect(shadowsAt('Bay_01')).toHaveLength(1);
      expect(painter.view?.shapes).toContain('Contact_Shadow');
    });

    it('fits the shadow to the size of the car: 0.55 m more on every side', async () => {
      canvasIs(1280, 720);

      await load([porsche]);
      clock.tick();

      // The made-up car is 1.8 m wide and 4.4 m long, and its tyre reaches out to 1.13 m. Its bay is at x 3.5.
      const [shadow] = shadowsAt('Bay_01');
      const box = new Box3().setFromObject(shadow);
      expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([
        2.05, 5.18, -20.75, -15.25,
      ]);
    });

    it('lays no shadow where no car came', async () => {
      fetchCar = () => Promise.reject(new Error('404'));
      canvasIs(1280, 720);

      await load([porsche]);
      clock.tick();

      expect(carsAt('Bay_01')).toEqual([]);
      expect(shadowsAt('Bay_01')).toEqual([]);
    });

    describe('its accent light', () => {
      beforeEach(() => canvasIs(1280, 720));
      /** A row of OptionEffects that gives the accent light a colour, as the seed data has it. */
      const accentColour = (color: string): OptionEffect => ({
        targetKind: 'light',
        targetName: 'Accent_Glow',
        action: 'color',
        property: null,
        color,
        number: null,
        assetPath: null,
      });
      /** The accent lights that lie at a point of the hall, in the last picture. */
      const accentsAt = (anchor: string) =>
        thingsAt(anchor).filter(({ name }) => name === 'Accent_Glow') as Mesh<
          ShapeGeometry,
          ShaderMaterial
        >[];
      const colourOf = ({ material }: Mesh<ShapeGeometry, ShaderMaterial>) =>
        (material.uniforms['color'].value as Color).getHexString();

      it('lies on the floor around the car, in its bay and not in the car, so that it casts no shadow', async () => {
        await load([porsche]);
        clock.tick();

        const accents = accentsAt('Bay_01');
        expect(accents).toHaveLength(1);
        // The made-up car reaches from x 2.6 to 4.63 and from z -20.2 to -15.8. The middle of the strip lies 25 cm
        // around it, and its outer edge 2 cm further.
        const box = new Box3().setFromObject(accents[0]);
        expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([
          2.33, 4.9, -20.47, -15.53,
        ]);
        expect(painter.view?.shapes).toContain('Accent_Glow');
        // White, until the car's options give it a colour.
        expect(accents.map(colourOf)).toEqual(['ffffff']);
      });

      it("glows in the colour of the car's option from the start", async () => {
        await load([{ ...porsche, effects: [accentColour('#FFB066')] }]);
        clock.tick();

        expect(accentsAt('Bay_01').map(colourOf)).toEqual(['ffb066']);
      });

      it('glides to a colour that the visitor chooses, and then rests', async () => {
        await load([porsche]);
        untilItRests();
        const [accent] = accentsAt('Bay_01');

        engine.applyEffects(porsche.slug, [accentColour('#6FB7FF')]);
        clock.tick();
        clock.tick(300);
        const halfway = colourOf(accent);
        untilItRests();

        expect(halfway).not.toBe('ffffff');
        expect(halfway).not.toBe('6fb7ff');
        expect(colourOf(accent)).toBe('6fb7ff');
        expect(clock.waiting).toBe(0);
      });

      it('fits itself to the model that is shown', async () => {
        const small = madeUpCar();
        small.scale.setScalar(0.5);
        let deliver!: (car: Group) => void;
        fetchCar = (url) =>
          url === FAR ? Promise.resolve(small) : new Promise((resolve) => (deliver = resolve));
        const width = () =>
          new Box3().setFromObject(accentsAt('Bay_01')[0]).getSize(new Vector3()).x;

        await load([porsche]);
        const aroundTheLightModel = width();
        deliver(madeUpCar());
        await work();

        expect(accentsAt('Bay_01')).toHaveLength(1);
        expect(round([aroundTheLightModel, width()])).toEqual([1.555, 2.57]);
      });

      it('glides to the colour of another car that the page puts into the bay', async () => {
        await load([{ ...porsche, effects: [accentColour('#FFB066')] }]);
        untilItRests();
        const [accent] = accentsAt('Bay_01');

        await load([
          {
            ...porsche,
            slug: 'bmw-m3-1986',
            assetFolder: 'bmw-m3-1986/v1',
            wallText: 'M3',
            effects: [accentColour('#6FB7FF')],
          },
        ]);
        clock.tick();
        clock.tick(300);
        const halfway = colourOf(accent);
        untilItRests();

        expect(accentsAt('Bay_01')).toHaveLength(1);
        expect(accentsAt('Bay_01')[0]).toBe(accent);
        expect(halfway).not.toBe('ffb066');
        expect(colourOf(accent)).toBe('6fb7ff');
      });

      it('lies in no bay where no car came', async () => {
        fetchCar = () => Promise.reject(new Error('404'));

        await load([porsche]);
        clock.tick();

        expect(accentsAt('Bay_01')).toEqual([]);
      });

      it('is taken out of its bay and freed with the engine', async () => {
        await load([porsche]);
        clock.tick();
        const [accent] = accentsAt('Bay_01');
        const freed: string[] = [];
        accent.geometry.addEventListener('dispose', () => freed.push('shape'));
        accent.material.addEventListener('dispose', () => freed.push('material'));

        engine.dispose();

        expect(accent.parent).toBeNull();
        expect(freed.sort()).toEqual(['material', 'shape']);
      });
    });

    it('swaps the detailed model when the visitor changes the level, and frees the one it replaces', async () => {
      const hero = madeUpCar();
      const freed = watchFreed(hero);
      fetchCar = (url) => Promise.resolve(url === HERO ? hero : madeUpCar());
      canvasIs(1280, 720);
      await load([porsche]);

      engine.setQuality('low');
      await work();

      expect(asked.at(-1)).toBe(LITE);
      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('gives up the detailed model that is on its way when the level wants another one', async () => {
      canvasIs(1280, 720);
      fetchCar = (url, _progress, signal) =>
        url === HERO
          ? new Promise((_, fail) =>
              signal?.addEventListener('abort', () => fail(new Error('given up'))),
            )
          : Promise.resolve(madeUpCar());
      await load([porsche]);

      engine.setQuality('low');
      await work();

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
      expect(window.__showroom?.problems).toEqual([]);
    });

    it('frees a detailed model that comes after the visitor has changed the level back', async () => {
      canvasIs(1280, 720);
      await load([porsche]);
      const lite = madeUpCar();
      const freed = watchFreed(lite);
      let deliver!: (car: Group) => void;
      fetchCar = () => new Promise((resolve) => (deliver = resolve));

      engine.setQuality('low');
      await work();
      engine.setQuality('high');
      deliver(lite);
      await work();

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('shows what cannot be got ready before it is drawn all the same, and says why it came late', async () => {
      // eslint-disable-next-line require-yield
      painter.getReady = function* () {
        throw new Error('no such shader');
      };
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });

      await load([porsche]);
      untilItRests();

      expect(window.__showroom).toMatchObject({
        arrived: true,
        models: ['hall/v3/hall.glb', 'stand-in/v1/hero.glb'],
        problems: [
          'flaw: the first picture: Error: no such shader',
          'flaw: the first picture of stand-in/v1/hero.glb: Error: no such shader',
        ],
      });
    });

    it('goes on without the shaders that it cannot make beforehand, and says why', async () => {
      // eslint-disable-next-line require-yield
      painter.compile = function* () {
        throw new Error('no such shader');
      };
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });

      await load([porsche]);
      untilItRests();

      expect(window.__showroom?.arrived).toBe(true);
      expect(window.__showroom?.problems).toContain(
        'flaw: the shaders of hall/v3/hall.glb: Error: no such shader',
      );
    });

    it('reports a bay that the hall does not have, frees what it fetched for it, and still arrives', async () => {
      const far = madeUpCar();
      const freed = watchFreed(far);
      fetchCar = (url) => Promise.resolve(url === FAR ? far : madeUpCar());
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await load([{ ...porsche, anchor: 'Bay_09' }]);

      expect(heard).toEqual(['problem missing-target Bay_09', 'arrived hall 0']);
      expect(asked).not.toContain(HERO);
      expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('says which files of a car did not come, and arrives without it', async () => {
      fetchCar = () => Promise.reject(new Error('404'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await load([porsche]);

      expect(heard.sort()).toEqual([
        'arrived hall 0',
        'problem model-failed stand-in/v1/far.glb: Error: 404',
        'problem model-failed stand-in/v1/hero.glb: Error: 404',
      ]);
      expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb']);
    });

    it('fetches only what is missing when it is asked again', async () => {
      fetchCar = () => Promise.reject(new Error('offline'));
      await load([porsche]);

      fetchCar = () => Promise.resolve(madeUpCar());
      await load([porsche]);

      expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO, FAR, HERO]);
      expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/hero.glb']);
    });

    it('says of each file that had not come when it has, once, and nothing of one that comes at once', async () => {
      let online = false;
      fetchCar = () =>
        online ? Promise.resolve(madeUpCar()) : Promise.reject(new Error('offline'));
      listen('solved', ({ file }) => file);
      await load([porsche]);
      const early = [...heard];

      online = true;
      await load([porsche]);
      await load([porsche]);

      expect(early).toEqual([]);
      expect(heard).toEqual(['solved stand-in/v1/far.glb', 'solved stand-in/v1/hero.glb']);
    });

    it('fetches each file once when the second call comes before the files', async () => {
      await Promise.all([load([porsche]), load([porsche])]);

      expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO]);
    });

    it('adds up all files for the loading screen, and names the total only when every file knows its size', async () => {
      // On the network a file reports only after all of them have been asked for.
      const later = () => new Promise((done) => setTimeout(done));
      fetchHall = async (progress) => {
        await later();
        progress(100, 300);
        return madeUpHall();
      };
      fetchCar = async (_url, progress) => {
        await later();
        progress(1_000, 2_000);
        return madeUpCar();
      };
      fetchPicture = async (progress) => {
        await later();
        progress(50, 400);
        return new Texture();
      };
      listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

      await load([porsche]);

      // A total that grows file by file would make the bar run back: 33 %, then 48 %, then 43 %. The detailed
      // car comes after the visitor has arrived, when the loading screen is gone, and does not count.
      expect(heard).toEqual([
        'progress 100 of 0',
        'progress 1100 of 0',
        // The pictures of the lamps' light and of the light walls' light, 400 bytes each.
        'progress 1150 of 0',
        'progress 1200 of 3100',
      ]);
    });

    it('names no total while one of the files does not know its size', async () => {
      fetchHall = (progress) => {
        progress(100, 0);
        return Promise.resolve(madeUpHall());
      };
      fetchCar = (url, progress) => {
        progress(1_000, 2_000);
        return Promise.resolve(madeUpCar());
      };
      listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

      await load([porsche]);

      expect(heard).toEqual(['progress 100 of 0', 'progress 1100 of 0']);
    });

    it('gives back the memory of both models of its car', async () => {
      const far = madeUpCar();
      const hero = madeUpCar();
      const freed = [watchFreed(far), watchFreed(hero)];
      fetchCar = (url) => Promise.resolve(url === FAR ? far : hero);
      await load([porsche]);

      engine.dispose();

      expect(freed.map((models) => models.sort())).toEqual([ALL_OF_A_CAR, ALL_OF_A_CAR]);
    });

    it('gives back the memory of the shadows, once', async () => {
      canvasIs(1280, 720);
      await load([porsche]);
      clock.tick();
      const [shadow] = shadowsAt('Bay_01');
      const freed: string[] = [];
      shadow.geometry.addEventListener('dispose', () => freed.push('shape'));
      shadow.material.addEventListener('dispose', () => freed.push('material'));
      shadow.material.map?.addEventListener('dispose', () => freed.push('texture'));

      engine.dispose();

      expect(freed.sort()).toEqual(['material', 'shape', 'texture']);
    });

    it('gives back a car that arrives after the visitor has left the page', async () => {
      const hero = madeUpCar();
      const freed = watchFreed(hero);
      let deliver!: (car: Group) => void;
      fetchCar = (url) =>
        url === HERO ? new Promise((resolve) => (deliver = resolve)) : Promise.resolve(madeUpCar());
      await load([porsche]);

      engine.dispose();
      deliver(hero);
      await settle();

      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });
  });

  describe('views of a car', () => {
    const porsche: BayCar = {
      anchor: 'Bay_01',
      slug: 'porsche-911-turbo-1975',
      assetFolder: 'stand-in/v1',
      wallText: '911 TURBO',
      effects: [],
    };
    const bmw: BayCar = { ...porsche, anchor: 'Bay_02', slug: 'bmw-m3-1986' };
    const side: CarView = {
      code: 'side',
      azimuthDeg: 0,
      elevationDeg: 0,
      distanceM: 7,
      targetHeightM: 1,
      fovDeg: 42,
      alongM: 0,
    };

    it('reports the points of a bay that the hall does not have once, however often it looks for them', async () => {
      await load([{ ...porsche, anchor: 'Bay_09' }]);

      engine.goTo({ at: 'car', slug: porsche.slug, view: side });
      for (const width of [1280, 1024, 768]) {
        canvasIs(width, 720);
        clock.tick();
      }

      expect(window.__showroom?.problems).toEqual([
        'missing-target: Bay_09',
        'missing-target: Wall_Bay_09',
      ]);
    });

    it('cuts to a view: the camera stands where it says, looks at the car and takes its lens', async () => {
      canvasIs(1280, 720);
      await load([porsche]);

      engine.goTo({ at: 'car', slug: porsche.slug, view: side });
      clock.tick();

      // Bay_01 lies on the right at (3.5, 0, -18), and its light wall behind it at x = 7.65.
      expect(painter.view?.from).toEqual([-3.5, 1, -18]);
      expect(painter.view?.looks).toEqual([1, 0, 0]);
      expect(painter.view?.lens).toBe(42);
    });

    it('turns towards the nose with a positive angle, on both sides of the hall', async () => {
      canvasIs(1280, 720);
      await load([porsche, bmw]);
      const front = { ...side, code: 'front', azimuthDeg: 90 };

      engine.goTo({ at: 'car', slug: porsche.slug, view: front });
      clock.tick();
      const right = painter.view?.from;
      engine.goTo({ at: 'car', slug: bmw.slug, view: front });
      untilItRests();

      // The noses point to the doors, at +Z. Bay_02 lies on the left at (-3.5, 0, -28).
      expect(right).toEqual([3.5, 1, -11]);
      expect(painter.view?.from).toEqual([-3.5, 1, -21]);
    });

    it('flies back to the place and the lens of the hall', async () => {
      canvasIs(1280, 720);
      await load([porsche]);
      engine.goTo({ at: 'car', slug: porsche.slug, view: side });
      clock.tick();

      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();

      expect(painter.view?.from).toEqual([0, 1.9, -6]);
      expect(painter.view?.lens).toBe(38);
    });

    it('waits for the hall, and then stands at the view', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'car', slug: porsche.slug, view: side });

      await load([porsche]);
      clock.tick();

      expect(painter.view?.from).toEqual([-3.5, 1, -18]);
    });
  });

  describe('moving between places', () => {
    const porsche: BayCar = {
      anchor: 'Bay_01',
      slug: 'porsche-911-turbo-1975',
      assetFolder: 'stand-in/v1',
      wallText: '911 TURBO',
      effects: [],
    };
    const bmw: BayCar = { ...porsche, anchor: 'Bay_02', slug: 'bmw-m3-1986', wallText: 'M3' };
    const view = (code: string, numbers: number[]): CarView => {
      const [azimuthDeg, elevationDeg, distanceM, targetHeightM, fovDeg] = numbers;
      return { code, azimuthDeg, elevationDeg, distanceM, targetHeightM, fovDeg, alongM: 0 };
    };
    // Five of the views of the seed (docs/catalogue.md).
    const threeQuarter = view('three-quarter', [34, 5, 7.4, 1, 42]);
    const front = view('front', [70, 5, 6.4, 0.85, 42]);
    const side = view('side', [0, 4, 7, 1.1, 42]);
    const rear = view('rear', [-60, 7, 6.8, 1, 42]);
    const top = view('top', [0, 80, 4.6, 0.4, 55]);
    /** The made-up car as it stands in Bay_01, at (3.5, 0, -18): its body, its mirror and its tyre. */
    const CAR_IN_BAY_01 = new Box3(new Vector3(2.6, 0, -20.2), new Vector3(4.63, 1.2, -15.8));
    const atPorsche = (shown = side): Destination => ({
      at: 'car',
      slug: porsche.slug,
      view: shown,
    });
    const atBmw = (shown = side): Destination => ({ at: 'car', slug: bmw.slug, view: shown });
    const configuring = (shown = side): Destination => ({
      at: 'configure',
      slug: porsche.slug,
      view: shown,
    });
    /** Where the side view of the BMW stands: the BMW is on the left, and the camera on the side of the middle. */
    const BMW_SIDE = round([
      -3.5 + 7 * Math.cos(MathUtils.degToRad(4)),
      1.1 + 7 * Math.sin(MathUtils.degToRad(4)),
      -28,
    ]);

    /**
     * Runs the frames of a move until nothing moves any more, and keeps what each picture showed: where the camera
     * stood, exactly, and how bright the picture was.
     */
    const frames = (ms = 16) => {
      const shown: {
        at: Vector3;
        from: number[];
        lens: number;
        exposure: number;
        arrived: boolean;
        lights: number;
        ms: number;
      }[] = [];
      // The first frame after a rest only starts the clock.
      clock.tick(ms);
      for (let frame = 1; frame < 2000 && clock.waiting > 0; frame++) {
        clock.tick(ms);
        shown.push({
          at: painter.camera!.position.clone(),
          from: painter.view!.from,
          lens: painter.view!.lens,
          exposure: painter.exposure!,
          arrived: window.__showroom!.arrived,
          lights: painter.lights.length,
          ms: frame * ms,
        });
      }
      return shown;
    };
    /** From where the last picture is seen, in which direction, and through which lens. */
    const shot = () => {
      const { from, looks, lens } = painter.view!;
      return { from, looks, lens };
    };
    /** Where the points lie in the last picture: from -1 to 1 across, from the left, and up, from the bottom. */
    const seen = (...points: Vector3[]) => {
      const camera = painter.camera!;
      camera.updateMatrixWorld();
      return points.map((point) => point.clone().project(camera));
    };
    const cornersOf = (box: Box3) =>
      [0, 1, 2, 3, 4, 5, 6, 7].map(
        (k) =>
          new Vector3(
            k & 1 ? box.max.x : box.min.x,
            k & 2 ? box.max.y : box.min.y,
            k & 4 ? box.max.z : box.min.z,
          ),
      );
    const open = () =>
      Object.fromEntries((window.__showroom?.walls ?? []).map(({ bay, open }) => [bay, open]));
    /** How far each number lies from the one before. */
    const steps = (numbers: number[]) =>
      numbers.slice(1).map((number, k) => Math.abs(number - numbers[k]));

    beforeEach(async () => {
      canvasIs(1280, 720);
      // A canvas of 1280 by 720 on the page, that can hold a pointer.
      Object.defineProperty(canvas, 'clientWidth', { value: 1280 });
      Object.defineProperty(canvas, 'clientHeight', { value: 720 });
      canvas.setPointerCapture = () => undefined;
      await load([porsche, bmw]);
    });

    it('shows the first place at once, without a flight', () => {
      listen('arrived', place);

      engine.goTo(atPorsche());
      clock.tick();

      expect(heard).toEqual(['arrived car']);
      expect(painter.view?.from).toEqual(
        round([
          3.5 - 7 * Math.cos(MathUtils.degToRad(4)),
          1.1 + 7 * Math.sin(MathUtils.degToRad(4)),
          -18,
        ]),
      );
    });

    it('flies around the car from view to view in 0.8 s, at the distance of the views', () => {
      engine.goTo(atPorsche(side));
      untilItRests();
      listen('departed', place);

      engine.goTo(atPorsche({ ...side, code: 'rear', azimuthDeg: -90 }));
      const shown = frames();

      expect(heard).toEqual(['departed car']);
      expect(shown.find(({ arrived }) => arrived)?.ms).toBe(800);
      // Around the point that it looks at, (3.5, 1.1, -18), and never closer to the car.
      const distances = shown.map(({ at }) => at.distanceTo(new Vector3(3.5, 1.1, -18)));
      expect(Math.min(...distances)).toBeCloseTo(7, 3);
      expect(Math.max(...distances)).toBeCloseTo(7, 3);
      // Behind the car, whose nose points to the doors.
      expect(shown.at(-1)?.from).toEqual(
        round([
          3.5,
          1.1 + 7 * Math.sin(MathUtils.degToRad(4)),
          -18 - 7 * Math.cos(MathUtils.degToRad(4)),
        ]),
      );
    });

    it('flies along the hall from car to car in 1 to 1.2 s, and the needle of the dial follows', () => {
      engine.goTo(atPorsche());
      untilItRests();
      const needle: number[] = [];
      engine.on('hallPosition', (position) => needle.push(position));

      engine.goTo(atBmw());
      const shown = frames();

      const arrival = shown.find(({ arrived }) => arrived)!.ms;
      expect(arrival).toBeGreaterThanOrEqual(1000);
      expect(arrival).toBeLessThanOrEqual(1200);
      expect(shown.at(-1)?.from).toEqual(BMW_SIDE);
      expect(needle.at(-1)).toBe(2);
      expect(needle.every((position, k) => k === 0 || position > needle[k - 1])).toBe(true);
    });

    for (const [hz, ms] of [
      [60, 16],
      [179, 1000 / 179],
    ]) {
      it(`starts fast, lands softly and draws no frame twice, at ${hz} Hz`, () => {
        engine.goTo(atPorsche());
        untilItRests();

        engine.goTo(atBmw());
        // The frames of the move, up to the one that arrives.
        const shown = frames(ms).filter((_, k, all) => k === 0 || !all[k - 1].arrived);

        const steps = shown.slice(1).map(({ at }, k) => at.distanceTo(shown[k].at));
        expect(Math.min(...steps)).toBeGreaterThan(0);
        expect(steps[0]).toBeGreaterThan(20 * steps.at(-1)!);
      });
    }

    it('goes on from where it is when the page asks for another place on the way', () => {
      engine.goTo(atPorsche());
      untilItRests();
      engine.goTo(atBmw());
      clock.tick();
      const path: Vector3[] = [];
      const run = (count: number) => {
        for (let frame = 0; frame < count && clock.waiting > 0; frame++) {
          clock.tick(16);
          path.push(painter.camera!.position.clone());
        }
      };
      run(20);

      // Back to where the visitor came from, in the middle of the way to the BMW.
      engine.goTo({ at: 'hall', position: 1 });
      run(200);

      const steps = path.slice(1).map((at, k) => at.distanceTo(path[k]));
      // At first the camera goes on as it went, and does not speed up.
      expect(steps[19]).toBeLessThanOrEqual(steps[18]);
      // No step stands out from the steps before and after it, as a jump would.
      for (let k = 1; k < steps.length - 1; k++) {
        expect(steps[k]).toBeLessThanOrEqual(1.5 * Math.max(steps[k - 1], steps[k + 1]));
      }
      expect(painter.view?.from).toEqual([0, 1.9, -6]);
    });

    // With the place the page changes too, and a phone needs about 0.1 s to build the new one.
    for (const [late, before, pictures] of [
      ['first picture', 16, [120]],
      ['second picture', 16, [16, 120]],
      ['first two pictures', 16, [120, 120]],
      ['first picture and work held those before', 120, [120]],
    ] as const) {
      it(`sets off without a jump when the new page holds the ${late}, as on a phone`, () => {
        engine.goTo(atPorsche());
        frames(before);
        const path = [painter.camera!.position.clone()];

        engine.goTo(atBmw());
        // The first frame after a rest only starts the clock.
        clock.tick();
        for (const ms of pictures) {
          clock.tick(ms);
          path.push(painter.camera!.position.clone());
        }

        const way = path[0].distanceTo(new Vector3(...BMW_SIDE));
        const steps = path.slice(1).map((at, k) => at.distanceTo(path[k]) / way);
        expect(Math.min(...steps)).toBeGreaterThan(0);
        expect(Math.max(...steps)).toBeLessThan(0.07);
      });
    }

    it('flies two pictures longer on a computer that needs 0.1 s for each, and no more', () => {
      engine.goTo(atPorsche());
      frames(100);

      engine.goTo(atBmw());

      expect(frames(100).find(({ arrived }) => arrived)?.ms).toBe(1200);
    });

    describe('when the panel comes after the move began, as on a phone, and the visitor goes on', () => {
      // The page measures its panel once it has drawn it, a frame after it asked for the place. The engine then
      // widens the lens of the move on the way, so that the car fits what the panel leaves free.
      const card = { top: 0, right: 0, bottom: 300 };
      /** The lens of every picture, unrounded. */
      let lenses: number[];
      const run = (count: number) => {
        for (let frame = 0; frame < count && clock.waiting > 0; frame++) {
          clock.tick(16);
          const half = 1 / painter.camera!.projectionMatrix.elements[5];
          lenses.push(MathUtils.radToDeg(2 * Math.atan(half)));
        }
      };
      /**
       * No picture moves the lens much farther than the pictures before and after it do, as a jump would. The last
       * half pixel of the panel's glide comes at once, which moves the lens by less than a tenth of a degree.
       */
      const expectNoJump = () => {
        const steps = lenses.slice(1).map((lens, k) => Math.abs(lens - lenses[k]));
        for (let k = 1; k < steps.length - 1; k++) {
          const around = Math.max(steps[k - 1], steps[k + 1]);
          expect(steps[k], `step ${k} of ${steps.length}`).toBeLessThanOrEqual(1.5 * around + 0.1);
        }
      };

      beforeEach(() => {
        canvasIs(390, 664);
        lenses = [];
      });

      for (const [name, next] of [
        ['the next car', atBmw(threeQuarter)],
        ['the hall', { at: 'hall', position: 1 }],
      ] as const) {
        it(`keeps the lens on its way when the visitor goes on to ${name}`, () => {
          engine.goTo({ at: 'hall', position: 1 });
          untilItRests();
          engine.goTo(atPorsche(threeQuarter));
          clock.tick(16);
          engine.setCoveredArea(card);
          run(30);

          engine.goTo(next);
          run(200);

          expectNoJump();
        });
      }

      it('keeps the lens on its way when the visitor chooses another view while the configurator comes', () => {
        engine.goTo(atPorsche(threeQuarter));
        engine.setCoveredArea(card);
        untilItRests();
        engine.goTo(configuring(front));
        clock.tick(16);
        // The bar of the configurator takes less room than the card of the car.
        engine.setCoveredArea({ top: 0, right: 0, bottom: 120 });
        run(15);

        engine.goTo(configuring(rear));
        run(200);

        expectNoJump();
        // Both moves widen the lens there: it goes on widening, and does not turn back for a moment.
        expect(lenses[14] - lenses[13]).toBeGreaterThan(0);
        expect(lenses[15] - lenses[14]).toBeGreaterThan(0);
      });
    });

    it('cuts with a short fade when the page asks for a cut, and flies nowhere', () => {
      engine.goTo(atPorsche());
      untilItRests();
      listen('arrived', place);

      engine.goTo(atBmw(), 'cut');
      const shown = frames();

      expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(2);
      const cut = shown.findIndex(({ from }) => from.join(' ') === BMW_SIDE.join(' '));
      expect(shown[cut - 1].exposure).toBeLessThan(0.1);
      expect(shown[cut].exposure).toBeLessThan(0.15);
      expect(shown.find(({ arrived }) => arrived)?.ms).toBe(304);
      expect(shown.at(-1)?.exposure).toBe(1);
      expect(heard).toEqual(['arrived car']);
    });

    it.each<[string, Destination, Destination]>([
      ['from the hall to the street', { at: 'hall', position: 1 }, { at: 'entrance' }],
      ['from the street to a car', { at: 'entrance' }, atPorsche()],
      ['from a car to the street', atPorsche(), { at: 'entrance' }],
    ])('fades %s, because the gate lies between them', (_way, from, to) => {
      engine.goTo(from);
      untilItRests();

      engine.goTo(to);
      const shown = frames();

      expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(2);
      expect(Math.min(...shown.map(({ exposure }) => exposure))).toBeLessThan(0.3);
      expect(window.__showroom?.gate).toBe(to.at === 'entrance' ? 0 : 1);
    });

    it('sees at least 45° across in the hall, so that the doorway of an upright phone shows the car', () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      untilItRests();
      const desktop = painter.view!.lens;

      canvasIs(390, 664);
      untilItRests();
      const phone = painter.view!.lens;
      const corners = seen(...cornersOf(CAR_IN_BAY_01));

      // 45° across a canvas of 390 by 664 px is 2 · atan(tan(22.5°) · 664 / 390) high.
      const high =
        2 * MathUtils.radToDeg(Math.atan((Math.tan(MathUtils.degToRad(22.5)) * 664) / 390));
      expect(desktop).toBe(38);
      expect(phone).toBeCloseTo(high, 1);
      for (const corner of corners) {
        expect(Math.abs(corner.x)).toBeLessThan(1);
        expect(Math.abs(corner.y)).toBeLessThan(1);
      }
    });

    it('shows the hall as the visitor left it when they come back from a page to read, on a phone too', () => {
      canvasIs(390, 844);
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      const left = shot();

      // That page hides the canvas, which has a size again only after the visitor is back.
      canvasIs(0, 0);
      engine.goTo({ at: 'hall', position: 1 });
      const shown: number[] = [];
      clock.tick();
      clock.tick();
      canvasIs(390, 844);
      for (let frame = 0; frame < 200 && clock.waiting > 0; frame++) {
        clock.tick();
        shown.push(painter.view!.lens);
      }

      expect(shot()).toEqual(left);
      expect(new Set(shown)).toEqual(new Set([left.lens]));
    });

    it('arrives in the hall with the lens that fits when the visitor turns the phone on the way', () => {
      canvasIs(844, 390);
      engine.goTo(atPorsche());
      untilItRests();

      engine.goTo({ at: 'hall', position: 1 });
      clock.tick();
      clock.tick();
      canvasIs(390, 844);
      const shown = frames();
      const turned = shot();
      engine.goTo(atPorsche(), 'cut');
      untilItRests();
      engine.goTo({ at: 'hall', position: 1 }, 'cut');
      untilItRests();

      expect(turned).toEqual(shot());
      expect(turned.lens).toBeGreaterThan(80);
      // Every picture is a little closer to it, and none of them jumps there.
      expect(Math.max(...steps(shown.map(({ lens }) => lens)))).toBeLessThan(6);
    });

    it('widens the lens until the whole car fits an upright phone, in all five views', () => {
      canvasIs(390, 664);
      engine.goTo(atPorsche(threeQuarter));
      untilItRests();

      const lenses: number[] = [];
      for (const shown of [threeQuarter, front, side, rear, top]) {
        engine.goTo(atPorsche(shown), 'cut');
        untilItRests();
        lenses.push(painter.view!.lens);
        for (const corner of seen(...cornersOf(CAR_IN_BAY_01))) {
          expect(Math.abs(corner.x)).toBeLessThan(1);
          expect(Math.abs(corner.y)).toBeLessThan(1);
        }
      }
      // From the side the car is longest: there the lens widens most.
      expect(lenses[2]).toBeGreaterThan(60);
    });

    describe('the name on the light wall', () => {
      /** How the name on the Porsche's wall stands, and how much of it the last picture showed. */
      const name = () => {
        const wall = window.__showroom!.walls.find(({ bay }) => bay === 'Bay_01')!;
        return { ...wall.name, seen: wall.nameSeen };
      };
      /** Runs the frames until nothing moves any more, and keeps the size of the name in each. */
      const scales = () => {
        const shown: number[] = [];
        clock.tick(16);
        for (let frame = 1; frame < 2000 && clock.waiting > 0; frame++) {
          clock.tick(16);
          shown.push(name().scale);
        }
        return shown;
      };
      const press = (key: string) =>
        window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));

      it('shrinks and moves until it lies whole in the view of an upright phone', () => {
        canvasIs(390, 664);
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();

        const { scale, seen } = name();
        expect(scale).toBeLessThan(1);
        expect(scale).toBeGreaterThanOrEqual(SMALLEST_NAME);
        expect(seen).toBe(1);
      });

      it('stays as it was drawn where the view shows it whole: on a wide canvas, and from the side on a phone', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();
        const wide = [name()];
        for (const position of [0, 1]) {
          engine.goTo({ at: 'hall', position }, 'cut');
          untilItRests();
          wide.push(name());
        }

        canvasIs(390, 664);
        engine.goTo(atPorsche(side), 'cut');
        untilItRests();

        expect(wide).toEqual(Array(3).fill({ scale: 1, offsetM: 0, seen: 1 }));
        expect(name()).toEqual({ scale: 1, offsetM: 0, seen: 1 });
      });

      it('moves, and shrinks if need be, until it lies whole at the stops of the hall, the doorway too, on an upright phone', () => {
        canvasIs(390, 664);
        const fits = [];
        for (const position of [0, 1]) {
          engine.goTo({ at: 'hall', position }, 'cut');
          untilItRests();
          fits.push(name());
        }
        // The BMW stands on the left of the hall, and its stop turns the camera to it.
        engine.goTo({ at: 'hall', position: 2 }, 'cut');
        untilItRests();
        const bmwWall = window.__showroom!.walls.find(({ bay }) => bay === 'Bay_02')!;
        fits.push({ ...bmwWall.name, seen: bmwWall.nameSeen });

        for (const { scale, offsetM, seen } of fits) {
          expect({ scale, offsetM }).not.toEqual({ scale: 1, offsetM: 0 });
          expect(scale).toBeGreaterThanOrEqual(SMALLEST_NAME);
          expect(seen).toBe(1);
        }
        // The doorway sees only the far end of the Porsche's wall.
        expect(fits[0].scale).toBeLessThan(1);
      });

      it('glides to its place at the next stop while the visitor walks there', () => {
        canvasIs(390, 664);
        engine.goTo({ at: 'hall', position: 0 }, 'cut');
        untilItRests();
        const doorway = name();

        press('ArrowUp');
        const shown = scales();

        expect(window.__showroom!.hallPosition).toBe(1);
        expect(Math.max(...steps(shown))).toBeLessThan(0.1);
        expect(name().scale).not.toBe(doorway.scale);
        expect(name().seen).toBe(1);
      });

      it('glides with the camera from view to view, on to its place at the stop in the hall, and stands as drawn outside', () => {
        canvasIs(390, 664);
        engine.goTo(atPorsche(side));
        untilItRests();
        const before = name().scale;

        engine.goTo(atPorsche(threeQuarter));
        const there = scales();
        const fitted = name();
        engine.goTo({ at: 'hall', position: 1 });
        const back = scales();
        const inTheHall = name();
        engine.goTo({ at: 'entrance' });
        untilItRests();

        // It starts with the move, and goes there a little with every frame.
        expect(there[0]).not.toBe(before);
        expect(Math.max(...steps(there))).toBeLessThan(0.1);
        expect(fitted.scale).toBeLessThan(1);
        expect(fitted.seen).toBe(1);
        expect(Math.max(...steps(back))).toBeLessThan(0.1);
        expect(inTheHall.scale).not.toBe(fitted.scale);
        expect(inTheHall.seen).toBe(1);
        // From the street the walls lie far inside, behind the doors, and the edges of the picture cut no name.
        expect(name()).toMatchObject({ scale: 1, offsetM: 0 });
      });

      it('takes its place at once when the canvas changes its size', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();
        const wide = name();

        canvasIs(390, 664);
        clock.tick(16);

        expect(wide).toMatchObject({ scale: 1, offsetM: 0 });
        expect(name().scale).toBeLessThan(1);
        expect(name().seen).toBe(1);
      });

      it('fits the stop in the hall also when the visitor turns the phone on the way there', () => {
        canvasIs(844, 390);
        engine.goTo(atPorsche(side));
        untilItRests();

        engine.goTo({ at: 'hall', position: 1 });
        clock.tick(16);
        clock.tick(16);
        canvasIs(390, 844);
        untilItRests();
        const turned = name();
        engine.goTo(atPorsche(side), 'cut');
        untilItRests();
        engine.goTo({ at: 'hall', position: 1 }, 'cut');
        untilItRests();

        expect(turned.seen).toBe(1);
        expect(turned).toEqual(name());
      });

      it('takes its place at once in the cut of a visitor who asked for less motion', () => {
        canvasIs(390, 664);
        engine.goTo(atPorsche(side));
        untilItRests();
        const before = name().scale;

        engine.goTo(atPorsche(threeQuarter), 'cut');
        const shown = scales();

        const changes = shown.filter((scale, k) => scale !== (k === 0 ? before : shown[k - 1]));
        expect(changes).toEqual([name().scale]);
        expect(name().scale).toBeLessThan(1);
      });

      it('takes its place at once on a wall whose new name comes after the camera stands', async () => {
        canvasIs(390, 664);
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();
        const short = name();
        drawWall = () =>
          Promise.resolve({
            texture: new Texture(),
            nameShare: 0.8,
            nameHeightShare: 0.17,
            typeface: 'Mona Sans Wide',
          });

        await load([{ ...porsche, wallText: 'CARRERA RS' }, bmw]);
        clock.tick(16);

        expect(name().scale).toBeLessThan(short.scale);
        expect(name().seen).toBe(1);
      });

      it('stands as drawn in the pictures of light, which the cars and the steel mirror', () => {
        canvasIs(390, 664);
        const before = painter.lights.length;
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();

        const made = painter.lights.slice(before);
        expect(made.length).toBeGreaterThan(0);
        expect(new Set(made.flatMap(({ nameScales }) => nameScales))).toEqual(new Set([1]));
        expect(name().scale).toBeLessThan(1);
      });
    });

    it('fits the car into what the panel leaves free, and keeps it in the middle of it', () => {
      canvasIs(390, 664);
      engine.goTo(atPorsche(side));
      engine.setCoveredArea({ top: 0, right: 0, bottom: 220 });
      untilItRests();

      // The panel takes the lowest 220 px: the free part reaches from the top down to 1 - 2 * 444 / 664.
      for (const corner of seen(...cornersOf(CAR_IN_BAY_01))) {
        expect(Math.abs(corner.x)).toBeLessThan(1);
        expect(corner.y).toBeLessThan(1);
        expect(corner.y).toBeGreaterThan(1 - (2 * 444) / 664);
      }
      const [aim] = seen(new Vector3(3.5, 1.1, -18));
      expect(aim.y).toBeCloseTo(1 - 444 / 664, 3);
    });

    it('shows the tests the part that it keeps free of the car: what the page covers, at most 60% and 75%', () => {
      canvasIs(390, 664);
      engine.goTo(atPorsche(side));
      engine.setCoveredArea({ top: 0, right: 0, bottom: 220 });
      untilItRests();

      expect(window.__showroom?.covered).toEqual({ top: 0, right: 0, bottom: 220 });

      engine.setCoveredArea({ top: 52, right: 300, bottom: 500 });
      untilItRests();

      // 60% of 390 px, and three quarters of 664 px with the bar on top.
      expect(window.__showroom?.covered).toEqual({ top: 52, right: 234, bottom: 446 });
    });

    it('puts the car in the middle between a bar on top and what lies along the bottom', () => {
      canvasIs(390, 664);
      engine.goTo(atPorsche(side));

      engine.setCoveredArea({ top: 52, right: 0, bottom: 220 });
      untilItRests();

      // The middle of the free part lies 52 + 392 / 2 = 248 px below the upper edge.
      const [aim] = seen(new Vector3(3.5, 1.1, -18));
      expect(aim.y).toBeCloseTo(1 - (2 * 248) / 664, 3);
      for (const corner of seen(...cornersOf(CAR_IN_BAY_01))) {
        expect(corner.y).toBeLessThan(1 - (2 * 52) / 664);
        expect(corner.y).toBeGreaterThan(1 - (2 * 444) / 664);
      }
    });

    it('lets the picture glide after the panel, and never jump', () => {
      engine.goTo(atPorsche(side));
      untilItRests();

      engine.setCoveredArea({ top: 0, right: 400, bottom: 0 });
      const across = frames().map(() => seen(new Vector3(3.5, 1.1, -18))[0].x);

      // The free part reaches from the left edge to 1 - 2 * 400 / 1280, and its middle lies at -0.3125.
      const steps = across.slice(1).map((x, k) => Math.abs(x - across[k]));
      expect(Math.max(...steps)).toBeLessThan(0.1);
      expect(across.at(-1)).toBeCloseTo(-0.3125, 3);
    });

    it('makes room for the panel in the dark of a cut, and not while the picture fades', () => {
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();

      engine.goTo(atPorsche(side), 'cut');
      engine.setCoveredArea({ top: 0, right: 400, bottom: 0 });
      clock.tick();
      const shown: { from: string; offset: number }[] = [];
      for (let frame = 0; frame < 60 && clock.waiting > 0; frame++) {
        clock.tick(16);
        const { view } = painter.camera as PerspectiveCamera;
        shown.push({
          from: painter.view!.from.join(' '),
          offset: view?.enabled ? view.offsetX : 0,
        });
      }

      // Until the cut the hall stands as it stood. From the cut on the picture leaves the panel its place.
      const cut = shown.findIndex(({ from }) => from !== '0 1.9 -6');
      expect(cut).toBeGreaterThan(5);
      expect(new Set(shown.slice(0, cut).map(({ offset }) => offset))).toEqual(new Set([0]));
      expect(new Set(shown.slice(cut).map(({ offset }) => offset))).toEqual(new Set([400]));
    });

    it('lights every wall in the hall, only the car’s own at a car, and the next one as the camera arrives', () => {
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      const inTheHall = open();
      engine.goTo(atPorsche());
      untilItRests();
      const atTheFirst = open();

      engine.goTo(atBmw());
      clock.tick();
      for (let frame = 0; frame < 30; frame++) {
        clock.tick(16);
      }
      const onTheWay = open();
      const shown = frames();

      expect([inTheHall, atTheFirst]).toEqual([
        { Bay_01: 1, Bay_02: 1 },
        { Bay_01: 1, Bay_02: 0 },
      ]);
      expect(onTheWay['Bay_02']).toBe(0);
      expect(onTheWay['Bay_01']).toBeLessThan(1);
      // As the camera arrives, the wall has begun to open: it opens in 1.1 s, and began 0.3 s before.
      const arrival = shown.findIndex(({ arrived }) => arrived);
      expect(arrival).toBeGreaterThan(0);
      expect(open()).toEqual({ Bay_01: 0, Bay_02: 1 });

      engine.goTo({ at: 'hall', position: 2 });
      untilItRests();
      expect(open()).toEqual({ Bay_01: 1, Bay_02: 1 });
    });

    it('opens the wall of the car a little before the camera arrives', () => {
      engine.goTo(atPorsche());
      untilItRests();
      let openAtArrival: number | undefined;
      engine.on('arrived', () => (openAtArrival = open()['Bay_02']));

      engine.goTo(atBmw());
      untilItRests();

      // It opened 0.3 s before, and a wall opens in 1.1 s, slowly at first: about a fifth of the way.
      expect(openAtArrival).toBeGreaterThan(0.1);
      expect(openAtArrival).toBeLessThan(0.3);
    });

    it('closes the camera down by one stop on the way to a car, and opens it again on the way back', () => {
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      engine.goTo(atPorsche());
      const there = frames().map(({ exposure }) => exposure);
      engine.goTo(atBmw());
      const onwards = frames().map(({ exposure }) => exposure);
      engine.goTo({ at: 'hall', position: 2 });
      const back = frames().map(({ exposure }) => exposure);

      expect([there.at(-1), back.at(-1)]).toEqual([1, 2]);
      // Little by little, and never the other way.
      expect(Math.max(...steps(there), ...steps(back))).toBeLessThan(0.1);
      expect(there).toEqual([...there].sort((one, other) => other - one));
      expect(back).toEqual([...back].sort((one, other) => one - other));
      expect(new Set(onwards)).toEqual(new Set([1]));
    });

    it('lights a car half as strongly in the hall as at a car, so that it looks the same in both', () => {
      /** How strongly each material of the cars mirrors the hall, times the exposure: what the screen shows. */
      const onTheScreen = () => {
        const seen = new Set<number>();
        for (const name of ['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']) {
          painter.scene!.traverse((thing) => {
            if (thing.name !== name) return;
            thing.traverse((part) => {
              if (part instanceof Mesh && part.material instanceof MeshStandardMaterial) {
                expect(part.material.envMap).not.toBeNull();
                seen.add(Math.round(part.material.envMapIntensity * painter.exposure! * 1e6) / 1e6);
              }
            });
          });
        }
        return [...seen];
      };
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      const inTheHall = onTheScreen();
      engine.goTo(atPorsche());
      clock.tick(16);
      clock.tick(100);
      const onTheWay = onTheScreen();
      untilItRests();

      expect([inTheHall, onTheWay, onTheScreen()]).toEqual([[1], [1], [1]]);
      // The steel, the shades and the glass of the hall lie in the light that Blender worked out, everywhere.
      expect(painter.view!.lightStrength).toBe(1);
    });

    it('dims the headlights in the hall, also when an option switches them on there', async () => {
      const headlight = new MeshStandardMaterial({ name: 'Headlight_Glow' });
      fetchCar = () => {
        const car = madeUpCar();
        car.add(new Mesh(new BoxGeometry(), headlight));
        return Promise.resolve(car);
      };
      const lancia: BayCar = {
        ...porsche,
        anchor: 'Bay_03',
        slug: 'lancia-delta-integrale-1993',
        assetFolder: 'lancia/v1',
      };
      engine.goTo({ at: 'hall', position: 1 });
      await load([porsche, bmw, lancia]);
      untilItRests();

      engine.applyEffects(lancia.slug, [
        {
          targetKind: 'light',
          targetName: 'Headlight_Glow',
          action: 'intensity',
          property: null,
          color: null,
          number: 300,
          assetPath: null,
        },
      ]);
      untilItRests();
      const inTheHall = [headlight.emissiveIntensity, headlight.emissive.r];
      engine.goTo({ at: 'car', slug: lancia.slug, view: side });
      untilItRests();

      expect(inTheHall).toEqual([300, 0.125]);
      expect([headlight.emissiveIntensity, headlight.emissive.r]).toEqual([300, 1]);
    });

    it('lets the wall step back behind its car, and makes the pictures of light with it so', () => {
      const behind = () => window.__showroom!.walls.map(({ behind }) => behind);
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      const inTheHall = behind();
      engine.goTo(atPorsche());
      untilItRests();
      const atTheCar = behind();
      const pictures = painter.lights.filter(({ freed }) => !freed);
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();

      expect([inTheHall, atTheCar, behind()]).toEqual([
        [0, 0],
        [1, 0],
        [0, 0],
      ]);
      // All but that of the street, which the walls hardly reach.
      const ofTheHall = pictures.filter(({ from }) => from[2] < 0);
      expect(ofTheHall.length).toBeGreaterThan(1);
      expect(ofTheHall.every(({ behind }) => behind[0] === 1)).toBe(true);
    });

    it('takes the light at a car in the dark of a cut', () => {
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      engine.goTo(atPorsche(), 'cut');
      const shown = frames();

      // The brightness of the fade goes down from 2, and comes up to 1.
      const darkest = shown.findIndex(({ from }) => from.join(' ') !== '0 1.9 -6');
      expect(shown[darkest - 1].exposure).toBeLessThan(0.3);
      expect(Math.max(...shown.slice(darkest).map(({ exposure }) => exposure))).toBe(1);
      expect(window.__showroom!.exposure).toBe(1);
    });

    it('makes no picture of light while the camera flies, and makes one once it stands', () => {
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      const before = painter.lights.length;

      // On the way, the wall of the BMW fades down: on High that would make a picture every 250 ms.
      engine.goTo(atPorsche());
      const shown = frames();

      const arrival = shown.findIndex(({ arrived }) => arrived);
      expect(shown.slice(0, arrival).every(({ lights }) => lights === before)).toBe(true);
      expect(shown.at(-1)!.lights).toBeGreaterThan(before);
    });

    it('shows the tests the state of the camera rig', () => {
      engine.goTo({ at: 'hall', position: 1 });
      untilItRests();
      const states = [window.__showroom?.rig];

      engine.goTo(atPorsche());
      clock.tick();
      states.push(window.__showroom?.rig);
      untilItRests();
      states.push(window.__showroom?.rig);
      engine.goTo(configuring(front));
      untilItRests();
      states.push(window.__showroom?.rig);

      expect(states).toEqual(['hall', 'travelling', 'at-car', 'configuring']);
    });

    describe('in the configurator', () => {
      const drag = (from: [number, number], to: [number, number]) => {
        const at = (type: string, [x, y]: [number, number]) =>
          canvas.dispatchEvent(
            new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: y }),
          );
        at('pointerdown', from);
        at('pointermove', to);
        at('pointerup', to);
      };
      const wheel = (deltaY: number) =>
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));
      const sin = (deg: number) => Math.sin(MathUtils.degToRad(deg));
      const cos = (deg: number) => Math.cos(MathUtils.degToRad(deg));

      beforeEach(() => {
        engine.goTo(configuring(side));
        untilItRests();
      });

      it('turns the camera around the car with a drag, so that the car turns with the finger', () => {
        // Half the canvas to the right: the nose, on the right, turns away, and the camera goes towards the tail.
        drag([640, 360], [1280, 360]);
        clock.tick();

        expect(painter.view?.from).toEqual(round([3.5, 1.1 + 7 * sin(4), -18 - 7 * cos(4)]));
      });

      it('turns no further than 100° to either side, and keeps between 3° and 80° up', () => {
        drag([0, 0], [1280, 0]);
        drag([0, 0], [1280, 0]);
        clock.tick();
        const around = painter.view?.from;
        drag([0, 0], [0, 720]);
        clock.tick();
        const above = painter.view?.from;

        // 100° from the side towards the tail is 10° past the tail, on the side of the wall.
        expect(around).toEqual(
          round([3.5 + 7 * cos(4) * sin(10), 1.1 + 7 * sin(4), -18 - 7 * cos(4) * cos(10)]),
        );
        // At 80° up, and no higher than 5 m.
        expect(above?.[1]).toBe(5);
      });

      it('zooms in with the wheel, from the lens of the view down to 20°', () => {
        const lenses = [painter.view?.lens];
        wheel(-500);
        clock.tick();
        lenses.push(painter.view?.lens);
        wheel(-1000);
        clock.tick();
        lenses.push(painter.view?.lens);

        expect(lenses).toEqual([42, 31, 20]);
      });

      describe('close to the wheels', () => {
        /** Where the camera looks: in metres towards the nose, so far beside the middle of the car. */
        const looksAt = (besideM: number) => {
          const { from, looks } = painter.view!;
          // The Porsche stands at x = 3.5 and z = -18, and its nose points towards +z.
          return from[2] + (looks[2] * (3.5 - besideM - from[0])) / looks[0] + 18;
        };

        it('shows both wheels beside the panel of a computer', () => {
          canvasIs(1366, 768);
          engine.setCoveredArea({ top: 0, right: 400, bottom: 0 });
          engine.goTo(configuring(WHEELS));
          untilItRests();

          expect(looksAt(0)).toBeCloseTo(0, 1);
          expect(painter.view!.lens).toBeGreaterThan(24);
          expect(painter.view!.lens).toBeLessThan(29);
          expect(window.__showroom!.problems).toEqual([]);
        });

        it('looks at the front one above the panel of a phone', () => {
          canvasIs(390, 844);
          engine.setCoveredArea({ top: 0, right: 0, bottom: 468 });
          engine.goTo(configuring(WHEELS));
          untilItRests();

          expect(looksAt(0.85)).toBeCloseTo(WHEELS.alongM, 1);
        });

        it('looks at the same wheel when the panel comes after the move has begun, and never jumps there', () => {
          // Without the panel both wheels fit this window, and beside it only the front one.
          canvasIs(1024, 768);
          engine.goTo({ at: 'hall', position: 1 });
          untilItRests();

          engine.goTo(configuring(WHEELS));
          const way: Vector3[] = [];
          for (let frame = 0; frame < 200 && clock.waiting > 0; frame++) {
            clock.tick(16);
            way.push(painter.camera!.position.clone());
            if (frame === 1) {
              engine.setCoveredArea({ top: 52, right: 400, bottom: 88 });
            }
          }
          const flown = shot();
          engine.goTo(configuring(side), 'cut');
          untilItRests();
          engine.goTo(configuring(WHEELS), 'cut');
          untilItRests();

          expect(looksAt(0.85)).toBeCloseTo(WHEELS.alongM, 1);
          expect(flown).toEqual(shot());
          // Each step is nearly the one before it, also in its direction, once the clock has started. The wheels stand
          // more than a metre apart.
          const taken = way.slice(2).map((at, k) => at.clone().sub(way[k + 1]));
          const changes = taken.slice(1).map((step, k) => step.distanceTo(taken[k]));
          expect(Math.max(...changes)).toBeLessThan(0.15);
        });

        it('comes closer than any other view when the visitor zooms in', () => {
          canvasIs(390, 844);
          engine.goTo(configuring(WHEELS));
          untilItRests();
          const { lens } = painter.view!;

          engine.zoomBy(10);
          untilItRests();

          expect(painter.view!.lens).toBeCloseTo(0.6 * lens, 0);
          expect(painter.view!.lens).toBeLessThan(20);
        });

        it('flies there and back around the car without a jump', () => {
          canvasIs(390, 844);
          engine.setCoveredArea({ top: 0, right: 0, bottom: 468 });
          engine.goTo(configuring(side));
          untilItRests();
          const start = painter.view!.from;

          engine.goTo(configuring(WHEELS));
          const there = frames().map(({ at }) => at);
          engine.goTo(configuring(side));
          const back = frames().map(({ at }) => at);

          const step = (way: Vector3[]) =>
            Math.max(...way.slice(1).map((point, k) => point.distanceTo(way[k])));
          expect(step(there)).toBeLessThan(0.25);
          expect(step(back)).toBeLessThan(0.25);
          expect(round(back.at(-1)!.toArray())).toEqual(start);
        });
      });

      it('goes back to the view as it was when the page asks for it again', () => {
        drag([640, 360], [900, 500]);
        wheel(-300);
        clock.tick();

        engine.goTo(configuring(side));
        untilItRests();

        expect(painter.view?.from).toEqual(round([3.5 - 7 * cos(4), 1.1 + 7 * sin(4), -18]));
        expect(painter.view?.lens).toBe(42);
      });

      it('neither fades nor moves when a visitor who asked for less motion asks again for the view as it stands', () => {
        engine.goTo(configuring(side), 'cut');
        const shown = frames();

        // Nothing to draw: the picture stays as bright as it is, and the camera where it stands.
        expect(shown.every(({ exposure }) => exposure === 1)).toBe(true);
        expect(shown.every(({ from }) => from.join(' ') === shown[0]?.from.join(' '))).toBe(true);
        expect(window.__showroom!.arrived).toBe(true);
      });

      it('fades back to the view as it was, for a visitor who asked for less motion and turned it', () => {
        drag([640, 360], [900, 500]);
        clock.tick();

        engine.goTo(configuring(side), 'cut');
        const shown = frames();

        expect(Math.min(...shown.map(({ exposure }) => exposure))).toBeLessThan(0.2);
        expect(painter.view?.from).toEqual(round([3.5 - 7 * cos(4), 1.1 + 7 * sin(4), -18]));
      });

      it('turns and zooms on the page of a car too, and the configurator starts from there', () => {
        engine.goTo(atPorsche(side));
        untilItRests();
        const before = painter.view!;

        drag([640, 360], [960, 360]);
        wheel(-200);
        untilItRests();
        const turnedByHand = painter.view!;
        engine.goTo(configuring(side));
        const shown = frames();

        expect(turnedByHand.from).not.toEqual(before.from);
        expect(turnedByHand.lens).toBeLessThan(before.lens);
        // No jump back: the first picture of the move lies near the last one before it.
        expect(shown[0].at.distanceTo(new Vector3(...turnedByHand.from))).toBeLessThan(0.6);
        expect(painter.view!.from).toEqual(before.from);
      });

      it('turns as a drag does when a button asks for it, and glides there', () => {
        drag([640, 360], [640 + 1280 / 12, 360]);
        clock.tick();
        const dragged = painter.view?.from;
        engine.goTo(configuring(side), 'cut');
        untilItRests();

        engine.turnBy(15, 0);
        const shown = frames();

        expect(painter.view?.from).toEqual(dragged);
        // Fifteen degrees at 7 m are 1.8 m, and no picture is more than a fifth of that away from the one before.
        const along = shown.map(({ at }) => at.z);
        expect(Math.max(...steps(along))).toBeLessThan(0.4);
        expect(clock.waiting).toBe(0);
      });

      it('zooms by buttons too, in the notches of the wheel', () => {
        engine.zoomBy(5);
        untilItRests();
        const closer = painter.view?.lens;
        engine.zoomBy(-20);
        untilItRests();

        expect([closer, painter.view?.lens]).toEqual([31, 42]);
      });

      it('turns at once for a visitor who asked for less motion', () => {
        engine.setMoveStyle('cut');
        engine.turnBy(15, 10);
        const shown = frames();

        expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(1);
        expect(painter.view?.from).toEqual(
          round([3.5 - 7 * cos(14) * cos(15), 1.1 + 7 * sin(14), -18 - 7 * cos(14) * sin(15)]),
        );
      });

      it('turns nothing where the camera stands at no car, or is on its way', () => {
        engine.goTo(configuring(threeQuarter));
        clock.tick();
        clock.tick();
        engine.turnBy(15, 0);
        engine.zoomBy(3);
        untilItRests();
        const onTheWay = { ...painter.view! };
        engine.goTo(configuring(threeQuarter), 'cut');
        untilItRests();
        const asStored = { ...painter.view! };
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        const inTheHall = { ...painter.view! };
        engine.turnBy(15, 0);
        engine.zoomBy(3);
        untilItRests();

        expect(onTheWay).toEqual(asStored);
        expect(painter.view).toEqual(inTheHall);
      });

      it('tells from where the car is seen: on arrival, and with every turn', () => {
        listen(
          'turned',
          ({ azimuthDeg, elevationDeg, zoom, byHand, ends }) =>
            `${azimuthDeg} ${elevationDeg} ${zoom} ${byHand ? 'by hand' : 'as stored'}: ${ends.join(' ')}`,
        );
        engine.goTo(configuring(side), 'cut');
        untilItRests();
        engine.turnBy(15, 0);
        engine.zoomBy(10);
        untilItRests();
        drag([640, 360], [640, 720]);
        wheel(500);
        untilItRests();

        expect(heard).toEqual([
          'turned 0 4 0 as stored: farther',
          'turned -15 4 0 by hand: farther',
          'turned -15 4 1 by hand: closer',
          'turned -15 49 1 by hand: closer',
          'turned -15 49 0.5 by hand: ',
        ]);
      });

      it('leads back to exactly the place where the visitor had turned the car', () => {
        drag([640, 360], [760, 300]);
        wheel(-200);
        untilItRests();
        const left = { ...painter.view! };
        const turned = { azimuthDeg: -16.875, elevationDeg: 3, zoom: 0.2 };
        engine.goTo(configuring(threeQuarter));
        untilItRests();

        engine.goTo({ at: 'configure', slug: porsche.slug, view: side, turned });
        const shown = frames();

        expect(painter.view).toEqual(left);
        expect(shown.length).toBeGreaterThan(10);
        // From there a drag goes on, and the next car stands as its view says.
        engine.turnBy(15, 0);
        untilItRests();
        expect(painter.view?.from).not.toEqual(left.from);
      });
    });

    /** Where the last picture shows a point of the hall on the canvas. */
    const onCanvas = (point: Vector3) => {
      const [{ x, y }] = seen(point);
      return { clientX: ((x + 1) / 2) * 1280, clientY: ((1 - y) / 2) * 720 };
    };
    const mouse = (type: string, at: { clientX: number; clientY: number }) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, ...at }));

    describe('on the street', () => {
      /** The front of the made-up hall. */
      const FRONT = new Box3(new Vector3(-8.75, 0, 0), new Vector3(8.75, 11, 0.6));
      const gate = new Vector3(1, 2, 0.3);
      const brick = new Vector3(6, 6, 0.6);
      const street = () => {
        engine.goTo({ at: 'entrance' });
        untilItRests();
      };

      it('stands before a closed gate, and sees no light wall glow', () => {
        street();

        expect(window.__showroom).toMatchObject({ rig: 'entrance', gate: 0, arrived: true });
        expect(open()).toEqual({ Bay_01: 0, Bay_02: 0 });
      });

      it('sees the whole front on an upright phone, above the panel of the page', () => {
        engine.goTo({ at: 'entrance' });
        engine.setCoveredArea({ top: 0, right: 0, bottom: 240 });
        canvasIs(390, 664);
        untilItRests();

        for (const corner of seen(...cornersOf(FRONT))) {
          expect(Math.abs(corner.x)).toBeLessThan(1);
          expect(corner.y).toBeLessThan(1);
          expect(corner.y).toBeGreaterThan(-1 + (2 * 240) / 664);
        }
      });

      it('reports a click on the gate, and points at it', () => {
        street();
        listen('clicked', ({ thing }) => thing);
        const cursors: string[] = [];

        for (const point of [brick, gate]) {
          mouse('pointermove', onCanvas(point));
          untilItRests();
          cursors.push(canvas.style.cursor);
          const there = onCanvas(point);
          mouse('pointerdown', there);
          mouse('pointerup', there);
        }

        expect(cursors).toEqual(['', 'pointer']);
        expect(heard).toEqual(['clicked doors']);
      });

      it('knows no gate to click for a visitor who is inside', () => {
        engine.goTo({ at: 'hall', position: 0 });
        untilItRests();
        listen('clicked', ({ thing }) => thing);

        const middle = { clientX: 640, clientY: 300 };
        mouse('pointerdown', middle);
        mouse('pointerup', middle);

        expect(heard).toEqual([]);
      });

      it('goes with the mouse a little, and looks at the same point of the front', () => {
        street();
        const [before] = seen(new Vector3(0, 1.7 + 30 * Math.sin(MathUtils.degToRad(6)), -5.84));

        mouse('pointermove', { clientX: 1280, clientY: 360 });
        const shown = frames();
        const [after] = seen(new Vector3(0, 1.7 + 30 * Math.sin(MathUtils.degToRad(6)), -5.84));

        const across = shown.map(({ at }) => at.x);
        expect(across.at(-1)).toBeCloseTo(1.5, 3);
        // It glides there.
        expect(Math.max(...steps(across))).toBeLessThan(0.2);
        expect(after.x).toBeCloseTo(before.x, 3);
        expect(clock.waiting).toBe(0);
      });

      it('goes against a finger, as if it moved the picture', () => {
        street();
        const finger = (type: string, x: number, y: number) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 7,
              pointerType: 'touch',
              isPrimary: true,
              clientX: x,
              clientY: y,
            }),
          );

        finger('pointerdown', 640, 360);
        finger('pointermove', 960, 360);
        finger('pointerup', 960, 360);
        untilItRests();

        expect(painter.view?.from[0]).toBeCloseTo(-0.75, 2);
      });

      it('stands still for a visitor who asked for less motion', () => {
        engine.setMoveStyle('cut');
        street();
        const { frames: before } = window.__showroom!;

        mouse('pointermove', { clientX: 1280, clientY: 0 });
        untilItRests();

        expect(painter.view?.from[0]).toBe(0);
        expect(window.__showroom!.frames).toBe(before);
      });

      it('shows the sign over the gate, also when its typeface comes after the hall', async () => {
        let deliver!: (pattern: SignPattern) => void;
        drawSign = () => new Promise((resolve) => (deliver = resolve));
        engine.dispose();
        start();
        canvasIs(1280, 720);
        engine.goTo({ at: 'entrance' });
        await load([porsche]);
        untilItRests();
        const without = painter.view!.shapes;

        deliver({ texture: new Texture(), typeface: 'Mona Sans Wide' });
        await work();
        untilItRests();

        expect(without).not.toContain('Front_Sign');
        expect(painter.view!.shapes).toContain('Front_Sign');
        // Its shader was compiled before its first picture.
        expect(painter.prepared.at(-1)?.model.name).toBe('Front_Sign');
      });

      it('does without its sign when it cannot be drawn', async () => {
        drawSign = () => Promise.reject(new Error('no canvas'));
        engine.dispose();
        start();
        canvasIs(1280, 720);
        engine.goTo({ at: 'entrance' });

        await load([porsche]);
        untilItRests();

        expect(painter.view!.shapes).not.toContain('Front_Sign');
        expect(window.__showroom!.arrived).toBe(true);
        expect(window.__showroom!.problems).toEqual(['flaw: the sign: Error: no canvas']);
      });
    });

    describe('the opening', () => {
      const hall: Destination = { at: 'hall', position: 0 };
      const listenToTheOpening = () => {
        engine.on('opening', (stage) => heard.push(`opening ${stage}`));
        listen('arrived', place);
      };
      /** Lets so much time pass, in frames of 10 ms. */
      const pass = (ms: number) => {
        for (let passed = 0; passed < ms; passed += 10) {
          clock.tick(10);
        }
      };
      /** On the street, with two pictures drawn: then the time of the opening counts from its first frame. */
      const onTheStreet = () => {
        engine.goTo({ at: 'entrance' });
        untilItRests();
        mouse('pointermove', { clientX: 640, clientY: 360 });
        engine.setCoveredArea({ top: 0, right: 0, bottom: 1 });
        engine.setCoveredArea({ top: 0, right: 0, bottom: 0 });
        clock.tick();
        untilItRests();
        expect(painter.painted).toBeGreaterThan(1);
      };
      /** Asks for the hall. The first frame after a rest takes no time. */
      const openTheHall = () => {
        engine.goTo(hall);
        clock.tick(10);
      };
      const state = () => {
        const { rig, gate, arrived } = window.__showroom!;
        return { rig, gate, arrived };
      };

      it('begins on the street before a closed gate, with every light wall dark', () => {
        onTheStreet();
        listenToTheOpening();

        openTheHall();

        expect(heard).toEqual(['opening waiting', 'opening playing']);
        expect(state()).toEqual({ rig: 'opening', gate: 0, arrived: false });
        expect(painter.view?.from).toEqual([0, 1.7, 24]);
        expect(painter.exposure).toBe(8);
        expect(open()).toEqual({ Bay_01: 0, Bay_02: 0 });
      });

      it('goes on from where it was after a single late frame, instead of jumping', () => {
        onTheStreet();
        openTheHall();
        pass(1500);
        const before = painter.view!.from[2];

        clock.tick(600);

        // At this speed the camera comes about 1 m closer in 0.1 s. In 0.6 s it would jump almost to the gate.
        const way = before - painter.view!.from[2];
        expect(way).toBeGreaterThan(0.5);
        expect(way).toBeLessThan(1.5);
      });

      it('takes two pictures longer on a computer that needs half a second for each, and no more', () => {
        onTheStreet();
        openTheHall();

        // The first picture begins the count, and two more come later than on a quick computer.
        for (let picture = 0; picture < 1 + OPENING.glide.to / 500 + 2; picture++) {
          clock.tick(500);
        }

        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
      });

      it('opens the gate, glides into the doorway, and lights the walls one after another', () => {
        onTheStreet();
        listenToTheOpening();
        openTheHall();

        pass(OPENING.gate.to);
        const passing = { ...state(), z: painter.view!.from[2], walls: open() };
        pass(OPENING.glide.to - OPENING.gate.to);
        const landed = { ...state(), from: painter.view!.from, walls: open() };
        pass(OPENING.walls.from - OPENING.glide.to + 550);
        const lighting = open();
        pass(OPENING.walls.every + 550);

        // Before the open gate, and still on its way.
        expect(passing).toMatchObject({ rig: 'opening', gate: 1, arrived: false });
        expect(passing.z).toBeGreaterThan(5);
        expect(passing.walls).toEqual({ Bay_01: 0, Bay_02: 0 });
        expect(landed).toEqual({
          rig: 'hall',
          gate: 1,
          arrived: true,
          from: [0, 1.9, 0],
          walls: { Bay_01: 0, Bay_02: 0 },
        });
        expect(painter.exposure).toBe(2);
        expect(lighting['Bay_01']).toBeCloseTo(0.5, 1);
        expect(lighting['Bay_02']).toBeLessThan(0.2);
        expect(open()).toEqual({ Bay_01: 1, Bay_02: 1 });
        expect(heard).toEqual([
          'opening waiting',
          'opening playing',
          'opening over',
          'arrived hall 0',
        ]);
        untilItRests();
        expect(clock.waiting).toBe(0);
      });

      it('closes the camera down on its whole way in, so that the lit front never sweeps past at its brightest', () => {
        onTheStreet();
        openTheHall();
        const way: { z: number; exposure: number }[] = [];

        for (let ms = 0; ms < OPENING.glide.to; ms += 20) {
          clock.tick(20);
          way.push({ z: painter.view!.from[2], exposure: painter.exposure! });
        }

        expect(way[0]).toEqual({ z: 24, exposure: 8 });
        way.slice(1).forEach(({ exposure }, k) => {
          expect(exposure).toBeLessThanOrEqual(way[k].exposure);
        });
        // A third of the way before the doors it stands as in the hall.
        const at = (z: number) => way.find((step) => step.z <= z)!.exposure;
        expect(at(16)).toBeLessThan(5);
        expect(at(12)).toBeLessThan(3);
        expect(at(8)).toBe(2);
      });

      it('never goes back, never jumps, and comes through the middle of the open gate', () => {
        onTheStreet();
        openTheHall();
        const way: Vector3[] = [];

        for (let ms = 0; ms < OPENING.glide.to; ms += 10) {
          clock.tick(10);
          way.push(painter.camera!.position.clone());
        }

        const depth = way.map(({ z }) => z);
        expect(depth.every((z, k) => k === 0 || z <= depth[k - 1])).toBe(true);
        // At most 10 cm in 10 ms: 36 km/h.
        expect(Math.max(...steps(depth))).toBeLessThan(0.15);
        for (const { x, y, z } of way) {
          if (Math.abs(z) < 3) {
            expect(Math.abs(x)).toBeLessThan(0.5);
            expect(y).toBeLessThan(2.5);
          }
        }
      });

      it('lets the visitor walk as soon as the camera has landed, while the walls light up', () => {
        onTheStreet();
        openTheHall();
        pass(OPENING.glide.to + 100);

        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
        pass(1500);
        untilItRests();

        expect(window.__showroom?.hallPosition).toBe(1);
        expect(open()).toEqual({ Bay_01: 1, Bay_02: 1 });
      });

      it('takes the picture out of the way of the panel on the street little by little', () => {
        engine.setCoveredArea({ top: 0, right: 0, bottom: 200 });
        engine.goTo({ at: 'entrance' });
        untilItRests();
        // The page of the street goes away with its panel.
        engine.goTo(hall);
        engine.setCoveredArea({ top: 0, right: 0, bottom: 0 });
        const covered: number[] = [];

        for (let ms = 0; ms < OPENING.glide.to + 100; ms += 10) {
          clock.tick(10);
          covered.push(window.__showroom!.covered.bottom);
        }

        expect(covered[0]).toBe(200);
        expect(Math.max(...steps(covered))).toBeLessThanOrEqual(2);
        expect(covered.at(-1)).toBe(0);
        expect(painter.view?.lens).toBe(38);
      });

      it('fits the names on the walls to the doorway, without the panel of the street', () => {
        canvasIs(390, 664);
        engine.goTo(hall);
        untilItRests();
        const direct = window.__showroom!.walls.map(({ name }) => name);

        engine.setCoveredArea({ top: 0, right: 0, bottom: 240 });
        engine.goTo({ at: 'entrance' });
        untilItRests();
        engine.goTo(hall);
        engine.setCoveredArea({ top: 0, right: 0, bottom: 0 });
        untilItRests();

        expect(window.__showroom!.walls.map(({ name }) => name)).toEqual(direct);
        expect(window.__showroom!.walls.map(({ nameSeen }) => nameSeen)).toEqual([1, 1]);
      });

      it.each([0, 600, 2000, 3500, OPENING.glide.to - 10])(
        'goes on in the hall behind a short fade when it is skipped after %i ms',
        (ms) => {
          onTheStreet();
          listenToTheOpening();
          openTheHall();
          pass(ms);

          engine.skipOpening();
          pass(320);
          const after = { ...state(), from: painter.view!.from };
          pass(1100);

          expect(after).toEqual({ rig: 'hall', gate: 1, arrived: true, from: [0, 1.9, 0] });
          expect(open()).toEqual({ Bay_01: 1, Bay_02: 1 });
          expect(heard.slice(-2)).toEqual(['opening over', 'arrived hall 0']);
          expect(heard.filter((what) => what === 'arrived hall 0')).toHaveLength(1);
          untilItRests();
          expect(painter.exposure).toBe(2);
        },
      );

      it('has nothing to skip once the camera has landed, nor without an opening', () => {
        onTheStreet();
        engine.skipOpening();
        const outside = state();
        openTheHall();
        pass(OPENING.glide.to + 10);
        listenToTheOpening();

        engine.skipOpening();
        pass(100);

        expect(outside).toEqual({ rig: 'entrance', gate: 0, arrived: true });
        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
        expect(heard).toEqual([]);
      });

      it('waits while the visitor looks at another tab, and goes on where it was', () => {
        onTheStreet();
        openTheHall();
        pass(1500);
        const before = { from: painter.view!.from, gate: window.__showroom!.gate };

        clock.hide(60_000);
        clock.tick(10);
        const after = { from: painter.view!.from, gate: window.__showroom!.gate };
        pass(8000);

        expect(before.from[2]).toBeGreaterThan(5);
        expect(after).toEqual(before);
        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
        expect(open()).toEqual({ Bay_01: 1, Bay_02: 1 });
      });

      it('waits on the street when the visitor asks for the hall before it has come, and then plays', async () => {
        engine.dispose();
        start();
        canvasIs(1280, 720);
        listenToTheOpening();
        engine.goTo({ at: 'entrance' });
        engine.goTo(hall);
        const early = [...heard];

        await load([porsche, bmw]);
        const loaded = { ...state(), from: painter.view!.from };
        untilItRests();

        expect(early).toEqual(['opening waiting']);
        expect(loaded).toEqual({ rig: 'opening', gate: 0, arrived: false, from: [0, 1.7, 24] });
        expect(heard).toEqual([
          'opening waiting',
          'opening playing',
          'opening over',
          'arrived hall 0',
        ]);
        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
      });

      it('does not count how long the first picture of a hall took that it had to wait for', async () => {
        engine.dispose();
        start();
        canvasIs(1280, 720);
        engine.goTo({ at: 'entrance' });
        // The empty scene is drawn more than once meanwhile, as the picture follows the panel of the street.
        engine.setCoveredArea({ top: 0, right: 0, bottom: 200 });
        untilItRests();
        expect(painter.painted).toBeGreaterThan(2);
        engine.goTo(hall);
        const loaded = engine.load([porsche, bmw]);
        for (let frame = 0; frame < 100 && !painter.view!.shapes.length; frame++) {
          await settle();
          clock.tick(0);
        }
        expect(painter.view!.shapes).not.toEqual([]);
        // The cars come behind the closed gate.
        await work();

        // The first picture of the hall holds a slow phone for so long.
        clock.tick(1500);
        const after = { ...state(), from: painter.view!.from };
        pass(100);
        const later = window.__showroom!.gate;
        await load([porsche, bmw]);
        await loaded;

        expect(after).toEqual({ rig: 'opening', gate: 0, arrived: false, from: [0, 1.7, 24] });
        expect(later).toBeGreaterThan(0);
        expect(later).toBeLessThan(0.05);
      });

      it('shows every car in its light and with its shadows from its first moment, also then', async () => {
        engine.dispose();
        fetchHall = () => Promise.resolve(withBayLamps(madeUpHall()));
        start();
        canvasIs(1280, 720);
        /** How many bays have their picture of light, and how many pictures of the lamps' shadows there are. */
        const made = () => [
          painter.lights.filter(({ from, freed }) => from[1] === 1.6 && !freed).length,
          painter.pictures.length,
        ];
        let first: number[] = [];
        engine.on('opening', (stage) => {
          if (stage === 'playing') first = made();
        });
        engine.goTo({ at: 'entrance' });
        engine.goTo(hall);

        await load([porsche, bmw]);
        untilItRests();

        expect(first).toEqual([2, 1]);
        expect(made()).toEqual(first);
      });

      it('begins with the street in the shape that the canvas has then', async () => {
        engine.dispose();
        let theCarsCome!: () => void;
        const come = new Promise<void>((resolve) => (theCarsCome = resolve));
        fetchCar = () => come.then(() => madeUpCar());
        start();
        canvasIs(390, 844);
        const lens = () => window.__showroom!.lens;
        engine.goTo({ at: 'entrance' });
        engine.goTo(hall);
        const loaded = engine.load([porsche, bmw]);
        await work();
        const upright = lens();

        // The hall is there, and a phone is turned on its side while the cars still come.
        canvasIs(844, 390);
        theCarsCome();
        await load([porsche, bmw]);
        await loaded;
        const playing = { ...state(), lens: lens() };
        engine.goTo({ at: 'entrance' });
        untilItRests();

        expect(playing).toEqual({ rig: 'opening', gate: 0, arrived: false, lens: lens() });
        expect(upright).not.toBe(lens());
      });

      it.each([
        ['the hall does not come', () => (fetchHall = () => Promise.reject(new Error('blocked')))],
        ['the visitor reads a page without the hall meanwhile', () => canvasIs(0, 0)],
      ])('lets the loop rest while it waits because %s', async (_why, happen) => {
        engine.dispose();
        start();
        canvasIs(1280, 720);
        listenToTheOpening();
        engine.goTo({ at: 'entrance' });
        engine.setCoveredArea({ top: 0, right: 0, bottom: 200 });
        untilItRests();
        // The panel of the street goes with the click.
        engine.goTo(hall);
        engine.setCoveredArea({ top: 0, right: 0, bottom: 0 });

        happen();
        await load([porsche, bmw]);
        pass(100);

        expect(clock.waiting).toBe(0);
        expect(heard).toEqual(['opening waiting']);
        // It plays as soon as there is something to see.
        fetchHall = () => Promise.resolve(madeUpHall());
        canvasIs(1280, 720);
        await load([porsche, bmw]);
        untilItRests();
        expect(heard).toEqual([
          'opening waiting',
          'opening playing',
          'opening over',
          'arrived hall 0',
        ]);
      });

      it.each([
        ['it was skipped', () => engine.skipOpening()],
        ['the visitor left for another page and came back', () => engine.goTo(hall)],
      ])('stands in the doorway at once when %s before the hall has come', async (_why, end) => {
        engine.dispose();
        start();
        canvasIs(1280, 720);
        listenToTheOpening();
        engine.goTo({ at: 'entrance' });
        engine.setCoveredArea({ top: 0, right: 0, bottom: 200 });
        untilItRests();
        // The panel of the street goes with the click, and the loop rests until there is something to see.
        engine.goTo(hall);
        engine.setCoveredArea({ top: 0, right: 0, bottom: 0 });
        untilItRests();

        end();
        await load([porsche, bmw]);
        untilItRests();

        expect(heard).toEqual(['opening waiting', 'opening over', 'arrived hall 0']);
        expect(painter.view?.from).toEqual([0, 1.9, 0]);
        // The picture takes the place of the panel that has gone.
        expect(window.__showroom).toMatchObject({
          gate: 1,
          covered: { top: 0, right: 0, bottom: 0 },
        });
      });

      it('gives way to another place, behind a fade: nobody flies through the gate', () => {
        onTheStreet();
        listenToTheOpening();
        openTheHall();
        pass(1200);
        const outside = painter.view!.from[2];

        engine.goTo(atPorsche());
        const shown = frames(10);

        // The camera stands where it was until the picture is dark, and then at the car.
        expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(2);
        expect(shown[0].from[2]).toBe(outside);
        expect(window.__showroom).toMatchObject({ rig: 'at-car', gate: 1 });
        expect(open()).toEqual({ Bay_01: 1, Bay_02: 0 });
        expect(heard).toEqual([
          'opening waiting',
          'opening playing',
          'opening over',
          'arrived car',
        ]);
      });

      it.each([1, 2, 3, 4, 5, 6, 7, 8])(
        'leaves the cars in the light of the walls as they are, when the visitor goes to a car %i frames after the last is lit',
        (after) => {
          onTheStreet();
          openTheHall();
          pass(OPENING.walls.from + OPENING.walls.every + 1100 + 10 * (after - 1));

          // The pictures of light are being made again, one after another, and wait while the camera flies. The walls of
          // the other cars fade down on the way, until shortly after it has landed.
          engine.goTo(atPorsche());
          for (let frame = 0; frame < 100; frame++) {
            clock.tick(50);
          }

          expect(clock.waiting).toBe(0);
          expect(open()).toEqual({ Bay_01: 1, Bay_02: 0 });
          const inside = painter.lights.filter(({ from, freed }) => from[2] < 0 && !freed);
          expect(inside.map(({ glows }) => glows)).toEqual([
            [1, 0],
            [1, 0],
            [1, 0],
          ]);
        },
      );

      it('can be seen again after the way back to the street', () => {
        onTheStreet();
        openTheHall();
        pass(2500);

        engine.goTo({ at: 'entrance' });
        untilItRests();
        const again = { ...state(), walls: open() };
        openTheHall();

        expect(again).toEqual({
          rig: 'entrance',
          gate: 0,
          arrived: true,
          walls: { Bay_01: 0, Bay_02: 0 },
        });
        expect(state()).toEqual({ rig: 'opening', gate: 0, arrived: false });
      });

      it('begins at once for a visitor who is quicker than the fade to the street', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        engine.goTo({ at: 'entrance' });
        clock.tick();
        // The picture is dark after 150 ms, and the street fades up.
        pass(200);

        engine.goTo(hall);
        pass(100);
        const { rig } = window.__showroom!;
        untilItRests();

        expect(rig).toBe('opening');
        expect(painter.exposure).toBe(2);
        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
      });

      it('stays in the hall when the visitor turns round before the street is to be seen', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        engine.goTo({ at: 'entrance' });
        clock.tick();
        pass(50);

        engine.goTo({ at: 'hall', position: 1 });
        const shown = frames(10);

        expect(shown.every(({ from }) => from[2] < 0)).toBe(true);
        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
      });

      it('is a short fade for a visitor who asked for less motion', () => {
        onTheStreet();
        listenToTheOpening();

        engine.goTo(hall, 'cut');
        const shown = frames(10);

        expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(2);
        expect(shown.find(({ arrived }) => arrived)?.ms).toBeLessThanOrEqual(310);
        expect(heard).toEqual(['arrived hall 0']);
        expect(state()).toEqual({ rig: 'hall', gate: 1, arrived: true });
      });

      it('makes no picture of light while the camera is on its way', () => {
        onTheStreet();
        const before = painter.lights.length;
        openTheHall();
        const made: number[] = [];

        for (let ms = 0; ms < OPENING.glide.to - 10; ms += 10) {
          clock.tick(10);
          made.push(painter.lights.length - before);
        }

        expect(Math.max(...made)).toBe(0);
      });
    });

    describe('when the cars take longer than the hall', () => {
      const audi: BayCar = {
        ...porsche,
        anchor: 'Bay_03',
        slug: 'audi-r8-2015',
        assetFolder: 'audi/v1',
        wallText: 'R8',
      };
      const cars = [porsche, { ...bmw, assetFolder: 'bmw/v1' }, audi];
      const HALL = ['hall.glb', 'light.webp', 'walls.webp'].map(
        (file) => `/models/hall/v3/${file}`,
      );
      const farOf = ({ assetFolder }: BayCar) => `/models/${assetFolder}/far.glb`;
      const hall: Destination = { at: 'hall', position: 0 };
      /** The files of cars that were asked for, and how each of them comes, or does not. */
      let coming: Map<string, { come: () => void; fail: () => void }>;

      /** Lets files come, and the engine do its work with them. */
      const come = async (...files: string[]) => {
        files.forEach((file) => coming.get(file)!.come());
        await work();
      };
      /** Loads the three cars, none of which comes yet. */
      const begin = async (at: Destination, sizes?: FileSizes) => {
        engine.goTo(at);
        void engine.load(cars, sizes);
        await work();
        await work();
      };
      const standing = () => window.__showroom!.models.filter((file) => file.endsWith('far.glb'));
      const passes = (ms: number) => {
        for (let passed = 0; passed < ms; passed += 10) {
          clock.tick(10);
        }
      };

      beforeEach(() => {
        engine.dispose();
        asked = [];
        coming = new Map();
        fetchHall = () => Promise.resolve(withBayLamps(madeUpHall()));
        fetchCar = (url) =>
          new Promise((resolve, reject) =>
            coming.set(url, {
              come: () => resolve(madeUpCar()),
              fail: () => reject(new Error('offline')),
            }),
          );
        start();
        canvasIs(1280, 720);
        listen('arrived', place);
        listen('waiting', String);
      });

      it('shows the street without them, because the gate is closed, and asks for them after the hall', async () => {
        let hallComes!: () => void;
        fetchHall = () =>
          new Promise((resolve) => (hallComes = () => resolve(withBayLamps(madeUpHall()))));
        await begin({ at: 'entrance' });
        expect(asked).toEqual([HALL[0]]);
        expect(heard).toEqual([]);

        hallComes();
        await work();

        expect(heard).toEqual(['waiting false', 'arrived entrance']);
        expect(asked).toEqual([...HALL, ...cars.map(farOf)]);
        expect(standing()).toEqual([]);
        await come(farOf(porsche));
        expect(standing()).toEqual(['stand-in/v1/far.glb']);
      });

      it('shows a car without the others, whose files come after its own', async () => {
        await begin(configuring());
        expect(asked).toEqual([HALL[0], farOf(porsche), ...HALL.slice(1)]);
        expect(heard).toEqual([]);

        await come(farOf(porsche));

        expect(heard).toEqual(['waiting false', 'arrived configure']);
        expect(standing()).toEqual(['stand-in/v1/far.glb']);
        expect(asked).toEqual(expect.arrayContaining(cars.map(farOf)));
      });

      it('shows the hall only with every car in its light, and waits for none that does not come', async () => {
        await begin(hall);
        expect(asked).toEqual([HALL[0], ...cars.map(farOf), ...HALL.slice(1)]);

        await come(...cars.slice(0, 2).map(farOf));
        passes(1000);
        expect(heard).toEqual([]);
        expect(painter.view?.shapes ?? []).toEqual([]);

        coming.get(farOf(audi))!.fail();
        await work();
        expect(heard).toEqual(['waiting false', 'arrived hall 0']);
      });

      it('gets a car that comes later ready piece by piece before it shows it', async () => {
        await begin({ at: 'entrance' });
        const before = painter.prepared.length;

        await come(farOf(porsche));

        // It was in no scene yet, so nobody saw it before.
        const [car, ...others] = painter.prepared.slice(before);
        expect(others).toEqual([]);
        expect(car.model).toBe(painter.scene!.getObjectByName('stand-in/v1/far.glb'));
        expect(car.cars).toEqual([]);
        expect(window.__showroom!.problems).toEqual([]);
      });

      it('gets a car ready as fast as behind the loading screen while a cut waits for it, and draws the dark once', async () => {
        const next = cars[1];
        engine.setMoveStyle('cut');
        await begin(configuring());
        await come(farOf(porsche));
        engine.goTo(atBmw());
        passes(300);
        const dark = { exposure: painter.exposure, painted: painter.painted };
        heard = [];

        passes(1000);
        painter.pieces = 40;
        coming.get(farOf(next))!.come();
        const done: number[] = [];
        while (!standing().includes(`${next.assetFolder}/far.glb`) && done.length < 100) {
          await settle();
          const before = painter.piecesDone;
          clock.tick(10);
          done.push(painter.piecesDone - before);
        }

        expect(dark.exposure).toBe(0);
        expect(painter.painted).toBe(dark.painted);
        expect(Math.max(...done)).toBe(8);
        await work();
        passes(400);
        expect(heard).toEqual(['waiting false', 'arrived car']);
        expect(painter.exposure).toBe(1);
      });

      it('opens the gate only when every car stands behind it with its shadows, and says that it waits', async () => {
        await begin({ at: 'entrance' });
        engine.on('opening', (stage) => heard.push(`opening ${stage}`));
        heard = [];

        engine.goTo(hall);
        await come(...cars.slice(0, 2).map(farOf));
        passes(1000);
        expect(heard).toEqual(['opening waiting', 'waiting true']);
        expect(window.__showroom).toMatchObject({ rig: 'opening', gate: 0 });
        expect(painter.view!.from).toEqual([0, 1.7, 24]);

        // Each car brings the picture of light of its bay, which is made last.
        const lit = () =>
          painter.lights.filter(({ from, freed }) => from[1] === 1.6 && !freed).length;
        let first = 0;
        engine.on('opening', (stage) => (first ||= stage === 'playing' ? lit() : 0));
        await come(farOf(audi));
        untilItRests();

        expect(first).toBe(3);
        expect(heard).toEqual([
          'opening waiting',
          'waiting true',
          'opening playing',
          'waiting false',
          'opening over',
          'arrived hall 0',
        ]);
      });

      it('waits in the dark when the visitor skips the opening before the cars are there', async () => {
        await begin({ at: 'entrance' });
        engine.goTo(hall);
        clock.tick();
        heard = [];

        engine.skipOpening();
        passes(2000);
        await work();
        expect(painter.exposure).toBe(0);
        expect(heard).toEqual([]);

        await come(...cars.map(farOf));
        passes(400);

        expect(heard).toEqual(['waiting false', 'arrived hall 0']);
        expect(painter.exposure).toBe(2);
        expect(window.__showroom).toMatchObject({ rig: 'hall', gate: 1 });
      });

      it('does the same for a visitor who asked for less motion', async () => {
        engine.setMoveStyle('cut');
        await begin({ at: 'entrance' });
        heard = [];

        engine.goTo(hall);
        passes(1000);
        expect([painter.exposure, heard]).toEqual([0, ['waiting true']]);

        await come(...cars.map(farOf));
        passes(400);
        expect(heard).toEqual(['waiting true', 'waiting false', 'arrived hall 0']);
      });

      it('waits for every car when the visitor has skipped the opening before the first picture', async () => {
        let hallComes!: () => void;
        fetchHall = () =>
          new Promise((resolve) => (hallComes = () => resolve(withBayLamps(madeUpHall()))));
        await begin({ at: 'entrance' });
        engine.goTo(hall);
        engine.skipOpening();

        hallComes();
        await work();
        expect(heard).toEqual([]);
        expect(painter.view?.shapes ?? []).toEqual([]);

        await come(...cars.map(farOf));
        expect(heard).toEqual(['waiting false', 'arrived hall 0']);
      });

      it('flies on to another car without waiting for it', async () => {
        await begin(atPorsche());
        await come(farOf(porsche));
        heard = [];

        engine.goTo(atBmw());
        untilItRests();

        expect(heard).toEqual(['arrived car']);
        expect(painter.view?.from).toEqual(BMW_SIDE);
      });

      it('fetches no detailed model on the street before the light ones have come', async () => {
        const detailed = () => asked.filter((file) => /hero|lite/.test(file));
        await begin({ at: 'entrance' });
        passes(3000);
        expect(detailed()).toEqual([]);

        await come(...cars.map(farOf));
        passes(100);
        expect(detailed()).toEqual(['/models/stand-in/v1/hero.glb']);
      });

      it('does not judge the level by frames in which cars still come', async () => {
        listen('quality', ({ level, reason }) => `${level} by ${reason}`);
        await begin({ at: 'entrance' });

        for (let frame = 0; frame < 200; frame++) {
          clock.tick(50);
        }

        expect(heard.filter((what) => what.startsWith('quality'))).toEqual([
          'quality high by start',
        ]);
      });

      describe('and the page says how large the files are', () => {
        const sizes: FileSizes = {
          'hall/v3/hall.glb': 600,
          'hall/v3/light.webp': 200,
          'hall/v3/walls.webp': 100,
          'stand-in/v1/far.glb': 40,
          'stand-in/v1/hero.glb': 5000,
          'bmw/v1/far.glb': 50,
          'audi/v1/far.glb': 60,
        };

        it('asks for the pictures of the hall together with its file, once', async () => {
          let hallComes!: () => void;
          fetchHall = () =>
            new Promise((resolve) => (hallComes = () => resolve(withBayLamps(madeUpHall()))));
          await begin({ at: 'entrance' }, sizes);
          expect(asked).toEqual(HALL);

          hallComes();
          await work();

          expect(asked.slice(0, 4)).toEqual([...HALL, farOf(porsche)]);
          expect(heard).toEqual(['waiting false', 'arrived entrance']);
          expect(window.__showroom!.problems).toEqual([]);
        });

        it('says from the start how much there is of what the visitor waits for', async () => {
          fetchHall = async (progress) => {
            await settle();
            progress(600, 600);
            return withBayLamps(madeUpHall());
          };
          fetchPicture = async (progress, url) => {
            await settle();
            progress(
              ...((url.endsWith('light.webp') ? [200, 200] : [100, 100]) as [number, number]),
            );
            return new Texture();
          };
          heard = [];
          listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);
          const counts = () => heard.filter((what) => what.startsWith('progress'));

          await begin({ at: 'entrance' }, sizes);
          expect([counts()[0], counts().at(-1)]).toEqual([
            'progress 0 of 900',
            'progress 900 of 900',
          ]);

          // Now the visitor waits for the cars too.
          engine.goTo(hall);
          expect(counts().at(-1)).toBe('progress 900 of 1050');
        });
      });
    });

    describe('when the graphics card drops everything, as a phone does that runs out of memory', () => {
      const hall: Destination = { at: 'hall', position: 0 };
      /** What the browser says then. The answer tells whether the engine asks it to bring the card back. */
      const lose = () => {
        const lost = new Event('webglcontextlost', { cancelable: true });
        canvas.dispatchEvent(lost);
        return lost.defaultPrevented;
      };
      /** What the new painter had made when it drew its first picture. */
      let atFirst: { sent: number; lights: number; shadows: number } | null;
      /** The browser gives back the canvas, empty, and from now on a new painter draws on it. */
      const comeBack = () => {
        const next = new CountingPainter();
        const paint = next.paint.bind(next);
        atFirst = null;
        next.paint = (scene, camera) => {
          atFirst ??= {
            sent: next.prepared.length,
            lights: lightsOf(next).length,
            shadows: next.pictures.length,
          };
          paint(scene, camera);
        };
        painter = next;
        canvas.dispatchEvent(new Event('webglcontextrestored'));
      };
      /** Where the pictures of light were made that something still mirrors. */
      const lightsOf = ({ lights }: CountingPainter) =>
        lights
          .filter(({ freed }) => !freed)
          .map(({ from }) => from.join(' '))
          .sort();
      /** Whether everything in the picture mirrors a picture of light that this painter made. */
      const mirrorsOnly = ({ scene, lights }: CountingPainter) => {
        const mirrored = new Set([scene!.environment]);
        scene!.traverse((part) => {
          for (const material of part instanceof Mesh ? [part.material].flat() : []) {
            if (material instanceof MeshStandardMaterial && material.envMap) {
              mirrored.add(material.envMap);
            }
          }
        });
        const made = lights.filter(({ freed }) => !freed).map(({ texture }) => texture);
        return [...mirrored].every((picture) => made.includes(picture!));
      };
      const listenToTheCard = () => {
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
        listen('quality', ({ level, reason }) => `${level} ${reason}`);
        listen('arrived', place);
      };
      /** Lets so much time pass, in frames of 10 ms. */
      const pass = (ms: number) => {
        for (let passed = 0; passed < ms; passed += 10) {
          clock.tick(10);
        }
      };
      /** A page that has just opened, with the hall and the cars still to come. */
      const startAnew = (to: Destination) => {
        engine.dispose();
        painter = new CountingPainter();
        start();
        canvasIs(1280, 720);
        engine.goTo(to);
        listenToTheCard();
      };

      it('says so, and asks nothing of it until it is back', () => {
        engine.goTo(atPorsche());
        untilItRests();
        listenToTheCard();
        const { painted, lights, prepared } = painter;
        const [made, sent] = [lights.length, prepared.length];

        const wantsItBack = lose();
        canvasIs(900, 700);
        engine.goTo(atBmw());
        pass(500);

        expect(wantsItBack).toBe(true);
        expect(heard).toEqual(['problem context-lost high']);
        expect(painter.disposed).toBe(1);
        expect([painter.painted, lights.length, prepared.length]).toEqual([painted, made, sent]);
        expect(window.__showroom).toMatchObject({
          arrived: false,
          problems: ['context-lost: high'],
        });
      });

      it('sends everything to it again, one level lower, before it shows the first picture', async () => {
        fetchHall = () => Promise.resolve(withBayLamps(madeUpHall()));
        startAnew(atPorsche());
        await load([porsche, bmw]);
        untilItRests();
        // The neighbour comes in detail too.
        await work();
        untilItRests();
        const { view, pictures } = painter;
        const lights = lightsOf(painter);
        heard = [];

        lose();
        comeBack();
        await work();
        untilItRests();

        expect(heard).toEqual(['problem context-lost high', 'quality medium lost', 'arrived car']);
        expect(painter.prepared.map(({ model }) => model === painter.scene)).toEqual([true]);
        // The hall, the street and the two bays, and the bay whose lamps the file names.
        expect(atFirst).toEqual({ sent: 1, lights: 4, shadows: 1 });
        expect(lightsOf(painter)).toEqual(lights);
        expect(painter.pictures).toHaveLength(pictures.length);
        expect(mirrorsOnly(painter)).toBe(true);
        expect(painter.sizes).toEqual([{ width: 1280, height: 720, pixelRatio: 1 }]);
        expect(painter.bloom).toBe(true);
        expect({ ...painter.view, litBy: null }).toEqual({ ...view, litBy: null });
      });

      it('sends the light models too that wait behind the detailed ones, for a visitor who walks on', async () => {
        startAnew(atPorsche());
        await load([porsche]);
        untilItRests();
        const shown = () => {
          const files: string[] = [];
          painter.scene!.traverseVisible(({ name }) => {
            if (name.endsWith('.glb')) files.push(name);
          });
          return files;
        };
        const before = shown();

        lose();
        comeBack();
        await work();
        untilItRests();

        expect(before).toEqual(['stand-in/v1/hero.glb']);
        expect(painter.prepared[0].cars).toEqual(['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']);
        expect(shown()).toEqual(before);
      });

      it('goes down a level each time, tries the lowest one twice, and then says that it is gone', async () => {
        engine.goTo(hall);
        listenToTheCard();
        const wanted: boolean[] = [];
        const levels: string[] = [];

        for (let loss = 0; loss < 4; loss++) {
          wanted.push(lose());
          comeBack();
          await work();
          untilItRests();
          levels.push(window.__showroom!.quality);
        }

        expect(wanted).toEqual([true, true, true, false]);
        expect(levels).toEqual(['medium', 'low', 'low', 'low']);
        expect(heard.filter((what) => what.startsWith('problem'))).toEqual([
          'problem context-lost high',
          'problem context-lost medium',
          'problem context-lost low',
          'problem context-gone low',
        ]);
        expect(painter.painted).toBe(0);
        expect(clock.waiting).toBe(0);
      });

      it('gives it up when it is not back within ten seconds, without those in another tab', () => {
        engine.goTo(hall);
        untilItRests();
        listenToTheCard();
        lose();

        clock.tick(10);
        pass(6000);
        clock.hide(60_000);
        clock.tick(10);
        pass(3900);
        const early = [...heard];
        pass(200);

        expect(early).toEqual(['problem context-lost high']);
        expect(heard).toEqual(['problem context-lost high', 'problem context-gone high']);
        expect(clock.waiting).toBe(0);
        // Too late: the page shows something else by now.
        comeBack();
        pass(100);
        expect(painter.painted).toBe(0);
      });

      it('waits on when the card goes again in the very moment that it comes back', async () => {
        engine.goTo(hall);
        untilItRests();
        listenToTheCard();
        lose();
        pass(6000);
        cardIsGone = true;
        comeBack();
        cardIsGone = false;

        const wantsItBack = lose();
        comeBack();
        await work();
        untilItRests();

        expect(wantsItBack).toBe(true);
        expect(heard).toEqual([
          'problem context-lost high',
          'quality medium lost',
          'arrived hall 0',
        ]);
      });

      it('gives it up after the same ten seconds when it came back for a moment only', () => {
        engine.goTo(hall);
        untilItRests();
        listenToTheCard();
        lose();
        pass(6000);
        cardIsGone = true;
        comeBack();
        cardIsGone = false;

        pass(4100);

        expect(heard).toEqual([
          'problem context-lost high',
          'problem context-gone high: Error: Nothing can be made on a graphics card that is gone.',
        ]);
        expect(lose()).toBe(false);
        expect(clock.waiting).toBe(0);
      });

      it('works out the shadows of a car only once, also when the lower level brings another model', async () => {
        fetchHall = () => Promise.resolve(withBayLamps(madeUpHall()));
        engine.dispose();
        painter = new CountingPainter();
        start({ quality: 'medium' });
        canvasIs(1280, 720);
        engine.goTo(atPorsche());
        await load([porsche]);
        untilItRests();

        lose();
        comeBack();
        await work();
        untilItRests();

        expect(window.__showroom!.quality).toBe('low');
        expect(window.__showroom!.models).toContain('stand-in/v1/lite.glb');
        expect(painter.pictures).toHaveLength(1);
      });

      it('keeps the level that the visitor chose meanwhile', async () => {
        engine.goTo(hall);
        untilItRests();

        lose();
        engine.setQuality('medium');
        comeBack();
        await work();

        expect(window.__showroom!.quality).toBe('medium');
      });

      it('lets the opening go on where it was', async () => {
        engine.goTo({ at: 'entrance' });
        untilItRests();
        engine.goTo(hall);
        pass(1500);
        const { gate, eye } = window.__showroom!;

        lose();
        pass(1000);
        comeBack();
        for (let frame = 0; frame < 40 && painter.painted === 0; frame++) {
          await settle();
          clock.tick(0);
        }
        // The first picture holds a slow phone for so long.
        clock.tick(1500);
        const back = window.__showroom!;
        pass(8000);

        expect(eye![2]).toBeGreaterThan(5);
        expect(back).toMatchObject({ rig: 'opening', gate, eye });
        expect(window.__showroom).toMatchObject({ rig: 'hall', gate: 1, arrived: true });
        expect(open()).toEqual({ Bay_01: 1, Bay_02: 1 });
      });

      it('waits with a hall that comes meanwhile', async () => {
        startAnew(atPorsche());

        lose();
        const loaded = engine.load([porsche, bmw]);
        await work();
        const meanwhile = painter.lights.length;
        comeBack();
        await work();
        await loaded;
        untilItRests();

        expect(meanwhile).toBe(0);
        expect(window.__showroom).toMatchObject({ arrived: true, quality: 'medium' });
        expect(mirrorsOnly(painter)).toBe(true);
        expect(lightsOf(painter)).toHaveLength(4);
      });

      it('says at once on which level the loading goes on, because its screen covers the rest', () => {
        startAnew(atPorsche());

        lose();
        comeBack();

        expect(heard).toEqual(['problem context-lost high', 'quality medium lost']);
      });

      it('begins anew when it goes while the hall is on its way to it for the first time', async () => {
        startAnew(atPorsche());
        painter.pieces = 100;
        const loaded = engine.load([porsche, bmw]);
        for (let frame = 0; frame < 40 && painter.piecesDone === 0; frame++) {
          await settle();
          clock.tick(0);
        }
        expect(painter.piecesDone).toBeGreaterThan(0);

        lose();
        await work();
        comeBack();
        await work();
        await loaded;
        untilItRests();

        expect(window.__showroom).toMatchObject({ arrived: true, quality: 'medium' });
        expect(atFirst).toMatchObject({ sent: 1, lights: 4 });
        expect(mirrorsOnly(painter)).toBe(true);
      });

      it('shows no hall without its cars when it goes before they have come', async () => {
        let theCarsCome!: () => void;
        const come = new Promise<void>((resolve) => (theCarsCome = resolve));
        fetchCar = () => come.then(() => madeUpCar());
        startAnew({ at: 'hall', position: 0 });
        const loaded = engine.load([porsche, bmw]);
        await work();

        lose();
        comeBack();
        await work();
        const early = painter.painted;
        theCarsCome();
        await work();
        await loaded;
        untilItRests();

        expect(early).toBe(0);
        expect(window.__showroom).toMatchObject({ arrived: true, quality: 'medium' });
        expect(atFirst).toMatchObject({ lights: 4 });
        expect(mirrorsOnly(painter)).toBe(true);
      });

      it('puts a detailed model that came meanwhile into its bay', async () => {
        let come!: (model: Group) => void;
        fetchCar = (url) =>
          url.endsWith('/hero.glb')
            ? new Promise((resolve) => (come = resolve))
            : Promise.resolve(madeUpCar());
        startAnew(atPorsche());
        await load([porsche]);

        lose();
        come(madeUpCar());
        await work();
        comeBack();
        await work();
        untilItRests();

        expect(window.__showroom!.models).toContain('stand-in/v1/hero.glb');
        expect(mirrorsOnly(painter)).toBe(true);
      });

      it('gives back a hall that waits for it when the visitor leaves the page', async () => {
        const file = madeUpHall();
        const freed: string[] = [];
        (file.getObjectByName('Hall_Shell_1') as Mesh).geometry.addEventListener('dispose', () =>
          freed.push('walls'),
        );
        fetchHall = () => Promise.resolve(file);
        startAnew(atPorsche());
        lose();
        const loaded = engine.load([porsche]);
        await work();

        engine.dispose();
        await loaded;
        comeBack();

        expect(freed).toEqual(['walls']);
        expect(painter.painted).toBe(0);
        expect(clock.waiting).toBe(0);
      });

      it('times the graphics card again for the ?perf panel', async () => {
        engine.dispose();
        painter = new CountingPainter();
        start({ measure: true });
        canvasIs(1280, 720);
        await load([porsche]);

        lose();
        comeBack();

        expect(painter.timing).toBe(true);
      });
    });

    describe('the hand of the mouse', () => {
      const porscheCar = new Vector3(3.5, 0.6, -18);
      const bmwCar = new Vector3(-3.5, 0.6, -28);
      const bmwWall = new Vector3(-7.6, 3.8, -28);
      const floor = new Vector3(0, 0, -12);
      /** The cursor, after the mouse did this at a point of the hall. */
      const hand = (type: string, point: Vector3) => {
        mouse(type, onCanvas(point));
        return canvas.style.cursor;
      };

      beforeEach(() => {
        canvas.setPointerCapture = () => undefined;
      });

      it('is open in the hall, closes while the visitor holds it, and points at a car that a click opens', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();

        expect([
          hand('pointermove', floor),
          hand('pointerdown', floor),
          hand('pointermove', porscheCar),
          hand('pointerup', porscheCar),
          hand('pointermove', bmwCar),
          hand('pointermove', floor),
        ]).toEqual(['grab', 'grabbing', 'grabbing', 'pointer', 'pointer', 'grab']);
      });

      it('points at the light wall of a car in the hall, but not at a car, where that wall is dark', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        const inTheHall = hand('pointermove', bmwWall);

        engine.goTo(atPorsche(threeQuarter));
        untilItRests();

        expect([inTheHall, hand('pointermove', bmwWall)]).toEqual(['pointer', 'grab']);
      });

      it('points only at another car while the camera stands at one, where a drag turns the car', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();

        expect([
          hand('pointermove', porscheCar),
          hand('pointermove', bmwCar),
          hand('pointermove', floor),
        ]).toEqual(['grab', 'pointer', 'grab']);
      });

      it('opens and closes in the configurator, and points at no car', () => {
        engine.goTo(configuring(threeQuarter));
        untilItRests();

        expect([
          hand('pointermove', bmwCar),
          hand('pointerdown', bmwCar),
          hand('pointerup', bmwCar),
        ]).toEqual(['grab', 'grabbing', 'grab']);
      });

      it('closes at a car while a drag turns it', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();

        expect([
          hand('pointermove', porscheCar),
          hand('pointerdown', porscheCar),
          hand('pointerup', porscheCar),
        ]).toEqual(['grab', 'grabbing', 'grab']);
      });

      it('is gone while the camera is on its way, and comes back by itself', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        const cursors = [hand('pointermove', floor)];

        engine.goTo(configuring(threeQuarter));
        clock.tick(16);
        cursors.push(canvas.style.cursor);
        untilItRests();
        cursors.push(canvas.style.cursor);

        expect(cursors).toEqual(['grab', '', 'grab']);
      });

      it('points at a car that comes under a mouse at rest', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        const there = onCanvas(porscheCar);
        engine.goTo({ at: 'hall', position: 0 });
        untilItRests();
        mouse('pointermove', there);
        const cursors = [canvas.style.cursor];

        // The wheel walks from the doorway to the first car.
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, cancelable: true }));
        untilItRests();
        cursors.push(canvas.style.cursor);

        expect(cursors).toEqual(['grab', 'pointer']);
      });

      it('says which car it points at, so that the page can name it there', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        listen('pointed', (thing) => (thing?.thing === 'car' ? thing.slug : 'nothing'));

        for (const point of [floor, porscheCar, bmwWall, floor]) {
          hand('pointermove', point);
        }

        expect(heard).toEqual([
          'pointed porsche-911-turbo-1975',
          'pointed bmw-m3-1986',
          'pointed nothing',
        ]);
      });

      describe('while the camera is on its way', () => {
        /** Goes to a place and rests there, to see where on the canvas a point lies from there. */
        const seenFrom = (destination: Destination, point: Vector3) => {
          engine.goTo(destination);
          untilItRests();
          return onCanvas(point);
        };
        /** What the page hears until the camera rests, and when. */
        const untilThere = (setOff: () => void) => {
          listen('pointed', (goal) => {
            const { arrived, hallPosition } = window.__showroom!;
            const what = goal?.thing === 'car' ? goal.slug : 'nothing';
            return `${what} ${arrived ? 'there' : 'on the way'} at ${Math.round(hallPosition)}`;
          });
          setOff();
          untilItRests();
        };
        const scroll = (notches: number) =>
          canvas.dispatchEvent(
            new WheelEvent('wheel', { deltaY: notches * 100, cancelable: true }),
          );

        it('names no car that a walk only passes by, but the one that is under the mouse at its end', () => {
          const there = seenFrom({ at: 'hall', position: 1 }, porscheCar);
          engine.goTo({ at: 'hall', position: 0 });
          untilItRests();
          mouse('pointermove', there);

          untilThere(() => scroll(8));

          expect(heard).toEqual(['pointed bmw-m3-1986 there at 2']);
        });

        it('names the car that has come under the mouse once the camera is almost there', () => {
          const there = seenFrom({ at: 'hall', position: 1 }, porscheCar);
          engine.goTo({ at: 'hall', position: 0 });
          untilItRests();
          mouse('pointermove', there);
          let position = 0;
          engine.on('pointed', () => (position = window.__showroom!.hallPosition));

          untilThere(() => scroll(4));

          expect(heard).toEqual(['pointed porsche-911-turbo-1975 there at 1']);
          expect(position).toBeGreaterThan(0.9);
          expect(position).toBeLessThan(1);
        });

        it('forgets the car under the mouse when a flight sets off, and names one again when it has landed', () => {
          const bmwFromThere = seenFrom(atPorsche(threeQuarter), bmwCar);
          const bmwFromHere = seenFrom({ at: 'hall', position: 1 }, bmwCar);
          mouse('pointermove', bmwFromHere);

          untilThere(() => engine.goTo(atPorsche(threeQuarter)));
          const landed = heard.length;
          mouse('pointermove', bmwFromThere);

          expect(heard[0]).toBe('pointed nothing on the way at 1');
          expect(heard.slice(1, landed).filter((each) => each.includes('on the way'))).toEqual([]);
          expect(heard.at(-1)).toBe('pointed bmw-m3-1986 there at 1');
        });

        it('names nothing in the dark of a cut either', () => {
          const there = seenFrom({ at: 'hall', position: 1 }, porscheCar);
          engine.goTo({ at: 'hall', position: 0 });
          untilItRests();
          mouse('pointermove', there);
          engine.setMoveStyle('cut');
          const brightness: number[] = [];
          engine.on('pointed', () =>
            brightness.push(painter.exposure! / window.__showroom!.exposure),
          );

          untilThere(() => scroll(4));

          expect(heard).toEqual(['pointed porsche-911-turbo-1975 there at 1']);
          expect(brightness).toEqual([1]);
        });
      });

      it('points at nothing once the mouse has left the picture', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();

        expect([hand('pointermove', porscheCar), hand('pointerleave', porscheCar)]).toEqual([
          'pointer',
          'grab',
        ]);
      });
    });

    describe('clicks', () => {
      const click = (point: Vector3) => {
        mouse('pointerdown', onCanvas(point));
        mouse('pointerup', onCanvas(point));
      };

      beforeEach(() =>
        listen('clicked', (thing) => (thing.thing === 'car' ? thing.slug : thing.thing)),
      );

      it('reports a click on a car in the hall', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();

        click(new Vector3(3.5, 0.6, -18));
        click(new Vector3(-3.5, 0.6, -28));
        click(new Vector3(0, 0, -12));

        expect(heard).toEqual(['clicked porsche-911-turbo-1975', 'clicked bmw-m3-1986']);
      });

      it('takes a click on the light wall of a car in the hall for one on the car', () => {
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();

        click(new Vector3(7.6, 3.8, -18));
        click(new Vector3(-7.6, 3.8, -28));
        // Beside the wall of the first car, which is 8.8 m wide.
        click(new Vector3(7.6, 3.8, -23));

        expect(heard).toEqual(['clicked porsche-911-turbo-1975', 'clicked bmw-m3-1986']);
      });

      it('reports the car that stands before the light wall of another one', async () => {
        await load([porsche, bmw, { ...porsche, anchor: 'Bay_03', slug: 'mazda-rx7-1992' }]);
        engine.goTo({ at: 'hall', position: 0 });
        untilItRests();

        // The way from the doorway to the foot of the third wall goes through the first car, and above it to its top.
        click(new Vector3(7.6, 0.1, -34));
        click(new Vector3(7.6, 4.5, -34));

        expect(heard).toEqual(['clicked porsche-911-turbo-1975', 'clicked mazda-rx7-1992']);
      });

      it('reports a click on another car while the camera stands at one, and none in the configurator', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();
        click(new Vector3(-3.5, 0.6, -28));
        // A drag that begins on the other car turns this one.
        const { clientX, clientY } = onCanvas(new Vector3(-3.5, 0.6, -28));
        mouse('pointerdown', { clientX, clientY });
        mouse('pointermove', { clientX: clientX + 40, clientY });
        mouse('pointerup', { clientX: clientX + 40, clientY });
        engine.goTo(configuring(threeQuarter));
        untilItRests();
        click(new Vector3(-3.5, 0.6, -28));

        expect(heard).toEqual(['clicked bmw-m3-1986']);
      });
    });
  });

  describe('measuring, for the ?perf panel', () => {
    const startMeasuring = () => {
      engine.dispose();
      start({ measure: true });
    };

    it('draws frame after frame, and reports once a second what the frames cost', async () => {
      startMeasuring();
      canvasIs(1280, 720);
      await load([]);
      const reports: EngineEvents['measured'][] = [];
      engine.on('measured', (report) => reports.push(report));
      painter.costs = { drawCalls: 21, triangles: 4500, graphicsMs: 2.5 };
      // As a real painter does, which draws two pixels for one of the page.
      canvas.width = 2560;
      canvas.height = 1440;

      // The first frame has no frame before it. Then 63 frames of 16 ms fill a second.
      for (let frame = 0; frame <= 63; frame++) {
        clock.tick(16);
      }

      expect(reports).toEqual([
        {
          frameMs: 16,
          slowestFrameMs: 16,
          drawCalls: 21,
          triangles: 4500,
          graphicsMs: 2.5,
          pixels: { width: 2560, height: 1440 },
        },
      ]);
      expect(clock.waiting).toBe(1);
    });

    it('asks the painter to time the graphics card too', () => {
      startMeasuring();

      expect(painter.timing).toBe(true);
    });

    it('tells of every frame how long it was on the screen, and whether a detailed model was on its way', async () => {
      startMeasuring();
      canvasIs(1280, 720);
      let come!: (model: Group) => void;
      fetchCar = (url) =>
        url.endsWith('/hero.glb')
          ? new Promise((resolve) => (come = resolve))
          : Promise.resolve(madeUpCar());
      const frames: EngineEvents['frame'][] = [];
      engine.on('frame', (frame) => frames.push(frame));
      engine.goTo({ at: 'hall', position: 0 });
      await load([
        {
          anchor: 'Bay_01',
          slug: 'porsche-911-turbo-1975',
          assetFolder: 'stand-in/v1',
          wallText: '911 TURBO',
          effects: [],
        },
      ]);
      frames.length = 0;

      clock.tick(16);
      clock.tick(33);
      const onItsWay = frames.splice(0);
      come(madeUpCar());
      await work();
      // The frame in which it is drawn for the first time still belongs to it.
      clock.tick(16);
      clock.tick(16);
      frames.length = 0;
      clock.tick(16);

      expect(onItsWay).toEqual([
        { ms: 16, loading: true },
        { ms: 33, loading: true },
      ]);
      expect(frames).toEqual([{ ms: 16, loading: false }]);
    });

    it('neither measures nor keeps drawing without ?perf', async () => {
      canvasIs(1280, 720);
      await load([]);
      const reports: unknown[] = [];
      engine.on('measured', (report) => reports.push(report));
      engine.on('frame', (frame) => reports.push(frame));

      for (let frame = 0; frame < 100; frame++) {
        clock.tick(16);
      }

      expect(reports).toEqual([]);
      expect(clock.waiting).toBe(0);
      expect(painter.timing).toBe(false);
    });

    it('stops with the engine', () => {
      startMeasuring();
      expect(clock.waiting).toBe(1);

      engine.dispose();

      expect(clock.waiting).toBe(0);
    });
  });

  describe('walking through the hall', () => {
    const wheel = (deltaY: number) =>
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));
    const press = (key: string) =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));

    beforeEach(async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      await load([]);
      clock.tick();
    });

    it('follows the wheel softly, and tells the dial on the way', () => {
      listen('hallPosition', (position) =>
        position > 0 && position < 0.5 ? 'on the way' : String(position),
      );

      wheel(200);
      // The first frame after a rest only starts the clock. The next one moves the camera a little.
      clock.tick();
      clock.tick();

      expect(heard).toEqual(['hallPosition on the way']);
      // On the way to the 0.5 that the wheel asked for, which lies at -3.
      expect(painter.view?.from[2]).toBeLessThan(0);
      expect(painter.view?.from[2]).toBeGreaterThan(-3);

      untilItRests();

      expect(heard.at(-1)).toBe('hallPosition 1');
    });

    it('goes on to the next car after a single notch of the wheel, and then stands still', () => {
      wheel(100);
      untilItRests();

      expect(painter.view?.from).toEqual([0, 1.9, -6]);
      expect(window.__showroom?.hallPosition).toBe(1);
      expect(window.__showroom?.place).toEqual({ at: 'hall', position: 1 });
      expect(clock.waiting).toBe(0);
    });

    const finger = (type: string, x: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: 360 }),
      );
    const canvasTakesFingers = () => {
      Object.defineProperty(canvas, 'clientWidth', { value: 1280 });
      Object.defineProperty(canvas, 'clientHeight', { value: 720 });
      canvas.setPointerCapture = () => undefined;
    };

    it('goes one car on with each flick of a finger, also when they follow quickly', () => {
      canvasTakesFingers();

      // Each goes a fifth of the way to the next car, with a tenth of a second between two of them.
      for (let flick = 0; flick < 3; flick++) {
        finger('pointerdown', 640);
        finger('pointermove', 512);
        clock.tick(50);
        finger('pointerup', 512);
        clock.tick(50);
        clock.tick(50);
      }
      untilItRests();

      expect(window.__showroom?.hallPosition).toBe(3);
    });

    it('waits while a finger rests on the picture, and goes on to the next car once it lets go', () => {
      canvasTakesFingers();

      // A fifth of the way to the next car, and then the finger rests for two seconds.
      finger('pointerdown', 640);
      finger('pointermove', 512);
      for (let frame = 0; frame < 120; frame++) {
        clock.tick();
      }

      expect(window.__showroom?.hallPosition).toBeCloseTo(0.2, 3);

      finger('pointerup', 512);
      untilItRests();

      expect(window.__showroom?.hallPosition).toBe(1);
    });

    it('draws nothing more once the visitor stands still', () => {
      wheel(300);
      untilItRests();
      const drawn = painter.painted;

      clock.tick();
      clock.tick();

      expect(painter.painted).toBe(drawn);
    });

    it('glides to the first car with an arrow key', () => {
      listen('hallPosition', (position) => (position === 1 ? 'there' : 'on the way'));

      press('ArrowUp');
      untilItRests();

      expect(heard.at(-1)).toBe('hallPosition there');
      expect(heard.length).toBeGreaterThan(5);
      expect(painter.view?.from).toEqual([0, 1.9, -6]);
      expect(painter.view?.looks).toEqual([0.276, 0, -0.961]);
    });

    it('takes a step for a button of the page as well, and none while the visitor is elsewhere', () => {
      engine.walkBy(1);
      untilItRests();
      const first = window.__showroom?.hallPosition;
      engine.walkBy(1);
      engine.walkBy(1);
      engine.walkBy(-1);
      untilItRests();

      expect([first, window.__showroom?.hallPosition]).toEqual([1, 2]);

      engine.goTo({ at: 'entrance' });
      untilItRests();
      engine.walkBy(1);
      untilItRests();

      expect(window.__showroom?.place).toEqual({ at: 'entrance' });
    });

    it('finishes a glide while the canvas is hidden, so that the dial and the picture agree afterwards', () => {
      press('ArrowUp');
      clock.tick();
      canvasIs(0, 0);

      untilItRests();

      expect(window.__showroom?.hallPosition).toBe(1);
    });

    it('takes no arrow key while the canvas lies hidden behind another page, and leaves it to that page', () => {
      listen('hallPosition', String);
      canvasIs(0, 0);
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true });

      window.dispatchEvent(arrow);
      untilItRests();

      expect(heard).toEqual([]);
      expect(arrow.defaultPrevented).toBe(false);
      expect(window.__showroom?.hallPosition).toBe(0);
    });

    it('walks again once the canvas shows again', () => {
      canvasIs(0, 0);
      canvasIs(1280, 720);

      press('ArrowUp');
      untilItRests();

      expect(window.__showroom?.hallPosition).toBe(1);
    });

    it('stays where it is after a cut that comes in the middle of a glide', () => {
      press('ArrowUp');
      clock.tick();

      engine.goTo({ at: 'hall', position: 4 });
      untilItRests();

      expect(painter.view?.from).toEqual([0, 1.9, -36]);
      expect(window.__showroom?.hallPosition).toBe(4);
    });

    it('ends when the visitor is sent somewhere else in the middle of a glide', () => {
      press('ArrowUp');
      clock.tick();

      engine.goTo({ at: 'entrance' });
      untilItRests();

      expect(window.__showroom?.place).toEqual({ at: 'entrance' });
      expect(clock.waiting).toBe(0);
    });

    describe('for a visitor who asked for less motion', () => {
      /** Where the camera stood in each frame until it rested, and how bright the picture was. */
      const shown = () => {
        const frames: { from: string; exposure: number }[] = [];
        for (let frame = 0; frame < 2000 && clock.waiting > 0; frame++) {
          clock.tick();
          frames.push({ from: painter.view!.from.join(' '), exposure: painter.exposure! });
        }
        return frames;
      };

      beforeEach(() => engine.setMoveStyle('cut'));

      it('goes to the first car behind a short fade after an arrow key, and is never between the two', () => {
        listen('hallPosition', String);

        press('ArrowUp');
        const frames = shown();

        expect(new Set(frames.map(({ from }) => from)).size).toBe(2);
        const cut = frames.findIndex(({ from }) => from === '0 1.9 -6');
        // In the hall the camera opens up 2 stops.
        expect(frames[cut - 1].exposure).toBeLessThan(0.1 * 2);
        expect(frames.at(-1)?.exposure).toBe(2);
        expect(heard).toEqual(['hallPosition 1']);
        expect(window.__showroom?.place).toEqual({ at: 'hall', position: 1 });
      });

      it('goes on once the wheel stops, at least to the next car, behind the same fade', () => {
        listen('hallPosition', String);

        wheel(100);
        const frames = shown();

        expect(new Set(frames.map(({ from }) => from)).size).toBe(2);
        expect(frames.at(-1)).toEqual({ from: '0 1.9 -6', exposure: 2 });
        expect(heard).toEqual(['hallPosition 1']);
      });

      it('goes on to where the visitor headed last, when the arrow keys come quicker than the fade', () => {
        press('ArrowUp');
        clock.tick();
        clock.tick(50);
        press('ArrowUp');
        const frames = shown();

        expect(new Set(frames.map(({ from }) => from)).size).toBe(2);
        expect(window.__showroom?.hallPosition).toBe(2);
      });

      it('keeps a scroll that comes while the picture fades down, and goes on from the first car', () => {
        press('ArrowUp');
        clock.tick();
        clock.tick(50);
        wheel(100);
        const frames = shown();

        expect([...new Set(frames.map(({ from }) => from))]).toEqual([
          '0 1.9 0',
          '0 1.9 -6',
          '0 1.9 -16',
        ]);
        expect(window.__showroom?.place).toEqual({ at: 'hall', position: 2 });
      });
    });

    it('is not possible away from the hall', () => {
      engine.goTo({ at: 'entrance' });
      listen('hallPosition', String);

      wheel(300);
      press('ArrowUp');

      expect(heard).toEqual([]);
      expect(clock.waiting).toBe(1); // only the frame that draws the new place
    });
  });

  describe('before the hall is there', () => {
    it('does not walk', () => {
      engine.goTo({ at: 'hall', position: 0 });
      listen('hallPosition', String);

      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 300, cancelable: true }));

      expect(heard).toEqual([]);
    });
  });

  describe('clean-up', () => {
    it('leaves nothing behind', () => {
      listen('departed', place);
      canvasIs(1280, 720);

      engine.dispose();
      clock.tick();
      engine.goTo({ at: 'entrance' });

      expect(painter.painted).toBe(0);
      expect(painter.disposed).toBe(1);
      expect(watching).toBe(false);
      expect(clock.waiting).toBe(0);
      expect('__showroom' in window).toBe(false);
      expect(heard).toEqual([]);
    });

    it('can be asked twice', () => {
      engine.dispose();
      engine.dispose();

      expect(painter.disposed).toBe(1);
    });

    it('gives back the memory of the hall, of its floor and of its light', async () => {
      const hall = madeUpHall();
      const freed: string[] = [];
      for (const [name, part] of [
        ['walls', 'Hall_Shell_1'],
        ['floor', 'Floor'],
      ]) {
        (hall.getObjectByName(part) as Mesh).geometry.addEventListener('dispose', () =>
          freed.push(name),
        );
      }
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);
      await load([]);
      clock.tick();

      engine.dispose();

      expect(freed.sort()).toEqual(['floor', 'walls']);
      // The pictures of the hall and of the street.
      expect(painter.lights.map((light) => light.freed)).toEqual([true, true]);
    });

    it('gives back a hall that arrives after the visitor has left the page', async () => {
      let deliver!: (hall: Group) => void;
      fetchHall = () => new Promise((resolve) => (deliver = resolve));
      const hall = madeUpHall();
      const freed: string[] = [];
      (hall.getObjectByName('Hall_Shell_1') as Mesh).geometry.addEventListener('dispose', () =>
        freed.push('walls'),
      );
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });
      const loading = engine.load([]);

      engine.dispose();
      deliver(hall);
      await loading;

      expect(freed).toEqual(['walls']);
      expect(painter.lights).toEqual([]);
      expect(heard).toEqual([]);
    });

    it('hears the wheel and the keys no more', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      await load([]);
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true });

      engine.dispose();
      window.dispatchEvent(arrow);

      expect(arrow.defaultPrevented).toBe(false);
      expect(clock.waiting).toBe(0);
    });
  });
});
