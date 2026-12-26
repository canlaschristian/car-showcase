import { Component, computed, input } from '@angular/core';
import { Gesture } from '../data/scene-store';

/** A line of a drawing, on a field of 32 by 32, and what it is where it moves (hint.scss). */
interface Line {
  d: string;
  is?: 'wheel' | 'hand' | 'ring' | 'near' | 'far';
}

/** A hand that points up. Its finger ends at 16, 11.5. */
const HAND: Line = {
  is: 'hand',
  d: `M14.2 22.5v-9.2a1.8 1.8 0 0 1 3.6 0v5.1a1.6 1.6 0 0 1 3.2.3v.6a1.5 1.5 0 0 1 3 .3v.6a1.5 1.5 0 0 1 3 .3v3.3
    c0 3.6-2.5 6.2-6 6.2h-1.2c-2 0-3.6-.8-4.8-2.5l-4.1-5.6a1.7 1.7 0 0 1 2.6-2.1z`,
};

/** They are drawn for this page, all with the same pen as its icons (icon.ts). */
const SIGNS = {
  /** A mouse whose wheel turns towards the visitor. */
  scroll: [
    { d: 'M9 10a7 7 0 0 1 14 0v8a7 7 0 0 1-14 0z' },
    { d: 'M16 8v4', is: 'wheel' },
    { d: 'm12.5 28 3.5 2.5 3.5-2.5' },
  ],
  /** Its wheel turns both ways. */
  'scroll-both': [
    { d: 'M10 13a6 6 0 0 1 12 0v6a6 6 0 0 1-12 0z' },
    { d: 'M16 13v4', is: 'wheel' },
    { d: 'm12.5 4 3.5-2.5 3.5 2.5M12.5 28l3.5 2.5 3.5-2.5' },
  ],
  press: [{ d: 'M10 13a6 6 0 1 0 12 0a6 6 0 1 0-12 0', is: 'ring' }, HAND],
  swipe: [{ d: 'M26 5.5H6M9.5 2 6 5.5 9.5 9' }, HAND],
  /** Around the car, on both sides. */
  rotate: [{ d: 'M3.5 8.5c5.5-6.3 19.5-6.3 25 0M3 3.5v5.2h5.2M29 3.5v5.2h-5.2' }, HAND],
  /** Two fingers that spread. */
  spread: [
    { d: 'M9 20a3 3 0 1 0 6 0a3 3 0 1 0-6 0', is: 'near' },
    { d: 'M17 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0', is: 'far' },
    { d: 'M5 21.5V27h5.5M5 27l4-4M27 10.5V5h-5.5M27 5l-4 4' },
  ],
} as const satisfies Readonly<Record<string, readonly Line[]>>;

/**
 * Each line is drawn with all of these, one over the other: first the dark edge, which melts into the picture, and then
 * the white line. A blurred shadow would look the same, but holds the picture for a tenth of a second when it comes for
 * the first time, because the graphics card makes its programs then (docs/performance.md).
 */
const PENS = [
  { width: 13, opacity: 0.06 },
  { width: 10.5, opacity: 0.1 },
  { width: 8, opacity: 0.16 },
  { width: 6, opacity: 0.26 },
  { width: 4, opacity: 0.45 },
  { width: 1.75, opacity: 1 },
];

/** What somebody does with the mouse or a finger, and what comes of it. */
interface Way {
  who: 'with-mouse' | 'with-finger';
  sign: keyof typeof SIGNS;
  does: string;
  so: string;
}

const WAYS: Readonly<Record<Gesture, readonly Way[]>> = {
  walk: [
    { who: 'with-mouse', sign: 'scroll', does: 'Scroll', so: 'to walk' },
    { who: 'with-finger', sign: 'swipe', does: 'Swipe', so: 'to walk' },
  ],
  view: [
    { who: 'with-mouse', sign: 'press', does: 'Click', so: 'a car to view it' },
    { who: 'with-finger', sign: 'press', does: 'Tap', so: 'a car to view it' },
  ],
  turn: [
    { who: 'with-mouse', sign: 'rotate', does: 'Drag', so: 'to rotate' },
    { who: 'with-finger', sign: 'rotate', does: 'Swipe', so: 'to rotate' },
  ],
  zoom: [
    { who: 'with-mouse', sign: 'scroll-both', does: 'Scroll', so: 'to zoom' },
    { who: 'with-finger', sign: 'spread', does: 'Pinch', so: 'to zoom' },
  ],
};

/**
 * One gesture that the picture understands: a small drawing that moves as the hand does, and a few words. It lies on the
 * picture without a frame, so that nobody takes it for a button, and lets every click and drag through. The drawing moves
 * for less than five seconds, and then stands still beside the words (WCAG 2.2.2).
 */
@Component({
  selector: 'app-hint',
  template: `
    @for (each of shown(); track each) {
      <p animate.leave="gone" [class.calm]="still()">
        <!-- The screen shows one of them. -->
        @for (way of ways[each]; track way.who) {
          <span [class]="way.who">
            <svg viewBox="0 0 32 32" aria-hidden="true" [class]="way.sign">
              @for (pen of pens; track pen.width) {
                <g
                  [class.edge]="!$last"
                  [attr.stroke-width]="pen.width"
                  [attr.stroke-opacity]="pen.opacity"
                >
                  @for (line of signs[way.sign]; track line.d) {
                    <path [attr.d]="line.d" [class]="line.is" />
                  }
                </g>
              }
            </svg>
            <span
              ><b>{{ way.does }}</b> {{ way.so }}</span
            >
          </span>
        } @empty {
          {{ each }}
        }
      </p>
    }
  `,
  styleUrl: './hint.scss',
})
export class Hint {
  /** What to teach. Empty: nothing. */
  readonly gesture = input<Gesture | null>(null);
  /** What to say in its place, such as why nothing happens yet. */
  readonly words = input('');
  /** Whether the visitor asked for less motion on this page. What they asked their system for counts by itself. */
  readonly still = input(false);

  protected readonly ways: Readonly<Record<string, readonly Way[] | undefined>> = WAYS;
  protected readonly signs: Readonly<Record<string, readonly Line[]>> = SIGNS;
  protected readonly pens = PENS;

  /** One at most. As a list, so that the next one comes while the last one goes. */
  protected readonly shown = computed(() => {
    const each = this.words() || this.gesture();
    return each ? [each] : [];
  });
}
