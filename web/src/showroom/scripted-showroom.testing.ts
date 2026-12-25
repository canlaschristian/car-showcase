import {
  BayCar,
  CoveredArea,
  Destination,
  EngineEvents,
  FileSizes,
  OptionEffect,
  Quality,
  ShowroomEngine,
  Turned,
} from './contract';
import { Emitter } from './events';

/**
 * An engine for the tests of the Angular side. It writes down what it is told, and it says only what a test
 * lets it say. So a test decides when a download ends or fails.
 */
export class ScriptedShowroom implements ShowroomEngine {
  /** Every command in the order of its arrival, in a few words. */
  readonly told: string[] = [];
  /** The cars of the last call of load, with everything that came with them. */
  loaded: readonly BayCar[] = [];
  /** How large the files are, as the last call of load said. */
  sizes: FileSizes | undefined;
  /** What was chosen for each car last, by its slug. */
  readonly chosen = new Map<string, readonly OptionEffect[]>();
  private readonly events = new Emitter<EngineEvents>();

  load(cars: readonly BayCar[], sizes?: FileSizes): Promise<void> {
    this.loaded = cars;
    this.sizes = sizes;
    this.told.push(`load ${cars.map(({ anchor, slug }) => `${slug} at ${anchor}`).join(', ')}`);
    return Promise.resolve();
  }

  goTo(destination: Destination, how: 'fly' | 'cut' = 'fly'): void {
    const place =
      destination.at === 'hall'
        ? `hall ${destination.position}`
        : destination.at === 'entrance'
          ? 'entrance'
          : `${destination.at} ${destination.slug} ${destination.view.code}${asTurned(destination.turned)}`;
    this.told.push(`go to ${place}${how === 'cut' ? ', cut' : ''}`);
  }

  skipOpening(): void {
    this.told.push('skip the opening');
  }

  walkBy(step: 1 | -1): void {
    this.told.push(`walk ${step}`);
  }

  turnBy(right: number, up: number): void {
    this.told.push(`turn ${right} right, ${up} up`);
  }

  zoomBy(notches: number): void {
    this.told.push(`zoom ${notches}`);
  }

  applyEffects(slug: string, effects: readonly OptionEffect[]): void {
    this.chosen.set(slug, effects);
    this.told.push(`change ${slug}`);
  }

  setCoveredArea({ top, right, bottom }: CoveredArea): void {
    this.told.push(`cover ${top} top, ${right} right, ${bottom} bottom`);
  }

  setQuality(level: Quality | 'auto'): void {
    this.told.push(`quality ${level}`);
  }

  setMoveStyle(how: 'fly' | 'cut'): void {
    this.told.push(`moves ${how}`);
  }

  setLightWalls(lit: boolean): void {
    this.told.push(lit ? 'light the walls' : 'fade the walls down');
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

const asTurned = (turned?: Turned) =>
  turned ? `, turned to ${turned.azimuthDeg}° ${turned.elevationDeg}° ${turned.zoom}` : '';
