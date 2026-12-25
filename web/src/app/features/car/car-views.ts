import { Component, computed, inject } from '@angular/core';
import { Covers } from '../../core/covers';
import { SceneStore } from '../../data/scene-store';
import { AtTheCar } from './at-the-car';

/**
 * The views of the car, on the floor of the picture that they belong to. The one that shows is white, as every sign for
 * where the visitor is, until they turn the car themselves. A browser that cannot draw in 3D shows a picture, and that
 * has only one view.
 */
@Component({
  selector: 'app-car-views',
  // It begins at the left edge of the window, so that it counts as part of the lower edge of the picture.
  hostDirectives: [Covers],
  template: `
    @if (scene.canDraw()) {
      <div role="group" aria-label="Views">
        @for (view of at.car()?.views; track view.code) {
          <button
            type="button"
            [class.close]="view.alongM > 0"
            [attr.aria-pressed]="view.code === shown()"
            (click)="at.look(view.code)"
          >
            <!-- A short name takes its place where there is little room. A screen reader gets the whole one there too. -->
            <span [class.whole]="view.shortLabel">{{ view.label }}</span>
            @if (view.shortLabel; as brief) {
              <span class="brief" aria-hidden="true">{{ brief }}</span>
            }
          </button>
        }
      </div>
    }
  `,
  styleUrl: './car-views.scss',
})
export class CarViews {
  protected readonly at = inject(AtTheCar);
  protected readonly scene = inject(SceneStore);

  protected readonly shown = computed(() =>
    this.scene.turned()?.byHand ? null : this.at.view()?.code,
  );
}
