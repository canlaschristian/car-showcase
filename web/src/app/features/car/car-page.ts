import { Component, computed, DestroyRef, effect, inject, input } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { HallDial } from '../../core/hall-dial';
import { CAR_STEPS, keyForThePage } from '../../core/keys';
import { NotFound } from '../../core/not-found';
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
  imports: [RouterLink, NotFound, FigurePipe, RollingCounter, HallDial, Covers],
  templateUrl: './car-page.html',
  styleUrl: './car-page.css',
  host: { '(window:keydown)': 'key($event)' },
})
export class CarPage {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly router = inject(Router);

  /** From the address. */
  readonly slug = input.required<string>();

  protected readonly car = computed(() => this.catalogue.find(this.slug()));
  protected readonly neighbours = computed(() => this.catalogue.neighbours(this.slug()));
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

  /** The arrows lead to the neighbouring car, and Escape back to the hall. */
  protected key(event: KeyboardEvent): void {
    if (!keyForThePage(event)) {
      return;
    }
    const step = CAR_STEPS[event.key];
    if (step) {
      const { previous, next } = this.neighbours();
      const to = step === 1 ? next : previous;
      event.preventDefault();
      if (to) {
        void this.router.navigate(['/cars', to.card.slug]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      void this.router.navigateByUrl('/hall');
    }
  }
}
