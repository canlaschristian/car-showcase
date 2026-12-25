import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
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
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { LoadingScreen } from '../ui/loading-screen';
import { PictureScreen } from './picture-screen';
import { PictureWords } from './picture-words';
import { Reload } from './reload';
import { SceneBridge } from './scene-bridge';
import { START_ENGINE } from './showroom-engine';
import { StreetStill, takeStreetPicture } from './street-still';

const levels: readonly Quality[] = ['high', 'medium', 'low'];

/**
 * The canvas that the 3D engine draws on. It lies behind every page and outlives all of them, so the hall
 * is loaded only once. The engine itself is fetched when the first page asks for the hall.
 */
@Component({
  selector: 'app-showroom-canvas',
  imports: [LoadingScreen, StreetStill],
  // The hall lies behind every page, outside its main part: a landmark of its own while it shows, so that it is not
  // lost there. The words that take the place of the picture stand in the middle of what no panel covers.
  host: {
    '[attr.role]': "scene.overHall() ? 'region' : null",
    '[attr.aria-label]': "scene.overHall() ? 'Showroom' : null",
    '[style.padding-right.px]': 'scene.covered().right',
    '[style.padding-bottom.px]': 'scene.covered().bottom',
  },
  template: `
    <!-- The browser paints a canvas white whose picture the graphics card has dropped, and no words show on that. -->
    <canvas
      #canvas
      role="img"
      [attr.aria-label]="words.now()"
      [hidden]="!scene.destination() || !scene.canDraw()"
      [style.visibility]="scene.picture() === 'there' ? null : 'hidden'"
    ></canvas>
    @if (streetPicture(); as picture) {
      <app-street-still animate.leave="gone" [picture]="picture" />
    }
    @switch (screen()) {
      @case ('cannot-draw') {
        @if (still(); as slug) {
          <!-- e2e/take-stills.mjs takes the pictures. -->
          <div
            class="still"
            [style.right.px]="scene.covered().right"
            [style.bottom.px]="scene.covered().bottom"
          >
            <img [src]="'stills/' + slug + '.webp'" [alt]="words.ofStill(slug)" />
            <p class="notice">
              This browser cannot draw in 3D (no WebGL 2). The picture does not follow your choices.
            </p>
          </div>
        } @else {
          <p>
            This browser cannot draw the hall in 3D, which needs WebGL 2. Each car shows a picture
            instead.
          </p>
        }
      }
      @case ('lost') {
        <p role="alert">
          The graphics card has dropped the picture. It should be back in a moment.
        </p>
      }
      @case ('gone') {
        <p role="alert">
          The graphics card has dropped the picture, and this browser cannot bring it back.
          <button type="button" class="button" (click)="reload.now()">Reload the page</button>
        </p>
      }
      @case ('failed') {
        <p role="alert">
          The hall did not load.
          <button type="button" class="button" (click)="tryAgain()">Try again</button>
        </p>
      }
      @case ('part-failed') {
        <p role="alert" class="notice">
          Part of the showroom did not load.
          <button type="button" class="button" (click)="tryAgain()">Try again</button>
        </p>
      }
      @case ('loading') {
        <!-- On the street it stands with the words of the page (features/entrance/entrance.ts). -->
        @if (scene.destination()?.at !== 'entrance') {
          <app-loading-screen
            [class.below]="beforeTheHall()"
            [progress]="scene.progress()"
            [forCars]="scene.ready()"
          />
        }
      }
    }
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      box-sizing: border-box;
      display: grid;
      place-items: center;
    }

    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    /* The 3D picture below shows the same, so the one melts into the other. */
    app-street-still.gone {
      opacity: 0;
      transition: opacity 0.2s;
    }

    p,
    app-loading-screen {
      position: relative;
    }

    /* The front of the hall stands in the middle of the picture, and the forecourt before it is black. */
    app-loading-screen.below {
      align-self: end;
      margin-bottom: max(5rem, 12dvh);
    }

    /* It fills what no panel covers. The picture has room around the car for what this cuts off. */
    .still {
      position: absolute;
      top: 0;
      left: 0;
      display: grid;
      justify-items: center;
      container-type: size;
    }

    .still img {
      position: absolute;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    /* On an upright tablet it would cut off the car. */
    @container (aspect-ratio < 1.05) {
      .still img {
        object-fit: contain;
      }
    }

    .still .notice {
      margin: 0 1rem;
      padding: 0.5rem 1rem;
    }

    p {
      max-width: 30ch;
      margin: 0;
      padding: 0 1.5rem;
      line-height: 1.5;
      text-align: center;
    }

    /* Above the picture, where neither the panel of a page nor the last line lies. */
    .notice {
      position: absolute;
      top: calc(var(--bar) + 1rem);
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
    }
  `,
})
export class ShowroomCanvas {
  protected readonly scene = inject(SceneStore);
  protected readonly reload = inject(Reload);
  protected readonly words = inject(PictureWords);
  protected readonly screen = inject(PictureScreen).shows;
  private readonly bridge = inject(SceneBridge);
  private readonly startEngine = inject(START_ENGINE);
  private readonly preferences = inject(Preferences);
  private readonly router = inject(Router);
  private readonly tasks = inject(PendingTasks);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private engine: ShowroomEngine | null = null;
  private starting = false;
  private gone = false;

  /** The car whose still picture stands in for the hall, where the browser cannot draw it. */
  protected readonly still = computed(() => {
    const place = this.scene.destination();
    return place?.at === 'car' || place?.at === 'configure' ? place.slug : null;
  });

  /** Whether the picture shows the hall from the street, or will: also while the opening waits there. */
  protected readonly beforeTheHall = computed(
    () => this.scene.destination()?.at === 'entrance' || this.scene.opening(),
  );

  /** Only whoever has come in from the street has got its still picture. */
  private readonly street = signal<Element | null>(null);
  /** The same, as long as it takes the place of a 3D picture that is not there yet. */
  protected readonly streetPicture = computed(() => {
    const waits = this.screen() === 'loading' || this.screen() === 'nothing';
    return waits && this.beforeTheHall() && !this.scene.ready() ? this.street() : null;
  });

  constructor() {
    const page = inject(DOCUMENT);
    effect(() => {
      // Until the page knows where the visitor is, the picture stays where index.html has put it.
      if (this.scene.destination() && !untracked(this.street)) {
        this.street.set(takeStreetPicture(page));
      }
    });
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

  protected async tryAgain(): Promise<void> {
    if (await this.reload.bringsNewer()) {
      this.reload.now();
    } else {
      this.scene.tryAgain();
    }
  }

  private start(): void {
    if (this.engine || this.starting) {
      return;
    }
    this.starting = true;
    // "?quality=low" starts the hall on that level, "?perf" measures it, and "?bench" plays a tour that does. All of
    // them are for tests and for measuring, so the level goes before the one that the visitor has set.
    const asked = this.router.parseUrl(this.router.url).queryParamMap;
    const [perf, bench] = [asked.has('perf'), asked.has('bench')];
    const set = this.preferences.quality();
    const quality =
      levels.find((level) => level === asked.get('quality')) ?? (set === 'auto' ? undefined : set);
    if (quality) {
      this.scene.chosenQuality.set(quality);
    }
    const startOn = this.preferences.foundLevel() ?? undefined;
    const start = { quality, startOn, measure: perf || bench };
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
        this.scene.measuring.set(perf);
        this.scene.benching.set(bench);
        this.bridge.attach(this.engine);
      } catch (cause) {
        // By itself the page does so only once: one that stays old would load again and again.
        if (!this.reload.happened && (await this.reload.bringsNewer())) {
          this.reload.now();
        } else {
          this.scene.report({ kind: 'engine-failed', detail: `It did not come: ${cause}` });
        }
      } finally {
        this.starting = false;
      }
    });
  }
}
