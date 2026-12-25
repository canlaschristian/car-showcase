import { Component, input, output } from '@angular/core';
import { ControlOption } from './control-option';
import { PricePipe } from './price-pipe';

/**
 * A group of colours to choose one from, such as the paints (section 1.1 of PLAN.md), each with its name and the
 * price of one that costs extra under it. They are radio buttons, so the arrow keys move between them.
 */
@Component({
  selector: 'app-swatch-group',
  imports: [PricePipe],
  template: `
    <fieldset>
      <legend class="label">{{ label() }}</legend>
      <div class="swatches">
        @for (option of options(); track option.code) {
          <label>
            <input
              type="radio"
              class="for-screen-readers"
              [name]="name()"
              [checked]="option.code === chosen()"
              (change)="choose.emit(option.code)"
            />
            <span class="color" [style.background-color]="option.swatchHex"></span>
            <span>{{ option.label }}</span>
            @if (option.price > 0) {
              <!-- The space keeps name and price apart for a screen reader. -->
              <span class="price"> + {{ option.price | price }}</span>
            }
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }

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

    /* Four in a row, all equally wide, so that the colours of every group stand below one another. Where a quarter of
       the row has no room for a name, there are fewer. */
    .swatches {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(max(3.25rem, 25% - 0.5rem), 1fr));
      gap: 0.625rem;
    }

    label {
      position: relative;
      display: grid;
      min-width: 0;
      align-content: start;
      gap: 0.125rem;
      font-size: 0.75rem;
      line-height: 1.2;
      overflow-wrap: anywhere;
      cursor: pointer;
    }

    /* Narrow letters where a column is narrow, as on a small phone, so that a name of two words keeps its line. */
    @container (width < 19rem) {
      label {
        font-stretch: 85%;
      }
    }

    /* Square with small corners and an opaque border, as every control of the page. A large rounded border and one
       that lets the colour through each cost the graphics card a shader of its own the first time, and the second
       held the first way to the configurator for 78 ms (docs/performance.md). */
    .color {
      height: 1.75rem;
      box-sizing: border-box;
      margin-bottom: 0.25rem;
      border: 1px solid color-mix(in srgb, var(--panel), var(--text) 45%);
      border-radius: 0.25rem;
    }

    .price {
      color: var(--muted);
    }

    /* The gap shows the mark on every colour. */
    :checked ~ .color {
      box-shadow:
        0 0 0 2px var(--panel),
        0 0 0 4px var(--accent);
    }

    /* Around the name too, and outside the mark, so that both are seen. */
    label:has(:focus-visible) {
      outline: 2px solid var(--text);
      outline-offset: 6px;
    }

    @media (hover: hover) {
      label:hover :not(:checked) ~ .color {
        box-shadow:
          0 0 0 2px var(--panel),
          0 0 0 3px var(--text);
      }
    }

    /* In the high contrast mode of Windows a colour keeps its own, or all of them would look alike. */
    @media (forced-colors: active) {
      .color {
        border-color: CanvasText;
        forced-color-adjust: none;
      }

      :checked ~ .color {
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
}
