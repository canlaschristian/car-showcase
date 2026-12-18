import { BayCar, Destination, EngineEvents, Quality, ShowroomEngine } from './contract';
import { Emitter } from './events';

/**
 * An engine for the tests of the Angular side. It writes down what it is told, and it says only what a test
 * lets it say. So a test decides when a download ends or fails.
 */
export class ScriptedShowroom implements ShowroomEngine {
  /** Every command in the order of its arrival, in a few words. */
  readonly told: string[] = [];
  private readonly events = new Emitter<EngineEvents>();

  load(cars: readonly BayCar[]): Promise<void> {
    this.told.push(`load ${cars.map(({ anchor, slug }) => `${slug} at ${anchor}`).join(', ')}`);
    return Promise.resolve();
  }

  goTo(destination: Destination): void {
    this.told.push(
      destination.at === 'hall' ? `go to hall ${destination.position}` : `go to ${destination.at}`,
    );
  }

  skipOpening(): void {
    this.told.push('skip the opening');
  }

  applyEffects(slug: string): void {
    this.told.push(`change ${slug}`);
  }

  setCoveredArea(): void {
    this.told.push('cover');
  }

  setQuality(level: Quality | 'auto'): void {
    this.told.push(`quality ${level}`);
  }

  on<K extends keyof EngineEvents>(
    type: K,
    listener: (event: EngineEvents[K]) => void,
  ): () => void {
    return this.events.on(type, listener);
  }

  dispose(): void {
    this.told.push('dispose');
    this.events.clear();
  }

  /** The test speaks for the engine. */
  say<K extends keyof EngineEvents>(type: K, event: EngineEvents[K]): void {
    this.events.emit(type, event);
  }
}
