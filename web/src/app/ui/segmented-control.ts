import { Component, input, output } from '@angular/core';
import { ControlOption } from './control-option';
import { PricePipe } from './price-pipe';

/**
 * A row of a few options to choose one from, such as the finishes (section 1.1 of PLAN.md), each with its name and
 * the price of one that costs extra. They are radio buttons, so the arrow keys move between them.
 */
@Component({
  selector: 'app-segmented-control',
  imports: [PricePipe],
  template: `
    <fieldset>
      <legend class="label">{{ label() }}</legend>
      <div class="segments">
        @for (option of options(); track option.code) {
          <label>
            <input
              type="radio"
              class="for-screen-readers"
              [name]="name()"
              [checked]="option.code === chosen()"
              (change)="choose.emit(option.code)"
            />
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

    /* Side by side and equally wide. A longer word takes what it needs, and what has no room goes to a second row, as
       with the text spacing that a reader may ask for (WCAG 1.4.12). */
    .segments {
      display: flex;
      flex-wrap: wrap;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
    }

    label {
      position: relative;
      display: grid;
      flex: 1 1 0;
      min-width: min-content;
      box-sizing: border-box;
      align-content: center;
      justify-items: center;
      gap: 0.125rem;
      min-height: 2.75rem;
      padding: 0.25rem 0.5rem;
      font-size: 0.875rem;
      line-height: 1.2;
      text-align: center;
      cursor: pointer;
    }

    label + label {
      border-left: 1px solid var(--lines);
    }

    label:has(:checked) {
      background: rgb(from var(--accent) r g b / 14%);
      box-shadow: inset 0 -2px 0 var(--accent);
    }

    /* Outside the mark, so that both are seen, and above the option beside it. */
    label:has(:focus-visible) {
      z-index: 1;
      outline: 2px solid var(--text);
      outline-offset: 2px;
    }

    .price {
      color: var(--muted);
      font-size: 0.75rem;
    }

    @media (hover: hover) {
      label:not(:has(:checked)):hover {
        background: var(--raised);
      }
    }

    label:not(:has(:checked)):active {
      background: var(--pressed);
    }

    @media (forced-colors: active) {
      label:has(:checked) {
        background: Highlight;
        box-shadow: none;
        color: HighlightText;
        forced-color-adjust: none;
      }

      label:has(:checked) .price {
        color: inherit;
      }

      label:has(:focus-visible) {
        outline-color: CanvasText;
      }
    }

    /* Beside the picture there is room for each name on one line. */
    @media (min-width: 48rem) {
      label {
        min-width: max-content;
      }
    }
  `,
})
export class SegmentedControl {
  /** The name of the radio buttons: one for each group on the page. */
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly options = input.required<readonly ControlOption[]>();
  /** The code of the chosen option. */
  readonly chosen = input<string>();
  /** The code of the option that the visitor chose. */
  readonly choose = output<string>();
}
