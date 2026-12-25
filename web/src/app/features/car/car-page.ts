import { Component, computed, DestroyRef, effect, inject, input } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { keyForThePage } from '../../core/keys';
import { NotFound } from '../../core/not-found';
import { WayUp } from '../../core/way-up';
import { CatalogueStore } from '../../data/catalogue-store';
import { SceneStore } from '../../data/scene-store';
import { firstViewOf } from '../../data/views';
import { FigurePipe } from '../../ui/figure-pipe';
import { RollingCounter } from '../../ui/rolling-counter';

/**
 * A car in the hall (section 1.1 of PLAN.md). The camera stops at it in its first view, and a card shows the maker,
 * the power counting up, three figures and Configure, with the neighbouring cars and the way back to the hall.
 */
@Component({
  selector: 'app-car-page',
  imports: [RouterLink, NotFound, FigurePipe, RollingCounter, Covers],
  templateUrl: './car-page.html',
  styleUrl: './car-page.css',
  host: { '(window:keydown.escape)': 'escape($event)' },
})
export class CarPage {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly wayUp = inject(WayUp);

  /** From the address. */
  readonly slug = input.required<string>();

  protected readonly car = computed(() => this.catalogue.find(this.slug()));
  protected readonly power = computed(() =>
    this.car()?.card.headline.find(({ key }) => key === 'power'),
  );
  /** The other figures of the card, as the database marks them. */
  protected readonly figures = computed(
    () => this.car()?.card.headline.filter(({ key }) => key !== 'power') ?? [],
  );
  protected readonly ready = computed(() => this.catalogue.state() === 'ready');

  constructor() {
    const title = inject(Title);
    effect(() => {
      const car = this.car();
      const view = car && firstViewOf(car);
      this.scene.destination.set(car && view ? { at: 'car', slug: car.card.slug, view } : null);
      this.scene.placeComes.set(this.catalogue.state() === 'loading');
      const name = car ? `${car.card.make} ${car.card.model}` : this.ready() && 'No such car';
      title.setTitle(name ? `${name} · Longhall` : 'Longhall');
    });
    inject(DestroyRef).onDestroy(() => {
      this.scene.destination.set(null);
      this.scene.placeComes.set(false);
    });
  }

  /** Escape leads up, to the hall. */
  protected escape(event: Event): void {
    if (keyForThePage(event as KeyboardEvent)) {
      event.preventDefault();
      this.wayUp.go('/hall');
    }
  }
}
