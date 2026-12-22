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
    /* It lies on the picture without a ground of its own, so its line is lighter than those of the panels. */
    nav {
      --line: rgb(from var(--text) r g b / 60%);

      position: relative;
      height: 3.25rem;
      margin: 0 4.5rem;
      border-bottom: 1px solid var(--line);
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
      background: var(--line);
    }

    a {
      display: block;
      padding: 0.25rem 0.375rem;
      font-size: 0.875rem;
      font-weight: 600;
      text-decoration-line: none;
      text-underline-offset: 0.25em;
    }

    [aria-current='true'] {
      font-weight: 800;
    }

    @media (hover: hover) {
      a:hover {
        text-decoration-line: underline;
      }
    }

    /* On a phone two larger names would nearly touch. */
    @media (max-width: 47.99rem) {
      a {
        font-size: 0.75rem;
      }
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
