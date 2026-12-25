import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { isWaiting } from '../data/ask-until-answered';
import { Place } from '../data/place';
import { SceneStore } from '../data/scene-store';
import { Icon } from '../ui/icon';
import { CurrentPage, SHORT_LINK } from './current-page';
import { PageFocus } from './page-focus';
import { SharedCar } from './shared-car';
import { GivesWay, SidePanels } from './side-panel';

const WORDS = {
  coming: 'The car that was made for you is on its way.',
  here: 'The car that was made for you is here.',
  failed: 'The car that was made for you did not come.',
  open: 'This car was made for you. Change it as you like: the link keeps the original.',
};

/**
 * A line about the car behind a short link, on every page: that it comes while the visitor looks around, that it is here,
 * and once it is open, that they may change it. It takes nobody away from what they look at.
 */
@Component({
  selector: 'app-shared-car-line',
  imports: [RouterLink, Icon],
  hostDirectives: [GivesWay],
  host: {
    '[class.shows]': 'news() !== null',
    '[class.on-a-page]': '!place.overHall()',
    '[class.on-the-street]': "place.now()?.at === 'entrance'",
    '[style.right.px]': 'right()',
  },
  template: `
    <div class="box">
      @if (news() === 'coming') {
        <app-icon name="wait" />
      }
      <!-- It is always there, or a screen reader would not read out what comes. -->
      <p role="status">{{ words() }}</p>
      @if (news() === 'here') {
        <button type="button" class="button" (click)="open()">Open it</button>
      }
      @if (news() === 'failed') {
        <a class="button" [routerLink]="['/b', car.code()]">See why</a>
      }
      @if (news()) {
        <button
          type="button"
          class="button quiet icon"
          aria-label="Close"
          title="Close"
          (click)="close()"
        >
          <app-icon name="close" />
        </button>
      }
    </div>
  `,
  styleUrl: './shared-car-line.scss',
})
export class SharedCarLine {
  protected readonly car = inject(SharedCar);
  protected readonly place = inject(Place);
  private readonly scene = inject(SceneStore);
  private readonly page = inject(CurrentPage);
  private readonly panels = inject(SidePanels);
  private readonly focus = inject(PageFocus);
  private readonly injector = inject(Injector);

  private readonly kind = computed(() => {
    const state = this.car.state();
    if (state === null) {
      return this.car.isOpen() ? 'open' : null;
    }
    return state === 'here' ? 'here' : isWaiting({ state }) ? 'coming' : 'failed';
  });
  private readonly isOnItsPage = computed(() => this.page.now()?.kind === SHORT_LINK);
  /**
   * Until there is something new. Whoever has read on the page of the link that its car did not come does not need the
   * line to say so once more.
   */
  private readonly isClosed = linkedSignal<{ news: string; isRead: boolean }, boolean>({
    source: () => ({
      news: `${this.car.code()} ${this.kind()}`,
      isRead: this.isOnItsPage() && this.kind() === 'failed',
    }),
    computation: ({ news, isRead }, before) =>
      isRead || (before?.source.news === news && before.value),
  });
  /** What the line tells. Nothing on the page of the link, which says it itself. */
  protected readonly news = computed(() =>
    this.isClosed() || this.isOnItsPage() ? null : this.kind(),
  );
  protected readonly words = computed(() => {
    const news = this.news();
    return news ? WORDS[news] : '';
  });

  /** It lies in the middle of what the panels beside the picture leave free. */
  protected readonly right = computed(() => {
    const panel = this.panels.box();
    return Math.max(
      this.scene.covered().right,
      panel && panel.left > 0 ? innerWidth - panel.left : 0,
    );
  });

  protected async open(): Promise<void> {
    await this.car.open();
    this.keepTheFocus();
  }

  protected close(): void {
    this.isClosed.set(true);
    this.keepTheFocus();
  }

  /** The button that had it goes with its words. */
  private keepTheFocus(): void {
    afterNextRender(() => document.activeElement === document.body && this.focus.toHeading(), {
      injector: this.injector,
    });
  }
}
