import { Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidePanels } from '../../core/side-panel';
import { BuildStore } from '../../data/build-store';
import { ShortLinks } from '../../data/short-links';
import { dayOf } from '../../ui/day';
import { Icon } from '../../ui/icon';
import { PricePipe, priceText } from '../../ui/price-pipe';
import { AtTheCar } from './at-the-car';

/**
 * The foot of the panel, which never scrolls away: what the car costs and what makes up the sum, the way back to the
 * standard car, and the way on: to all options, or from there to a link for somebody else.
 */
@Component({
  selector: 'app-car-foot',
  imports: [RouterLink, Icon, PricePipe],
  template: `
    <div class="row">
      <p class="total">
        <!-- Only the sum is read out when it changes. -->
        <span aria-live="polite" aria-atomic="true"
          ><span class="for-screen-readers">Total </span
          ><strong>{{ build.price() | price }}</strong></span
        >
        <span class="sum">{{ sum() }}</span>
      </p>
      @if (at.configures() && (build.canUndoReset() || changed())) {
        <!-- One button, so that the focus stays on it between the two. -->
        <button type="button" class="button quiet" (click)="resetOrUndo()">
          @if (build.canUndoReset()) {
            <app-icon name="undo" />Undo
          } @else {
            Reset
          }
        </button>
      }
      <p class="for-screen-readers" role="status">{{ said() }}</p>
      @if (at.configures()) {
        <p class="for-screen-readers" role="status">{{ news() && 'Share: ' + news() + '.' }}</p>
        <button
          type="button"
          class="button main"
          popovertarget="share"
          [attr.aria-expanded]="panels.open() === 'share'"
        >
          <app-icon name="share" />Share<span class="mark" [class.on]="news()">
            @if (news()) {
              <span class="for-screen-readers">, {{ news() }}</span>
            }
          </span>
        </button>
      } @else {
        <a
          class="button main"
          [routerLink]="['/cars', at.slug(), 'configure']"
          queryParamsHandling="merge"
          scroll="manual"
          >All options</a
        >
      }
    </div>
  `,
  styleUrl: './car-foot.scss',
})
export class CarFoot {
  protected readonly at = inject(AtTheCar);
  protected readonly build = inject(BuildStore);
  protected readonly panels = inject(SidePanels);
  private readonly links = inject(ShortLinks);

  protected readonly changed = computed(() =>
    this.build.choices().some(({ option }) => !option.isDefault),
  );

  /** What makes up the total. A saved build keeps the price of its day, and says so when it costs something else today. */
  protected readonly sum = computed(() => {
    const saved = this.build.saved();
    const today = this.build.priceFor(this.at.slug()) ?? 0;
    if (saved && saved.totalPrice !== today) {
      return `Price of ${dayOf(saved.savedAtUtc)}. Today it is ${priceText(today)}.`;
    }
    const base = this.build.basePrice() ?? 0;
    const extra = (this.build.price() ?? 0) - base;
    if (extra > 0) {
      return `${priceText(base)} + ${priceText(extra)} options`;
    }
    if (this.changed()) {
      return 'Your options cost nothing extra';
    }
    return this.at.configures() ? 'All standard, nothing extra' : 'Standard options included';
  });

  /** For a screen reader, after a press of the one button. The next choice takes the words away. */
  protected readonly said = linkedSignal({ source: this.build.link, computation: () => '' });

  /** How the wait for a short link has ended, until the visitor opens "Share" and sees it. */
  protected readonly news = computed(() => {
    const news = this.links.news();
    return (
      news && (news.now.state === 'saved' ? 'the short link is here' : 'no short link has come')
    );
  });

  protected resetOrUndo(): void {
    if (this.build.canUndoReset()) {
      this.build.undoReset();
      this.said.set('Your car again.');
    } else {
      this.build.reset();
      this.said.set('The standard car.');
    }
  }
}
