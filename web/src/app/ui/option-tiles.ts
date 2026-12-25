import { booleanAttribute, Component, input, output } from '@angular/core';
import { Icon } from './icon';
import { PricePipe } from './price-pipe';

/** How an option looks before it is chosen. The rows of the option say it (features/car/option-look.ts). */
export type Look =
  /** One colour, such as a paint. */
  | { kind: 'plain'; color: string }
  /** The paint of the car with a shine: how strong its clear coat is, and how metallic it is, each from 0 to 1. */
  | { kind: 'shine'; color: string; clear: number; metal: number }
  /** A light wall in this colour with dark bands. */
  | { kind: 'stripes'; color: string }
  | { kind: 'picture'; url: string };

/** An option as its tile shows it. */
export interface Tile {
  readonly code: string;
  readonly label: string;
  readonly price: number;
  readonly look: Look | null;
}

/** With more than these in a row there is no room for a look beside a name. */
const SIDE_BY_SIDE = 3;

/**
 * A group of options to choose one from (section 1.1 of PLAN.md): a tile for each, with its look, its name, and its
 * price when it costs something. They are radio buttons, so the arrow keys move between them.
 */
@Component({
  selector: 'app-option-tiles',
  imports: [Icon, PricePipe],
  template: `
    <div
      role="radiogroup"
      class="group"
      [class.has-brief]="brief()"
      [class.named]="named()"
      [attr.aria-labelledby]="name() + '-label'"
    >
      <h2 [id]="name() + '-label'">
        <span class="whole">{{ label() }}</span>
        @if (brief(); as brief) {
          <span class="brief" aria-hidden="true">{{ brief }}</span>
        }
      </h2>
      <div class="tiles" [class.above]="options().length > sideBySide">
        @for (option of options(); track option.code) {
          <label>
            <input
              type="radio"
              [name]="name()"
              [checked]="option.code === chosen()"
              (change)="choose.emit(option.code)"
            />
            @if (option.look; as look) {
              @if (look.kind === 'picture') {
                <img class="look picture" [src]="look.url" alt="" width="128" height="128" />
              } @else {
                <span
                  class="look"
                  [class.shine]="look.kind === 'shine'"
                  [class.stripes]="look.kind === 'stripes'"
                  [style.--color]="look.color"
                  [style.--clear]="look.kind === 'shine' ? look.clear : null"
                  [style.--metal]="look.kind === 'shine' ? look.metal : null"
                ></span>
              }
            }
            <span class="words">
              <span class="name">{{ option.label }}</span>
              @if (option.price > 0) {
                <!-- The space keeps name and price apart for a screen reader. -->
                <span class="price"> + {{ option.price | price }}</span>
              }
            </span>
            <span class="tick"><app-icon name="tick" /></span>
          </label>
        }
      </div>
    </div>
  `,
  styleUrl: './option-tiles.scss',
})
export class OptionTiles {
  /** The name of the radio buttons: one for each group on the page. */
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  /** A shorter heading, which stands beside the tiles where the panel has little height. */
  readonly brief = input<string | null>(null);
  /** Whether the heading shows there too. Without it, tiles that speak for themselves have none on such a panel. */
  readonly named = input(false, { transform: booleanAttribute });
  readonly options = input.required<readonly Tile[]>();
  /** The code of the chosen option. */
  readonly chosen = input<string>();
  /** The code of the option that the visitor chose. */
  readonly choose = output<string>();

  protected readonly sideBySide = SIDE_BY_SIDE;
}
