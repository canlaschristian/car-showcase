import { Component, computed, inject } from '@angular/core';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';
import { Dial, DialStop } from '../ui/dial';

/** The dial with the cars of the showroom at their bays, and its needle where the visitor is. */
@Component({
  selector: 'app-hall-dial',
  imports: [Dial],
  template: `<app-dial [stops]="stops()" [position]="scene.hallPosition()" />`,
})
export class HallDial {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);

  protected readonly stops = computed<DialStop[]>(() =>
    this.catalogue.bays().map(({ sequence, car }) => ({
      label: `${car.make} ${car.model}`,
      position: sequence,
      link: ['/cars', car.slug],
    })),
  );
}
