import {
  Box3,
  Camera,
  Group,
  Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  Texture,
  Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { BayCar, CarView, Destination, EngineEvents, Quality } from './contract';
import { DrawingSize } from './render/drawing-size';
import { HandClock } from './render/hand-clock.testing';
import { Light, Painter, PictureCost } from './render/painter';
import { FloorKind } from './stage/floor';
import { DETAILED_CAR, HALL, LAMPS, MIRROR_ONLY, SHADOWS } from './stage/layers';
import { ALL_OF_A_CAR, madeUpCar, watchFreed } from './stage/made-up-car.testing';
import { madeUpGallery, madeUpHall, without } from './stage/made-up-hall.testing';
import { ShowroomParts, ThreeShowroom } from './three-showroom';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The numbers of the layers that a camera sees. */
const layersOf = (camera: Camera) =>
  [HALL, DETAILED_CAR, MIRROR_ONLY, LAMPS, SHADOWS].filter((layer) =>
    camera.layers.isEnabled(layer),
  );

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
  }[] = [];
  painted = 0;
  disposed = 0;
  /** Whether the finished picture gets a glow around very bright things. Empty until it is told. */
  bloom: boolean | null = null;
  /** Whether the engine asked to time the graphics card. */
  timing = false;
  /** What every picture costs, as a real painter would measure it. */
  costs: PictureCost = { drawCalls: 0, triangles: 0, graphicsMs: null };
  /** The scene of the last picture. */
  scene: Scene | null = null;
  /** What the last picture showed. */
  view: {
    from: number[];
    looks: number[];
    /** The lens in degrees, as the projection of the camera has it. */
    lens: number;
    /** The meshes that the graphics card would draw. */
    shapes: string[];
    sees: number[];
    litBy: Texture | null;
    lightStrength: number;
    /** The floor's mirror image: its size in pixels and the layers it shows. */
    mirror: { size: number[]; shows: number[] } | null;
  } | null = null;

  resize(size: DrawingSize): void {
    this.sizes.push(size);
  }

  setBloom(on: boolean): void {
    this.bloom = on;
  }

  paint(scene: Scene, camera: Camera): void {
    this.painted++;
    this.scene = scene;
    const shapes: string[] = [];
    scene.traverseVisible((thing) => {
      if (thing instanceof Mesh) shapes.push(thing.name);
    });
    // The floor's mirror image: the polished floor itself, or the one that the floor "cars" adds. A matte floor
    // has none.
    const mirrors: Reflector[] = [];
    scene.traverseVisible((thing) => {
      if (thing instanceof Reflector) mirrors.push(thing);
    });
    const [floor] = mirrors;
    this.view = {
      from: round(camera.position.toArray()),
      looks: round(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).toArray()),
      lens: round([MathUtils.radToDeg(2 * Math.atan(1 / camera.projectionMatrix.elements[5]))])[0],
      shapes: shapes.sort(),
      sees: layersOf(camera),
      litBy: scene.environment,
      lightStrength: scene.environmentIntensity,
      mirror: floor
        ? {
            size: [floor.getRenderTarget().width, floor.getRenderTarget().height],
            shows: layersOf(floor.getReflectionCamera(camera)),
          }
        : null,
    };
  }

  makeLight(lamps: Scene, from: Vector3): Light {
    const made = {
      lamps: lamps.children.map((lamp) => lamp.name).sort(),
      from: round(from.toArray()),
      litBy: lamps.environment,
      strength: lamps.environmentIntensity,
      texture: new Texture(),
      freed: false,
      freedShapes: [] as string[],
    };
    for (const shown of lamps.children) {
      if (shown instanceof Mesh) {
        shown.geometry.addEventListener('dispose', () => made.freedShapes.push(shown.name));
      }
    }
    this.lights.push(made);
    return { texture: made.texture, dispose: () => (made.freed = true) };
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

  /** Starts the engine with what the page asks for: a level, measuring, a hall and a floor to try. */
  const start = (
    fromThePage: Partial<Pick<ShowroomParts, 'quality' | 'measure' | 'design' | 'floor'>> = {},
  ) => {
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
      expect(painter.view?.shapes).not.toContain('Strips_Glow');
    });

    it('turns that glow off on Low, and paints one around the strips instead', async () => {
      engine.dispose();
      start({ quality: 'low' });
      await inTheHall();

      expect(painter.bloom).toBe(false);
      expect(painter.view?.shapes).toContain('Strips_Glow');
    });

    it('turns it back on when the visitor goes back to High', async () => {
      await inTheHall();

      engine.setQuality('low');
      clock.tick();
      engine.setQuality('high');
      clock.tick();

      expect(painter.bloom).toBe(true);
      expect(painter.view?.shapes).not.toContain('Strips_Glow');
    });

    it('makes the mirror image half as wide and high as the picture on High, a quarter on Low', async () => {
      await inTheHall();
      expect(painter.view?.mirror?.size).toEqual([640, 360]);

      engine.setQuality('low');
      clock.tick();

      // Low draws at most 0.9 million pixels: 1264 by 711 here.
      expect(painter.view?.mirror?.size).toEqual([316, 178]);
    });

    it('keeps the mirror image in step with a canvas that changes its size', async () => {
      await inTheHall();

      canvasIs(640, 360);
      clock.tick();

      expect(painter.view?.mirror?.size).toEqual([320, 180]);
    });

    it('mirrors the hall and the far cars on High, and only the lamps on Low', async () => {
      await inTheHall();
      expect(painter.view?.mirror?.shows).toEqual([HALL, MIRROR_ONLY]);

      engine.setQuality('low');
      clock.tick();

      expect(painter.view?.mirror?.shows).toEqual([LAMPS]);
    });

    it('lets the visitor see the detailed car and the shadows, which the mirror image leaves out', async () => {
      await inTheHall();

      expect(painter.view?.sees).toEqual([HALL, DETAILED_CAR, SHADOWS]);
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

  describe('the floor to try', () => {
    /** Starts with that floor, loads the hall and draws it on a canvas of 1280 by 720. */
    const onTheFloor = async (floor?: FloorKind) => {
      engine.dispose();
      start({ floor });
      canvasIs(1280, 720);
      await engine.load([]);
      clock.tick();
    };

    it('is the polished floor of milestone 3 when the page asks for none', async () => {
      await onTheFloor();
      expect(window.__showroom?.floor).toEqual({ kind: 'polished', mirrors: ['hall', 'cars'] });

      engine.setQuality('low');
      clock.tick();

      expect(window.__showroom?.floor).toEqual({ kind: 'polished', mirrors: ['lamps'] });
    });

    it('mirrors only the cars, and nothing of the room, on High and on Low', async () => {
      await onTheFloor('cars');
      expect(painter.view?.shapes).toEqual(expect.arrayContaining(['Floor', 'Floor_Mirror']));
      expect(painter.view?.mirror).toEqual({ size: [640, 360], shows: [MIRROR_ONLY] });
      expect(window.__showroom?.floor).toEqual({ kind: 'cars', mirrors: ['cars'] });

      engine.setQuality('low');
      clock.tick();

      expect(painter.view?.mirror).toEqual({ size: [316, 178], shows: [MIRROR_ONLY] });
      expect(window.__showroom?.floor).toEqual({ kind: 'cars', mirrors: ['cars'] });
    });

    it('mirrors nothing when it is matte, so that the scene is drawn only once', async () => {
      await onTheFloor('matte');
      expect(painter.view?.shapes).toContain('Floor');
      expect(painter.view?.mirror).toBeNull();
      expect(window.__showroom?.floor).toEqual({ kind: 'matte', mirrors: [] });

      engine.setQuality('low');
      clock.tick();

      expect(painter.view?.mirror).toBeNull();
    });

    it('gives back the memory of the matte floor', async () => {
      await onTheFloor('matte');
      const floor = painter.scene?.getObjectByName('Floor') as Mesh;
      const freed: string[] = [];
      floor.geometry.addEventListener('dispose', () => freed.push('shape'));
      (floor.material as Material).addEventListener('dispose', () => freed.push('material'));

      engine.dispose();

      expect(freed.sort()).toEqual(['material', 'shape']);
    });

    it('is not there before the hall', () => {
      expect(window.__showroom?.floor).toBeNull();
    });
  });

  describe('a gallery', () => {
    /** Starts with a gallery as the hall, loads it and draws it on a canvas of 1280 by 720. */
    const inTheGallery = async (fromThePage: { floor?: FloorKind; quality?: Quality } = {}) => {
      engine.dispose();
      fetchHall = () => Promise.resolve(madeUpGallery());
      start(fromThePage);
      canvasIs(1280, 720);
      await engine.load([]);
      clock.tick();
    };
    const floorColour = () =>
      (
        painter.scene?.getObjectByName('Floor') as Mesh<PlaneGeometry, MeshStandardMaterial>
      ).material.color.getHexString();

    it('draws its parts, all its lamps as one mesh, and a floor of the engine instead of the one in its file', async () => {
      await inTheGallery();

      expect(painter.view?.shapes).toEqual([
        'Door_01',
        'Floor',
        'Ground',
        'Hall_Ceiling',
        'Hall_Outside',
        'Hall_Shell',
        'Lamps',
        'Plinths',
        'Pools',
      ]);
      expect(window.__showroom?.problems).toEqual([]);
    });

    it('is lit by two pictures: one of its lamps, and then one of the room that they light', async () => {
      await inTheGallery();

      const [lamps, room] = painter.lights;
      expect(painter.lights).toHaveLength(2);
      expect(lamps.lamps).toEqual(['Lamps']);
      // Seen from the middle of its floor, which reaches into the doorway, at the height of the eye.
      expect(lamps.from).toEqual([0, 1.9, -33.25]);
      // The room without what lets light through, on a floor of its own colour, in the light of the lamps.
      expect(room.lamps).toEqual([
        'Floor',
        'Ground',
        'Hall_Ceiling',
        'Hall_Outside',
        'Hall_Shell',
        'Lamps',
        'Plinths',
      ]);
      expect(room.from).toEqual(lamps.from);
      expect(room.litBy).toBe(lamps.texture);
      expect(painter.view?.litBy).toBe(room.texture);
    });

    it('lights no wall brighter than the lamps that light it, unlike the hall of milestone 3', async () => {
      await inTheGallery();

      // Its large lamps need no more. With 2, its white walls came out as bright as its glowing ceiling.
      expect(painter.lights[1].strength).toBe(1);
      expect(painter.view?.lightStrength).toBe(1);
    });

    it('frees the first picture, and the floor that it laid only for the second', async () => {
      await inTheGallery();

      const [lamps, room] = painter.lights;
      expect([lamps.freed, room.freed]).toEqual([true, false]);
      expect(room.freedShapes).toEqual(['Floor']);
    });

    it('lights its outside with a share of the light of the room, as the file says', async () => {
      await inTheGallery();

      const outside = (painter.scene?.getObjectByName('Hall_Outside') as Mesh)
        .material as MeshStandardMaterial;
      expect(outside.envMap).toBe(painter.lights[1].texture);
      // The file gives it 0.1 of the light of the room, which lights with 1.
      expect(outside.envMapIntensity).toBeCloseTo(0.1, 6);
    });

    it('lies on a matte floor of its own colour when the page asks for none, as a gallery never mirrors its lamps', async () => {
      await inTheGallery();
      expect(window.__showroom?.floor).toEqual({ kind: 'matte', mirrors: [] });
      expect(painter.view?.mirror).toBeNull();
      expect(floorColour()).toBe('bfc1c4');

      engine.setQuality('low');
      clock.tick();

      expect(window.__showroom?.floor).toEqual({ kind: 'matte', mirrors: [] });
      expect(painter.view?.mirror).toBeNull();
    });

    it('mirrors only the cars on the floor "cars", which has the colour of its own floor', async () => {
      await inTheGallery({ floor: 'cars' });

      expect(window.__showroom?.floor).toEqual({ kind: 'cars', mirrors: ['cars'] });
      expect(painter.view?.mirror).toEqual({ size: [640, 360], shows: [MIRROR_ONLY] });
      expect(floorColour()).toBe('bfc1c4');
    });

    it('draws no painted glow on Low yet', async () => {
      await inTheGallery({ quality: 'low' });

      expect(painter.bloom).toBe(false);
      expect(painter.view?.shapes.filter((name) => name.endsWith('_Glow'))).toEqual([]);
    });

    it('gives back the memory of both pictures', async () => {
      await inTheGallery();

      engine.dispose();

      expect(painter.lights.map((light) => light.freed)).toEqual([true, true]);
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

      // Turned by 90°, the point 18 m before the doors lies at (18, 1.7, 0). It looks up 5°, towards -X.
      expect(painter.view?.from).toEqual([18, 1.7, 0]);
      expect(painter.view?.looks).toEqual([-0.996, 0.087, 0]);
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
        quality: 'high',
        frames: 1,
        memory: { geometries: 4, textures: 2 },
        models: ['hall/v1/hall.glb'],
        floor: { kind: 'polished', mirrors: ['hall', 'cars'] },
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
    it('is fetched once, also when the cars are loaded a second time', async () => {
      await engine.load([]);
      await engine.load([]);

      expect(asked).toEqual(['/models/hall/v1/hall.glb']);
    });

    it('is fetched once when the second call comes before the file', async () => {
      await Promise.all([engine.load([]), engine.load([])]);

      expect(asked).toEqual(['/models/hall/v1/hall.glb']);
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

    it('says how much of the file has come, for the loading screen', async () => {
      fetchHall = (progress) => {
        progress(5_000, 20_000);
        progress(20_000, 20_000);
        return Promise.resolve(madeUpHall());
      };
      listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

      await engine.load([]);

      expect(heard).toEqual(['progress 5000 of 20000', 'progress 20000 of 20000']);
    });

    it('is drawn with all its lamps in two meshes, on a floor that mirrors it', async () => {
      canvasIs(1280, 720);
      await engine.load([]);
      clock.tick();

      expect(painter.view?.shapes).toEqual([
        'Floor',
        'Gable_End',
        'Gable_Front',
        'Hall_Ribs',
        'Hall_Shell',
        'Panels',
        'Strips',
      ]);
    });

    it('is lit by a picture of its lamps, because in Three.js a lamp lights nothing by itself', async () => {
      canvasIs(1280, 720);
      await engine.load([]);
      clock.tick();

      expect(painter.lights).toHaveLength(1);
      expect(painter.lights[0].lamps).toEqual(['Panels', 'Strips']);
      // Seen from the middle of the hall, at the height of the eye.
      expect(painter.lights[0].from).toEqual([0, 1.9, -34.1]);
      expect(painter.view?.litBy).toBe(painter.lights[0].texture);
      expect(painter.view?.lightStrength).toBe(2);
    });

    it('leaves the lamps in the picture while it makes the picture of the lamps', async () => {
      canvasIs(1280, 720);
      await engine.load([]);
      clock.tick();

      expect(painter.view?.shapes).toEqual(expect.arrayContaining(['Panels', 'Strips']));
    });

    it('shows the doorway at position 0: the camera looks along the hall', async () => {
      canvasIs(1280, 720);
      engine.goTo({ at: 'hall', position: 0 });
      await engine.load([]);
      clock.tick();

      expect(painter.view?.from).toEqual([0, 1.9, 0]);
      expect(painter.view?.looks).toEqual([0, 0, -1]);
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

      expect(heard).toEqual(['problem model-failed hall/v1/hall.glb']);
      expect(window.__showroom?.arrived).toBe(false);
    });

    it('fetches the file again when it is asked again, and arrives then', async () => {
      fetchHall = () => Promise.reject(new Error('offline'));
      engine.goTo({ at: 'hall', position: 0 });
      await engine.load([]);
      listen('arrived', place);

      fetchHall = () => Promise.resolve(madeUpHall());
      await engine.load([]);

      expect(asked).toHaveLength(2);
      expect(heard).toEqual(['arrived hall 0']);
    });

    describe('of a design to try', () => {
      it('comes from its own folder, instead of the hall of the site', async () => {
        engine.dispose();
        start({ design: 'long-ribs-2' });

        await engine.load([]);

        expect(asked).toEqual(['/models/hall/designs/long-ribs-2/hall.glb']);
        expect(window.__showroom?.models).toEqual(['hall/designs/long-ribs-2/hall.glb']);
      });

      it.each(['', 'Ribs', '../v1', 'a/b', 'long ribs', 'ribs.glb'])(
        'is not fetched for the name "%s", which has more than small letters, digits and dashes',
        async (name) => {
          engine.dispose();
          start({ design: name });

          await engine.load([]);

          expect(asked).toEqual(['/models/hall/v1/hall.glb']);
        },
      );

      it('is reported like any hall that did not come', async () => {
        engine.dispose();
        start({ design: 'not-built' });
        fetchHall = () => Promise.reject(new Error('404'));
        listen('problem', ({ kind, detail }) => `${kind} ${detail}`);

        await engine.load([]);

        expect(heard).toEqual(['problem model-failed hall/designs/not-built/hall.glb']);
      });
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
    const HALL_FILE = '/models/hall/v1/hall.glb';
    const HERO = '/models/stand-in/v1/hero.glb';
    const FAR = '/models/stand-in/v1/far.glb';
    /** What stands at a point of the hall, in the last picture. */
    const thingsAt = (anchor: string) => painter.scene?.getObjectByName(anchor)?.children ?? [];
    /** The models that stand at a point of the hall, in the last picture. */
    const carsAt = (anchor: string) => thingsAt(anchor).filter(({ name }) => name.endsWith('.glb'));
    /** Their files. */
    const modelsAt = (anchor: string) =>
      carsAt(anchor)
        .map((model) => model.name)
        .sort();
    /** The shadows that lie at a point of the hall, in the last picture. */
    const shadowsAt = (anchor: string) =>
      thingsAt(anchor).filter(({ name }) => name === 'Contact_Shadow') as Mesh<
        PlaneGeometry,
        MeshBasicMaterial
      >[];
    /** The layers that the parts of a model are on, in the last picture. */
    const layersIn = (file: string) => {
      const layers = new Set<number>();
      painter.scene?.getObjectByName(file)?.traverse((part) => {
        for (const layer of [HALL, DETAILED_CAR, MIRROR_ONLY, LAMPS, SHADOWS]) {
          if (part.layers.isEnabled(layer)) layers.add(layer);
        }
      });
      return [...layers].sort();
    };
    /** Lets everything that waits for a file that has come go on. */
    const settle = () => new Promise((resolve) => setTimeout(resolve));

    it('fetches the detailed car and a simple one for the mirror image, together with the hall', async () => {
      await engine.load([porsche]);

      expect(asked).toEqual([HALL_FILE, HERO, FAR]);
    });

    it('fetches the lighter car on Low', async () => {
      engine.dispose();
      start({ quality: 'low' });

      await engine.load([porsche]);

      expect(asked).toEqual([HALL_FILE, '/models/stand-in/v1/lite.glb', FAR]);
    });

    it('puts both where the middle of the bay is, turned as the hall is turned', async () => {
      const hall = madeUpHall();
      hall.rotation.y = Math.PI / 2;
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);

      await engine.load([porsche]);
      clock.tick();

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']);
      for (const model of carsAt('Bay_01')) {
        // Turned by 90°, the bay at (3.5, 0, -18) lies at (-18, 0, -3.5), and the nose points to +X.
        const nose = new Vector3(0, 0, 1).applyQuaternion(
          model.getWorldQuaternion(new Quaternion()),
        );
        expect(round(model.getWorldPosition(new Vector3()).toArray())).toEqual([-18, 0, -3.5]);
        expect(round(nose.toArray())).toEqual([1, 0, 0]);
      }
    });

    it('shows the visitor the detailed car, and the mirror image only the simple one', async () => {
      canvasIs(1280, 720);

      await engine.load([porsche]);
      clock.tick();

      expect(layersIn('stand-in/v1/hero.glb')).toEqual([DETAILED_CAR]);
      expect(layersIn('stand-in/v1/far.glb')).toEqual([MIRROR_ONLY]);
    });

    it('lays a soft shadow under the car, which the visitor sees and the mirror image leaves out', async () => {
      canvasIs(1280, 720);

      await engine.load([porsche]);
      clock.tick();

      expect(shadowsAt('Bay_01')).toHaveLength(1);
      expect(painter.view?.shapes).toContain('Contact_Shadow');
      expect(painter.view?.sees).toContain(SHADOWS);
      expect(painter.view?.mirror?.shows).not.toContain(SHADOWS);
    });

    it('fits the shadow to the size of the car: 0.3 m more on every side', async () => {
      canvasIs(1280, 720);

      await engine.load([porsche]);
      clock.tick();

      // The made-up car is 1.8 m wide and 4.4 m long, and its tyre reaches out to 1.13 m. Its bay is at x 3.5.
      const [shadow] = shadowsAt('Bay_01');
      const box = new Box3().setFromObject(shadow);
      expect(round([box.min.x, box.max.x, box.min.z, box.max.z])).toEqual([
        2.3, 4.93, -20.5, -15.5,
      ]);
    });

    it('lays no shadow where no detailed car stands', async () => {
      fetchCar = (url) =>
        url === HERO ? Promise.reject(new Error('404')) : Promise.resolve(madeUpCar());
      canvasIs(1280, 720);

      await engine.load([porsche]);
      clock.tick();

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb']);
      expect(shadowsAt('Bay_01')).toEqual([]);
    });

    it('tells the tests which model files are in the picture', async () => {
      await engine.load([porsche]);

      expect(window.__showroom?.models).toEqual([
        'hall/v1/hall.glb',
        'stand-in/v1/far.glb',
        'stand-in/v1/hero.glb',
      ]);
    });

    it('lets the visitor arrive only when the cars are there too', async () => {
      let deliver!: (car: Group) => void;
      fetchCar = (url) =>
        url === HERO ? new Promise((resolve) => (deliver = resolve)) : Promise.resolve(madeUpCar());
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      const loading = engine.load([porsche]);
      await settle();
      expect(heard).toEqual([]);

      deliver(madeUpCar());
      await loading;
      expect(heard).toEqual(['arrived hall 0']);
    });

    it('swaps the detailed car when the visitor changes the level, and frees the one it replaces', async () => {
      const hero = madeUpCar();
      const freed = watchFreed(hero);
      fetchCar = (url) => Promise.resolve(url === HERO ? hero : madeUpCar());
      canvasIs(1280, 720);
      await engine.load([porsche]);

      engine.setQuality('low');
      await settle();
      clock.tick();

      expect(asked.at(-1)).toBe('/models/stand-in/v1/lite.glb');
      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb', 'stand-in/v1/lite.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('frees a car that comes after the visitor has changed the level back', async () => {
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

      expect(modelsAt('Bay_01')).toEqual(['stand-in/v1/far.glb', 'stand-in/v1/hero.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('reports a bay that the hall does not have, frees what it fetched for it, and still arrives', async () => {
      const hero = madeUpCar();
      const freed = watchFreed(hero);
      fetchCar = (url) => Promise.resolve(url === HERO ? hero : madeUpCar());
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await engine.load([{ ...porsche, anchor: 'Bay_09' }]);

      expect(heard).toEqual(['problem missing-target Bay_09', 'arrived hall 0']);
      expect(window.__showroom?.models).toEqual(['hall/v1/hall.glb']);
      expect(freed.sort()).toEqual(ALL_OF_A_CAR);
    });

    it('says which file of a car did not come, and arrives with what came', async () => {
      fetchCar = (url) =>
        url === HERO ? Promise.reject(new Error('404')) : Promise.resolve(madeUpCar());
      listen('problem', ({ kind, detail }) => `${kind} ${detail}`);
      listen('arrived', place);
      engine.goTo({ at: 'hall', position: 0 });

      await engine.load([porsche]);

      expect(heard).toEqual(['problem model-failed stand-in/v1/hero.glb', 'arrived hall 0']);
      expect(window.__showroom?.models).toEqual(['hall/v1/hall.glb', 'stand-in/v1/far.glb']);
    });

    it('fetches only what is missing when it is asked again', async () => {
      fetchCar = (url) =>
        url === HERO ? Promise.reject(new Error('offline')) : Promise.resolve(madeUpCar());
      await engine.load([porsche]);

      fetchCar = () => Promise.resolve(madeUpCar());
      await engine.load([porsche]);

      expect(asked).toEqual([HALL_FILE, HERO, FAR, HERO]);
      expect(window.__showroom?.models).toEqual([
        'hall/v1/hall.glb',
        'stand-in/v1/far.glb',
        'stand-in/v1/hero.glb',
      ]);
    });

    it('fetches each file once when the second call comes before the files', async () => {
      await Promise.all([engine.load([porsche]), engine.load([porsche])]);

      expect(asked).toEqual([HALL_FILE, HERO, FAR]);
    });

    it('adds up all files for the loading screen, and names the total only when every file knows its size', async () => {
      // On the network a file reports only after all of them have been asked for.
      const later = () => new Promise((done) => setTimeout(done));
      fetchHall = async (progress) => {
        await later();
        progress(100, 300);
        return madeUpHall();
      };
      fetchCar = async (url, progress) => {
        await later();
        progress(url === FAR ? 50 : 1_000, url === FAR ? 400 : 2_000);
        return madeUpCar();
      };
      listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

      await engine.load([porsche]);

      // A total that grows file by file would make the bar run back: 33 %, then 48 %, then 43 %.
      expect(heard).toEqual(['progress 100 of 0', 'progress 1100 of 0', 'progress 1150 of 2700']);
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

    it('gives back the memory of its cars', async () => {
      const hero = madeUpCar();
      const far = madeUpCar();
      const heroFreed = watchFreed(hero);
      const farFreed = watchFreed(far);
      fetchCar = (url) => Promise.resolve(url === FAR ? far : hero);
      await engine.load([porsche]);

      engine.dispose();

      expect(heroFreed.sort()).toEqual(ALL_OF_A_CAR);
      expect(farFreed.sort()).toEqual(ALL_OF_A_CAR);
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
      clock.tick();

      // The noses point to the doors, at +Z. Bay_02 lies on the left at (-3.5, 0, -28).
      expect(right).toEqual([3.5, 1, -11]);
      expect(painter.view?.from).toEqual([-3.5, 1, -21]);
    });

    it('takes the place and the lens of the hall again on the way back', async () => {
      canvasIs(1280, 720);
      await engine.load([porsche]);
      engine.goTo({ at: 'car', slug: porsche.slug, view: side });
      clock.tick();

      engine.goTo({ at: 'hall', position: 1 });
      clock.tick();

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

    it('follows the wheel at once, and tells the dial', () => {
      listen('hallPosition', String);

      wheel(200);
      clock.tick();

      expect(heard).toEqual(['hallPosition 0.5']);
      expect(painter.view?.from).toEqual([0, 1.9, -3]);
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
      (hall.getObjectByName('Hall_Shell') as Mesh).geometry.addEventListener('dispose', () =>
        freed.push('walls'),
      );
      fetchHall = () => Promise.resolve(hall);
      canvasIs(1280, 720);
      await engine.load([]);
      clock.tick();
      const floor = painter.scene?.getObjectByName('Floor') as Reflector;
      floor.geometry.addEventListener('dispose', () => freed.push('floor'));
      floor.getRenderTarget().addEventListener('dispose', () => freed.push('mirror image'));

      engine.dispose();

      expect(freed.sort()).toEqual(['floor', 'mirror image', 'walls']);
      expect(painter.lights.map((light) => light.freed)).toEqual([true]);
    });

    it('gives back a hall that arrives after the visitor has left the page', async () => {
      let deliver!: (hall: Group) => void;
      fetchHall = () => new Promise((resolve) => (deliver = resolve));
      const hall = madeUpHall();
      const freed: string[] = [];
      (hall.getObjectByName('Hall_Shell') as Mesh).geometry.addEventListener('dispose', () =>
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
