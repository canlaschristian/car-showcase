import {
  afterNextRender,
  computed,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, merge } from 'rxjs';
import { hallPositionOf } from '../data/bays';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';
import { CurrentPage } from './current-page';

/** The camera is this close to a stop of the hall when the words for a screen reader name it. */
const AT_A_STOP = 0.1;

/**
 * Keeps the place of the keyboard when the page changes, and says what a screen reader would not say by itself. When a
 * browser loads a page it does both, but here only a part of the page changes.
 *
 * Another kind of page gets the focus on its heading, which a screen reader reads out, and Tab goes on from there. The
 * ring shows only for a visitor who uses the keyboard. The two pages of a car are tabs in one frame, so there the open
 * tab gets it. Where only the car changes, the focus stays on what led to it, such as "Next car", and the words name
 * the car.
 */
@Injectable({ providedIn: 'root' })
export class PageFocus {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly page = inject(CurrentPage);
  /** The car that has come last while its kind of page stayed. Empty once a heading has said where the visitor is. */
  private readonly nextCar = signal<string | null>(null);
  /**
   * Whether the visitor has used the keyboard last. Browsers draw the ring by a rule like this one themselves, but Safari
   * gives a link that is clicked no focus, and then takes what a program focuses for a step with the keyboard: on an
   * iPhone the ring would show after every tap.
   */
  private usesKeys = false;

  /**
   * A screen reader reads out what changes in a line, but not the words that a line comes with. So the line with these
   * words belongs to the frame of the page (app.ts), which is always there.
   */
  readonly says = computed(() => {
    // The car of a short link comes maybe after a minute.
    const saved = this.build.saved();
    const opened = saved && this.catalogue.find(saved.carSlug)?.card;
    if (opened) {
      return `The saved build is open: ${opened.make} ${opened.model}.`;
    }
    return this.page.now()?.kind === 'hall' ? this.inTheHall() : this.carThatCame();
  });

  constructor() {
    const injector = inject(Injector);
    merge(
      fromEvent(window, 'keydown', { capture: true }),
      fromEvent(window, 'pointerdown', { capture: true }),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(({ type }) => (this.usesKeys = type === 'keydown'));
    this.page.changed.pipe(takeUntilDestroyed()).subscribe(({ before, now }) => {
      if (now.kind !== before?.kind) {
        this.nextCar.set(null);
        // The first page is one that the browser has loaded.
        if (before) {
          const isSameCar = now.slug !== null && now.slug === before.slug;
          afterNextRender(() => (isSameCar ? this.toOpenTab() : this.toHeading()), { injector });
        }
      } else if (now.slug !== before?.slug) {
        this.nextCar.set(now.slug);
      }
    });
    effect(() => {
      if (this.scene.picture() === 'gone') {
        // With the 3D picture go the controls for it, such as a view or the settings, and the one that has the focus
        // would drop it. They are still there now: they go when the canvas learns of it.
        const { activeElement: had } = document;
        afterNextRender(() => had && !had.isConnected && this.toHeading(), { injector });
      }
    });
  }

  /** Puts the focus on the heading of the page. Tab itself passes by a heading. */
  toHeading(): void {
    const heading = document.querySelector('h1');
    if (heading) {
      heading.tabIndex = -1;
      // How far the page is scrolled is the router's to say.
      this.focus(heading, { preventScroll: true });
    }
  }

  /** Puts it on the tab of the page that is open now, and brings it into the window: the link to it can stand below. */
  private toOpenTab(): void {
    const tabs = document.querySelectorAll<HTMLElement>('.tabs [aria-current=page]');
    // A phone has other tabs than a wide window (features/car/car-page.scss), and only those that show take the focus.
    const open = [...tabs].find((tab) => getComputedStyle(tab).display !== 'none');
    if (open) {
      this.focus(open);
    }
  }

  private focus(element: HTMLElement, options?: FocusOptions): void {
    element.style.outlineStyle = this.usesKeys ? '' : 'none';
    // The next time somebody else may put it there.
    element.addEventListener('blur', () => (element.style.outlineStyle = ''), { once: true });
    element.focus(options);
  }

  /** What happens on the way in from the street, and then before which car the visitor stands. */
  private inTheHall(): string {
    if (this.scene.opening()) {
      // While the hall still loads, the loading screen says so.
      return this.scene.ready()
        ? 'The gate opens. Escape or "Skip the opening" goes straight in.'
        : '';
    }
    const bays = this.catalogue.bays();
    const position = this.scene.hallPosition();
    const stop = Math.round(position);
    if (
      this.scene.arrived()?.at !== 'hall' ||
      bays.length === 0 ||
      Math.abs(position - stop) > AT_A_STOP
    ) {
      return '';
    }
    if (stop === 0) {
      // Without a picture there is no doorway, and the message in its place speaks at this moment.
      return this.scene.canDraw()
        ? `You stand in the doorway. ${bays.length} cars, the first is the ${bays[0].car.make} ${bays[0].car.model}.`
        : '';
    }
    const index = bays.findIndex((bay) => hallPositionOf(bay) === stop);
    return index < 0 ? 'An empty bay.' : this.nameOf(index);
  }

  private carThatCame(): string {
    const index = this.catalogue.bays().findIndex(({ car }) => car.slug === this.nextCar());
    return index < 0 ? '' : this.nameOf(index);
  }

  private nameOf(index: number): string {
    const bays = this.catalogue.bays();
    const { make, model, year } = bays[index].car;
    return `${make} ${model}, ${year}. Car ${index + 1} of ${bays.length}.`;
  }
}
