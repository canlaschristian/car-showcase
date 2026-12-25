import { Component, computed, effect, ElementRef, inject, input } from '@angular/core';
import { SceneStore } from '../data/scene-store';

/**
 * The still picture of the street, until the 3D hall takes its place. index.html shows it from the first moment on, long
 * before the program comes, and this part of the program takes it over. It lies exactly where the engine draws the front
 * of the hall, so nothing moves when the one follows the other. While the files come it gets brighter. Its styles are
 * those of index.html.
 */
@Component({
  selector: 'app-street-still',
  host: {
    class: 'street-still',
    '[style.--words.px]': 'scene.covered().bottom',
    '[style.--done]': 'done()',
  },
  template: '',
})
export class StreetStill {
  protected readonly scene = inject(SceneStore);
  readonly picture = input.required<Element>();

  protected readonly done = computed(() => {
    const progress = this.scene.progress();
    return progress && progress.total > 0 ? Math.min(1, progress.loaded / progress.total) : 0;
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Its picture is there already. A new one would have to be fetched and drawn again.
    effect(() => host.append(this.picture()));
  }
}

/** Takes the picture out of the page as index.html made it. Empty for whoever did not come in from the street. */
export function takeStreetPicture(page: Document): Element | null {
  const still = page.querySelector('.street-still');
  still?.remove();
  return still?.querySelector('picture') ?? null;
}
