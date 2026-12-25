import { BayCar, Destination, EngineEvents, Quality, ShowroomEngine } from './contract';
import { Emitter } from './events';

/** The number of a car's bay, such as 3 for Bay_03. Where a car has left, its bay stays empty. */
const bayOf = ({ anchor }: BayCar): number => Number(anchor.replace('Bay_', ''));

/**
 * An engine that draws nothing. Component tests use it, and so do devices without WebGL 2 and those where the other
 * engine cannot start or has lost the graphics card. Nobody then needs a special case for "there is no 3D".
 */
export class NullShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();
  private cars: readonly BayCar[] = [];
  private place: Destination | null = null;
  /** Whether somebody knows by now that there is nothing to wait for. */
  private said = false;

  load(cars: readonly BayCar[]): Promise<void> {
    this.cars = cars;
    this.point();
    return Promise.resolve();
  }

  /** There is no way to travel, so it is there at once. */
  goTo(destination: Destination): void {
    this.place = destination;
    if (!this.said) {
      this.said = true;
      this.events.emit('waiting', false);
    }
    this.events.emit('departed', destination);
    this.point();
    this.events.emit('arrived', destination);
  }

  /** The dial shows where the visitor is, also without a hall to walk through. */
  private point(): void {
    if (this.place?.at === 'hall') {
      this.events.emit('hallPosition', this.place.position);
    } else if (this.place && 'slug' in this.place) {
      const { slug } = this.place;
      const car = this.cars.find((car) => car.slug === slug);
      if (car) {
        this.events.emit('hallPosition', bayOf(car));
      }
    }
  }

  skipOpening(): void {
    // There is no opening to skip.
  }

  /** The page says before which car the visitor stands, so there is something to walk along. */
  walkBy(step: 1 | -1): void {
    if (this.place?.at !== 'hall') {
      return;
    }
    const last = Math.max(0, ...this.cars.map(bayOf));
    const position = Math.min(last, Math.max(0, Math.round(this.place.position) + step));
    if (position !== this.place.position) {
      this.place = { at: 'hall', position };
      this.point();
    }
  }

  turnBy(): void {
    // There is no car to turn.
  }

  zoomBy(): void {
    // There is no lens to zoom.
  }

  applyEffects(): void {
    // There is no car to change.
  }

  setCoveredArea(): void {
    // There is no picture to shift.
  }

  setMoveStyle(): void {
    // There is no camera to move.
  }

  setLightWalls(): void {
    // There is no wall to light.
  }

  setQuality(level: Quality | 'auto'): void {
    this.events.emit(
      'quality',
      level === 'auto' ? { level: 'high', reason: 'start' } : { level, reason: 'visitor' },
    );
  }

  on<K extends keyof EngineEvents>(
    type: K,
    listener: (event: EngineEvents[K]) => void,
  ): () => void {
    return this.events.on(type, listener);
  }

  dispose(): void {
    this.events.clear();
  }
}
