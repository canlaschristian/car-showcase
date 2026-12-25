import { Component, computed, input } from '@angular/core';

/** The page counts in the megabytes that shops and download pages use: a million bytes. */
const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);

/**
 * Says what the visitor waits for, and how much of it has come: a bar, and a line below it. It shows after 0.3 s, because
 * on a fast line, or with the files of the last visit, nobody waits longer.
 */
@Component({
  selector: 'app-loading-screen',
  template: `
    <div
      class="bar"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-label]="words()"
      [attr.aria-valuenow]="percent()"
      [attr.aria-valuetext]="amount()"
    >
      <div class="arrived" [class.unknown]="percent() === null" [style.width.%]="percent()"></div>
    </div>
    <p aria-hidden="true">
      <span>{{ words() }}</span>
      @if (amount(); as amount) {
        <span>{{ amount }}</span>
      }
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.375rem;
      width: min(20rem, 70vw);
      animation: appear 0.2s 0.3s both;
    }

    @keyframes appear {
      from {
        opacity: 0;
      }
    }

    /* Its corners and its shadow are hardly seen. They let the graphics card prepare the shader for a rounded box with
       a shadow while the hall loads. The chosen options of the configurator are such boxes, and the first one held the
       way there for 83 ms (docs/performance.md). */
    .bar {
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

    /* Where there is room for the bar alone, the place that holds it takes the words away with --loading-words. On a
       phone whose page somebody has made twice as large they take two lines. */
    p {
      display: var(--loading-words, flex);
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 1rem;
      margin: 0;
      color: var(--muted);
      font-size: var(--type-small);
      line-height: 1.25;
    }
  `,
})
export class LoadingScreen {
  readonly progress = input<{ loaded: number; total: number } | null>(null);
  /** Whether the hall is there already, and only its cars are missing. */
  readonly forCars = input(false);

  /** Empty as long as nobody knows how large the files are. */
  protected readonly percent = computed(() => {
    const progress = this.progress();
    return progress && progress.total > 0
      ? Math.min(100, Math.floor((100 * progress.loaded) / progress.total))
      : null;
  });

  private readonly complete = computed(() => this.percent() === 100);

  protected readonly words = computed(() => {
    if (this.complete()) {
      return 'Switching on the lamps';
    }
    return this.forCars() ? 'Loading the cars' : 'Loading the hall';
  });

  protected readonly amount = computed(() => {
    const progress = this.progress();
    return progress && this.percent() !== null && !this.complete()
      ? `${megabytes(progress.loaded)} of ${megabytes(progress.total)} MB`
      : null;
  });
}
