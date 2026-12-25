import { computed, inject, Injectable } from '@angular/core';
import { CatalogueStore } from '../data/catalogue-store';
import { Place } from '../data/place';
import { SceneStore } from '../data/scene-store';
import { CurrentPage, SHORT_LINK } from './current-page';

/**
 * What stands in for the 3D picture while there is none, or lies over it. The canvas shows it (showroom-canvas.ts), but
 * on the street the words of the page hold the loading bar.
 */
@Injectable({ providedIn: 'root' })
export class PictureScreen {
  private readonly scene = inject(SceneStore);
  private readonly place = inject(Place);
  private readonly catalogue = inject(CatalogueStore);
  private readonly page = inject(CurrentPage);

  /** On the page of a short link the words about the car on its way have the middle, and the picture is only behind them. */
  private readonly isThePage = computed(
    () => this.place.overHall() && this.page.now()?.kind !== SHORT_LINK,
  );

  readonly shows = computed(() => {
    if (!this.isThePage()) {
      return 'nothing';
    }
    const picture = this.scene.picture();
    if (picture !== 'there') {
      return picture;
    }
    if (!this.scene.canDraw()) {
      return 'cannot-draw';
    }
    if (this.scene.failed() && !this.scene.ready()) {
      return 'failed';
    }
    // Without the catalogue nothing loads. The frame of the page says that, with a button of its own.
    return this.scene.waiting() && this.catalogue.state() !== 'failed' ? 'loading' : 'nothing';
  });

  /**
   * Whether something did not load without which the hall goes on: a car, one of its models, or the light of the hall.
   * The picture stays in view, or still comes, and a notice above it says what is missing.
   */
  readonly lacks = computed(
    () =>
      this.isThePage() &&
      ['loading', 'nothing'].includes(this.shows()) &&
      this.scene.notLoaded().length > 0,
  );
}
