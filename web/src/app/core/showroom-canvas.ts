import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  PendingTasks,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { Quality, ShowroomEngine } from '../../showroom/contract';
import { NullShowroom } from '../../showroom/null-showroom';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';
import { LoadingScreen } from '../ui/loading-screen';
import { PerfPanel } from './perf-panel';
import { SceneBridge } from './scene-bridge';
import { START_ENGINE } from './showroom-engine';

const levels: readonly string[] = ['high', 'medium', 'low'] satisfies Quality[];

/**
 * The canvas that the 3D engine draws on. It lies behind every page and outlives all of them, so the hall
 * is loaded only once. The engine itself is fetched when the first page asks for the hall.
 */
@Component({
  selector: 'app-showroom-canvas',
  imports: [LoadingScreen, PerfPanel],
  template: `
    <canvas
      #canvas
      role="img"
      aria-label="The hall of the showroom"
      [hidden]="!scene.destination()"
    ></canvas>
    @switch (screen()) {
      @case ('cannot-draw') {
        <p>This browser cannot draw the hall. It needs WebGL 2.</p>
      }
      @case ('failed') {
        <p role="alert">
          The hall did not load.
          <button type="button" (click)="scene.tryAgain()">Try again</button>
        </p>
      }
      @case ('part-failed') {
        <p role="alert" class="notice">
          Part of the showroom did not load.
          <button type="button" (click)="scene.tryAgain()">Try again</button>
        </p>
      }
      @case ('loading') {
        <app-loading-screen [progress]="scene.progress()" />
      }
    }
    @if (measuring() && scene.destination()) {
      <app-perf-panel />
    }
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: center;
    }

    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    p,
    app-loading-screen {
      position: relative;
    }

    p {
      max-width: 30ch;
      margin: 0;
      padding: 0 1.5rem;
      line-height: 1.5;
      text-align: center;
    }

    /* Above the picture, where neither the panel of a page nor the footer lies. */
    .notice {
      position: absolute;
      top: 1rem;
      max-width: none;
      padding: 0.5rem 0.5rem 0.5rem 1rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: rgb(from var(--panel) r g b / 85%);
      font-size: 0.875rem;
    }

    .notice button {
      display: inline-block;
      margin: 0 0 0 0.75rem;
    }

    button {
      display: block;
      margin: 1rem auto 0;
      padding: 0.5rem 1rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: var(--panel);
      color: var(--text);
      font: inherit;
      cursor: pointer;
    }
  `,
})
export class ShowroomCanvas {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly bridge = inject(SceneBridge);
  private readonly startEngine = inject(START_ENGINE);
  private readonly router = inject(Router);
  private readonly tasks = inject(PendingTasks);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  /** True when the engine was started to measure its frames: then the ?perf panel shows what it measured. */
  protected readonly measuring = signal(false);

  private engine: ShowroomEngine | null = null;
  private starting = false;
  private gone = false;

  /** What lies over the canvas while there is no picture. */
  protected readonly screen = computed(() => {
    if (!this.scene.destination()) {
      return 'nothing';
    }
    if (!this.scene.canDraw()) {
      return 'cannot-draw';
    }
    if (this.scene.failed()) {
      // With the hall on the screen, a car or one of its models is missing, or the hall's light: the picture
      // stays in view.
      return this.scene.ready() ? 'part-failed' : 'failed';
    }
    // Without the catalogue nothing loads. The frame of the page says that, with a button of its own.
    return this.scene.ready() || this.catalogue.state() === 'failed' ? 'nothing' : 'loading';
  });

  constructor() {
    afterRenderEffect(() => {
      // "Try again" also asks once more for an engine that did not come.
      this.scene.attempts();
      if (this.scene.destination()) {
        untracked(() => this.start());
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.bridge.detach();
      this.engine?.dispose();
    });
  }

  private start(): void {
    if (this.engine || this.starting) {
      return;
    }
    this.starting = true;
    // "?quality=low" starts the hall on that level, and "?perf" measures it. Both are for tests and for measuring.
    const asked = this.router.parseUrl(this.router.url).queryParamMap;
    const level = asked.get('quality');
    const start = {
      quality: level !== null && levels.includes(level) ? (level as Quality) : undefined,
      measure: asked.has('perf'),
    };
    void this.tasks.run(async () => {
      try {
        const engine = await this.startEngine(this.canvas().nativeElement, start);
        if (this.gone) {
          engine?.dispose();
          return;
        }
        this.scene.canDraw.set(engine !== null);
        // Without WebGL 2 an engine that draws nothing takes its place, and nobody else needs to know.
        this.engine = engine ?? new NullShowroom();
        this.measuring.set(start.measure);
        this.bridge.attach(this.engine);
      } catch {
        this.scene.report({ kind: 'model-failed', detail: 'The 3D engine did not come.' });
      } finally {
        this.starting = false;
      }
    });
  }
}
