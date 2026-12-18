import { Destination, EngineEvents, Quality } from './contract';
import { DrawingSize } from './render/drawing-size';
import { HandClock } from './render/hand-clock.testing';
import { Painter } from './render/painter';
import { ThreeShowroom } from './three-showroom';

/** Counts what a real painter would draw with WebGL, which these tests do not have. */
class CountingPainter implements Painter {
  readonly sizes: DrawingSize[] = [];
  painted = 0;
  disposed = 0;

  resize(size: DrawingSize): void {
    this.sizes.push(size);
  }

  paint(): void {
    this.painted++;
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
  /** What the page reports when the canvas gets a new size. */
  let canvasIs: (width: number, height: number) => void;
  let watching: boolean;
  let heard: string[];

  const start = (quality?: Quality) => {
    engine = new ThreeShowroom(document.createElement('canvas'), {
      quality,
      painter: () => painter,
      clock,
      deviceRatio: () => 1,
      watchSize: (_canvas, report) => {
        watching = true;
        canvasIs = report;
        return () => (watching = false);
      },
    });
  };
  const listen = <K extends keyof EngineEvents>(
    type: K,
    words: (event: EngineEvents[K]) => string,
  ) => engine.on(type, (event) => heard.push(`${type} ${words(event)}`));
  const place = (destination: Destination) =>
    destination.at === 'hall' ? `hall ${destination.position}` : destination.at;

  beforeEach(() => {
    clock = new HandClock();
    painter = new CountingPainter();
    watching = false;
    heard = [];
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
  });
});
