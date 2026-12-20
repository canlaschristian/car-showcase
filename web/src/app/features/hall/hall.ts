import { Component, DestroyRef, inject, untracked } from '@angular/core';
import { HallDial } from '../../core/hall-dial';
import { SceneStore } from '../../data/scene-store';

/**
 * The page of the hall. The picture itself is the canvas behind every page, so this page asks for it and shows the
 * dial along its bottom, whose names lead to the cars.
 */
@Component({
  selector: 'app-hall',
  imports: [HallDial],
  template: `
    <h1 class="for-screen-readers">The hall</h1>
    <app-hall-dial />
  `,
  styles: `
    :host {
      flex: 1;
      display: grid;
      align-content: end;
    }

    /* The frame of the page lets clicks through to the picture. The dial takes its own. */
    app-hall-dial {
      pointer-events: auto;
    }
  `,
})
export class Hall {
  constructor() {
    const scene = inject(SceneStore);
    // A visitor who comes back stands where they left the hall. The first time that is the doorway.
    scene.destination.set({ at: 'hall', position: untracked(scene.standingInHall) });
    inject(DestroyRef).onDestroy(() => scene.destination.set(null));
  }
}
