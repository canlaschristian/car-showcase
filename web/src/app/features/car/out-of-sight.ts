import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { Subject } from 'rxjs';
import { PictureScreen } from '../../core/picture-screen';
import { BuildStore } from '../../data/build-store';
import { wordsOf } from '../../data/choices';
import { SceneStore } from '../../data/scene-store';
import { AtACar, AtTheCar } from './at-the-car';

/** The line on the picture, with the words of its one button. */
interface Line {
  /** Empty when only the way back is left to say. */
  words: string;
  button: string;
}

/**
 * What a visitor has just chosen and does not see from where they look, such as the brake calipers behind the rims
 * (section 2.4 of PLAN.md). A line says where it is and offers the view that shows it, and from there the way back. The
 * camera moves only at a press: whoever compares two options needs a picture that stands still.
 */
@Injectable()
export class OutOfSight {
  private readonly at = inject(AtTheCar);
  private readonly build = inject(BuildStore);
  private readonly scene = inject(SceneStore);
  private readonly screen = inject(PictureScreen);

  /** Changes when the visitor goes on to another car, page or part, or turns the car themselves. Then the line goes. */
  private readonly stay = computed(() =>
    [this.at.slug(), this.at.configures(), this.at.part(), this.scene.ownTurns()].join(' '),
  );
  /** The option that the visitor has chosen last, by its code. What changes without a choice, such as a reset, ends it. */
  private readonly last = linkedSignal<string, string | null>({
    source: () => `${this.stay()} ${this.build.link()}`,
    computation: () => null,
  });
  /** Where the visitor stood before they went to look at something. */
  private readonly before = linkedSignal<string, AtACar | null>({
    source: this.stay,
    computation: () => null,
  });

  /** The last choice when it is out of sight, and the view that shows it. Without the hall no view shows anything. */
  private readonly hidden = computed(() => {
    if (this.screen.shows() === 'failed') {
      return null;
    }
    const choice = this.build.choices().find(({ option }) => option.code === this.last());
    const seen = this.at.seen();
    if (!choice?.group.hiddenHint || !seen || choice.group.shownIn.includes(seen.code)) {
      return null;
    }
    const [first] = choice.group.shownIn;
    const view = this.at.car()?.views.find(({ code }) => code === first);
    return view ? { choice, view } : null;
  });

  readonly line = computed<Line | null>(() => {
    const hidden = this.hidden();
    if (hidden) {
      const { choice, view } = hidden;
      return {
        words: `${wordsOf(choice)}: ${choice.group.hiddenHint}.`,
        button: view.alongM > 0 ? 'Look closer' : `See the ${view.label.toLowerCase()}`,
      };
    }
    return this.before() ? { words: '', button: 'Back to where you were' } : null;
  });

  /** Every choice, also one that the visitor sees. */
  readonly choices = new Subject<void>();

  /** The visitor has chosen an option, and the car has it already. */
  tell(option: string): void {
    this.last.set(option);
    this.choices.next();
  }

  /** What the button does: it leads to what the line speaks of, or back to where the visitor stood first. */
  follow(): void {
    const hidden = this.hidden();
    const before = this.before();
    if (hidden) {
      this.before.set(before ?? this.at.here());
      this.at.lookAside(hidden.view.code);
    } else if (before) {
      this.before.set(null);
      this.at.comeBack(before);
    }
  }

  /** The visitor has gone to a view by themselves. */
  forget(): void {
    this.last.set(null);
    this.before.set(null);
  }
}
