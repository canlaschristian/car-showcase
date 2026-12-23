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

    /* Its corners and its shadow are hardly seen. They let the graphics card prepare the shader for a rounded box with
       a shadow while the hall loads. The chosen options of the configurator are such boxes, and the first one held the
       way there for 83 ms (docs/performance.md). */
    .bar {
      width: 100%;
      height: 2px;
      border-radius: 1px;
      background: rgb(from var(--lines) r g b / 50%);
      box-shadow: inset 0 -1px 0 rgb(from var(--lines) r g b / 50%);
    }

    .arrived {
      height: 100%;
      background: var(--accent);
      box-shadow: 0 0 1rem 0.0625rem rgb(from var(--accent) r g b / 45%);
      transition: width 0.2s;
    }

    @media (forced-colors: active) {
      .bar {
        background: GrayText;
      }

      .arrived {
        background: Highlight;
      }
    }

    /* No number yet: a short piece of the strip, so that the bar is not taken for empty. */
    .unknown {
      width: 15%;
    }

    /* In the typeface of the device, because this text comes before that of the page. */
    p {
      margin: 0;
      color: var(--muted);
      font-family: system-ui, sans-serif;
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
