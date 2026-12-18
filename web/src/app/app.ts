import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CatalogueStore } from './data/catalogue-store';
import { PAGE_COMMIT } from './data/page-commit';

/** The frame around every page. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <div class="light-strip"></div>
    <main>
      @if (catalogue.state() === 'failed') {
        <p role="alert">
          The cars did not load.
          <button type="button" (click)="catalogue.reload()">Try again</button>
        </p>
      }
      <router-outlet />
    </main>
    <footer>
      <p>
        Longhall is a non-commercial portfolio project. It is not affiliated with or endorsed by any
        car maker. Names only identify the cars. Prices are invented. Complaints: the
        <a href="https://github.com/canlaschristian/car-showcase/issues">Issues page</a> of the
        repository.
      </p>
      <p>Commit {{ commit }}</p>
    </footer>
  `,
  styles: `
    :host {
      --edge: clamp(1.5rem, 7vw, 7rem);

      display: grid;
      grid-template-rows: auto 1fr auto;
      box-sizing: border-box;
      min-height: 100dvh;
      padding: var(--edge);
      overflow-x: clip;
    }

    /* It runs out of the picture on the right, because the hall is long. */
    .light-strip {
      height: 3px;
      margin-right: calc(-1 * var(--edge));
      background: var(--accent);
      box-shadow: 0 0 2rem 0.125rem rgb(from var(--accent) r g b / 45%);
    }

    [role='alert'] {
      margin: 2rem 0 0;
    }

    button {
      margin-left: 0.5rem;
      padding: 0.5rem 1rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: var(--panel);
      color: var(--text);
      font: inherit;
      cursor: pointer;
    }

    footer {
      margin-top: 5rem;
      color: var(--muted);
      font-size: 0.875rem;
      line-height: 1.6;
    }

    footer p {
      max-width: 70ch;
      margin: 0 0 0.75rem;
    }
  `,
})
export class App {
  protected readonly catalogue = inject(CatalogueStore);
  protected readonly commit = inject(PAGE_COMMIT);
}
