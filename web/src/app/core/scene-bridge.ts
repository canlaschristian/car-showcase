import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { BayCar, ShowroomEngine } from '../../showroom/contract';
import { CatalogueStore } from '../data/catalogue-store';
import { effectsOf } from '../data/chosen-effects';
import { SceneStore } from '../data/scene-store';

/**
 * The only class that talks to the 3D engine. It turns state into commands, and the engine's events into state.
 * What the visitor chooses for a car follows with the BuildStore in milestone 7.
 */
@Injectable({ providedIn: 'root' })
export class SceneBridge {
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly engine = signal<ShowroomEngine | null>(null);

  /** Empty until the catalogue has come. */
  private readonly cars = computed<readonly BayCar[] | null>(() => {
    const triedText = this.scene.triedWallText();
    return this.catalogue.state() === 'ready'
      ? this.catalogue.bays().map(({ anchor, car }) => {
          const options = this.catalogue.find(car.slug);
          return {
            anchor,
            slug: car.slug,
            assetFolder: car.assetFolder,
            wallText: triedText?.slug === car.slug ? triedText.text : car.wallText,
            // Until somebody chooses, a car shows its default options.
            effects: options ? effectsOf(options) : [],
          };
        })
      : null;
  });

  constructor() {
    effect(() => {
      const engine = this.engine();
      const to = this.scene.destination();
      if (engine && to) {
        untracked(() => engine.goTo(to));
      }
    });
    effect(() => {
      const engine = this.engine();
      const cars = this.cars();
      // After "Try again" the same call fetches only what is still missing.
      this.scene.attempts();
      if (engine && cars) {
        untracked(() => void engine.load(cars));
      }
    });
    effect(() => {
      const engine = this.engine();
      const tried = this.scene.tried();
      if (engine && tried) {
        untracked(() => engine.applyEffects(tried.slug, tried.effects));
      }
    });
    effect(() => {
      const engine = this.engine();
      const lit = this.scene.wallsLit();
      if (engine && lit !== null) {
        untracked(() => engine.setLightWalls(lit));
      }
    });
    effect(() => {
      const engine = this.engine();
      const level = this.scene.chosenQuality();
      if (engine && level) {
        untracked(() => engine.setQuality(level));
      }
    });
  }

  attach(engine: ShowroomEngine): void {
    engine.on('progress', (progress) => this.scene.progress.set(progress));
    engine.on('departed', () => this.scene.arrived.set(null));
    engine.on('arrived', (place) => {
      this.scene.arrived.set(place);
      this.scene.ready.set(true);
    });
    engine.on('hallPosition', (position) => this.scene.hallPosition.set(position));
    engine.on('quality', ({ level }) => this.scene.quality.set(level));
    engine.on('problem', (problem) => this.scene.report(problem));
    engine.on('measured', (second) => this.scene.measured.set(second));
    this.engine.set(engine);
  }

  /** The engine is about to end, so it gets no command any more. */
  detach(): void {
    this.engine.set(null);
  }
}
