import {
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, tap } from 'rxjs';
import { EngineEvents, Turn } from '../../../showroom/contract';
import { Covers } from '../../core/covers';
import { seenFrom } from '../../core/seen-from';
import { SceneStore } from '../../data/scene-store';
import { Icon } from '../../ui/icon';
import { TurnPad } from '../../ui/turn-pad';
import { AtTheCar } from './at-the-car';

/** So long after the last press of a button the visitor pauses, in ms. Before that a screen reader would stammer. */
const PAUSE_MS = 1000;

/**
 * The views of the car, on the floor of the picture that they belong to. The one that shows is white, as every sign for
 * where the visitor is, until they turn the car themselves. A button beside them opens those that turn it, and until the
 * visitor has done so a hint says how to do it by hand. A browser that cannot draw in 3D shows a picture, and that has
 * only one view.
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
        [attr.aria-expanded]="scene.padIsOpen()"
        (click)="openOrClosePad()"
        (keydown.escape)="escape($event)"
      >
        <app-icon name="turn" /><span class="word">Turn</span>
      </button>
      <!-- It lies over the picture, so that neither the row nor the car moves when something comes or goes here. -->
      <div class="above">
        <app-turn-pad
          id="turn-pad"
          [hidden]="!scene.padIsOpen()"
          [ends]="ends()"
          (turn)="scene.turns.next($event)"
          (leave)="closePad()"
        />
        @if (saysHowToTurn()) {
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
  protected readonly scene = inject(SceneStore);
  private readonly turnButton = viewChild<ElementRef<HTMLElement>>('turnButton');

  protected readonly shown = computed(() =>
    this.scene.turned()?.byHand ? null : this.at.view()?.code,
  );
  /** Where the car goes no further. While the camera is on its way nobody can turn it, and the buttons stay as they were. */
  protected readonly ends = linkedSignal<EngineEvents['turned'] | null, readonly Turn[]>({
    source: this.scene.turned,
    computation: (turned, before) => turned?.ends ?? before?.value ?? [],
  });
  protected readonly saysHowToTurn = computed(
    () => this.scene.arrived() !== null && !this.scene.lookedAround(),
  );
  /** Only for a screen reader. Emptied before, the region says the same words again. */
  protected readonly said = signal('');

  constructor() {
    this.scene.turns
      .pipe(
        tap(() => this.said.set('')),
        debounceTime(PAUSE_MS),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.said.set(this.fromWhere()));
  }

  protected look(code: string): void {
    this.scene.lookedAround.set(true);
    this.at.look(code);
  }

  protected openOrClosePad(): void {
    this.scene.lookedAround.set(true);
    this.scene.padIsOpen.update((isOpen) => !isOpen);
  }

  /** The button that opened them keeps the visitor's place. */
  protected closePad(): void {
    this.turnButton()?.nativeElement.focus();
    this.scene.padIsOpen.set(false);
  }

  /** Once they are closed, the key leads up from the car again. */
  protected escape(event: Event): void {
    if (this.scene.padIsOpen()) {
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
