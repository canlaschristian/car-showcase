import { Component, computed, inject } from '@angular/core';
import { Quality } from '../../showroom/contract';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { Icon } from '../ui/icon';
import { Switch } from '../ui/switch';
import { SidePanel } from './side-panel';

/** The engine has three levels (section 2.4 of PLAN.md). To choose from are the two ends, and to let it choose. */
const LEVELS: readonly { code: Quality | 'auto'; label: string; words: string }[] = [
  {
    code: 'auto',
    label: 'Automatic',
    words: 'Fits your device, and goes lower when it is slow',
  },
  { code: 'high', label: 'Best', words: 'Sharpest, with glow and the finest cars' },
  { code: 'medium', label: 'Medium', words: 'Between Best and Save battery' },
  { code: 'low', label: 'Save battery', words: 'Softer, without glow' },
];

/** Behind the name of the chosen level, where the picture is on another one. */
const NOW: Record<Quality, string> = {
  high: ', now best',
  medium: ', now medium',
  low: ', now low',
};

/**
 * The settings: whether the camera glides from place to place, how the picture looks, and how one moves. The panel lies
 * where the options of a car lie, so that the car stays in view, bright and whole, and shows at once what a level
 * changes. This browser keeps the choices.
 */
@Component({
  selector: 'app-settings',
  imports: [Icon, SidePanel, Switch],
  template: `
    <section
      id="settings"
      appSidePanel
      #panel="appSidePanel"
      aria-labelledby="settings-title"
      [class.at-a-car]="atACar()"
    >
      <div class="head">
        <h2 id="settings-title" tabindex="-1">Settings</h2>
        <button
          type="button"
          class="button quiet icon"
          aria-label="Close"
          title="Close"
          (click)="panel.close()"
        >
          <app-icon name="close" />
        </button>
      </div>

      <app-switch
        class="part"
        name="glide"
        label="Glide from place to place"
        [hint]="
          glides() ? 'The camera flies to the next car.' : 'The picture changes with a short fade.'
        "
        [on]="glides()"
        (flip)="preferences.chooseGlide(!glides())"
      />

      <fieldset class="part">
        <legend>Picture</legend>
        @for (each of offered(); track each.code) {
          <label>
            <input
              type="radio"
              name="quality"
              [checked]="each.code === level()"
              (change)="choose(each.code)"
            />
            <span class="name"
              >{{ each.label
              }}<span class="now">{{ each.code === level() ? now() : '' }}</span></span
            >&ngsp;
            <span class="words">{{ each.words }}</span>
          </label>
        }
      </fieldset>

      <div class="part">
        <h3>How to move</h3>
        <!-- The screen shows one of them. -->
        <dl class="with-mouse">
          <div>
            <dt>Drag</dt>
            &ngsp;
            <dd>Turn the car, or walk through the hall</dd>
          </div>
          <div>
            <dt>Wheel</dt>
            &ngsp;
            <dd>Come closer, or walk on</dd>
          </div>
          <div>
            <dt><kbd>←</kbd>&ngsp;<kbd>→</kbd></dt>
            &ngsp;
            <dd>The next car</dd>
          </div>
          <div>
            <dt><kbd>Esc</kbd></dt>
            &ngsp;
            <dd>Back to the car, then to the hall</dd>
          </div>
        </dl>
        <dl class="with-finger">
          <div>
            <dt>Swipe</dt>
            &ngsp;
            <dd>Turn the car, or walk through the hall</dd>
          </div>
          <div>
            <dt>Two fingers</dt>
            &ngsp;
            <dd>Come closer</dd>
          </div>
        </dl>
      </div>
    </section>
  `,
  styleUrl: './settings.scss',
})
export class Settings {
  private readonly scene = inject(SceneStore);
  protected readonly preferences = inject(Preferences);

  protected readonly glides = computed(() => this.scene.moveStyle() === 'fly');
  /** Then it lies over the panel of the car, and is as high as that one. */
  protected readonly atACar = computed(() => {
    const at = this.scene.destination()?.at;
    return at === 'car' || at === 'configure';
  });

  protected readonly level = computed(() => this.scene.chosenQuality() ?? 'auto');
  protected readonly offered = computed(() =>
    LEVELS.filter(({ code }) => code !== 'medium' || code === this.level()),
  );
  /** There is no level while there is no picture. */
  protected readonly now = computed(() => {
    const shown = this.scene.quality();
    return shown && shown !== this.level() ? NOW[shown] : '';
  });

  protected choose(level: Quality | 'auto'): void {
    this.scene.chosenQuality.set(level);
    this.preferences.chooseQuality(level);
  }
}
