import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogueStore } from '../../data/catalogue-store';

/**
 * Who made the models of the showroom (section 3.2 of PLAN.md): for each, its title, its car, its author, a link to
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

  protected readonly models = computed(() =>
    this.catalogue.credits().map((credit) => {
      // A model that stands in for cars without one of their own names no car.
      const car = credit.carSlug ? this.catalogue.find(credit.carSlug)?.card : undefined;
      return {
        credit,
        car: car ? `${car.make} ${car.model}` : null,
        site: new URL(credit.sourceUrl).hostname.replace(/^www\./, ''),
        licence: credit.licence.replaceAll('-', ' '),
      };
    }),
  );
}
