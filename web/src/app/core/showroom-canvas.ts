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
import { LostCard } from '../data/lost-card';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { LoadingScreen } from '../ui/loading-screen';
import { PictureScreen } from './picture-screen';
import { PictureWords } from './picture-words';
import { Reload } from './reload';
import { SceneBridge } from './scene-bridge';
import { EngineDidNotStart, START_ENGINE } from './showroom-engine';
import { makeStreetPicture, StreetStill, takeStreetPicture } from './street-still';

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
    '[class.above-the-dial]': "scene.destination()?.at === 'hall' && !scene.opens()",
    '[class.on-the-street]': "scene.destination()?.at === 'entrance'",
    '[style.padding-right.px]': 'scene.covered().right',
    '[style.padding-bottom.px]': 'scene.covered().bottom',
  },
  template: `
    <!-- The browser paints a canvas white whose picture the graphics card has dropped, and no words show on that. -->
    <canvas
      #canvas
      role="img"
      [class.at-car]="atCar()"
      [attr.aria-label]="words.now()"
      [hidden]="!scene.destination() || !scene.canDraw()"
      [style.visibility]="scene.picture() === 'there' ? null : 'hidden'"
    ></canvas>
    <!-- e2e/take-stills.mjs takes the still pictures. -->
    @if (streetPicture(); as picture) {
      <app-street-still
        animate.leave="gone"
        [picture]="picture"
        [words]="standsIn() ? words.now() : ''"
      />
    }
    @if (still(); as slug) {
      <div
        class="still"
        [style.right.px]="scene.covered().right"
        [style.bottom.px]="scene.covered().bottom - scene.covered().top"
      >
        <img [src]="'stills/' + slug + '.webp'" [alt]="words.ofStill(slug)" />
      </div>
    }
    @if (screen.lacks()) {
      <p role="alert" class="notice">
        {{ words.missing() }}
        <button type="button" class="button" (click)="tryAgain()">Try again</button>
      </p>
    }
    @switch (screen.shows()) {
      @case ('cannot-draw') {
        <p [class.notice]="onPhoto()">
          @if (still()) {
            This browser cannot draw in 3D (no WebGL 2). The picture does not follow your choices.
          } @else {
            This browser cannot draw the hall in 3D, which needs WebGL 2. Each car shows a picture
            instead.
          }
        </p>
      }
      @case ('lost') {
        <p role="alert">
          The graphics card has dropped the picture. It should be back in a moment.
        </p>
      }
      @case ('gone') {
        <p role="alert" [class.notice]="onPhoto()">
          There is no 3D picture right now.
          @if (still()) {
            This is a photo of the standard car. Options, prices and sharing work as always.
          } @else {
            Each car shows a photo instead.
          }
          <button type="button" class="button" (click)="beginAnew()">
            Try the 3D picture again
          </button>
        </p>
      }
      @case ('failed') {
        <p role="alert">
          The hall did not load.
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
      /* Its inside is what neither the bar nor a panel covers. */
      padding-top: var(--bar);
      container-type: inline-size;
    }

    /* One finger belongs to the engine, and two enlarge the page as everywhere. At a car they bring the car closer. */
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      touch-action: pinch-zoom;
    }

    canvas.at-car {
      touch-action: none;
    }

    /* The panel lies below the picture there, and a finger that goes up scrolls to it. */
    @media (max-height: 32rem) and (max-width: 39.99rem) {
      canvas.at-car {
        touch-action: pan-y;
      }
    }

    /* The 3D picture below shows the same, so the one melts into the other. */
    app-street-still.gone {
      opacity: 0;
      transition: opacity 0.2s;
    }

    /* A notice and the loading bar can be there together. */
    p,
    app-loading-screen {
      grid-area: 1 / 1;
      position: relative;
    }

    /*
     * In the hall the card about the car ahead and the dial stand on the floor. They take up to 14rem, which in a window
     * with little height is the middle too. At least 7.75rem above them are always free (hall.scss).
     */
    @media (max-height: 36rem) {
      :host(.above-the-dial) {
        grid-template-rows: max(7.75rem, 100% - 14rem);
      }

      /* Below a notice there is room for the bar, but not for its words. */
      :host(.above-the-dial) .notice ~ app-loading-screen {
        --loading-words: none;

        align-self: end;
        margin-bottom: 0.25rem;
      }
    }

    /* The front of the hall stands in the middle of the picture, and the forecourt before it is black. */
    app-loading-screen.below {
      align-self: end;
      margin-bottom: max(5rem, 12dvh);
    }

    /*
     * It fills what no panel covers, and lies under the bar on top. So it goes on below that for as much, and its middle
     * is where the car stands in 3D. The picture has room around the car for what this cuts off.
     */
    .still {
      position: absolute;
      top: 0;
      left: 0;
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

    p {
      max-width: 30ch;
      margin: 0;
      padding: 0 1.5rem;
      line-height: 1.5;
      text-align: center;
    }

    /* Above the picture, where neither the panel of a page nor the last line lies. */
    .notice {
      /* The line about a shared car goes below it (shared-car-line.scss). */
      anchor-name: --picture-notice;
      display: flex;
      align-items: center;
      align-self: start;
      gap: 0.75rem;
      max-width: 38rem;
      margin: 1rem;
      padding: 0.5rem 1rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: rgb(from var(--panel) r g b / 85%);
      font-size: 0.875rem;
    }

    .notice:has(button) {
      padding-right: 0.5rem;
      text-align: start;
    }

    /* As high as a finger needs it, and in a narrow place its words take two lines. */
    button {
      display: block;
      min-height: 2.75rem;
      margin: 1rem auto 0;
      line-height: 1.25;
      white-space: normal;
    }

    .notice button {
      flex: none;
      max-width: 100%;
      margin: 0;
    }

    /*
     * On the street the name of the hall hangs in the middle, close to the top, and reaches 17% of the height to each
     * side. So the notice stands beside it, except in an upright window, which has no room there, and in a very low one,
     * where it would reach down to the words of the page.
     */
    @media (orientation: landscape) and (min-width: 34rem) and (min-height: 19rem) {
      :host(.on-the-street) .notice {
        flex-wrap: wrap;
        justify-self: start;
        max-width: min(50% - 17dvh - 3.5rem, 22rem);
      }
    }

    /* On a phone it keeps closer to the edges and its button takes two lines, so that it hides less of the car. */
    @container (max-width: 34rem) {
      .notice {
        gap: 0.5rem;
        margin: 0.5rem;
        padding-block: 0.375rem;
        padding-left: 0.75rem;
      }

      .notice button {
        max-width: 7.5rem;
        padding-inline: 0.75rem;
        font-size: inherit;
      }
    }

    /* A phone whose page somebody has made twice as large: there the button has a line of its own. */
    @container (max-width: 17rem) {
      p {
        padding-inline: 0.75rem;
        font-size: 0.875rem;
        line-height: 1.25;
      }

      button {
        margin-top: 0.5rem;
      }

      .notice,
      .notice:has(button) {
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.25rem;
        margin: 0.25rem;
        padding: 0.25rem 0.5rem;
        text-align: center;
      }
    }
  `,
})
export class ShowroomCanvas {
  protected readonly scene = inject(SceneStore);
  protected readonly words = inject(PictureWords);
  protected readonly screen = inject(PictureScreen);
  private readonly reload = inject(Reload);
  private readonly bridge = inject(SceneBridge);
  private readonly startEngine = inject(START_ENGINE);
  private readonly preferences = inject(Preferences);
  private readonly lostCard = inject(LostCard);
  private readonly router = inject(Router);
  private readonly tasks = inject(PendingTasks);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private engine: ShowroomEngine | null = null;
  private starting = false;
  private gone = false;

  /** Whether still pictures stand in for the 3D picture, because there is none to wait for. */
  protected readonly standsIn = computed(() =>
    ['gone', 'cannot-draw'].includes(this.screen.shows()),
  );

  private readonly car = computed(() => {
    const place = this.scene.destination();
    return place?.at === 'car' || place?.at === 'configure' ? place.slug : null;
  });

  protected readonly atCar = computed(() => this.car() !== null);

  /** The car that such a picture shows. */
  protected readonly still = computed(() => (this.standsIn() ? this.car() : null));

  /** Whether the picture shows the hall from the street, or will: also while the opening waits there. */
  protected readonly beforeTheHall = computed(
    () => this.scene.destination()?.at === 'entrance' || this.scene.opening(),
  );

  private readonly page = inject(DOCUMENT);
  /** Only whoever has come in from the street has got its still picture. */
  private readonly street = signal<Element | null>(null);
  private readonly anotherStreet = computed(() => makeStreetPicture(this.page));
  /** As long as the 3D picture is not there yet, for whoever has it already, and for everybody when none will come. */
  protected readonly streetPicture = computed(() => {
    if (this.standsIn()) {
      const onTheStreet = this.scene.destination()?.at === 'entrance';
      return onTheStreet ? (this.street() ?? this.anotherStreet()) : null;
    }
    const waits = ['loading', 'nothing'].includes(this.screen.shows());
    return waits && this.beforeTheHall() && !this.scene.ready() ? this.street() : null;
  });

  /** Whether the words about them lie on one. In the hall there is none. */
  protected readonly onPhoto = computed(
    () => this.still() !== null || this.streetPicture() !== null,
  );

  constructor() {
    effect(() => {
      // Until the page knows where the visitor is, the picture stays where index.html has put it.
      if (this.scene.destination() && !untracked(this.street)) {
        this.street.set(takeStreetPicture(this.page));
      }
    });
    effect(() => {
      if (this.scene.picture() === 'gone') {
        untracked(() => this.standIn());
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

  /** Only a new page gets a canvas that the graphics card has not dropped yet. */
  protected beginAnew(): void {
    this.lostCard.onceMore();
    this.reload.now();
  }

  /** There will be no 3D picture any more. As without WebGL 2, an engine that draws nothing takes the place of its own. */
  private standIn(): void {
    const dead = this.engine;
    this.engine = new NullShowroom();
    this.scene.canDraw.set(false);
    this.bridge.attach(this.engine);
    dead?.dispose();
  }

  /** Still pictures take the place of the 3D picture, with the button that tries it again. */
  private didNotStart(why: string): void {
    this.scene.report({ kind: 'engine-failed', detail: `It did not start: ${why}` });
    this.scene.picture.set('gone');
  }

  private start(): void {
    if (this.engine || this.starting) {
      return;
    }
    const cardGaveUp = this.lostCard.times();
    if (cardGaveUp > 1) {
      // Low was too much for it as well. The visitor decides when to try again.
      this.didNotStart('the graphics card gave up twice');
      return;
    }
    this.starting = true;
    // "?quality=low" starts the hall on that level, "?perf" measures it, and "?bench" plays a tour that does. All of
    // them are for tests and for measuring, so the level goes before the one that the visitor has set.
    const asked = this.router.parseUrl(this.router.url).queryParamMap;
    const [perf, bench] = [asked.has('perf'), asked.has('bench')];
    // A graphics card that has given up gets the least to do, whatever was good for this device before.
    const set = cardGaveUp ? 'auto' : this.preferences.quality();
    const quality =
      levels.find((level) => level === asked.get('quality')) ?? (set === 'auto' ? undefined : set);
    if (quality) {
      this.scene.chosenQuality.set(quality);
    }
    const startOn = cardGaveUp ? 'low' : (this.preferences.foundLevel() ?? undefined);
    const start = { quality, startOn, measure: perf || bench };
    void this.tasks.run(async () => {
      try {
        const engine = await this.startEngine(this.canvas().nativeElement, start);
        if (this.gone) {
          engine?.dispose();
          return;
        }
        if (!engine && cardGaveUp) {
          // This browser can draw in 3D. After crashes of its graphics process Chromium refuses it to a site for two
          // minutes, and then the button works again.
          this.didNotStart('no WebGL 2 since the graphics card gave up');
          return;
        }
        this.scene.canDraw.set(engine !== null);
        // Without WebGL 2 an engine that draws nothing takes its place, and nobody else needs to know.
        this.engine = engine ?? new NullShowroom();
        this.scene.measuring.set(perf);
        this.scene.benching.set(bench);
        this.bridge.attach(this.engine);
      } catch (cause) {
        if (cause instanceof EngineDidNotStart) {
          this.didNotStart(cause.message);
          // By itself the page loads again only once: one that stays old would do so again and again.
        } else if (!this.reload.happened && (await this.reload.bringsNewer())) {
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
