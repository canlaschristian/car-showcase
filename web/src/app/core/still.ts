import { Component, computed, DOCUMENT, effect, ElementRef, inject, input } from '@angular/core';
import { SceneStore } from '../data/scene-store';
import { StillPicture } from './still-pictures';

/**
 * A still picture before the canvas, or in its place where there is no 3D picture. It lies exactly where the engine draws
 * the same, so nothing moves when the one follows the other. While the files come it gets brighter. index.html shows the
 * first one long before the program comes, and has the styles for all of them.
 */
@Component({
  selector: 'app-still',
  host: {
    '[class]': "'still ' + picture().kind",
    '[attr.role]': "words() ? 'img' : null",
    '[attr.aria-label]': 'words() || null',
    '[style.--top.px]': 'covered()?.top',
    '[style.--right.px]': 'covered()?.right',
    '[style.--bottom.px]': 'covered()?.bottom',
    '[style.--reaches]': 'reaches()',
    '[style.--done]': 'done()',
  },
  template: '',
})
export class Still {
  private readonly scene = inject(SceneStore);
  readonly picture = input.required<StillPicture>();
  /** What it shows, for a screen reader, when it stays. The canvas says so for a 3D picture, also for one that comes. */
  readonly words = input('');

  /**
   * What the page covers, as the engine hears it. Nothing lies on the hall, and where its picture stands in for a car it
   * fills the window all the same.
   */
  protected readonly covered = computed(() =>
    this.picture().kind === 'hall' ? null : this.scene.covered(),
  );

  protected readonly reaches = computed(() => {
    const picture = this.picture();
    return picture.kind === 'car' ? picture.reaches : null;
  });

  protected readonly done = computed(() => {
    if (!this.scene.canDraw()) {
      // Nothing comes, so it is as bright as it gets.
      return 1;
    }
    const progress = this.scene.progress();
    return progress && progress.total > 0 ? Math.min(1, progress.loaded / progress.total) : 0;
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const page = inject(DOCUMENT);
    let before: StillPicture | null = null;
    effect(() => {
      const picture = this.picture();
      const image = host.querySelector('img');
      if (
        image &&
        picture.kind === 'car' &&
        before?.kind === 'car' &&
        before.slug === picture.slug
      ) {
        // The browser keeps showing the paint before until the next one has come.
        image.src = picture.address;
      } else {
        host.replaceChildren(takeFirst(page, picture) ?? make(page, picture) ?? '');
      }
      before = picture;
    });
  }
}

/** The still picture that index.html shows until the page knows where the visitor is. */
export const firstStill = (page: Document): Element | null => page.querySelector(':root > .still');

/** Its image, when it shows the same. A new one would have to be fetched and drawn again. */
function takeFirst(page: Document, picture: StillPicture): Element | null {
  const first = firstStill(page);
  const shows =
    first?.classList.contains(picture.kind) &&
    (picture.kind !== 'car' || first.querySelector('img')?.getAttribute('src') === picture.address);
  return shows ? first!.querySelector('picture, img') : null;
}

function make(page: Document, picture: StillPicture): Element | null {
  if (picture.kind === 'car') {
    const image = page.createElement('img');
    image.src = picture.address;
    image.alt = '';
    image.decoding = 'sync';
    return image;
  }
  const template = page.querySelector<HTMLTemplateElement>(`template#${picture.kind}`);
  return template && page.importNode(template.content, true).querySelector('picture');
}
