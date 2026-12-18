import { Component, DestroyRef, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SceneStore } from '../../data/scene-store';

/** The page of the hall. The picture itself is the canvas behind every page, so this page only asks for it. */
@Component({
  selector: 'app-hall',
  imports: [RouterLink],
  template: `
    <h1 class="for-screen-readers">The hall</h1>
    <a routerLink="/">All cars</a>
  `,
  styles: `
    a {
      color: var(--muted);
      font-size: 0.875rem;
      letter-spacing: 0.08em;
      text-decoration: none;
      text-transform: uppercase;
    }

    a:hover {
      color: var(--accent);
    }
  `,
})
export class Hall {
  constructor() {
    const scene = inject(SceneStore);
    // A visitor who comes back stands where they left the hall. The first time that is the doorway.
    scene.destination.set({ at: 'hall', position: untracked(scene.hallPosition) });
    inject(DestroyRef).onDestroy(() => scene.destination.set(null));
  }
}
