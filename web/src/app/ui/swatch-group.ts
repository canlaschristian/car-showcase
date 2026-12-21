import { Component, computed, input, output } from '@angular/core';
import { ControlOption } from './control-option';
import { PricePipe } from './price-pipe';

/**
 * A group of colours to choose one from, such as the paints (section 1.1 of PLAN.md). Each colour is a radio
 * button, so the arrow keys move between them and a screen reader names the colour and its price. The name of the
 * chosen colour stands next to the name of the group.
 */
@Component({
  selector: 'app-swatch-group',
  imports: [PricePipe],
  template: `
    <fieldset>
      <legend>
        {{ label() }}
        @if (shown(); as shown) {
          <span class="shown">
            {{ shown.label }}
            @if (shown.price > 0) {
              <span class="price">+ {{ shown.price | price }}</span>
            }
          </span>
        }
      </legend>
      <div class="swatches">
        @for (option of options(); track option.code) {
          <label [style.background-color]="option.swatchHex">
            <input
              type="radio"
              class="for-screen-readers"
              [name]="name()"
              [checked]="option.code === chosen()"
              (change)="choose.emit(option.code)"
            />
            <span class="for-screen-readers">
              {{ option.label }}
              @if (option.price > 0) {
                + {{ option.price | price }}
              }
            </span>
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    fieldset {
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    legend {
      margin: 0 0 0.5rem;
      padding: 0;
      color: var(--muted);
      font-size: 0.8125rem;
    }

    .shown {
      margin-left: 0.5rem;
      color: var(--text);
    }

    .price {
      margin-left: 0.25rem;
      color: var(--muted);
    }

    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: 0.625rem;
    }

    /* Square with small corners, as every control of the page: a large rounded border costs the graphics card a
       shader of its own the first time. */
    label {
      position: relative;
      width: 2.25rem;
      height: 2.25rem;
      box-sizing: border-box;
      border: 1px solid rgb(from var(--text) r g b / 35%);
      border-radius: 0.25rem;
      cursor: pointer;
    }

    label:has(:checked) {
      box-shadow:
        0 0 0 2px var(--panel),
        0 0 0 4px var(--accent);
    }

    label:has(:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 6px;
    }
  `,
})
export class SwatchGroup {
  /** The name of the radio buttons: one for each group on the page. */
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly options = input.required<readonly ControlOption[]>();
  /** The code of the chosen option. */
  readonly chosen = input<string>();
  /** The code of the option that the visitor chose. */
  readonly choose = output<string>();

  protected readonly shown = computed(() =>
    this.options().find(({ code }) => code === this.chosen()),
  );
}
