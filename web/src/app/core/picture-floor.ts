import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { EngineEvents, Turn } from '../../showroom/contract';
import { Place } from '../data/place';
import { SceneStore } from '../data/scene-store';
import { Hint } from '../ui/hint';
import { Icon } from '../ui/icon';
import { TurnPad } from '../ui/turn-pad';
import { Covers } from './covers';
import { PictureScreen } from './picture-screen';
import { saidAfterAPause } from './said-after-a-pause';
import { seenFrom } from './seen-from';
import { GivesWay } from './side-panel';

/**
 * The floor of the picture of a car. A button on it opens those that turn the car, and a hint teaches how to turn it by
 * hand, and then how to come closer. A page puts in here what else belongs to the picture: a group of buttons, such as
 * the views of the car, stands beside that button, and everything else above it. A browser that cannot draw in 3D shows
 * a picture, on which none of this makes sense.
 */
@Component({
  selector: 'app-picture-floor',
  imports: [Hint, Icon, TurnPad],
  // It begins at the left edge of the window, so that it counts as part of the lower edge of the picture.
  hostDirectives: [Covers, GivesWay],
  template: `
    @if (scene.canDraw()) {
      <ng-content select="[role=group]" />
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
          (turn)="scene.turn($event)"
          (leave)="closePad()"
        />
        <ng-content />
        <app-hint [gesture]="gesture()" [still]="scene.moveStyle() === 'cut'" />
      </div>
      <p class="for-screen-readers" role="status">{{ said() }}</p>
    }
  `,
  styleUrl: './picture-floor.scss',
})
export class PictureFloor {
  /** Whether there is room for the hint. What the page has to say above the button takes its place. */
  readonly hasRoom = input(true);

  protected readonly scene = inject(SceneStore);
  private readonly destination = inject(Place).now;
  private readonly screen = inject(PictureScreen);
  private readonly turnButton = viewChild<ElementRef<HTMLElement>>('turnButton');

  /** Where the hall did not load there is nothing to turn, and in a small window "Try again" needs the place. */
  protected readonly canTurn = computed(() => this.screen.shows() !== 'failed');
  protected readonly padShows = computed(() => this.canTurn() && this.scene.padIsOpen());
  /** What to teach here. The page of a car opens while the camera still stands in the hall, which has hints of its own. */
  protected readonly gesture = computed(() =>
    this.hasRoom() && this.scene.arrived()?.at !== 'hall' ? this.scene.hint() : null,
  );
  /** Where the car goes no further. While the camera is on its way nobody can turn it, and the buttons stay as they were. */
  protected readonly ends = linkedSignal<EngineEvents['turned'] | null, readonly Turn[]>({
    source: this.scene.turned,
    computation: (turned, before) => turned?.ends ?? before?.value ?? [],
  });
  protected readonly said = saidAfterAPause(
    this.scene.turns,
    () => this.fromWhere(),
    this.destination,
  );

  /** Gives the focus to the button that opens the others. */
  focus(): void {
    this.turnButton()?.nativeElement.focus();
  }

  protected openOrClosePad(): void {
    if (this.padShows()) {
      this.scene.closePad();
    } else if (this.canTurn()) {
      this.scene.openPad();
    }
  }

  /** The button that opened them keeps the visitor's place. */
  protected closePad(): void {
    this.focus();
    this.scene.closePad();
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
    const [place, turned] = [this.destination(), this.scene.turned()];
    const isAtTheWheels = !!place && 'view' in place && place.view.alongM > 0;
    const words = turned && seenFrom(turned, isAtTheWheels);
    return words ? `${words[0].toUpperCase()}${words.slice(1)}.` : '';
  }
}
