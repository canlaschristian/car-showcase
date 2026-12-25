import type { LightWall } from './light-wall';

/** By how many stops the camera closes down at a car: one stop is half the light. */
const STOPS = 1;

/**
 * How many stops the lamps of the cars lose in the hall. At a car they glare as lamps do at night, and ten such lamps
 * in one picture would outshine the hall.
 */
const LAMP_STOPS = 3;

/** How far a light wall steps back on the way: from where, and to where. */
interface Way {
  wall: LightWall;
  from: number;
  to: number;
}

/**
 * The light at a car (docs/adr/0021). In the hall the visitor looks at a room, and the walls, the floor and the cars are
 * a part of it. At a car they look at the car. So the camera closes down by one stop there, as a photographer does
 * before a single subject, the light on the cars gets this stop back, and the wall behind the car steps back into a pool
 * of light: the room lies darker around a car that looks the same in both places.
 *
 * All of it hangs on one number, which goes from 0 to 1 with the flight to a car and back with the flight from it.
 */
export class CarLight {
  /** 0 in the hall and on the street, 1 at a car. */
  private share = 0;
  private way = { from: 0, to: 0 };
  private wallWays: Way[] = [];
  /** The bay of the car where the visitor is, or is going. Empty in the hall and on the street. */
  private bay: string | null = null;

  /** @param walls The light walls that stand, each with the anchor of its bay. */
  constructor(private readonly walls: () => Iterable<readonly [string, LightWall]>) {}

  /** What the exposure of the hall is multiplied by. */
  get exposure(): number {
    return 2 ** (-STOPS * this.share);
  }

  /** How strongly the cars mirror their pictures of light. The steel, the shades and the glass of the hall always do so at 1. */
  get onCars(): number {
    return 2 ** (STOPS * (this.share - 1));
  }

  /** Which share of the light of their option the lamps of the cars give. */
  get onLamps(): number {
    return 2 ** (LAMP_STOPS * (this.share - 1));
  }

  /** Whether anything changes on the way that it set off for. */
  get changes(): boolean {
    return [this.way, ...this.wallWays].some(({ from, to }) => from !== to);
  }

  /** Takes the light of a place at once: in the dark of a cut, or for the first picture. */
  cutTo(bay: string | null): void {
    this.headFor(bay);
    this.advance(1);
  }

  /** Sets off for the light of a place, from what it is now. */
  headFor(bay: string | null): void {
    this.bay = bay;
    this.way = { from: this.share, to: bay === null ? 0 : 1 };
    this.wallWays = [...this.walls()].map(([anchor, wall]) => {
      const to = this.placeOf(anchor, wall);
      // Nobody sees a dark wall change.
      return { wall, from: wall.open === 0 ? to : wall.behind, to };
    });
    this.advance(0);
  }

  /** @param progress How much of its way the camera has come, from 0 to 1. */
  advance(progress: number): void {
    const between = ({ from, to }: { from: number; to: number }) => from + (to - from) * progress;
    this.share = between(this.way);
    for (const way of this.wallWays) {
      way.wall.behind = between(way);
    }
  }

  /** Gives a wall that comes later than the others its place. */
  place(bay: string, wall: LightWall): void {
    wall.behind = this.placeOf(bay, wall);
  }

  /**
   * Where a wall belongs: back behind the car of the visitor, and forward in the hall. The wall of a car that the visitor
   * leaves for another one goes dark, and stays as it is meanwhile: coming forward, it would shine up first.
   */
  private placeOf(anchor: string, wall: LightWall): number {
    if (anchor === this.bay) {
      return 1;
    }
    return this.bay === null || wall.open === 0 ? 0 : wall.behind;
  }
}
