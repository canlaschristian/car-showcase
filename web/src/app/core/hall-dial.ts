import { Component, computed, inject } from '@angular/core';
import { hallPositionOf } from '../data/bays';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';
import { Dial, DialStop } from '../ui/dial';

/** The dial with the cars of the showroom at their bays, and its mark where the visitor is. */
@Component({
  selector: 'app-hall-dial',
  imports: [Dial],
  template: `
    @if (stops().length > 0) {
      <app-dial [stops]="stops()" [position]="scene.hallPosition()" (walk)="scene.walk($event)" />
    }
  `,
})
export class HallDial {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);

  protected readonly stops = computed<DialStop[]>(() =>
    this.catalogue.bays().map((bay) => ({
      make: bay.car.make,
      model: bay.car.model,
      year: bay.car.year,
      position: hallPositionOf(bay),
      link: ['/cars', bay.car.slug],
    })),
  );
}
