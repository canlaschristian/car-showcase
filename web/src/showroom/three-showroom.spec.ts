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
import { BayCar, CarView, Destination, EngineEvents, OptionEffect, Quality } from './contract';
import { DrawingSize } from './render/drawing-size';
import { HandClock } from './render/hand-clock.testing';
import { Light, Painter, PictureCost } from './render/painter';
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

  makeLight(lamps: Scene, from: Vector3): Light {
    const bank = lamps.getObjectByName('Lamps') as Mesh | undefined;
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
      nameScales: lamps.children
        .filter(
          (shown): shown is Mesh<PlaneGeometry, ShaderMaterial> => shown.name === 'Light_Wall',
        )
        .map((wall) => wall.material.uniforms['nameScale'].value as number),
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

  /** Every model that was made ready to be drawn, with the scene and the camera it was made ready for. */
  readonly prepared: { model: Object3D; scene: Scene; camera: Camera }[] = [];

  prepare(model: Object3D, scene: Scene, camera: Camera): Promise<void> {
    this.prepared.push({ model, scene, camera });
    return Promise.resolve();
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
  let fetchCar: (url: string, progress: (loaded: number, total: number) => void) => Promise<Group>;
  /** How a picture comes: the picture of light of a hall whose light Blender baked. */
  let fetchPicture: (
    progress: (loaded: number, total: number) => void,
    url: string,
  ) => Promise<Texture>;
  /** How the picture of a light wall is drawn. A browser waits for the typeface; here it comes at once. */
  let drawWall: DrawWall;
  /** Every name that a light wall was drawn with, and the size of its wall. */
  let drawn: string[];

  /** Starts the engine with what the page asks for: a level, and whether it measures. */
  const start = (fromThePage: Partial<Pick<ShowroomParts, 'quality' | 'measure'>> = {}) => {
    canvas = document.createElement('canvas');
    engine = new ThreeShowroom(canvas, {
      ...fromThePage,
      painter: () => painter,
      clock,
      deviceRatio: () => 1,
      watchSize: (_canvas, report) => {
        watching = true;
        canvasIs = report;
        return () => (watching = false);
      },
      loadModel: (url, progress) => {
        asked.push(url);
        return url.startsWith('/models/hall/') ? fetchHall(progress) : fetchCar(url, progress);
      },
      loadPicture: (url, progress) => {
        asked.push(url);
        return fetchPicture(progress, url);
      },
      drawWall: (text, size) => {
        drawn.push(`${text} on ${size.widthM} × ${size.heightM} m`);
        return drawWall(text, size);
      },
    });
  };
  const listen = <K extends keyof EngineEvents>(
    type: K,
    words: (event: EngineEvents[K]) => string,
  ) => engine.on(type, (event) => heard.push(`${type} ${words(event)}`));
  const place = (destination: Destination) =>
    destination.at === 'hall' ? `hall ${destination.position}` : destination.at;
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
      await engine.load([]);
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
      await engine.load([]);
      clock.tick();

      expect(painter.sizes.at(-1)?.pixelRatio).toBeCloseTo(0.6588, 4);
      expect(heard).toEqual(['quality low by start']);
    });

    it('starts on High when the page asks for nothing', async () => {
      listen('quality', ({ level, reason }) => `${level} by ${reason}`);

      await engine.load([]);

      expect(heard).toEqual(['quality high by start']);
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
      await engine.load([]);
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

      await engine.load([]);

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
        'Floor',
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

      expect(window.__showroom?.problems).toEqual(['model-failed: hall/v3/light.webp']);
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

      expect(window.__showroom?.problems).toEqual(['model-failed: hall/v3/walls.webp']);
      expect(materialOf('Floor').lightMap).toBe(light);
      expect(materialOf('Floor').customProgramCacheKey()).not.toBe('walls-light');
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

      await engine.load([]);
      expect(heard).toEqual(['departed hall 0', 'arrived hall 0']);
    });

    it('arrives at once when everything is loaded already', async () => {
      await engine.load([]);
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
      await engine.load([]);
      listen('arrived', place);

      engine.goTo({ at: 'entrance' });
      clock.tick();

      // Turned by 90°, the point 24 m before the doors lies at (24, 1.7, 0). It looks up 6°, towards -X.
      expect(painter.view?.from).toEqual([24, 1.7, 0]);
      expect(painter.view?.looks).toEqual([-0.995, 0.105, 0]);
      expect(painter.view?.lens).toBe(38);
      expect(heard).toEqual(['arrived entrance']);
    });

    it('stands outside where the plan says when the file has no such point, and reports it', async () => {
      fetchHall = () => Promise.resolve(without(madeUpHall(), 'Cam_Outside'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      canvasIs(1280, 720);
      engine.goTo({ at: 'entrance' });

      await engine.load([]);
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
      await engine.load([]);
      clock.tick();

      expect(window.__showroom).toEqual({
        place: { at: 'hall', position: 2 },
        arrived: true,
        hallPosition: 2,
        rig: 'hall',
        eye: [0, 1.9, -16],
        lens: 38,
        covered: { right: 0, bottom: 0 },
        quality: 'high',
        frames: 1,
        memory: { geometries: 4, textures: 2 },
        models: ['hall/v3/hall.glb'],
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
      await engine.load([]);
      await engine.load([]);

      expect(asked).toEqual([
        '/models/hall/v3/hall.glb',
        '/models/hall/v3/light.webp',
        '/models/hall/v3/walls.webp',
      ]);
    });

    it('is fetched once when the second call comes before the file', async () => {
      await Promise.all([engine.load([]), engine.load([])]);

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

      const loading = engine.load([]);
      await Promise.resolve();
      expect(heard).toEqual([]);

      deliver(madeUpHall());
      await loading;
      expect(heard).toEqual(['arrived hall 0']);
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

      await engine.load([]);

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
      await engine.load([]);
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, 0]);
      expect(painter.view?.looks).toEqual([0, 0, -1]);
    });

    it('opens up 2 times in the doorway and inside, as its file says', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      await engine.load([]);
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

      await engine.load([]);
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

      await engine.load([]);
      clock.tick();

      expect(heard).toEqual(['problem missing-target exposure']);
      expect(painter.exposure).toBe(1);
    });

    it('stands 12 m before the second car at position 2, turned 16° to the left', async () => {
      canvasIs(1280, 720);
      await engine.load([]);

      engine.goTo({ at: 'hall', position: 2 });
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, -16]);
      expect(painter.view?.looks).toEqual([-0.276, 0, -0.961]);
    });

    it('remembers a place that was asked for before the hall came', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 3 });

      await engine.load([]);
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, -26]);
    });

    it('goes no further than the last car, and tells the dial where it really stands', async () => {
      engine.goTo({ at: 'hall', position: 9 });
      listen('hallPosition', String);

      await engine.load([]);

      expect(heard).toEqual(['hallPosition 5']);
      expect(window.__showroom?.hallPosition).toBe(5);
    });

    it('reports a point that is missing in the file, and still shows the hall', async () => {
      fetchHall = () => Promise.resolve(without(madeUpHall(), 'Cam_Hall_End'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await engine.load([]);

      expect(heard).toEqual(['problem missing-target Cam_Hall_End', 'arrived hall 0']);
      expect(window.__showroom?.problems).toEqual(['missing-target: Cam_Hall_End']);
    });

    it('says that the file did not come, and does not pretend to have arrived', async () => {
      fetchHall = () => Promise.reject(new Error('404'));
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await engine.load([]);

      expect(heard).toEqual(['problem model-failed hall/v3/hall.glb']);
      expect(window.__showroom?.arrived).toBe(false);
    });

    it('fetches the file again when it is asked again, and arrives then', async () => {
      fetchHall = () => Promise.reject(new Error('offline'));
      engine.goTo({ at: 'hall', position: 0 });
      await engine.load([]);
      listen('arrived', place);

      fetchHall = () => Promise.resolve(madeUpHall());
      await engine.load([]);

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
    /** What a car mirrors once the picture of its bay is made: that picture, which is not freed. */
    const ABOVE_BAY_01 = { from: [3.5, 1.6, -18], freed: false, strength: 1 };
    const ABOVE_BAY_02 = { from: [-3.5, 1.6, -28], freed: false, strength: 1 };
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
    /** Lets everything that waits for a file that has come go on. */
    const settle = () => new Promise((resolve) => setTimeout(resolve));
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
        await engine.load([porsche]);
        clock.tick();

        const [hall, , bay] = painter.lights;
        expect(painter.lights).toHaveLength(3);
        // 1.6 m above the floor of the bay: about 1 m above the middle of a car.
        expect(bay.from).toEqual([3.5, 1.6, -18]);
        expect(bay.lamps).toEqual([...hall.lamps, 'Key_Discs'].sort());
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
      });

      it('lets each car mirror the picture of its own bay, and not that of the car that came last', async () => {
        await engine.load([porsche, bmw]);
        clock.tick();

        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(mirroredAt('Bay_02')).toEqual([ABOVE_BAY_02]);
        // The scene keeps the picture of the hall, for a car whose bay has no picture yet.
        expect(painter.view?.litBy).toBe(painter.lights[0].texture);
      });

      it('makes the picture of a bay whose car comes on the way once the camera stands, and the car mirrors the hall until then', async () => {
        // The BMW's models come while the camera flies to the Porsche.
        let comes!: () => void;
        const late = new Promise<void>((resolve) => (comes = resolve));
        fetchCar = (url) =>
          url.includes('/bmw/') ? late.then(() => madeUpCar()) : Promise.resolve(madeUpCar());
        const side: CarView = {
          code: 'side',
          azimuthDeg: 0,
          elevationDeg: 4,
          distanceM: 7,
          targetHeightM: 1.1,
          fovDeg: 42,
        };
        const loading = engine.load([porsche, bmw]);
        await settle();
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        engine.goTo({ at: 'car', slug: porsche.slug, view: side });
        for (let frame = 0; frame < 10; frame++) {
          clock.tick(16);
        }
        const before = painter.lights.length;
        comes();
        await loading;

        // A picture takes longer than a frame, and a fast screen would show a picture of the move twice.
        expect(window.__showroom!.arrived).toBe(false);
        expect(modelsAt('Bay_02')).toEqual(['bmw/v1/hero.glb']);
        expect(painter.lights.length).toBe(before);
        const hall = { from: painter.lights[0].from, freed: false, strength: 1 };
        expect(mirroredAt('Bay_02')).toEqual([hall]);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        untilItRests();

        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(mirroredAt('Bay_02')).toEqual([ABOVE_BAY_02]);
      });

      it('switches the spotlights of the bay off while that picture is made, and on again', async () => {
        await engine.load([porsche]);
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
        await engine.load([porsche]);
        clock.tick();

        const [hall] = painter.lights;
        for (const name of ['Hall_Steelwork', 'Hall_Lamps', 'Door_01']) {
          const material = (painter.scene?.getObjectByName(name) as Mesh)
            .material as MeshStandardMaterial;
          expect(material.envMap, name).toBe(hall.texture);
        }
      });

      it('makes the picture of a bay once, for all models of its car and every level', async () => {
        await engine.load([porsche]);
        engine.setQuality('low');
        await settle();
        clock.tick();

        expect(painter.lights).toHaveLength(3);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
      });

      it('gives back the picture of the bay with everything else, and its discs once the picture is made', async () => {
        await engine.load([porsche]);
        clock.tick();
        const [, , bay] = painter.lights;
        expect(bay.freedShapes).toContain('Key_Discs');

        engine.dispose();

        expect(painter.lights.map((picture) => picture.freed)).toEqual([true, true, true]);
      });

      it('keeps the picture of a bay when a model in it is freed, as when the level changes', async () => {
        await engine.load([porsche]);
        clock.tick();
        const bay = painter.lights.find(({ from }) => from[1] === 1.6)!;
        let freed = false;
        bay.texture.addEventListener('dispose', () => (freed = true));

        engine.setQuality('low');
        await settle();
        clock.tick();

        // The detailed model of High is freed, and the one of Low mirrors the same picture.
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
        expect(freed).toBe(false);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
      });

      it('gives back the picture of every bay with everything else', async () => {
        await engine.load([porsche, bmw]);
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

      it('lets the car that is shown cast its shadows on the floor, once it stands in its bay', async () => {
        await engine.load([porsche]);
        clock.tick();

        // First the light model, then the detailed one in its place: each casts them, and the floor shows the last.
        expect(painter.pictures.map(({ shapes, freed }) => ({ shapes, freed }))).toEqual([
          { shapes: 1, freed: true },
          { shapes: 1, freed: false },
        ]);
        expect(floorUniforms().key).toBe('walls-light+lamp-shadows');
        // The bay's two spotlights and its pendant.
        expect(floorShadows()).toEqual([
          { bay: [3.5, 0, -18], picture: 1, powers: [3000, 3000, 135] },
        ]);
      });

      it('casts them again for the model of a new level', async () => {
        await engine.load([porsche]);
        engine.setQuality('low');
        await settle();
        clock.tick();

        expect(painter.pictures.map(({ freed }) => freed)).toEqual([true, true, false]);
        expect(floorShadows()).toEqual([
          { bay: [3.5, 0, -18], picture: 2, powers: [3000, 3000, 135] },
        ]);
      });

      it("lets each car cast the shadows of its own bay's lamps, and keeps those of the car that came first", async () => {
        fetchHall = () => Promise.resolve(twoBaysLit());

        await engine.load([porsche, bmw]);
        clock.tick();

        // Each bay shows the shadows of the model that came to it last, the detailed one, beside the other bay's.
        const kept = painter.pictures.flatMap(({ freed }, index) => (freed ? [] : [index]));
        expect(kept.length).toBe(2);
        const shown = floorShadows();
        expect(shown.map(({ bay, powers }) => ({ bay, powers }))).toEqual([
          { bay: [3.5, 0, -18], powers: [3000, 135, 0] },
          { bay: [-3.5, 0, -28], powers: [3000, 0, 0] },
        ]);
        expect(shown.map(({ picture }) => picture).sort((one, other) => one - other)).toEqual(kept);
      });

      it('keeps the shadows of the other bay when the level changes', async () => {
        fetchHall = () => Promise.resolve(twoBaysLit());
        await engine.load([porsche, bmw]);
        clock.tick();

        engine.setQuality('low');
        await settle();
        clock.tick();

        // The light models of the new level cast them again in both bays, and the floor shows those.
        const kept = painter.pictures.flatMap(({ freed }, index) => (freed ? [] : [index]));
        expect(kept.length).toBe(2);
        const shown = floorShadows();
        expect(shown.map(({ bay }) => bay)).toEqual([
          [3.5, 0, -18],
          [-3.5, 0, -28],
        ]);
        expect(shown.map(({ picture }) => picture).sort((one, other) => one - other)).toEqual(kept);
      });

      it('casts those of a detailed model that comes while the visitor drags the car only once they let go', async () => {
        // A frame that works out shadows takes 45 ms: in the middle of a drag the car would jump (M-1 of milestone 6).
        let comes!: () => void;
        const late = new Promise<void>((resolve) => (comes = resolve));
        fetchCar = (url) =>
          url === HERO ? late.then(() => madeUpCar()) : Promise.resolve(madeUpCar());
        const press = (type: string, x: number) =>
          canvas.dispatchEvent(
            new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: 360 }),
          );
        canvas.setPointerCapture = () => undefined;
        const loading = engine.load([porsche]);
        await settle();
        engine.goTo({
          at: 'configure',
          slug: porsche.slug,
          view: {
            code: 'side',
            azimuthDeg: 0,
            elevationDeg: 4,
            distanceM: 7,
            targetHeightM: 1.1,
            fovDeg: 42,
          },
        });
        untilItRests();
        const before = painter.pictures.length;

        press('pointerdown', 640);
        press('pointermove', 700);
        clock.tick(16);
        comes();
        await loading;
        press('pointermove', 760);
        clock.tick(16);
        const held = painter.pictures.length;
        press('pointerup', 760);
        clock.tick(16);

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(held).toBe(before);
        expect(painter.pictures.length).toBeGreaterThan(before);
      });

      it('casts those of a detailed model that comes on the way once the camera stands, and lets it mirror its bay at once', async () => {
        // As on the first visit of a quick visitor: the Porsche's detailed model comes while the camera flies there.
        // The BMW's models came before it, and the picture of the BMW's bay was made last.
        const side: CarView = {
          code: 'side',
          azimuthDeg: 0,
          elevationDeg: 4,
          distanceM: 7,
          targetHeightM: 1.1,
          fovDeg: 42,
        };
        let comes!: () => void;
        const late = new Promise<void>((resolve) => (comes = resolve));
        // A light model of half the size lays a smaller shadow than the detailed one.
        const small = madeUpCar();
        small.scale.setScalar(0.5);
        fetchCar = (url) =>
          url === HERO
            ? late.then(() => madeUpCar())
            : Promise.resolve(url === FAR ? small : madeUpCar());
        const shadowWidth = () =>
          round([new Box3().setFromObject(shadowsAt('Bay_01')[0]).getSize(new Vector3()).x])[0];
        const loading = engine.load([porsche, bmw]);
        await settle();
        engine.goTo({ at: 'hall', position: 1 });
        untilItRests();
        const made = () => ({
          pictures: painter.pictures.length,
          lights: painter.lights.length,
          shadow: shadowWidth(),
        });
        const before = made();

        engine.goTo({ at: 'car', slug: porsche.slug, view: side });
        for (let frame = 0; frame < 10; frame++) {
          clock.tick(16);
        }
        comes();
        await loading;
        const onTheWay = [{ ...made(), arrived: window.__showroom!.arrived }];
        // It is shown at once, while the camera still moves: then nobody notices (section 2.4 of PLAN.md). It mirrors
        // the picture of its own bay, which its light model mirrored.
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        while (!window.__showroom!.arrived && clock.waiting > 0) {
          clock.tick(16);
          onTheWay.push({ ...made(), arrived: window.__showroom!.arrived });
        }
        untilItRests();

        // Each takes longer than a frame, and a fast screen would show a picture of the move twice: they come after
        // the picture where the camera lands.
        expect(onTheWay.at(-1)!.arrived).toBe(true);
        for (const { arrived, ...counts } of onTheWay) {
          expect(counts, `arrived: ${arrived}`).toEqual(before);
        }
        expect(painter.pictures.length).toBe(before.pictures + 1);
        expect([before.shadow, shadowWidth()]).toEqual([2.115, 3.13]);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
      });

      it('casts none in a bay without such lamps', async () => {
        fetchHall = () => Promise.resolve(madeUpHall());

        await engine.load([porsche]);
        clock.tick();

        expect(painter.pictures).toEqual([]);
      });

      it('gives back the pictures of the shadows of every bay with everything else', async () => {
        fetchHall = () => Promise.resolve(twoBaysLit());
        await engine.load([porsche, bmw]);
        clock.tick();

        engine.dispose();

        expect(painter.pictures.length).toBeGreaterThan(1);
        expect(painter.pictures.filter(({ freed }) => !freed)).toEqual([]);
      });
    });

    describe('its two models', () => {
      beforeEach(() => canvasIs(1280, 720));

      it('fetches the light model together with the hall, and the detailed one after it', async () => {
        await engine.load([porsche]);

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

        const loading = engine.load([porsche]);
        await settle();
        clock.tick();

        expect(heard).toEqual(['arrived hall 0']);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
        expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/far.glb']);
        deliver(madeUpCar());
        await loading;
      });

      it('shows the detailed model in its place once it has come, and keeps the light one hidden for later', async () => {
        await engine.load([porsche]);
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(carsAt('Bay_01').map(({ name }) => name)).toEqual([
          'stand-in/v1/far.glb',
          'stand-in/v1/hero.glb',
        ]);
        expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/hero.glb']);
      });

      it('gets the detailed model ready to be drawn before it shows it, and shows the light one until then', async () => {
        let ready!: () => void;
        const getting: { model: Object3D; scene: Scene; camera: Camera }[] = [];
        painter.prepare = (model, scene, camera) => {
          getting.push({ model, scene, camera });
          return new Promise((resolve) => (ready = resolve));
        };
        const loading = engine.load([porsche]);
        await settle();
        clock.tick();

        // Its shaders are compiled and its pictures sent to the graphics card meanwhile.
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
        expect(getting).toHaveLength(1);
        ready();
        await loading;
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(getting[0].model.name).toBe('stand-in/v1/hero.glb');
        // As it is drawn: in the scene of the hall, through the camera of the visitor.
        expect(getting[0].scene).toBe(painter.scene);
        expect(getting[0].camera).toBe(painter.camera);
      });

      it('gets nothing ready for the graphics card once the page has closed it', async () => {
        let deliver!: (car: Group) => void;
        fetchCar = (url) =>
          url === HERO
            ? new Promise((resolve) => (deliver = resolve))
            : Promise.resolve(madeUpCar());
        const loading = engine.load([porsche]);
        await settle();

        engine.dispose();
        deliver(madeUpCar());
        await loading;

        expect(painter.prepared).toEqual([]);
      });

      it('keeps the light model when the detailed one does not come, and says which file did not', async () => {
        fetchCar = blocked(HERO);
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);

        await engine.load([porsche]);
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
        expect(heard).toEqual(['problem model-failed stand-in/v1/hero.glb']);
      });

      it('fetches only the detailed model when it is asked again after that', async () => {
        fetchCar = blocked(HERO);
        await engine.load([porsche]);

        fetchCar = () => Promise.resolve(madeUpCar());
        await engine.load([porsche]);
        clock.tick();

        expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO, HERO]);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      });

      it('shows the detailed model also when the light one did not come', async () => {
        fetchCar = blocked(FAR);

        await engine.load([porsche]);
        clock.tick();

        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      });

      it('fetches the light model too when it is asked again after it did not come, and keeps it hidden', async () => {
        fetchCar = blocked(FAR);
        await engine.load([porsche]);

        fetchCar = () => Promise.resolve(madeUpCar());
        await engine.load([porsche]);
        clock.tick();

        expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO, FAR]);
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
        expect(carsAt('Bay_01')).toHaveLength(2);
      });

      it('lays the shadow under the model that is shown', async () => {
        const small = madeUpCar();
        small.scale.setScalar(0.5);
        let deliver!: (car: Group) => void;
        fetchCar = (url) =>
          url === FAR ? Promise.resolve(small) : new Promise((resolve) => (deliver = resolve));
        const width = () =>
          new Box3().setFromObject(shadowsAt('Bay_01')[0]).getSize(new Vector3()).x;

        const loading = engine.load([porsche]);
        await settle();
        clock.tick();
        const underTheLightModel = width();
        deliver(madeUpCar());
        await loading;
        clock.tick();

        expect(shadowsAt('Bay_01')).toHaveLength(1);
        expect(round([underTheLightModel, width()])).toEqual([2.115, 3.13]);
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
        await engine.load([porsche]);
        clock.tick();

        for (const file of ['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']) {
          expect(paintOf(file), file).toBeInstanceOf(MeshPhysicalMaterial);
          expect(paintOf(file).clearcoat, file).toBe(1);
        }
      });

      it('shows each model at once in the colours of the options that came with its car', async () => {
        await engine.load([{ ...porsche, effects: [white] }]);
        clock.tick();

        expect(paintOf('stand-in/v1/far.glb').color.getHexString()).toBe('f2f1ec');
        expect(paintOf('stand-in/v1/hero.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('dresses the detailed model in the chosen options before it gets it ready, so that its shaders fit', async () => {
        const paintWhenReady: string[] = [];
        painter.prepare = (model) => {
          const body = model.getObjectByName('Body') as Mesh<BoxGeometry, MeshStandardMaterial>;
          paintWhenReady.push(body.material.color.getHexString());
          return Promise.resolve();
        };
        engine.applyEffects(porsche.slug, [white]);

        await engine.load([porsche]);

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

          const loading = engine.load([porsche]);
          await settle();
          clock.tick();

          expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
          deliver(madeUpRim());
          await loading;
          clock.tick();

          expect(modelsAt('Bay_01')).toEqual([HERO_FILE]);
          expect(wears(HERO_FILE)).toEqual({ own: false, other: true });
          expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', MESH, HERO_FILE]);
          // The light model has no wheels of its own, and takes no rims.
          expect(asked.filter((url) => url.includes('/rims/'))).toEqual([`/models/${MESH}`]);
        });

        it('changes the rims when the visitor chooses others, and shows the car\'s own again for "self"', async () => {
          fetchCar = carAndRim(() => Promise.resolve(madeUpRim()));
          await engine.load([porsche]);

          engine.applyEffects(porsche.slug, [rims(MESH)]);
          await settle();
          clock.tick();

          expect(wears(HERO_FILE)).toEqual({ own: false, other: true });

          engine.applyEffects(porsche.slug, [rims('self')]);
          clock.tick();

          expect(wears(HERO_FILE)).toEqual({ own: true, other: false });
          expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', HERO_FILE]);
        });

        it('frees a rim that comes after the page closed, and gets nothing ready for it', async () => {
          let deliver!: (rim: Group) => void;
          fetchCar = carAndRim(() => new Promise((resolve) => (deliver = resolve)));
          await engine.load([porsche]);
          engine.applyEffects(porsche.slug, [rims(MESH)]);
          await settle();

          engine.dispose();
          const rim = madeUpRim();
          const freed = watchFreed(rim);
          deliver(rim);
          await settle();

          expect(freed.sort()).toEqual(['material Rim_Metal', 'picture of Rim_Metal', 'shape ']);
          expect(painter.prepared.map(({ model }) => model.name)).toEqual([HERO_FILE]);
        });

        it('fetches a rim that did not come once more when the page tries again', async () => {
          let blocking = true;
          fetchCar = carAndRim(() =>
            blocking ? Promise.reject(new Error('blocked')) : Promise.resolve(madeUpRim()),
          );
          listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
          engine.applyEffects(porsche.slug, [rims(MESH)]);

          await engine.load([porsche]);
          clock.tick();

          expect(heard).toEqual([`problem model-failed ${MESH}`]);
          expect(wears(HERO_FILE)).toEqual({ own: true, other: null });

          blocking = false;
          await engine.load([porsche]);
          await settle();
          clock.tick();

          expect(wears(HERO_FILE)).toEqual({ own: false, other: true });
        });
      });

      it('lets the paint glide to a colour that the visitor chooses, and draws until it is there', async () => {
        await engine.load([{ ...porsche, effects: [red] }]);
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
        await engine.load([{ ...porsche, effects: [red] }]);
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
        const loading = engine.load([{ ...porsche, effects: [red] }]);
        await settle();

        engine.applyEffects(porsche.slug, [white]);
        untilItRests();
        deliver(madeUpCar());
        await loading;
        clock.tick();

        expect(paintOf('stand-in/v1/hero.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('keeps what was chosen when the cars are loaded again, and when the level changes', async () => {
        await engine.load([{ ...porsche, effects: [red] }]);
        engine.applyEffects(porsche.slug, [white]);
        untilItRests();

        await engine.load([{ ...porsche, effects: [red] }]);
        engine.setQuality('low');
        await settle();
        clock.tick();

        expect(paintOf('stand-in/v1/far.glb').color.getHexString()).toBe('f2f1ec');
        expect(paintOf('stand-in/v1/lite.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('remembers a choice for a car that is not in the hall yet', async () => {
        engine.applyEffects(porsche.slug, [white]);

        await engine.load([{ ...porsche, effects: [red] }]);
        clock.tick();

        expect(paintOf('stand-in/v1/hero.glb').color.getHexString()).toBe('f2f1ec');
      });

      it('reports a part that an option of the car names and its detailed model lacks, once', async () => {
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
        const callipers = colour('#C8102E', 'Caliper_Paint');

        await engine.load([{ ...porsche, effects: [callipers] }]);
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

        await engine.load([{ ...porsche, effects }]);
        engine.applyEffects(porsche.slug, effects);

        expect([...heard].sort()).toEqual([
          'problem missing-target Accent_Glow.width in the hall',
          'problem missing-target Body_Paint.stripes in stand-in/v1/hero.glb',
          'problem missing-target Body_Paint.texture in stand-in/v1/hero.glb',
          'problem missing-target Light_Wall.height in the hall',
        ]);
      });

      it('looks in the file for nothing that it makes itself: the light wall, the accent light, the wheel slots', async () => {
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
        const rims: OptionEffect = {
          ...colour('#000000', 'Wheel_Slots', 'slot'),
          action: 'model-swap',
          color: null,
          assetPath: 'self',
        };

        await engine.load([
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
        await engine.load([porsche]);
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
        await engine.load([porsche]);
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
            color: '#ffffff',
            name: { scale: 1, offsetM: 0 },
            nameSeen: 1,
          },
        ]);
      });

      it('glows in the colour of the paint from the start', async () => {
        await engine.load([red]);

        expect(walls().map(({ color }) => color)).toEqual(['#d8232d']);
      });

      it('fades up in 1.1 s, while frames follow one another, and then rests', async () => {
        await engine.load([porsche]);
        // The first picture of the wall, and the time that it is on the screen.
        clock.tick();
        clock.tick(16);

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
        await engine.load([porsche]);
        clock.tick();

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
        await engine.load([red]);
        untilItRests();

        engine.setLightWalls(false);
        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        clock.tick();
        clock.tick(1000);
        expect(walls().map(({ color }) => color)).toEqual(['#f0b400']);
        clock.tick(1000);
        expect(walls().map(({ open }) => open)).toEqual([0]);
      });

      it('lets the car and the steel mirror the wall once it has faded up', async () => {
        await engine.load([porsche]);
        untilItRests();

        const [hall, bay] = painter.lights.slice(-2);
        expect(hall.lamps).toContain('Light_Wall');
        expect(bay.lamps).toContain('Light_Wall');
        expect(bay.from).toEqual([3.5, 1.6, -18]);
        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(painter.view?.litBy).toBe(hall.texture);
        // The pictures of the dark wall are freed. The street's stays: the walls hardly reach it.
        expect(
          painter.lights
            .slice(0, -2)
            .filter(({ freed }) => !freed)
            .map(({ from }) => from),
        ).toEqual([[0, 2.5, 6]]);
      });

      it('glides to the colour of a new paint with the car, and the light on the car follows a few times on High', async () => {
        await engine.load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();

        expect(walls().map(({ color }) => color)).toEqual(['#f0b400']);
        // At 256 ms, at 512 ms and at the end, each time the picture of the bay and the one of the hall.
        expect(painter.lights.length - before).toBe(6);
        expect(pictures()[0].from).toEqual([3.5, 1.6, -18]);
      });

      it('makes the picture of every bay again when a wall changes, and each car goes on mirroring its own', async () => {
        await engine.load([red, bmw]);
        untilItRests();

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();

        expect(mirroredAt('Bay_01')).toEqual([ABOVE_BAY_01]);
        expect(mirroredAt('Bay_02')).toEqual([ABOVE_BAY_02]);
        // Those of the street and the hall, and one of each bay: the older ones are freed.
        expect(painter.lights.filter(({ freed }) => !freed).map(({ from }) => from)).toEqual([
          [0, 2.5, 6],
          painter.lights[0].from,
          [3.5, 1.6, -18],
          [-3.5, 1.6, -28],
        ]);
      });

      it('makes the light on the car again only once, at the end, on Low', async () => {
        engine.setQuality('low');
        await engine.load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#F0B400')]);
        untilItRests();

        expect(painter.lights.length - before).toBe(2);
      });

      it('makes no picture of light again for a paint that leaves the wall as it is', async () => {
        await engine.load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#D8232D')]);
        untilItRests();

        expect(painter.lights.length).toBe(before);
      });

      it('fades down and up again for the ?perf panel', async () => {
        await engine.load([porsche]);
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
        await engine.load([red]);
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
        await engine.load([red]);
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
        await engine.load([red]);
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
        await engine.load([red]);
        untilItRests();
        const before = painter.lights.length;

        engine.applyEffects(porsche.slug, [wallColour('#D8232D'), wallLook(2)]);
        untilItRests();

        expect(painter.lights.length).toBeGreaterThan(before);
      });

      it('stays dark when it comes after the walls were faded down', async () => {
        engine.setLightWalls(false);
        await engine.load([porsche]);
        untilItRests();

        expect(walls()[0].open).toBe(0);
      });

      it('takes a new name, and frees the picture of the old one', async () => {
        await engine.load([porsche]);
        untilItRests();
        const old = wallAt('Wall_Bay_01')?.material.uniforms['pattern'].value as Texture;
        let freed = false;
        old.addEventListener('dispose', () => (freed = true));

        const before = painter.lights.length;
        await engine.load([{ ...porsche, wallText: 'WWWWWWWWWWWWWWWW' }]);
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

        const loading = engine.load([porsche, second]);
        await settle();
        waiting.get('M3')!(pattern());
        await settle();
        waiting.get('911 TURBO')!(pattern());
        await loading;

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

        const loading = engine.load([porsche]);
        void engine.load([{ ...porsche, wallText: 'M3' }]);
        await settle();
        waiting[0](first);
        await settle();
        waiting[1]({ ...first, texture: new Texture() });
        await loading;
        await settle();

        expect(walls().map(({ text }) => text)).toEqual(['M3']);
        expect(freed).toBe(true);
      });

      it('is not put up where the hall has no point for it, and the hall says so', async () => {
        fetchHall = () => Promise.resolve(without(madeUpHall(), 'Wall_Bay_01'));

        await engine.load([porsche]);
        clock.tick();

        expect(walls()).toEqual([]);
        expect(window.__showroom?.problems).toContain('missing-target: Wall_Bay_01');
        expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      });

      it('is freed with the engine', async () => {
        await engine.load([porsche]);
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

      await engine.load([porsche]);

      expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, LITE]);
    });

    it('puts it where the middle of the bay is, turned as the hall is turned', async () => {
      const hall = madeUpHall();
      hall.rotation.y = Math.PI / 2;
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);

      await engine.load([porsche]);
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

      await engine.load([porsche]);
      clock.tick();

      expect(shadowsAt('Bay_01')).toHaveLength(1);
      expect(painter.view?.shapes).toContain('Contact_Shadow');
    });

    it('fits the shadow to the size of the car: 0.55 m more on every side', async () => {
      canvasIs(1280, 720);

      await engine.load([porsche]);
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

      await engine.load([porsche]);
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
        await engine.load([porsche]);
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
        await engine.load([{ ...porsche, effects: [accentColour('#FFB066')] }]);
        clock.tick();

        expect(accentsAt('Bay_01').map(colourOf)).toEqual(['ffb066']);
      });

      it('glides to a colour that the visitor chooses, and then rests', async () => {
        await engine.load([porsche]);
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

        const loading = engine.load([porsche]);
        await settle();
        clock.tick();
        const aroundTheLightModel = width();
        deliver(madeUpCar());
        await loading;
        clock.tick();

        expect(accentsAt('Bay_01')).toHaveLength(1);
        expect(round([aroundTheLightModel, width()])).toEqual([1.555, 2.57]);
      });

      it('glides to the colour of another car that the page puts into the bay', async () => {
        await engine.load([{ ...porsche, effects: [accentColour('#FFB066')] }]);
        untilItRests();
        const [accent] = accentsAt('Bay_01');

        await engine.load([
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

        await engine.load([porsche]);
        clock.tick();

        expect(accentsAt('Bay_01')).toEqual([]);
      });

      it('is taken out of its bay and freed with the engine', async () => {
        await engine.load([porsche]);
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
      await engine.load([porsche]);

      engine.setQuality('low');
      await settle();
      clock.tick();

      expect(asked.at(-1)).toBe(LITE);
      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/lite.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('frees a detailed model that comes after the visitor has changed the level back', async () => {
      canvasIs(1280, 720);
      await engine.load([porsche]);
      const lite = madeUpCar();
      const freed = watchFreed(lite);
      let deliver!: (car: Group) => void;
      fetchCar = () => new Promise((resolve) => (deliver = resolve));

      engine.setQuality('low');
      await settle();
      engine.setQuality('high');
      deliver(lite);
      await settle();
      clock.tick();

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/hero.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('reports a bay that the hall does not have, frees what it fetched for it, and still arrives', async () => {
      const far = madeUpCar();
      const freed = watchFreed(far);
      fetchCar = (url) => Promise.resolve(url === FAR ? far : madeUpCar());
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await engine.load([{ ...porsche, anchor: 'Bay_09' }]);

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

      await engine.load([porsche]);

      expect(heard.sort()).toEqual([
        'arrived hall 0',
        'problem model-failed stand-in/v1/far.glb',
        'problem model-failed stand-in/v1/hero.glb',
      ]);
      expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb']);
    });

    it('fetches only what is missing when it is asked again', async () => {
      fetchCar = () => Promise.reject(new Error('offline'));
      await engine.load([porsche]);

      fetchCar = () => Promise.resolve(madeUpCar());
      await engine.load([porsche]);

      expect(asked).toEqual([HALL_FILE, FAR, LIGHT, WALLS, HERO, FAR, HERO]);
      expect(window.__showroom?.models).toEqual(['hall/v3/hall.glb', 'stand-in/v1/hero.glb']);
    });

    it('fetches each file once when the second call comes before the files', async () => {
      await Promise.all([engine.load([porsche]), engine.load([porsche])]);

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

      await engine.load([porsche]);

      // A total that grows file by file would make the bar run back: 33 %, then 48 %, then 43 %. The detailed
      // car comes after the visitor has arrived, when the loading screen is gone.
      expect(heard).toEqual([
        'progress 100 of 0',
        'progress 1100 of 0',
        // The pictures of the lamps' light and of the light walls' light, 400 bytes each.
        'progress 1150 of 0',
        'progress 1200 of 3100',
        'progress 2200 of 5100',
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

      await engine.load([porsche]);

      expect(heard).toEqual(['progress 100 of 0', 'progress 1100 of 0', 'progress 2100 of 0']);
    });

    it('gives back the memory of both models of its car', async () => {
      const far = madeUpCar();
      const hero = madeUpCar();
      const freed = [watchFreed(far), watchFreed(hero)];
      fetchCar = (url) => Promise.resolve(url === FAR ? far : hero);
      await engine.load([porsche]);

      engine.dispose();

      expect(freed.map((models) => models.sort())).toEqual([ALL_OF_A_CAR, ALL_OF_A_CAR]);
    });

    it('gives back the memory of the shadows, once', async () => {
      canvasIs(1280, 720);
      await engine.load([porsche]);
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
      const loading = engine.load([porsche]);
      await settle();

      engine.dispose();
      deliver(hero);
      await loading;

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
    };

    it('cuts to a view: the camera stands where it says, looks at the car and takes its lens', async () => {
      canvasIs(1280, 720);
      await engine.load([porsche]);

      engine.goTo({ at: 'car', slug: porsche.slug, view: side });
      clock.tick();

      // Bay_01 lies on the right at (3.5, 0, -18), and its light wall behind it at x = 7.65.
      expect(painter.view?.from).toEqual([-3.5, 1, -18]);
      expect(painter.view?.looks).toEqual([1, 0, 0]);
      expect(painter.view?.lens).toBe(42);
    });

    it('turns towards the nose with a positive angle, on both sides of the hall', async () => {
      canvasIs(1280, 720);
      await engine.load([porsche, bmw]);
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
      await engine.load([porsche]);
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

      await engine.load([porsche]);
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
      return { code, azimuthDeg, elevationDeg, distanceM, targetHeightM, fovDeg };
    };
    // The five views of the seed (section 2.4 of PLAN.md).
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

    beforeEach(async () => {
      canvasIs(1280, 720);
      // A canvas of 1280 by 720 on the page, that can hold a pointer.
      Object.defineProperty(canvas, 'clientWidth', { value: 1280 });
      Object.defineProperty(canvas, 'clientHeight', { value: 720 });
      canvas.setPointerCapture = () => undefined;
      await engine.load([porsche, bmw]);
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

    describe('when the panel comes after the move began, as on a phone, and the visitor goes on', () => {
      // The page measures its panel once it has drawn it, a frame after it asked for the place. The engine then
      // widens the lens of the move on the way, so that the car fits what the panel leaves free.
      const card = { right: 0, bottom: 300 };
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
        engine.setCoveredArea({ right: 0, bottom: 120 });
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

      // In the hall the camera opens up 2 stops.
      expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(2);
      const cut = shown.findIndex(({ from }) => from.join(' ') === BMW_SIDE.join(' '));
      expect(shown[cut - 1].exposure).toBeLessThan(0.1 * 2);
      expect(shown[cut].exposure).toBeLessThan(0.15 * 2);
      expect(shown.find(({ arrived }) => arrived)?.ms).toBe(304);
      expect(shown.at(-1)?.exposure).toBe(2);
      expect(heard).toEqual(['arrived car']);
    });

    it('fades between the street and the hall until the opening comes', () => {
      engine.goTo({ at: 'entrance' });
      untilItRests();

      engine.goTo({ at: 'hall', position: 0 });
      const shown = frames();

      expect(new Set(shown.map(({ from }) => from.join(' '))).size).toBe(2);
      expect(shown.at(-1)?.from).toEqual([0, 1.9, 0]);
    });

    it('sees at least 45° across in the hall and outside, so that the doorway of an upright phone shows the car', () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      untilItRests();
      const desktop = painter.view!.lens;

      canvasIs(390, 664);
      untilItRests();
      const phone = painter.view!.lens;
      const corners = seen(...cornersOf(CAR_IN_BAY_01));
      engine.goTo({ at: 'entrance' });
      untilItRests();

      // 45° across a canvas of 390 by 664 px is 2 · atan(tan(22.5°) · 664 / 390) high.
      const high =
        2 * MathUtils.radToDeg(Math.atan((Math.tan(MathUtils.degToRad(22.5)) * 664) / 390));
      expect(desktop).toBe(38);
      expect(phone).toBeCloseTo(high, 1);
      expect(painter.view!.lens).toBeCloseTo(high, 1);
      for (const corner of corners) {
        expect(Math.abs(corner.x)).toBeLessThan(1);
        expect(Math.abs(corner.y)).toBeLessThan(1);
      }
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
      const steps = (shown: number[]) =>
        shown.slice(1).map((scale, k) => Math.abs(scale - shown[k]));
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

        await engine.load([{ ...porsche, wallText: 'CARRERA RS' }, bmw]);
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
      engine.setCoveredArea({ right: 0, bottom: 220 });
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

    it('shows the tests the part of the picture that it keeps free of the car: what panels cover, at most 60%', () => {
      canvasIs(390, 664);
      engine.goTo(atPorsche(side));
      engine.setCoveredArea({ right: 0, bottom: 220 });
      untilItRests();

      expect(window.__showroom?.covered).toEqual({ right: 0, bottom: 220 });

      engine.setCoveredArea({ right: 0, bottom: 500 });
      untilItRests();

      // 60% of 664 px.
      expect(window.__showroom?.covered).toEqual({ right: 0, bottom: 398 });
    });

    it('lets the picture glide after the panel, and never jump', () => {
      engine.goTo(atPorsche(side));
      untilItRests();

      engine.setCoveredArea({ right: 400, bottom: 0 });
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
      engine.setCoveredArea({ right: 400, bottom: 0 });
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
        expect(shown.every(({ exposure }) => exposure === 2)).toBe(true);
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

      it('neither turns nor zooms at a car outside the configurator', () => {
        engine.goTo(atPorsche(side));
        untilItRests();
        const before = painter.view;

        drag([640, 360], [1280, 360]);
        wheel(-500);
        clock.tick();

        expect(painter.view).toEqual(before);
      });
    });

    /** Where the last picture shows a point of the hall on the canvas. */
    const onCanvas = (point: Vector3) => {
      const [{ x, y }] = seen(point);
      return { clientX: ((x + 1) / 2) * 1280, clientY: ((1 - y) / 2) * 720 };
    };
    const mouse = (type: string, at: { clientX: number; clientY: number }) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, ...at }));

    describe('the hand of the mouse', () => {
      const porscheCar = new Vector3(3.5, 0.6, -18);
      const bmwCar = new Vector3(-3.5, 0.6, -28);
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

      it('points only at another car while the camera stands at one, where a drag moves nothing', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();

        expect([
          hand('pointermove', porscheCar),
          hand('pointermove', bmwCar),
          hand('pointermove', floor),
        ]).toEqual(['', 'pointer', '']);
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

      it('reports a click on another car while the camera stands at one, and none in the configurator', () => {
        engine.goTo(atPorsche(threeQuarter));
        untilItRests();
        click(new Vector3(-3.5, 0.6, -28));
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
      await engine.load([]);
      const reports: EngineEvents['measured'][] = [];
      engine.on('measured', (report) => reports.push(report));
      painter.costs = { drawCalls: 21, triangles: 4500, graphicsMs: 2.5 };

      // The first frame has no frame before it. Then 63 frames of 16 ms fill a second.
      for (let frame = 0; frame <= 63; frame++) {
        clock.tick(16);
      }

      expect(reports).toEqual([
        { frameMs: 16, slowestFrameMs: 16, drawCalls: 21, triangles: 4500, graphicsMs: 2.5 },
      ]);
      expect(clock.waiting).toBe(1);
    });

    it('asks the painter to time the graphics card too', () => {
      startMeasuring();

      expect(painter.timing).toBe(true);
    });

    it('neither measures nor keeps drawing without ?perf', async () => {
      canvasIs(1280, 720);
      await engine.load([]);
      const reports: EngineEvents['measured'][] = [];
      engine.on('measured', (report) => reports.push(report));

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
      await engine.load([]);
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

    it('glides on to the nearer position when the wheel stops, and then stands still', () => {
      wheel(300);
      untilItRests();

      expect(painter.view?.from).toEqual([0, 1.9, -6]);
      expect(window.__showroom?.hallPosition).toBe(1);
      expect(window.__showroom?.place).toEqual({ at: 'hall', position: 1 });
      expect(clock.waiting).toBe(0);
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
      await engine.load([]);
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
      await engine.load([]);
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true });

      engine.dispose();
      window.dispatchEvent(arrow);

      expect(arrow.defaultPrevented).toBe(false);
      expect(clock.waiting).toBe(0);
    });
  });
});
