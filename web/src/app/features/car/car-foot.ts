import { Component, computed, ElementRef, inject, linkedSignal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BuildStore } from '../../data/build-store';
import { dayOf } from '../../ui/day';
import { Icon } from '../../ui/icon';
import { PricePipe, priceText } from '../../ui/price-pipe';
import { AtTheCar } from './at-the-car';
import { SaveStatus } from './save-status';

/**
 * The foot of the panel, which never scrolls away: what the car costs and what makes up the sum, the way back to the
 * standard car, and the way on.
 */
@Component({
  selector: 'app-car-foot',
  imports: [RouterLink, Icon, PricePipe, SaveStatus],
  template: `
    @if (at.configures()) {
      <app-save-status [view]="at.view()?.code" (closed)="toSave()" />
    }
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
        <button
          #save
          type="button"
          class="button main"
          [attr.aria-disabled]="nothingToSave() || null"
          (click)="saveIt()"
        >
          Save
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
  private readonly save = viewChild<ElementRef<HTMLElement>>('save');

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

  /** Whether the panel says already that this very build is saved, or on its way. */
  protected readonly nothingToSave = computed(() => {
    const view = this.at.view()?.code;
    return view === undefined || this.build.hasSaved(view);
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

  protected toSave(): void {
    this.save()?.nativeElement.focus();
  }

  protected saveIt(): void {
    const view = this.at.view()?.code;
    if (view !== undefined) {
      this.build.save(view);
    }
  }
}
