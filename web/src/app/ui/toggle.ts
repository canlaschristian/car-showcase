import { Component, computed, input, output } from '@angular/core';
import { ControlOption } from './control-option';
import { PricePipe } from './price-pipe';

/**
 * A switch between the first two options of a group, such as the headlights (section 1.1 of PLAN.md). It is on
 * while the first option is chosen: the order of the options in the database decides which one that is.
 */
@Component({
  selector: 'app-toggle',
  imports: [PricePipe],
  template: `
    <button type="button" role="switch" [attr.aria-checked]="on()" (click)="flip()">
      <span class="label">
        {{ label() }}
        @if (options()[0]?.price; as price) {
          <span class="price">+ {{ price | price }}</span>
        }
      </span>
      <span class="state" aria-hidden="true">{{ shown()?.label }}</span>
      <span class="track" aria-hidden="true"></span>
    </button>
  `,
  styles: `
    button {
      display: flex;
      width: 100%;
      align-items: center;
      gap: 0.625rem;
      padding: 0.25rem 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 0.875rem;
      text-align: left;
      cursor: pointer;
    }

    .state {
      flex: 1;
      font-weight: 500;
    }

    .track {
      position: relative;
      /* A long name breaks, and never squeezes it. */
      flex: none;
      width: 2.25rem;
      height: 1.25rem;
      box-sizing: border-box;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: var(--night);
    }

    .track::after {
      position: absolute;
      top: 2px;
      left: 2px;
      width: calc(1.25rem - 6px);
      height: calc(1.25rem - 6px);
      border-radius: 0.125rem;
      background: var(--muted);
      content: '';
      transition: transform 150ms ease-out;
    }

    [aria-checked='true'] .track {
      border-color: var(--accent);
      background: rgb(from var(--accent) r g b / 22%);
    }

    [aria-checked='true'] .track::after {
      background: var(--accent);
      transform: translateX(1rem);
    }

    /* On, it stays orange, and only its ground grows lighter. */
    @media (hover: hover) {
      button:hover .track {
        border-color: var(--text);
        background: var(--raised);
      }

      [aria-checked='true']:hover .track {
        border-color: var(--accent);
        background: rgb(from var(--accent) r g b / 36%);
      }
    }

    @media (forced-colors: active) {
      .track,
      button:hover .track {
        border-color: CanvasText;
        background: Canvas;
        forced-color-adjust: none;
      }

      .track::after {
        background: CanvasText;
      }

      [aria-checked='true'] .track,
      [aria-checked='true']:hover .track {
        border-color: Highlight;
        background: Highlight;
      }

      [aria-checked='true'] .track::after {
        background: HighlightText;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .track::after {
        transition: none;
      }
    }
  `,
})
export class Toggle {
  readonly label = input.required<string>();
  /** The first is "on", the second "off". */
  readonly options = input.required<readonly ControlOption[]>();
  /** The code of the chosen option. */
  readonly chosen = input<string>();
  /** The code of the option that the visitor chose. */
  readonly choose = output<string>();

  protected readonly on = computed(() => this.chosen() === this.options()[0]?.code);
  protected readonly shown = computed(() =>
    this.options().find(({ code }) => code === this.chosen()),
  );

  protected flip(): void {
    const [first, second] = this.options();
    const to = this.on() ? second : first;
    if (to) {
      this.choose.emit(to.code);
    }
  }
}
