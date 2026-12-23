import { Component, computed, inject, signal } from '@angular/core';
import { Quality } from '../../showroom/contract';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { ControlOption } from '../ui/control-option';
import { SegmentedControl } from '../ui/segmented-control';
import { Toggle } from '../ui/toggle';

const LEVELS: readonly (ControlOption & { code: Quality | 'auto' })[] = [
  { code: 'auto', label: 'Automatic', price: 0 },
  { code: 'high', label: 'High', price: 0 },
  { code: 'medium', label: 'Medium', price: 0 },
  { code: 'low', label: 'Low', price: 0 },
];

const NUMBER_KEYS: readonly ControlOption[] = [
  { code: 'on', label: 'Choose the view of a car', price: 0 },
  { code: 'off', label: 'Off', price: 0 },
];

/**
 * The menu "Settings" in the footer: the level of the picture (section 2.4 of PLAN.md), and a switch for the number
 * keys. The browser opens and closes it, also with Escape and with a click beside it, and draws it over everything.
 */
@Component({
  selector: 'app-settings',
  imports: [SegmentedControl, Toggle],
  template: `
    <button type="button" class="opener" popovertarget="settings" [attr.aria-expanded]="open()">
      Settings
    </button>
    <section
      id="settings"
      popover
      role="dialog"
      aria-labelledby="settings-title"
      (toggle)="open.set($event.newState === 'open')"
    >
      <header>
        <h2 id="settings-title">Settings</h2>
        <button type="button" class="button" popovertarget="settings" popovertargetaction="hide">
          Close
        </button>
      </header>
      <app-segmented-control
        name="quality"
        label="Picture quality"
        [options]="levels"
        [chosen]="level()"
        (choose)="choose($event)"
      />
      <p class="hint">
        @if (shown(); as shown) {
          Now on {{ shown }}.
        }
        A lower level is faster and saves battery.
      </p>
      <app-toggle
        label="Keys 1 to 5"
        [options]="numberKeys"
        [chosen]="preferences.numberKeys() ? 'on' : 'off'"
        (choose)="preferences.switchNumberKeys($event === 'on')"
      />
    </section>
  `,
  styleUrl: './settings.css',
})
export class Settings {
  private readonly scene = inject(SceneStore);
  protected readonly preferences = inject(Preferences);

  protected readonly levels = LEVELS;
  protected readonly numberKeys = NUMBER_KEYS;
  /** The browser says so, a moment later. */
  protected readonly open = signal(false);

  protected readonly level = computed(() => this.scene.chosenQuality() ?? 'auto');
  /** The name of the level that the picture is on. Empty while there is no picture. */
  protected readonly shown = computed(
    () => LEVELS.find(({ code }) => code === this.scene.quality())?.label,
  );

  protected choose(code: string): void {
    const level = code as Quality | 'auto';
    this.scene.chosenQuality.set(level);
    this.preferences.chooseQuality(level);
  }
}
