import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { WALKS_IN_LATER } from '../../core/page-focus';
import { hallPositionOf } from '../../data/bays';
import { CarCardDto } from '../../data/api/models';
import { CatalogueStore } from '../../data/catalogue-store';
import { SceneStore } from '../../data/scene-store';
import { yearAndPower } from '../../ui/in-short';
import { inWordsFirst } from '../../ui/in-words';
import { PricePipe } from '../../ui/price-pipe';

/** Where no car stands: what the card says, and the step that leads to one. */
interface OnTheWay {
  title: string;
  line: string;
  way: string;
  by: 1 | -1;
}

const called = ({ make, model, year }: CarCardDto) => `the ${make} ${model} of ${year}`;

/** The card on the floor of the hall: which car the visitor stands before, and one button that leads to it. */
@Component({
  selector: 'app-nearest-car',
  imports: [RouterLink, PricePipe],
  template: `
    @if (car(); as car) {
      <article>
        <div>
          <h2>{{ car.make }} {{ car.model }}</h2>
          <p>{{ figures() }} · from {{ car.basePrice | price }}</p>
        </div>
        <a
          #way
          class="button main"
          [routerLink]="['/cars', car.slug]"
          [attr.aria-label]="'See the car: ' + car.make + ' ' + car.model"
          >See the car</a
        >
      </article>
    } @else if (onTheWay()) {
      @let on = onTheWay()!;
      <article>
        <div>
          <h2>{{ on.title }}</h2>
          <p>{{ on.line }}</p>
        </div>
        <button #way type="button" class="button main" (click)="scene.walk(on.by)">
          {{ on.way }}
        </button>
      </article>
    }
  `,
  styleUrl: './nearest-car.scss',
})
export class NearestCar {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly way = viewChild<ElementRef<HTMLElement>>('way');

  /** The stop to which the visitor is nearest: 0 is the doorway. */
  private readonly stop = computed(() => Math.round(this.scene.hallPosition()));

  protected readonly car = computed(
    () => this.catalogue.bays().find((bay) => hallPositionOf(bay) === this.stop())?.car,
  );
  protected readonly figures = computed(() => {
    const car = this.car();
    return car ? yearAndPower(car) : '';
  });

  protected readonly onTheWay = computed((): OnTheWay | null => {
    const bays = this.catalogue.bays();
    const stop = this.stop();
    if (bays.length === 0) {
      return null;
    }
    if (stop <= 0) {
      const cars = bays.length === 1 ? 'car is' : 'cars are';
      return {
        title: `${inWordsFirst(bays.length)} ${cars} waiting`,
        line: this.scene.stepAhead() ? WALKS_IN_LATER : `The first is ${called(bays[0].car)}`,
        way: 'Walk in',
        by: 1,
      };
    }
    const title = 'This bay is empty';
    const next = bays.find((bay) => hallPositionOf(bay) > stop);
    return next
      ? { title, line: `The next car is ${called(next.car)}`, way: 'Walk on', by: 1 }
      : { title, line: `The last car is ${called(bays.at(-1)!.car)}`, way: 'Walk back', by: -1 };
  });

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      // This runs before one way on takes the place of another, and the focus would go with the old one.
      this.car();
      this.onTheWay();
      const { activeElement } = document;
      if (activeElement && activeElement === untracked(this.way)?.nativeElement) {
        afterNextRender(() => this.way()?.nativeElement.focus({ preventScroll: true }), {
          injector,
        });
      }
    });
  }
}
