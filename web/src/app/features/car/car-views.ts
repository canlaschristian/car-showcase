import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, map, merge, tap } from 'rxjs';
import { EngineEvents, Turn } from '../../../showroom/contract';
import { Covers } from '../../core/covers';
import { PictureScreen } from '../../core/picture-screen';
import { seenFrom } from '../../core/seen-from';
import { SceneStore } from '../../data/scene-store';
import { Icon } from '../../ui/icon';
import { TurnPad } from '../../ui/turn-pad';
import { AtTheCar } from './at-the-car';
import { OutOfSight } from './out-of-sight';

/** So long after the last press or choice the visitor pauses, in ms. Before that a screen reader would stammer. */
const PAUSE_MS = 1000;

/**
 * The views of the car, on the floor of the picture that they belong to. The one that shows is white, as every sign for
 * where the visitor is, until they turn the car themselves. A button beside them opens those that turn it, and until the
 * visitor has done so a hint says how to do it by hand. A line takes its place when they choose something that does not
 * show from there. A browser that cannot draw in 3D shows a picture, and that has only one view.
 */
@Component({
  selector: 'app-car-views',
  imports: [Icon, TurnPad],
  // It begins at the left edge of the window, so that it counts as part of the lower edge of the picture.
  hostDirectives: [Covers],
  template: `
    @if (scene.canDraw()) {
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
      <button
        #turnButton
        type="button"
        class="button turn"
        aria-label="Turn and zoom"
        title="Turn and zoom"
        aria-controls="turn-pad"
        [attr.aria-disabled]="!canTurn() || null"
        [attr.aria-expanded]="padShows()"
        (click)="openOrClosePad()"
        (keydown.escape)="escape($event)"
      >
        <app-icon name="turn" /><span class="word">Turn</span>
      </button>
      <!-- It lies over the picture, so that neither the row nor the car moves when something comes or goes here. -->
      <div class="above">
        <app-turn-pad
          id="turn-pad"
          [hidden]="!padShows()"
          [ends]="ends()"
          (turn)="scene.turns.next($event)"
          (leave)="closePad()"
        />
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
        } @else if (saysHowToTurn()) {
          <p class="hint">
            <span class="with-mouse">Drag the car to turn it</span>
            <span class="with-finger">Swipe to turn the car</span>
          </p>
        }
      </div>
      <p class="for-screen-readers" role="status">{{ said() }}</p>
    }
  `,
  styleUrl: './car-views.scss',
})
export class CarViews {
  protected readonly at = inject(AtTheCar);
  protected readonly outOfSight = inject(OutOfSight);
  protected readonly scene = inject(SceneStore);
  private readonly screen = inject(PictureScreen);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly turnButton = viewChild<ElementRef<HTMLElement>>('turnButton');

  /** None on the way back to a car that they have turned either. */
  protected readonly shown = computed(() => (this.at.here()?.turned ? null : this.at.view()?.code));
  /** Where the hall did not load there is nothing to turn, and in a small window "Try again" needs the place. */
  protected readonly canTurn = computed(() => this.screen.shows() !== 'failed');
  protected readonly padShows = computed(() => this.canTurn() && this.scene.padIsOpen());
  /** Where the car goes no further. While the camera is on its way nobody can turn it, and the buttons stay as they were. */
  protected readonly ends = linkedSignal<EngineEvents['turned'] | null, readonly Turn[]>({
    source: this.scene.turned,
    computation: (turned, before) => turned?.ends ?? before?.value ?? [],
  });
  protected readonly saysHowToTurn = computed(
    () => this.scene.arrived() !== null && !this.scene.lookedAround(),
  );
  /** Only for a screen reader. What it says is over once the line or the place has changed. */
  protected readonly said = linkedSignal({
    source: () => [this.outOfSight.line()?.words, this.scene.destination()],
    computation: () => '',
  });

  constructor() {
    merge(
      this.scene.turns.pipe(map(() => () => this.fromWhere())),
      this.outOfSight.choices.pipe(map(() => () => this.outOfSight.line()?.words ?? '')),
    )
      .pipe(
        // Emptied before, the region says the same words again.
        tap(() => this.said.set('')),
        debounceTime(PAUSE_MS),
        takeUntilDestroyed(),
      )
      .subscribe((words) => this.said.set(words()));
  }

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
          (shown ?? this.turnButton()?.nativeElement)?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected openOrClosePad(): void {
    if (this.canTurn()) {
      this.scene.lookedAround.set(true);
      this.scene.padIsOpen.update((isOpen) => !isOpen);
    }
  }

  /** The button that opened them keeps the visitor's place. */
  protected closePad(): void {
    this.turnButton()?.nativeElement.focus();
    this.scene.padIsOpen.set(false);
  }

  /** Once they are closed, the key leads up from the car again. */
  protected escape(event: Event): void {
    if (this.padShows()) {
      event.preventDefault();
      this.closePad();
    }
  }

  /** Such as "From the front corner, from above, close." Empty when the visitor has gone on to another place meanwhile. */
  private fromWhere(): string {
    const turned = this.scene.turned();
    const words = turned && seenFrom(turned, !!this.at.view()?.alongM);
    return words ? `${words[0].toUpperCase()}${words.slice(1)}.` : '';
  }
}
