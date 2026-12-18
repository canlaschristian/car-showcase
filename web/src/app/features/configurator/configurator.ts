import { Component, computed, effect, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { of, switchMap } from 'rxjs';
import { NotFound } from '../../core/not-found';
import { LatestCar } from '../../data/catalogue-repository';
import { CatalogueStore } from '../../data/catalogue-store';
import { PAGE_COMMIT } from '../../data/page-commit';
import { FigurePipe } from '../../ui/figure-pipe';
import { PricePipe } from '../../ui/price-pipe';

const untilThen = 'Until then you see the prices of the last update.';
const instead = 'You see the prices of the last update.';

const words: Record<LatestCar['state'], string> = {
  asking: 'Asking for the prices of today.',
  waking: `API and database are waking up, which can take a minute. ${untilThen}`,
  'database-waking': `The API is awake, its database is still waking up. ${untilThen}`,
  unreachable: `The API cannot be reached. Trying again. ${untilThen}`,
  here: 'These are the prices of today.',
  'used-up': `The free database has used up this month’s time. ${instead}`,
  'gave-up': `The API did not answer. ${instead}`,
  gone: '',
};

/** Figures and options of one car. Choosing between them follows in milestone 7. */
@Component({
  selector: 'app-configurator',
  imports: [RouterLink, NotFound, FigurePipe, PricePipe],
  templateUrl: './configurator.html',
  styleUrl: './configurator.css',
})
export class Configurator {
  protected readonly catalogue = inject(CatalogueStore);
  private readonly pageCommit = inject(PAGE_COMMIT);
  private readonly title = inject(Title);

  /** From the address. */
  readonly slug = input.required<string>();

  private readonly known = computed(() => this.catalogue.find(this.slug()));
  protected readonly neighbours = computed(() => this.catalogue.neighbours(this.slug()));

  /** Only a car that exists is worth waking the API for. */
  private readonly question = computed(() => (this.known() ? this.slug() : null));
  private readonly latest = toSignal<LatestCar, LatestCar>(
    toObservable(this.question).pipe(
      switchMap((slug) =>
        slug === null ? of<LatestCar>({ state: 'asking' }) : this.catalogue.refresh(slug),
      ),
    ),
    { initialValue: { state: 'asking' } },
  );

  protected readonly car = computed(() =>
    this.latest().state === 'gone' ? undefined : this.known(),
  );

  protected readonly news = computed(() => words[this.latest().state]);

  /** A deploy or a roll back can change only one of the two. Then both have to be visible. */
  protected readonly otherCommit = computed(() => {
    const latest = this.latest();
    return latest.state === 'here' && latest.apiCommit !== this.pageCommit
      ? latest.apiCommit
      : null;
  });

  /** Figures can come from several pages, but mostly they share one. */
  protected readonly sources = computed(() => {
    const addresses = new Set(this.car()?.specs.map(({ sourceUrl }) => sourceUrl));
    return [...addresses].map((url) => ({
      url,
      name: new URL(url).hostname.replace(/^www\./, ''),
    }));
  });

  constructor() {
    effect(() => {
      const card = this.car()?.card;
      this.title.setTitle(card ? `${card.make} ${card.model} · Longhall` : 'Longhall');
    });
  }
}
