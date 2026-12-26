import { Component, input } from '@angular/core';
import { Icon } from './icon';

/**
 * What stands in a button that copies something: its words, and "Copied" in their place while `done`. The button stays
 * as wide as it is, and a screen reader keeps its name: the page tells it in a status of its own that something is copied.
 */
@Component({
  selector: 'app-copy-words',
  imports: [Icon],
  template: `
    <app-icon [name]="done() ? 'tick' : 'copy'" />
    <span [class.shows]="!done()"><ng-content /></span>
    <span class="done" aria-hidden="true" [class.shows]="done()">Copied</span>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: auto auto;
      align-items: center;
      gap: var(--s2);
    }

    /* Both in one place. */
    span {
      grid-area: 1 / 2;
      opacity: 0;
    }

    .shows {
      opacity: 1;
    }
  `,
})
export class CopyWords {
  readonly done = input(false);
}
