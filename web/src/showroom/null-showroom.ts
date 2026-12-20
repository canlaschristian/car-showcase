import { BayCar, Destination, EngineEvents, Quality, ShowroomEngine } from './contract';
import { Emitter } from './events';

/**
 * An engine that draws nothing. Component tests use it, and so do devices without WebGL 2. Nobody then needs
 * a special case for "there is no 3D".
 */
export class NullShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();

  load(cars: readonly BayCar[]): Promise<void> {
    void cars;
    return Promise.resolve();
  }

  /** There is no way to travel, so it is there at once. */
  goTo(destination: Destination): void {
    this.events.emit('departed', destination);
    if (destination.at === 'hall') {
      this.events.emit('hallPosition', destination.position);
    }
    this.events.emit('arrived', destination);
  }

  skipOpening(): void {
    // There is no opening to skip.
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
