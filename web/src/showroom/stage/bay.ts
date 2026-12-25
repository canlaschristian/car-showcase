import { Box3, Object3D } from 'three';
import { CarModel } from '../cars/car-model';
import { BayCar, Destination, OptionEffect } from '../contract';
import { AccentLight } from './accent-light';
import { Hall } from './hall';
import { LightWall } from './light-wall';

/** A light wall that stands behind a car. */
export interface StandingWall {
  /** The name of its bay. */
  anchor: string;
  wall: LightWall;
  /** The name of the car that it shows. */
  text: string;
  /** So many pictures still pass before its time counts. */
  waits: number;
}

/** A bay of the hall: what stands in it, and what is on its way there. */
export class Bay {
  /** The light model of its car. */
  far: CarModel | null = null;
  /** The detailed one, hero or lite as the level says, which takes the place of the light one once it has come. */
  detailed: CarModel | null = null;
  /** The box of the car that it shows, in the scene. */
  box: Box3 | null = null;
  wall: StandingWall | null = null;
  /** The accent light on the floor around the car. */
  accent: AccentLight | null = null;
  /** The folder of the car that casts the shadows in it. */
  shadowsOf: string | null = null;
  /** Whether its light model has come, or does not come. */
  here = false;
  /** Whether its car still gets its shadows and its picture of light. */
  settling = false;
  /** The last work for it. The next waits for it, so that no file is fetched twice. */
  work: Promise<void> = Promise.resolve();
  /** Gives up the detailed model that is on its way. Empty while none is. */
  coming: AbortController | null = null;

  /** @param anchor The name of its point in the hall, such as "Bay_01". */
  constructor(readonly anchor: string) {}

  /** Its models. The light one is hidden while the detailed one is there. */
  get models(): readonly CarModel[] {
    return [this.far, this.detailed].filter((model) => model !== null);
  }

  /** The model that the visitor sees. */
  get shown(): CarModel | null {
    return this.detailed ?? this.far;
  }
}

/** The hall once it is there, with its bays, the cars that the page wants in them, and the options of these cars. */
export class Bays {
  /** Empty until the hall is loaded, and again once the page has closed. */
  hall: Hall | null = null;
  /** The cars that the page asked for last. */
  cars: readonly BayCar[] = [];
  /** The bays in which a car stands, in the order in which the first cars came. */
  readonly parked: Bay[] = [];
  /** The light walls, in the order in which they went up. */
  readonly walls: StandingWall[] = [];
  private readonly byName = new Map<string, Bay>();
  /** What the page chose for each car last, by its slug. */
  private readonly chosen = new Map<string, readonly OptionEffect[]>();

  /** Every bay that somebody has asked for. */
  get all(): Iterable<Bay> {
    return this.byName.values();
  }

  /** The bay of this name. A car can be on its way there before the hall is. */
  named(anchor: string): Bay {
    let bay = this.byName.get(anchor);
    if (!bay) {
      bay = new Bay(anchor);
      this.byName.set(anchor, bay);
    }
    return bay;
  }

  /** The point of a bay. Empty without a hall, and for a bay that the hall does not have, which it then reports. */
  point(anchor: string): Object3D | null {
    return this.hall?.anchor(anchor) ?? null;
  }

  /** The point of the light wall behind a car. Empty as the point of a bay is. */
  wallPoint(anchor: string): Object3D | null {
    return this.hall?.anchor(wallPointOf(anchor)) ?? null;
  }

  /** Where a bay is on the dial: 1 is the first one. Empty for a bay that the hall does not have. */
  positionOf(anchor: string | null): number | null {
    const index = this.hall?.bays.findIndex((bay) => bay.anchor === anchor) ?? -1;
    return index < 0 ? null : index + 1;
  }

  /** The name of the bay in front of a visitor who is at a car. Empty everywhere else, and for a car that is not here. */
  anchorAt(place: Destination | null): string | null {
    const slug = place?.at === 'car' || place?.at === 'configure' ? place.slug : null;
    return this.cars.find((car) => car.slug === slug)?.anchor ?? null;
  }

  /** The page has chosen options for a car, which may not be in the hall yet. */
  choose(slug: string, effects: readonly OptionEffect[]): void {
    this.chosen.set(slug, effects);
  }

  /** What the options of a car change: those that the page chose last, and until then those that came with it. */
  effectsOf({ slug, effects }: BayCar): readonly OptionEffect[] {
    return this.chosen.get(slug) ?? effects;
  }

  /** Whether these cars stand in the hall as they will stay: with their shadows and in the light of their bays. */
  stand(cars: readonly BayCar[]): boolean {
    return cars.every(({ anchor }) => {
      const { here, settling } = this.named(anchor);
      return here && !settling;
    });
  }

  /** Nothing stands in the hall any more. */
  clear(): void {
    this.byName.clear();
    this.parked.length = 0;
    this.walls.length = 0;
  }
}

/** The point of the light wall behind a car: Wall_Bay_01 belongs to the bay Bay_01 (section 3.3 of PLAN.md). */
export const wallPointOf = (bay: string) => bay.replace('Bay_', 'Wall_Bay_');
