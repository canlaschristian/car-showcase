import { Destination, EngineEvents } from '../../showroom/contract';
import { CarDto } from '../data/api/models';

/** So long the tour stays at each stop once the camera stands there and no detailed model is on its way, in ms. */
const STAY_MS = 1000;
/** It leaves a stop after so long all the same, where the line is slow or something never comes. */
const LONGEST_MS = 30_000;
/**
 * The first picture of the street is worked out behind the loading screen and can hold the browser for a while. So many
 * frames tell only of that: the one before it, and the next, which learns how long it took.
 */
const COVERED_FRAMES = 2;
/** A frame that takes so many times the median missed its turn: the screen showed the picture before it once more. */
const LATE = 1.5;
/** So many of the slowest frames are named one by one. */
const NAMED = 5;

/** A place that the ?bench tour goes to. */
export interface Stop {
  /** The row of the result that its frames count for: all views of a car count together. */
  part: string;
  name: string;
  address: string;
  /** Whether the camera stands there. */
  reached: (place: Destination) => boolean;
}

/**
 * The fixed tour of section 3.6 of PLAN.md: from the street through the opening into the hall, to the page of every
 * car and every one of its views, and back to the hall.
 */
export function tourOf(cars: readonly CarDto[]): readonly Stop[] {
  const inTheHall = (place: Destination) => place.at === 'hall';
  return [
    { part: 'Street', name: 'Street', address: '/', reached: ({ at }) => at === 'entrance' },
    { part: 'Opening', name: 'Opening', address: '/hall', reached: inTheHall },
    ...cars.flatMap(({ card, views }): Stop[] => {
      const { slug, wallText: part } = card;
      return [
        {
          part,
          name: part,
          address: `/cars/${slug}`,
          reached: (place) => place.at === 'car' && place.slug === slug,
        },
        ...views.map(({ code, label }) => ({
          part,
          name: `${part}, ${label}`,
          address: `/cars/${slug}/configure?v=${code}`,
          reached: (place: Destination) =>
            place.at === 'configure' && place.slug === slug && place.view.code === code,
        })),
      ];
    }),
    { part: 'Hall', name: 'Hall', address: '/hall', reached: inTheHall },
  ];
}

/** What some frames took, in ms. */
export interface FrameTimes {
  frames: number;
  medianMs: number;
  /** Where the slowest 5% begin: 19 of 20 frames took less. */
  slowestMs: number;
  worstMs: number;
  /** How many missed their turn. */
  late: number;
  perSecond: number;
}

/** The most that one picture took, and the stop where that was. */
export interface Most {
  value: number;
  where: string;
}

/** A slow frame, and how long after setting off for its stop it began. What a page costs that opens comes at once. */
export interface SlowFrame {
  ms: number;
  where: string;
  afterMs: number;
}

export interface BenchResults {
  all: FrameTimes;
  /** Each part of the tour, in its order. */
  parts: readonly (FrameTimes & { part: string })[];
  /** The frames in which a detailed model was on its way. Empty when all of them had come before. */
  loading: FrameTimes | null;
  most: { drawCalls: Most | null; triangles: Most | null; graphicsMs: Most | null };
  /** The slowest first. */
  slowest: readonly SlowFrame[];
  /** The stops where something did not come in time. */
  gaveUp: readonly string[];
}

const median = (sorted: readonly number[]) => sorted[Math.floor(sorted.length / 2)];

/** @param lateMs A frame that takes so long or longer missed its turn. */
function timesOf(frames: readonly { ms: number }[], lateMs: number): FrameTimes {
  const sorted = frames.map(({ ms }) => ms).sort((one, other) => one - other);
  const together = sorted.reduce((sum, ms) => sum + ms, 0);
  return {
    frames: sorted.length,
    medianMs: median(sorted),
    slowestMs: sorted[Math.floor(sorted.length * 0.95)],
    worstMs: sorted[sorted.length - 1],
    late: sorted.filter((ms) => ms >= lateMs).length,
    perSecond: (1000 * sorted.length) / together,
  };
}

/** One run of the tour: it says when to go on, and counts every frame once the first picture of the street shows. */
export class BenchRun {
  private at = 0;
  private covered = COVERED_FRAMES;
  /** How long it has been at this stop, with the way there, and how long nothing has moved or come there. */
  private here = { ms: 0, quietMs: 0 };
  private readonly frames: (SlowFrame & { part: string; loading: boolean })[] = [];
  private readonly gaveUp: string[] = [];
  private readonly most: BenchResults['most'] = {
    drawCalls: null,
    triangles: null,
    graphicsMs: null,
  };

  constructor(readonly stops: readonly Stop[]) {}

  /** The stop that it is at, or on its way to. Empty once the tour is over. */
  get stop(): Stop | null {
    return this.stops[this.at] ?? null;
  }

  get over(): boolean {
    return this.stop === null;
  }

  /**
   * A frame has passed.
   *
   * @param place Where the camera stands. Empty while it travels.
   * @returns The stop to go to now, if the tour goes on.
   */
  add({ ms, loading }: EngineEvents['frame'], place: Destination | null): Stop | null {
    const stop = this.stop;
    if (!stop) {
      return null;
    }
    const there = place !== null && stop.reached(place);
    if (this.covered > 0) {
      // The loading screen is still there.
      this.covered -= there ? 1 : 0;
      return null;
    }
    const { part, name: where } = stop;
    this.frames.push({ part, where, afterMs: this.here.ms, ms, loading });
    this.here.ms += ms;
    this.here.quietMs = there && !loading ? this.here.quietMs + ms : 0;
    const quiet = this.here.quietMs >= STAY_MS;
    if (!quiet && this.here.ms < LONGEST_MS) {
      return null;
    }
    if (!quiet) {
      this.gaveUp.push(stop.name);
    }
    this.at++;
    this.here = { ms: 0, quietMs: 0 };
    return this.stop;
  }

  /** What the frames of a second cost, as the engine reports it. */
  addSecond({ drawCalls, triangles, graphicsMs }: EngineEvents['measured']): void {
    const where = this.stop?.name;
    if (!where) {
      return;
    }
    const { most } = this;
    const larger = (before: Most | null, value: number | null) =>
      value !== null && value > (before?.value ?? 0) ? { value, where } : before;
    most.drawCalls = larger(most.drawCalls, drawCalls);
    most.triangles = larger(most.triangles, triangles);
    most.graphicsMs = larger(most.graphicsMs, graphicsMs);
  }

  results(): BenchResults {
    const lateMs = LATE * median(this.frames.map(({ ms }) => ms).sort((a, b) => a - b));
    const parts = [...new Set(this.stops.map(({ part }) => part))].flatMap((part) => {
      const frames = this.frames.filter((frame) => frame.part === part);
      return frames.length > 0 ? [{ part, ...timesOf(frames, lateMs) }] : [];
    });
    const loading = this.frames.filter((frame) => frame.loading);
    return {
      all: timesOf(this.frames, lateMs),
      parts,
      loading: loading.length > 0 ? timesOf(loading, lateMs) : null,
      most: { ...this.most },
      slowest: [...this.frames]
        .sort((one, other) => other.ms - one.ms)
        .slice(0, NAMED)
        .map(({ ms, where, afterMs }) => ({ ms, where, afterMs })),
      gaveUp: [...this.gaveUp],
    };
  }
}
