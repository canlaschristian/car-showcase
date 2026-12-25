import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogueStore } from '../data/catalogue-store';
import { inWords } from '../ui/in-words';
import { CarList } from './car-list';

/**
 * What a visitor sees at an address with nothing behind it, and in the place of a car or a saved build that does not
 * exist. The page that uses it says in the heading what is missing. The cars of the showroom are the way on.
 */
@Component({
  selector: 'app-not-found',
  imports: [RouterLink, CarList],
  host: { '[class.coming]': 'coming()' },
  template: `
    <h1 class="page-title"><ng-content>There is nothing at this address</ng-content></h1>
    <!-- Nothing below the heading until it is known how many cars there are, or they would push it away. -->
    @if (!coming()) {
      @if (count() > 0) {
        <p>{{ intro() }}</p>
        <nav aria-label="Cars in the hall"><app-car-list [without]="without()" /></nav>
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

  protected readonly count = computed(
    () => this.catalogue.cars().filter(({ card }) => card.slug !== this.without()).length,
  );
  protected readonly intro = computed(() =>
    this.count() === 1 ? 'This car is here:' : `These ${inWords(this.count())} cars are here:`,
  );
}
