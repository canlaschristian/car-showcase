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
 * needle that shows which is ahead. Each name leads to its car. A screen too narrow for five names shows only that of
 * the car ahead, and the ticks of the others lead to them.
 */
@Component({
  selector: 'app-dial',
  imports: [RouterLink],
  template: `
    <nav aria-label="Cars in the hall" [style.--between]="share(1)">
      <ol>
        @for (stop of stops(); track stop.position) {
          <li [style.left]="share(stop.position)" [class.named]="stop === named()">
            <a [routerLink]="stop.link" [attr.aria-current]="stop === ahead() ? 'true' : null">
              <span>{{ stop.label }}</span>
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
      /* The name of the car ahead lies over its neighbours here, and not over a panel on the page. */
      isolation: isolate;
      height: 3.25rem;
      /* Half the longest name fits beside the last tick. */
      margin: 0 5.75rem;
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

    /* Five names need about 60rem side by side. Below that the car ahead has one, and each other car has only its
       tick, which takes a finger from halfway to its neighbours. A long name lies over the ticks beside it, so their
       place goes down into the last line of the page, whose text takes no clicks: that leaves a finger 34 px beside a
       name, and 56 px elsewhere. */
    @media (max-width: 63.99rem) {
      li {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: var(--between);
      }

      li.named {
        z-index: 1;
      }

      li:not(.named) a {
        position: absolute;
        inset: auto 0 -1.25rem;
        height: 3.5rem;
        padding: 0;
      }

      /* A screen reader still reads it. */
      li:not(.named) span {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }

      @media (hover: hover) {
        li:has(a:hover)::after {
          background: var(--text);
        }
      }
    }

    /* The first car stands a fifth of the way along, so its name needs less room beside the line. */
    @media (max-width: 47.99rem) {
      nav {
        margin-left: 1.5rem;
      }
    }

    /* A phone at a zoom of 150% or more: half the name of the first car still fits on its left. */
    @media (max-width: 17.99rem) {
      nav {
        margin-left: 2rem;
      }

      li.named a {
        padding-inline: 0;
        font-stretch: 75%;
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

    @media (forced-colors: active) {
      li::after {
        background: CanvasText;
      }

      .needle {
        background: Highlight;
        forced-color-adjust: none;
      }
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

  /** The car whose name a narrow screen shows: the nearest, which at the doors is the first. */
  protected readonly named = computed(() => {
    const away = (stop: DialStop) => Math.abs(stop.position - this.position());
    return this.stops().reduce<DialStop | null>(
      (nearest, stop) => (nearest && away(nearest) <= away(stop) ? nearest : stop),
      null,
    );
  });

  protected share(position: number): string {
    const share = Math.min(1, Math.max(0, position / this.end()));
    return `${Math.round(share * 100_000) / 1000}%`;
  }
}
