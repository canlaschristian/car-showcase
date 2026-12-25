import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  viewChild,
} from '@angular/core';
import { PictureFloor } from '../../core/picture-floor';
import { saidAfterAPause } from '../../core/said-after-a-pause';
import { SceneStore } from '../../data/scene-store';
import { AtTheCar } from './at-the-car';
import { OutOfSight } from './out-of-sight';

/**
 * The views of the car, on the floor of the picture that they belong to. The one that shows is white, as every sign for
 * where the visitor is, until they turn the car themselves. When they choose something that does not show from there, a
 * line above the views says so.
 */
@Component({
  selector: 'app-car-views',
  imports: [PictureFloor],
  template: `
    <app-picture-floor [hasRoom]="!outOfSight.line()">
      <div role="group" aria-label="Views">
        @for (view of at.car()?.views; track view.code) {
          <button
            type="button"
            [class.close]="view.alongM > 0"
            [attr.aria-pressed]="view.code === shown()"
            (click)="look(view.code)"
          >
            <!-- A short name takes its place where there is little room. A screen reader gets the whole one there too. -->
            <span [class.whole]="view.shortLabel">{{ view.label }}</span>
            @if (view.shortLabel; as brief) {
              <span class="brief" aria-hidden="true">{{ brief }}</span>
            }
          </button>
        }
      </div>
      @if (outOfSight.line(); as line) {
        <div class="line">
          @if (line.words) {
            <!-- A screen reader has them from the quiet region below, after the new total, and with the button. -->
            <span id="out-of-sight" aria-hidden="true">{{ line.words }}</span>
          }
          <button
            type="button"
            class="button way"
            [attr.aria-describedby]="line.words ? 'out-of-sight' : null"
            (click)="follow()"
          >
            {{ line.button }}
          </button>
        </div>
      }
      <p class="for-screen-readers" role="status">{{ said() }}</p>
    </app-picture-floor>
  `,
  styleUrl: './car-views.scss',
})
export class CarViews {
  protected readonly at = inject(AtTheCar);
  protected readonly outOfSight = inject(OutOfSight);
  private readonly scene = inject(SceneStore);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly floor = viewChild.required(PictureFloor);

  /** None on the way back to a car that they have turned either. */
  protected readonly shown = computed(() => (this.at.here()?.turned ? null : this.at.view()?.code));
  protected readonly said = saidAfterAPause(
    this.outOfSight.choices,
    () => this.outOfSight.line()?.words ?? '',
    () => this.outOfSight.line()?.words,
  );

  protected look(code: string): void {
    this.scene.lookedAround.set(true);
    this.outOfSight.forget();
    this.at.look(code);
  }

  /** Back where the visitor stood, the line may have nothing more to say. Then its button hands on the focus. */
  protected follow(): void {
    this.outOfSight.follow();
    const { activeElement: had } = document;
    afterNextRender(
      () => {
        if (had && !had.isConnected) {
          const shown = this.element.querySelector<HTMLElement>('[aria-pressed=true]');
          (shown ?? this.floor()).focus();
        }
      },
      { injector: this.injector },
    );
  }
}
