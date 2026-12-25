import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CreditDto } from '../../data/api/models';
import { CatalogueStore } from '../../data/catalogue-store';

/**
 * Who made the models of the showroom (section 3.2 of PLAN.md): for each, its car, its title, its author, a link to
 * its page, its licence with a link, and what this project changed. It reads them from the catalogue file, so it
 * never waits for the database.
 */
@Component({
  selector: 'app-credits',
  imports: [RouterLink],
  templateUrl: './credits.html',
  styleUrls: ['../../ui/page-to-read.css', './credits.css'],
})
export class Credits {
  private readonly catalogue = inject(CatalogueStore);

  protected readonly coming = computed(() => this.catalogue.state() === 'loading');

  /** The models of the cars in the hall. */
  protected readonly cars = computed(() =>
    this.catalogue.credits().flatMap((credit) => {
      const car = this.carOf(credit);
      return car
        ? [{ ...credit, slug: car.slug, car: `${car.make} ${car.model}, ${car.year}` }]
        : [];
    }),
  );

  /** What is no car of the hall, such as a font, or a model that stands in for cars without one of their own. */
  protected readonly others = computed(() =>
    this.catalogue
      .credits()
      .filter((credit) => !this.carOf(credit))
      .map((credit) => ({
        ...credit,
        site: new URL(credit.sourceUrl).hostname.replace(/^www\./, ''),
      })),
  );

  private carOf({ carSlug }: CreditDto) {
    return carSlug ? this.catalogue.find(carSlug)?.card : undefined;
  }
}
