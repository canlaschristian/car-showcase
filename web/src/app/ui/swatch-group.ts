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
        <span class="label">{{ label() }}</span>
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
    }

    .shown {
      margin-left: 0.375rem;
      font-size: 0.875rem;
      font-weight: 500;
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

    /* Square with small corners and an opaque border, as every control of the page. A large rounded border and one
       that lets the colour through each cost the graphics card a shader of its own the first time, and the second
       held the first way to the configurator for 78 ms (docs/performance.md). */
    label {
      position: relative;
      width: 2.25rem;
      height: 2.25rem;
      box-sizing: border-box;
      border: 1px solid color-mix(in srgb, var(--panel), var(--text) 45%);
      border-radius: 0.25rem;
      cursor: pointer;
    }

    /* The gap shows the mark on every colour. */
    label:has(:checked) {
      box-shadow:
        0 0 0 2px var(--panel),
        0 0 0 4px var(--accent);
    }

    /* Outside the mark, so that both are seen. */
    label:has(:focus-visible) {
      outline: 2px solid var(--text);
      outline-offset: 6px;
    }

    @media (hover: hover) {
      label:not(:has(:checked)):hover {
        box-shadow:
          0 0 0 2px var(--panel),
          0 0 0 3px var(--text);
      }
    }

    /* In the high contrast mode of Windows a colour keeps its own, or all of them would look alike. */
    @media (forced-colors: active) {
      label {
        border-color: CanvasText;
        forced-color-adjust: none;
      }

      label:has(:checked) {
        box-shadow:
          0 0 0 2px Canvas,
          0 0 0 4px Highlight;
      }

      label:has(:focus-visible) {
        outline-color: CanvasText;
      }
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
