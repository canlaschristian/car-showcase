import { Component, computed, input } from '@angular/core';

/** The lines of each icon, on a field of 24 by 24. They are drawn for this page, all with the same pen. */
const LINES = {
  left: ['m15 5-7 7 7 7'],
  right: ['m9 5 7 7-7 7'],
  down: ['m5 9 7 7 7-7'],
  close: ['M5 5l14 14M19 5 5 19'],
  tick: ['m4 12.5 5.5 5.5L20 6.5'],
  undo: ['M4.5 9.5h10a5 5 0 0 1 0 10h-5M4.5 9.5l4-4M4.5 9.5l4 4'],
  // Two sliders: it leads to what one can set.
  settings: [
    'M4 7h9M19 7h1M4 17h1M11 17h9',
    'M13.25 7a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0',
    'M5.25 17a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0',
  ],
  about: ['M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0', 'M12 11v5.5M12 7.6v.1'],
} as const;

export type IconName = keyof typeof LINES;

/** A sign that stands beside words, or in a button whose words only a screen reader gets. So it has no name of its own. */
@Component({
  selector: 'app-icon',
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      @for (line of lines(); track line) {
        <path [attr.d]="line" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: contents;
    }

    svg {
      display: block;
      flex: none;
      /* A smaller one says so where it stands, and draws with a thicker pen. */
      width: var(--icon, 1.25rem);
      height: var(--icon, 1.25rem);
      fill: none;
      stroke: currentColor;
      stroke-width: var(--pen, 1.75);
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected readonly lines = computed(() => LINES[this.name()]);
}
