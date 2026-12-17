import { Component } from '@angular/core';
import { StatusLine } from './core/status-line';

@Component({
  selector: 'app-root',
  imports: [StatusLine],
  template: `
    <main>
      <div class="light-strip"></div>
      <h1>Longhall</h1>
      <p>A 3D car showroom in the browser. The hall is still being built.</p>
    </main>
    <app-status-line />
  `,
  styles: `
    :host {
      --edge: clamp(1.5rem, 7vw, 7rem);

      display: grid;
      grid-template-rows: 1fr auto;
      gap: 3rem;
      box-sizing: border-box;
      min-height: 100dvh;
      padding: var(--edge);
      overflow: hidden;
    }

    main {
      align-self: center;
    }

    /* It runs out of the picture on the right, because the hall is long. */
    .light-strip {
      height: 3px;
      margin-right: calc(-1 * var(--edge));
      background: var(--accent);
      box-shadow: 0 0 2rem 0.125rem rgb(from var(--accent) r g b / 45%);
    }

    h1 {
      margin: 0.35em 0 0.2em -0.05em;
      font-size: clamp(3.5rem, 15vw, 11rem);
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.04em;
    }

    p {
      max-width: 34ch;
      margin: 0;
      color: var(--muted);
      font-size: clamp(1.125rem, 1.8vw, 1.5rem);
      line-height: 1.5;
      text-wrap: balance;
    }
  `,
})
export class App {}
