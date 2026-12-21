import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** A car on the dial: its name, its place in the hall, and the address of its page. */
export interface DialStop {
  label: string;
  /** 1 is the first bay, as the hall positions count. */
  position: number;
  link: readonly string[];
}

/**
 * The dial along the bottom of the hall (section 1.1 of PLAN.md): the cars from the doors to the last one, and a
 * needle that shows which is ahead. Each name leads to its car.
 */
@Component({
  selector: 'app-dial',
  imports: [RouterLink],
  template: `
    <nav aria-label="Cars in the hall">
      <ol>
        @for (stop of stops(); track stop.position) {
          <li [style.left]="share(stop.position)">
            <a [routerLink]="stop.link" [attr.aria-current]="stop === ahead() ? 'true' : null">
              {{ stop.label }}
            </a>
          </li>
        }
      </ol>
      <span class="needle" aria-hidden="true" [style.left]="share(position())"></span>
    </nav>
  `,
  styles: `
    nav {
      position: relative;
      height: 3.25rem;
      margin: 0 4.5rem;
      border-bottom: 1px solid var(--lines);
    }

    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      position: absolute;
      bottom: 0;
      transform: translateX(-50%);
      white-space: nowrap;
    }

    /* A tick on the line under each name. */
    li::after {
      content: '';
      display: block;
      width: 1px;
      height: 0.5rem;
      margin: 0.375rem auto 0;
      background: var(--lines);
    }

    a {
      display: block;
      padding: 0.25rem 0.375rem;
      color: var(--muted);
      font-size: 0.6875rem;
      letter-spacing: 0.08em;
      text-decoration: none;
      text-transform: uppercase;
    }

    a:hover,
    [aria-current='true'] {
      color: var(--text);
    }

    .needle {
      position: absolute;
      bottom: -0.375rem;
      width: 2px;
      height: 1.25rem;
      margin-left: -1px;
      background: var(--accent);
      box-shadow: 0 0 0.75rem rgb(from var(--accent) r g b / 60%);
    }
  `,
})
export class Dial {
  readonly stops = input.required<readonly DialStop[]>();
  /** Where the visitor is: 0 at the doors, 1 at the first bay. */
  readonly position = input.required<number>();

  /** The last car stands at the right end of the dial. */
  private readonly end = computed(() =>
    Math.max(1, ...this.stops().map(({ position }) => position)),
  );

  /** The car ahead: the one that the visitor is nearer to than to the place before or after it. */
  protected readonly ahead = computed(() => {
    const position = this.position();
    return this.stops().find((stop) => Math.abs(stop.position - position) < 0.5) ?? null;
  });

  protected share(position: number): string {
    const share = Math.min(1, Math.max(0, position / this.end()));
    return `${Math.round(share * 100_000) / 1000}%`;
  }
}
