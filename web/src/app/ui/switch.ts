import { booleanAttribute, Component, input, output } from '@angular/core';

/** A switch with its name and a line about it. What it switches decides whether it is on. */
@Component({
  selector: 'app-switch',
  template: `
    <button
      type="button"
      role="switch"
      [class.boxed]="boxed()"
      [attr.aria-checked]="on()"
      [attr.aria-labelledby]="name() + '-label'"
      [attr.aria-describedby]="hint() ? name() + '-hint' : null"
      (click)="flip.emit()"
    >
      <span class="words">
        <span class="name" [id]="name() + '-label'">{{ label() }}</span>
        @if (hint(); as hint) {
          <span class="hint" [id]="name() + '-hint'">{{ hint }}</span>
        }
      </span>
      <span class="track"></span>
    </button>
  `,
  styles: `
    button {
      display: flex;
      width: 100%;
      min-height: 2.75rem;
      box-sizing: border-box;
      align-items: center;
      gap: var(--s3);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    /* Among the options of a car it stands beside others, and has a frame as they do. */
    .boxed {
      padding: 0 0.625rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      font-size: var(--type-small);
    }

    .words {
      flex: 1;
    }

    .name,
    .hint {
      display: block;
    }

    .name {
      font-weight: 600;
    }

    .hint {
      color: var(--muted);
      font-size: var(--type-small);
    }

    .track {
      position: relative;
      /* A long name breaks, and never squeezes it. */
      flex: none;
      width: 2.5rem;
      height: 1.375rem;
      box-sizing: border-box;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: var(--night);
    }

    .track::after {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 1rem;
      height: calc(100% - 4px);
      border-radius: 0.125rem;
      background: var(--muted);
      content: '';
      transition: transform 150ms ease-out;
    }

    [aria-checked='true'] .track {
      border-color: var(--accent);
      background: var(--chosen);
    }

    [aria-checked='true'] .track::after {
      background: var(--accent);
      transform: translateX(1.0625rem);
    }

    /* On, it stays orange, and only its ground grows lighter. */
    @media (hover: hover) {
      .boxed:hover {
        border-color: var(--text);
        background: var(--raised);
      }

      button:hover .track {
        border-color: var(--text);
        background: var(--raised);
      }

      [aria-checked='true']:hover .track {
        border-color: var(--accent);
        background: rgb(from var(--accent) r g b / 36%);
      }
    }

    .boxed:active,
    button:active .track,
    [aria-checked='true']:active .track {
      background: var(--pressed);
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
export class Switch {
  /** One for each switch on the page. */
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  /** What it does now. */
  readonly hint = input<string>();
  readonly on = input.required<boolean>();
  readonly boxed = input(false, { transform: booleanAttribute });
  readonly flip = output();
}
