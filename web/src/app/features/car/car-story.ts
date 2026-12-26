import { Component, computed, inject, input } from '@angular/core';
import { CarDto } from '../../data/api/models';
import { CatalogueStore } from '../../data/catalogue-store';
import { FigurePipe, otherUnit } from '../../ui/figure-pipe';
import { OptionGroup } from './option-group';

/** What the page tells about a car: its story, its figures and where they come from, and its paints to try. */
@Component({
  selector: 'app-car-story',
  imports: [FigurePipe, OptionGroup],
  templateUrl: './car-story.html',
  styleUrl: './car-story.scss',
})
export class CarStory {
  private readonly catalogue = inject(CatalogueStore);

  readonly car = input.required<CarDto>();

  protected readonly otherUnit = otherUnit;
  /** The group with which most people begin stands first in the database. */
  protected readonly first = computed(() => this.car().optionGroups.slice(0, 1));
  /** The figures that the database does not mark as the ones to show large. */
  protected readonly rows = computed(() => {
    const { card, specs } = this.car();
    return specs.filter(({ key }) => !card.headline.some((large) => large.key === key));
  });
  /** Figures can come from several pages, but mostly they share one. */
  protected readonly sources = computed(() => {
    const addresses = new Set(this.car().specs.map(({ sourceUrl }) => sourceUrl));
    return [...addresses].map((url) => ({
      url,
      name: new URL(url).hostname.replace(/^www\./, ''),
    }));
  });
  protected readonly models = computed(() =>
    this.catalogue
      .credits()
      .filter(({ carSlug }) => carSlug === this.car().card.slug)
      .map((credit) => ({ ...credit, licence: credit.licence.replaceAll('-', ' ') })),
  );
}
