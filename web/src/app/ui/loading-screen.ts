import { Component, computed, input } from '@angular/core';

/** Shows how much of the hall has arrived. */
@Component({
  selector: 'app-loading-screen',
  template: `
    <div
      class="bar"
      role="progressbar"
      aria-label="Loading the hall"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-valuenow]="percent()"
    >
      <div class="arrived" [class.unknown]="percent() === null" [style.width.%]="percent()"></div>
    </div>
    <p>{{ percent() === null ? 'Loading' : percent() + ' %' }}</p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 1rem;
      justify-items: center;
      width: min(20rem, 70vw);
    }

    .bar {
      width: 100%;
      height: 2px;
      background: rgb(from var(--lines) r g b / 50%);
    }

    .arrived {
      height: 100%;
      background: var(--accent);
      box-shadow: 0 0 1rem 0.0625rem rgb(from var(--accent) r g b / 45%);
      transition: width 0.2s;
    }

    /* No number yet: a short piece of the strip, so that the bar is not taken for empty. */
    .unknown {
      width: 15%;
    }

    p {
      margin: 0;
      color: var(--muted);
      font-size: 0.875rem;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
  `,
})
export class LoadingScreen {
  readonly progress = input<{ loaded: number; total: number } | null>(null);

  /** Empty as long as nobody knows how large the files are. */
  protected readonly percent = computed(() => {
    const progress = this.progress();
    return progress && progress.total > 0
      ? Math.min(100, Math.floor((100 * progress.loaded) / progress.total))
      : null;
  });
}
