import { Component, inject } from '@angular/core';
import { AtTheCar } from './at-the-car';
import { OptionGroup } from './option-group';

/** All options of a car, in the parts of the page. An upright phone shows only the part whose tab is open. */
@Component({
  selector: 'app-car-options',
  imports: [OptionGroup],
  template: `
    <!-- On the screen its name stands in the bar on top. -->
    @if (at.car()?.card; as card) {
      <h1 class="for-screen-readers">Configure the {{ card.make }} {{ card.model }}</h1>
    }
    @for (part of at.parts(); track part.code) {
      <div
        role="group"
        [class]="part.code"
        [class.open]="part.code === at.part()"
        [attr.aria-label]="part.label"
      >
        @for (group of part.groups; track group.code) {
          <app-option-group [group]="group" [class.half]="group.control === 'toggle'" />
        }
      </div>
    }
  `,
  styleUrl: './car-options.scss',
})
export class CarOptions {
  protected readonly at = inject(AtTheCar);
}
