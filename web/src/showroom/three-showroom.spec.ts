import { Camera, Group, Mesh, Scene, Texture, Vector3 } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { Destination, EngineEvents, Quality } from './contract';
import { DrawingSize } from './render/drawing-size';
import { HandClock } from './render/hand-clock.testing';
import { Light, Painter } from './render/painter';
import { DETAILED_CAR, HALL, LAMPS, MIRROR_ONLY } from './stage/layers';
import { madeUpHall, without } from './stage/made-up-hall.testing';
import { ThreeShowroom } from './three-showroom';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The numbers of the layers that a camera sees. */
const layersOf = (camera: Camera) =>
  [HALL, DETAILED_CAR, MIRROR_ONLY, LAMPS].filter((layer) => camera.layers.isEnabled(layer));

/** Counts what a real painter would draw with WebGL, which these tests do not have. */
class CountingPainter implements Painter {
  readonly sizes: DrawingSize[] = [];
  /** Every picture of the lamps that was made: which lamps, seen from where, and whether it was freed. */
  readonly lights: { lamps: string[]; from: number[]; texture: Texture; freed: boolean }[] = [];
  painted = 0;
  disposed = 0;
  /** Whether the finished picture gets a glow around very bright things. Empty until it is told. */
  bloom: boolean | null = null;
  /** The scene of the last picture. */
  scene: Scene | null = null;
  /** What the last picture showed. */
  view: {
    from: number[];
    looks: number[];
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
    const floor = scene.getObjectByName('Floor') as Reflector | undefined;
    this.view = {
      from: round(camera.position.toArray()),
      looks: round(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).toArray()),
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
      texture: new Texture(),
      freed: false,
    };
    this.lights.push(made);
    return { texture: made.texture, dispose: () => (made.freed = true) };
  }

  memory(): { geometries: number; textures: number } {
    return { geometries: 4, textures: 2 };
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

  const start = (quality?: Quality) => {
    canvas = document.createElement('canvas');
    engine = new ThreeShowroom(canvas, {
      quality,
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
        return fetchHall(progress);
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
      start('low');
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

    it('lets the visitor see the detailed car, which the mirror image leaves out', async () => {
      await inTheHall();

      expect(painter.view?.sees).toEqual([HALL, DETAILED_CAR]);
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
      start('low');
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

    it('goes on while the canvas is hidden, so that the dial and the picture agree afterwards', () => {
      canvasIs(0, 0);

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
