import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MARKS, Quality } from '../../showroom/contract';
import { CatalogueStore } from '../data/catalogue-store';
import { DeveloperTools } from '../data/developer-tools';
import { PAGE_COMMIT } from '../data/page-commit';
import { SceneStore } from '../data/scene-store';
import { benchReport } from './bench-report';
import { BenchRun, Stop, tourOf } from './bench-tour';

/** What this device says about itself, in lines for the report: its graphics card and its browser. */
export const DEVICE = new InjectionToken<() => readonly string[]>('DEVICE', {
  providedIn: 'root',
  factory: () => () => [graphicsCard(), navigator.userAgent],
});

function graphicsCard(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) {
    return 'No graphics card';
  }
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(names?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/**
 * When the first words of this page showed, which on the street are the headline, and how much had come over the line
 * by then. Almost nothing means that this browser had the page from an earlier visit. Empty where a browser cannot tell.
 */
function firstWords(): readonly string[] {
  const [words] = performance.getEntriesByName('first-contentful-paint');
  if (!words) {
    return [];
  }
  const files = ['navigation', 'resource'].flatMap(
    (type) => performance.getEntriesByType(type) as PerformanceResourceTiming[],
  );
  const loaded = files
    .filter(({ responseEnd }) => responseEnd <= words.startTime)
    .reduce((sum, { transferSize }) => sum + transferSize, 0);
  return [
    `First words after ${(words.startTime / 1000).toFixed(1)} s, ` +
      `with ${(loaded / 1e6).toFixed(2)} MB loaded until then`,
  ];
}

/**
 * When the 3D picture showed for the first time, and how much of that the browser needed after the last file, to get
 * everything ready for the graphics card. Empty where a visit began without it.
 */
function hallShown(): readonly string[] {
  const [files, shown] = [MARKS.files, MARKS.shown].map(
    (name) => performance.getEntriesByName(name)[0]?.startTime,
  );
  const seconds = (ms: number) => (ms / 1000).toFixed(2);
  return files === undefined || shown === undefined
    ? []
    : [
        `Hall shown after ${seconds(shown)} s, ${seconds(shown - files)} s after the last file it needs`,
      ];
}

const LEVELS: readonly { code: Quality; name: string }[] = [
  { code: 'high', name: 'High' },
  { code: 'medium', name: 'Medium' },
  { code: 'low', name: 'Low' },
];

/**
 * The tour of "?bench" (section 3.6 of PLAN.md). It leads the visitor from the street through the opening to every
 * view of every car by their addresses, as a click would, while the engine draws frame after frame. At the end it
 * shows what the frames took, to be copied into docs/performance.md.
 */
@Component({
  selector: 'app-bench',
  template: `
    <section aria-label="Bench">
      @if (report(); as text) {
        <pre>{{ text }}</pre>
        <div>
          <button type="button" class="button" (click)="copy(text)">{{ copyLabel() }}</button>
          @for (level of levels; track level.code) {
            <a class="button" [href]="'/?bench&quality=' + level.code">Again on {{ level.name }}</a>
          }
        </div>
      } @else {
        <p>{{ progress() }}</p>
      }
    </section>
  `,
  styles: `
    /* The frame of the page puts it after the footer, so that the browser draws it over all of the page. */
    :host {
      position: fixed;
      top: calc(var(--bar) + 1rem);
      right: 1rem;
      max-width: calc(100% - 2rem);
      max-height: calc(100% - var(--bar) - 2rem);
      overflow-y: auto;
    }

    section {
      padding: 0.5rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: var(--panel);
      font-size: 0.75rem;
    }

    p {
      margin: 0;
    }

    /* The table fits an upright phone. Only the long lines around it break. */
    pre {
      margin: 0 0 0.75rem;
      font-family: ui-monospace, Consolas, monospace;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    div {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
})
export class Bench {
  private readonly scene = inject(SceneStore);
  private readonly tools = inject(DeveloperTools);
  private readonly catalogue = inject(CatalogueStore);
  private readonly router = inject(Router);
  private readonly commit = inject(PAGE_COMMIT);
  private readonly device = inject(DEVICE);

  protected readonly levels = LEVELS;
  private run: BenchRun | null = null;
  /** The names of the levels that the frames were drawn on, one after another. */
  private readonly ranOn: string[] = [];
  private screenLock: Promise<WakeLockSentinel | null> | null = null;

  /** Where the tour is, from 1, and of how many stops. */
  private readonly at = signal<{ stop: Stop; number: number; of: number } | null>(null);
  protected readonly progress = computed(() => {
    const at = this.at();
    return at ? `Bench, ${at.number} of ${at.of}: ${at.stop.name}` : 'Bench';
  });
  /** Empty until the tour is over. */
  protected readonly report = signal<string | null>(null);
  protected readonly copyLabel = signal('Copy');

  constructor() {
    effect(() => {
      if (this.catalogue.state() === 'ready' && !this.run) {
        untracked(() => this.begin());
      }
    });
    this.tools.frames.pipe(takeUntilDestroyed()).subscribe((frame) => {
      const { run } = this;
      if (!run || run.over) {
        return;
      }
      const level = LEVELS.find(({ code }) => code === this.scene.quality());
      if (level && level.name !== this.ranOn.at(-1)) {
        this.ranOn.push(level.name);
      }
      // Read in every frame, and not when the page looks for changes: by then the tour may be at the next stop.
      const second = this.tools.measured();
      if (second) {
        run.addSecond(second);
      }
      const next = run.add(frame, this.scene.arrived());
      if (next) {
        this.goTo(next);
      } else if (run.over) {
        this.end(run);
      }
    });
    inject(DestroyRef).onDestroy(() => this.letScreenSleep());
  }

  private begin(): void {
    this.run = new BenchRun(tourOf(this.catalogue.cars()));
    this.keepScreenOn();
    this.goTo(this.run.stops[0]);
  }

  private goTo(stop: Stop): void {
    const stops = this.run!.stops;
    this.at.set({ stop, number: stops.indexOf(stop) + 1, of: stops.length });
    // Without a step in the history for each stop: Back leads to where the visitor came from.
    void this.router.navigateByUrl(stop.address, { replaceUrl: true });
  }

  private end(run: BenchRun): void {
    this.letScreenSleep();
    const pixels = this.tools.measured()?.pixels;
    // As in "2026-12-23 22:41", in the time of this device.
    const now = new Date().toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });
    this.report.set(
      benchReport(run.results(), [
        `Longhall bench, ${now}, commit ${this.commit}`,
        `${this.ranOn.join(', then ') || 'No level'}, ` +
          `${pixels?.width ?? 0} × ${pixels?.height ?? 0} pixels ` +
          `on a page of ${innerWidth} × ${innerHeight} at ${devicePixelRatio}` +
          (this.scene.moveStyle() === 'cut' ? ', with less motion' : ''),
        ...this.device(),
        ...firstWords(),
        ...hallShown(),
      ]),
    );
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copyLabel.set('Copied');
    } catch {
      this.copyLabel.set('Refused: select the text');
    }
  }

  /** A phone would turn its screen off after half a minute without a touch. Not every browser can be asked. */
  private keepScreenOn(): void {
    this.screenLock = Promise.resolve(navigator.wakeLock?.request('screen') ?? null).catch(
      () => null,
    );
  }

  private letScreenSleep(): void {
    void this.screenLock?.then((lock) => lock?.release());
    this.screenLock = null;
  }
}
