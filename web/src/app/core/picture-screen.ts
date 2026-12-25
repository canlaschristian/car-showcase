import { computed, inject, Injectable } from '@angular/core';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';

/**
 * What stands in for the 3D picture while there is none, or lies over it. The canvas shows it (showroom-canvas.ts), but
 * on the street the words of the page hold the loading bar.
 */
@Injectable({ providedIn: 'root' })
export class PictureScreen {
  private readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);

  readonly shows = computed(() => {
    if (!this.scene.overHall()) {
      return 'nothing';
    }
    if (!this.scene.canDraw()) {
      return 'cannot-draw';
    }
    const picture = this.scene.picture();
    if (picture !== 'there') {
      return picture;
    }
    if (this.scene.failed()) {
      // With the hall on the screen, a car or one of its models is missing, or the hall's light: the picture
      // stays in view.
      return this.scene.ready() ? 'part-failed' : 'failed';
    }
    // Without the catalogue nothing loads. The frame of the page says that, with a button of its own.
    return this.scene.waiting() && this.catalogue.state() !== 'failed' ? 'loading' : 'nothing';
  });
}
