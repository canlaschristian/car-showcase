import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { HallDial } from '../../core/hall-dial';
import { keyForThePage } from '../../core/keys';
import { PageFocus } from '../../core/page-focus';
import { GivesWay } from '../../core/side-panel';
import { Place } from '../../data/place';
import { SceneStore } from '../../data/scene-store';
import { Visits } from '../../data/visits';
import { NearestCar } from './nearest-car';

/**
 * The page of the hall. The picture itself is the canvas behind every page, so this page asks for it, and shows on its
 * floor a card about the car ahead and the dial, whose names lead to the cars. A line says how to walk until the visitor
 * has taken the first step. While the opening plays there is only the way to skip it.
 */
@Component({
  selector: 'app-hall',
  imports: [GivesWay, HallDial, NearestCar],
  host: { '(window:keydown.escape)': 'escape($event)' },
  template: `
    <h1 class="for-screen-readers">The hall</h1>
    <div class="walk" appGivesWay [class.later]="scene.opens()">
      @if (saysHowToWalk()) {
        <p class="hint">
          <span class="with-mouse"
            >Scroll, drag or press <kbd>←</kbd>&ngsp;<kbd>→</kbd> to walk</span
          >
          <span class="with-finger">Swipe to walk through the hall</span>
        </p>
      }
      <app-nearest-car />
      <app-hall-dial />
    </div>
    @if (scene.opens()) {
      <button
        #skipButton
        type="button"
        class="button skip"
        aria-keyshortcuts="Escape"
        (click)="skip()"
      >
        Skip the opening
      </button>
    }
  `,
  styleUrl: './hall.scss',
})
export class Hall {
  protected readonly scene = inject(SceneStore);
  private readonly visits = inject(Visits);
  private readonly focus = inject(PageFocus);
  private readonly skipButton = viewChild<ElementRef<HTMLButtonElement>>('skipButton');

  /** Without a 3D picture the page reports the same place, but nobody sees the hall. */
  private readonly standsInTheHall = computed(
    () => this.scene.canDraw() && this.scene.arrived()?.at === 'hall',
  );

  /** Once the visitor stands in the hall, and until they have taken a step: a clock would take it from slow readers. */
  protected readonly saysHowToWalk = computed(() => this.standsInTheHall() && !this.scene.walked());

  constructor() {
    const place = inject(Place);
    // A visitor who comes back stands where they left the hall. The first time that is the doorway.
    const position = untracked(place.standingInHall);
    place.leadTo(() => ({ at: 'hall', position }));
    effect(() => {
      // Whoever leaves while the hall loads, or in the middle of the opening, sees it from the start the next time.
      if (this.standsInTheHall()) {
        this.visits.inTheHall();
      }
    });
    effect(() => {
      // This runs before "Skip" goes from the page, and the focus would go with it.
      const button = untracked(this.skipButton)?.nativeElement;
      if (!this.scene.opens() && button && button === document.activeElement) {
        this.focus.toHeading();
      }
    });
  }

  protected skip(): void {
    this.scene.skipOpening();
  }

  protected escape(event: Event): void {
    if (this.scene.opens() && keyForThePage(event as KeyboardEvent)) {
      event.preventDefault();
      this.skip();
    }
  }
}
