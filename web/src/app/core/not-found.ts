import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CarCardDto } from '../data/api/models';
import { CatalogueStore } from '../data/catalogue-store';
import { figureText } from '../ui/figure-pipe';
import { PricePipe } from '../ui/price-pipe';

const NUMBERS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** What tells the cars apart in one line: "1975 · 260 PS · 5.5 s to 100". */
const inShort = ({ year, headline }: CarCardDto): string => {
  const figure = (key: string, after = '') =>
    headline.filter((figure) => figure.key === key).map((figure) => figureText(figure) + after);
  return [year, ...figure('power'), ...figure('zero-to-100', ' to\u00a0100')].join(' · ');
};

/**
 * What a visitor sees at an address with nothing behind it, and in the place of a car or a saved build that does not
 * exist. The page that uses it says in the heading what is missing. The cars of the showroom are the way on.
 */
@Component({
  selector: 'app-not-found',
  imports: [RouterLink, PricePipe],
  host: { '[class.coming]': 'coming()' },
  template: `
    <h1 class="page-title"><ng-content>There is nothing at this address</ng-content></h1>
    <!-- Nothing below the heading until it is known how many cars there are, or they would push it away. -->
    @if (!coming()) {
      @if (cars().length > 0) {
        <p>{{ intro() }}</p>
        <nav aria-label="Cars in the hall">
          <ul>
            @for (car of cars(); track car.slug) {
              <li>
                <a [routerLink]="['/cars', car.slug]">
                  <img alt="" width="1600" height="1200" [src]="'/stills/' + car.slug + '.webp'" />
                  <strong>{{ car.make }} {{ car.model }}</strong
                  >&ngsp; <span class="figures">{{ car.figures }}</span>&ngsp;
                  <span class="price">{{ car.basePrice | price }}</span>
                </a>
              </li>
            }
          </ul>
        </nav>
      }
      <a class="button main" routerLink="/hall">Go to the hall</a>
    }
  `,
  styleUrl: './not-found.css',
})
export class NotFound {
  private readonly catalogue = inject(CatalogueStore);

  /** A car that the file of this page still has, although it has left the showroom since. */
  readonly without = input('');

  protected readonly coming = computed(() => this.catalogue.state() === 'loading');

  protected readonly cars = computed(() =>
    this.catalogue
      .cars()
      .filter(({ card }) => card.slug !== this.without())
      .map(({ card }) => ({ ...card, figures: inShort(card) })),
  );

  protected readonly intro = computed(() => {
    const { length } = this.cars();
    return length === 1
      ? 'This car is here:'
      : `These ${NUMBERS[length - 2] ?? length} cars are here:`;
  });
}
