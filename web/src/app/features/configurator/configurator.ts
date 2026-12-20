import { Component, computed, DestroyRef, effect, inject, input } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { CAR_STEPS, keyForThePage } from '../../core/keys';
import { NotFound } from '../../core/not-found';
import { CatalogueStore } from '../../data/catalogue-store';
import { SceneStore } from '../../data/scene-store';
import { viewOf } from '../../data/views';

/**
 * The configurator of a car. Until milestone 7 brings the options and the price, it shows only the views of the
 * car, the neighbouring cars in the same view and the way back to the car (section 1.1 of PLAN.md). The view is
 * in the address, and changing it adds no step to the history (section 2.3).
 */
@Component({
  selector: 'app-configurator',
  imports: [RouterLink, NotFound, Covers],
  templateUrl: './configurator.html',
  styleUrl: './configurator.css',
  host: { '(window:keydown)': 'key($event)' },
})
export class Configurator {
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** From the address. */
  readonly slug = input.required<string>();
  /** The view from the address, as "?v=side". */
  readonly v = input<string>();

  protected readonly car = computed(() => this.catalogue.find(this.slug()));
  protected readonly neighbours = computed(() => this.catalogue.neighbours(this.slug()));
  /** In the order of the database, which is the order of the keys 1 to 5. */
  protected readonly views = computed(() => this.car()?.views ?? []);
  /** The view of the address, or the first one when the address names none that the car has. */
  protected readonly view = computed(
    () => this.views().find(({ code }) => code === this.v()) ?? this.views()[0],
  );
  protected readonly ready = computed(() => this.catalogue.state() === 'ready');

  constructor() {
    const title = inject(Title);
    effect(() => {
      const car = this.car();
      const view = car && this.view() && viewOf(car, this.view()!.code);
      this.scene.destination.set(
        car && view ? { at: 'configure', slug: car.card.slug, view } : null,
      );
      title.setTitle(
        car ? `Configure the ${car.card.make} ${car.card.model} · Longhall` : 'Longhall',
      );
    });
    inject(DestroyRef).onDestroy(() => this.scene.destination.set(null));
  }

  /**
   * Shows a view. The view that is shown already goes back to how it was before the visitor turned it: the
   * address stays the same, so the router does nothing, and the press is counted instead.
   */
  protected choose(code: string): void {
    if (code === this.view()?.code) {
      this.scene.viewPresses.update((presses) => presses + 1);
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { v: code },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** The keys 1 to 5 show the views, the arrows open the neighbouring car, and Escape goes back to the car. */
  protected key(event: KeyboardEvent): void {
    if (!keyForThePage(event)) {
      return;
    }
    const chosen = /^[1-9]$/.test(event.key) ? this.views()[Number(event.key) - 1] : undefined;
    const step = CAR_STEPS[event.key];
    if (chosen) {
      event.preventDefault();
      this.choose(chosen.code);
    } else if (step) {
      const { previous, next } = this.neighbours();
      const to = step === 1 ? next : previous;
      event.preventDefault();
      if (to) {
        void this.router.navigate(['/cars', to.card.slug, 'configure'], {
          queryParams: { v: this.view()?.code },
        });
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      void this.router.navigate(['/cars', this.slug()]);
    }
  }
}
