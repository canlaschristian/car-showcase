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
  // The way round a car. The circle is the floor under it as seen from above, so the arrow lies on the side that is near.
  turn: ['M3.5 12c0-2.2 3.8-4 8.5-4s8.5 1.8 8.5 4-3.8 4-8.5 4', 'm14.5 13-3 3 3 3'],
  'turn-left': ['M3 12a9 9 0 1 1 9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M3 21v-5h5'],
  'turn-right': ['M21 12a9 9 0 1 0-9 9c2.52 0 4.93-1 6.74-2.74L21 16', 'M21 21v-5h-5'],
  higher: ['M12 19V5M6 11l6-6 6 6'],
  lower: ['M12 5v14M6 13l6 6 6-6'],
  closer: ['M12 5v14M5 12h14'],
  farther: ['M5 12h14'],
  share: ['M12 14.5V3.5M7.5 7.5 12 3.5l4.5 4M5 12v7.5h14V12'],
  copy: [
    'M10 8.5h8a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-8a1.5 1.5 0 0 1-1.5-1.5v-8a1.5 1.5 0 0 1 1.5-1.5',
    'M15.5 8.5v-4h-11v11h4',
  ],
  // Something is on its way: three quarters of a circle, which turns.
  wait: ['M12 3.5a8.5 8.5 0 1 1-8.5 8.5'],
} as const;

export type IconName = keyof typeof LINES;

/** A sign that stands beside words, or in a button whose words only a screen reader gets. So it has no name of its own. */
@Component({
  selector: 'app-icon',
  host: { '[class.turns]': "name() === 'wait'" },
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

    @media (prefers-reduced-motion: no-preference) {
      :host(.turns) svg {
        animation: turn 1.1s linear infinite;
      }
    }

    @keyframes turn {
      to {
        transform: rotate(1turn);
      }
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected readonly lines = computed(() => LINES[this.name()]);
}
