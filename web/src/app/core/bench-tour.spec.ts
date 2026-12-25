import { Destination } from '../../showroom/contract';
import { catalogue, VIEWS } from '../data/catalogue.testing';
import { BenchRun, Stop, tourOf } from './bench-tour';

const [porsche, bmw] = catalogue.cars;
const front = VIEWS[1];
const at = (address: string) => tourOf([porsche]).find((stop) => stop.address === address)!;

describe('tourOf', () => {
  it('leads from the street through the opening to every view of every car, and back to the hall', () => {
    expect(tourOf([porsche, bmw]).map(({ address }) => address)).toEqual([
      '/',
      '/hall',
      '/cars/porsche-911-turbo-1975',
      '/cars/porsche-911-turbo-1975/configure?v=three-quarter',
      '/cars/porsche-911-turbo-1975/configure?v=front',
      '/cars/porsche-911-turbo-1975/configure?v=side',
      '/cars/porsche-911-turbo-1975/configure?v=rear',
      '/cars/porsche-911-turbo-1975/configure?v=top',
      '/cars/porsche-911-turbo-1975/configure?v=detail',
      '/cars/bmw-m3-1986',
      '/cars/bmw-m3-1986/configure?v=three-quarter',
      '/cars/bmw-m3-1986/configure?v=front',
      '/cars/bmw-m3-1986/configure?v=side',
      '/cars/bmw-m3-1986/configure?v=rear',
      '/cars/bmw-m3-1986/configure?v=top',
      '/cars/bmw-m3-1986/configure?v=detail',
      '/hall',
    ]);
  });

  it('counts all views of a car together, and the way in apart from the hall', () => {
    const parts = tourOf([porsche, bmw]).map(({ part }) => part);

    expect([...new Set(parts)]).toEqual(['Street', 'Opening', '911 TURBO', 'M3', 'Hall']);
  });

  it('knows when the camera stands at a stop', () => {
    const entrance: Destination = { at: 'entrance' };
    const doorway: Destination = { at: 'hall', position: 0 };
    const { slug } = porsche.card;

    expect([at('/').reached(entrance), at('/').reached(doorway)]).toEqual([true, false]);
    expect([at('/hall').reached(doorway), at('/hall').reached(entrance)]).toEqual([true, false]);
    const page = at(`/cars/${slug}`);
    expect(page.reached({ at: 'car', slug, view: VIEWS[0] })).toBe(true);
    expect(page.reached({ at: 'car', slug: 'bmw-m3-1986', view: VIEWS[0] })).toBe(false);
    const view = at(`/cars/${slug}/configure?v=front`);
    expect(view.reached({ at: 'configure', slug, view: front })).toBe(true);
    expect(view.reached({ at: 'configure', slug, view: VIEWS[2] })).toBe(false);
    expect(view.reached({ at: 'car', slug, view: front })).toBe(false);
  });
});

describe('BenchRun', () => {
  const stop = (name: string, where: Destination['at']): Stop => ({
    part: name,
    name,
    address: `/${name}`,
    reached: (place) => place.at === where,
  });
  const street: Destination = { at: 'entrance' };
  const hall: Destination = { at: 'hall', position: 0 };
  let run: BenchRun;

  /** A tour whose first picture has come. The loading screen covered the two frames that it took. */
  const begin = (first: Destination, ...stops: Stop[]) => {
    run = new BenchRun(stops);
    run.add({ ms: 40, loading: false }, first);
    run.add({ ms: 900, loading: false }, first);
  };

  beforeEach(() => begin(street, stop('Street', 'entrance'), stop('Hall', 'hall')));

  /** Lets frames of 100 ms pass, and returns where they sent the tour. */
  const frames = (count: number, place: Destination | null, loading = false) => {
    const sent: string[] = [];
    for (let frame = 0; frame < count; frame++) {
      const next = run.add({ ms: 100, loading }, place);
      if (next) {
        sent.push(next.address);
      }
    }
    return sent;
  };

  it('stays at a stop for a second once the camera stands there, and goes on', () => {
    expect(frames(9, street)).toEqual([]);
    expect(frames(1, street)).toEqual(['/Hall']);
    expect(frames(10, null)).toEqual([]);
    expect(frames(9, hall)).toEqual([]);
    expect(run.over).toBe(false);

    frames(1, hall);

    expect(run.over).toBe(true);
  });

  it('waits until the detailed models have come, and then stays as long as elsewhere', () => {
    frames(5, street);

    expect(frames(40, street, true)).toEqual([]);

    expect(frames(9, street)).toEqual([]);
    expect(frames(1, street)).toEqual(['/Hall']);
  });

  it('goes on after half a minute where something never comes, and says where that was', () => {
    frames(5, street);
    expect(frames(294, street, true)).toEqual([]);

    expect(frames(1, street, true)).toEqual(['/Hall']);

    expect(run.results().gaveUp).toEqual(['Street']);
  });

  it('counts no frame before the first picture of the street has taken the place of the loading screen', () => {
    run = new BenchRun(run.stops);
    frames(20, null);
    run.add({ ms: 40, loading: false }, street);
    run.add({ ms: 900, loading: false }, street);
    frames(10, street);
    frames(20, hall);

    expect(run.results().parts.map(({ part, frames }) => [part, frames])).toEqual([
      ['Street', 10],
      ['Hall', 10],
    ]);
    expect(run.results().all.worstMs).toBe(100);
  });

  describe('results', () => {
    /** Frames of these lengths, all at the last stop. */
    const measure = (...lengths: number[]) => {
      begin(hall, stop('Hall', 'hall'));
      lengths.forEach((ms) => run.add({ ms, loading: false }, hall));
      return run.results().all;
    };
    const times = (count: number, ms: number) => Array<number>(count).fill(ms);

    it('gives the median, where the slowest 5% begin, and the worst frame', () => {
      // 100 frames: half of them took 7 ms or less, and five of them 9 ms or more.
      const all = measure(...times(50, 7), ...times(45, 8), ...times(4, 9), 12);

      expect(all).toMatchObject({ frames: 100, medianMs: 8, slowestMs: 9, worstMs: 12 });
    });

    it('counts as late what took one and a half times the median or longer, which showed a picture twice', () => {
      expect(measure(...times(80, 10), 14, 15, 20, 40).late).toBe(3);
    });

    it('gives how many frames came in a second, of all of them', () => {
      expect(measure(...times(30, 20), ...times(20, 10)).perSecond).toBeCloseTo(62.5);
    });

    it('takes together what came while a detailed model was on its way, wherever that was', () => {
      run.add({ ms: 20, loading: false }, street);
      run.add({ ms: 60, loading: true }, street);
      frames(10, street);
      run.add({ ms: 80, loading: true }, null);
      run.add({ ms: 100, loading: false }, hall);

      expect(run.results().loading).toMatchObject({ frames: 2, worstMs: 80 });
    });

    it('names the five slowest frames, the stop, and how long after setting off for it each began', () => {
      frames(10, street);
      for (const ms of [17, 133, 17, 125, 50, 60, 17, 70]) {
        run.add({ ms, loading: false }, null);
      }

      expect(run.results().slowest).toEqual([
        { ms: 133, where: 'Hall', afterMs: 17 },
        { ms: 125, where: 'Hall', afterMs: 167 },
        { ms: 100, where: 'Street', afterMs: 0 },
        { ms: 100, where: 'Street', afterMs: 100 },
        { ms: 100, where: 'Street', afterMs: 200 },
      ]);
    });

    it('has no numbers for a part without frames', () => {
      run.add({ ms: 20, loading: false }, street);

      expect(run.results().parts.map(({ part }) => part)).toEqual(['Street']);
      expect(run.results().loading).toBeNull();
    });

    it('remembers the most that a picture took, and where', () => {
      const second = {
        frameMs: 6,
        slowestFrameMs: 7,
        graphicsMs: null,
        drawCalls: 143,
        triangles: 300_000,
        pixels: { width: 1920, height: 1080 },
      };
      run.addSecond(second);
      frames(10, street);
      run.addSecond({ ...second, graphicsMs: 1.2, drawCalls: 120, triangles: 375_546 });
      run.addSecond({ ...second, graphicsMs: 0.9, drawCalls: 90, triangles: 200_000 });

      expect(run.results().most).toEqual({
        drawCalls: { value: 143, where: 'Street' },
        triangles: { value: 375_546, where: 'Hall' },
        graphicsMs: { value: 1.2, where: 'Hall' },
      });
    });
  });
});
