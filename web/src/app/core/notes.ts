import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, fromEvent, take } from 'rxjs';
import type { Note } from '../../../worker/note';
import { MARKS } from '../../showroom/contract';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { DeveloperTools } from '../data/developer-tools';
import { Place } from '../data/place';
import { Problem, SceneStore } from '../data/scene-store';
import { ShortLinks } from '../data/short-links';
import { Visits } from '../data/visits';
import { CAR_OPTIONS, CurrentPage } from './current-page';
import { UnexpectedErrors } from './unexpected-errors';

type Shown = Extract<Note, { kind: 'shown' }>;
type Step = Exclude<Note['kind'], 'shown' | 'failed'>;
type Failure = Extract<Note, { kind: 'failed' }>['failure'];

/** Where a visit began, by the path of its first page (app.routes.ts). Every other page has no hall. */
const PLACES: Readonly<Record<string, Shown['place']>> = {
  '': 'street',
  hall: 'hall',
  'cars/:slug': 'car',
  'cars/:slug/configure': 'configure',
  'b/:code': 'link',
  // At a car the visitor waits for the same: the hall and this car.
  'about/rows': 'car',
};

const FAILURES: Readonly<Record<Problem['kind'], Failure>> = {
  'engine-failed': 'engine',
  'model-failed': 'model',
  'missing-target': 'part',
  flaw: 'flaw',
  'context-lost': 'card-lost',
  'context-gone': 'card-gone',
};

/** Of the words about a failure. The Worker takes a note of 1 KB, and a letter can need six of its bytes. */
const MOST_CHARACTERS = 160;

/**
 * The computer of whoever works on this site. A name below "localhost" leads there too, and is left out on purpose:
 * under visited.localhost a browser test finds a page that sends its notes (e2e/notes.spec.ts). No visitor gets there by
 * accident, because for them it is their own computer, on which this site does not run.
 */
const OWN_COMPUTER = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Tells the Worker about this visit in a few short notes (worker/note.ts): that the first picture stood, the first step
 * of each kind that the visitor takes from there, and the first failure of each kind. A visit is one load of the page.
 * This listens to what the page knows anyway, so no page needs a line for it. Only main.ts starts it.
 *
 * The notes do not say who it was, and the browser keeps nothing for them (ADR 22). Whoever asks not to be tracked is
 * in no count. What fails is told for them too: it says nothing about a person, and some browsers ask this for
 * everybody, so that nobody would hear of their failures otherwise.
 */
@Injectable({ providedIn: 'root' })
export class Notes {
  private readonly scene = inject(SceneStore);
  private readonly destination = inject(Place).now;
  private readonly tools = inject(DeveloperTools);
  private readonly build = inject(BuildStore);
  private readonly links = inject(ShortLinks);
  private readonly catalogue = inject(CatalogueStore);
  private readonly errors = inject(UnexpectedErrors);
  private readonly page = inject(CurrentPage).now;
  private readonly router = inject(Router);
  private readonly visits = inject(Visits);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** Whether the first picture is still on its way. Nothing is sent meanwhile that could hold it up. */
  private readonly loading = computed(() => {
    const { scene } = this;
    const mayCome = scene.canDraw() && !scene.failed();
    return (
      this.destination() !== null &&
      !scene.ready() &&
      mayCome &&
      this.catalogue.state() !== 'failed'
    );
  });
  /**
   * Whether it has stood, also when the graphics card has given up since. Without it a visit does not count, and only
   * its failures are told.
   */
  private readonly stood = linkedSignal<boolean, boolean>({
    source: () => this.scene.ready() && this.scene.canDraw(),
    computation: (stands, before) => stands || before?.value === true,
  });
  private readonly shared = signal(false);

  private place: Shown['place'] = 'page';
  /** Whether the visitor was at another tab before the first picture. A browser draws nothing there. */
  private lookedAway = false;
  private readonly written = new Set<Step | Failure | 'shown'>();
  private readonly waiting: Note[] = [];
  private asked = false;

  start(): void {
    if (navigator.webdriver || OWN_COMPUTER.includes(location.hostname)) {
      return;
    }
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() => {
        const { routeConfig } = this.router.routerState.snapshot.root.firstChild ?? {};
        this.place = PLACES[routeConfig?.path ?? '**'] ?? 'page';
      });
    this.lookedAway = document.hidden;
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.hidden),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.lookedAway = true;
        // They may never come back.
        this.send();
      });
    if (!asksNotToBeTracked()) {
      this.countSteps();
    }
    this.watchFailures();
    this.follow(() => {
      if (!this.loading()) {
        this.sendSoon();
      }
    });
  }

  /** For whatever copies or sends the link to a car. */
  linkShared(): void {
    this.shared.set(true);
  }

  private countSteps(): void {
    // Read now, because the hall remembers this visit too, as soon as the visitor stands in it.
    const before = this.visits.beenInTheHall();
    this.follow(() => {
      const level = this.scene.quality();
      if (this.stood() && level) {
        this.write({ kind: 'shown', ...this.times(), place: this.place, level, before });
      }
    });
    const steps: readonly (readonly [Step, () => boolean])[] = [
      ['configure', () => this.page()?.kind === CAR_OPTIONS],
      ['chosen', this.build.hasChosen],
      ['saved', this.links.hasMadeOne],
      ['shared', this.shared],
    ];
    for (const [kind, taken] of steps) {
      this.follow(() => {
        if (this.stood() && taken()) {
          this.write({ kind });
        }
      });
    }
  }

  private watchFailures(): void {
    this.follow(() => {
      for (const { kind, detail } of this.scene.problems()) {
        this.fail(FAILURES[kind], detail);
      }
    });
    this.follow(() => {
      // An engine that did not start or gave up has told why.
      if (!this.scene.canDraw() && this.scene.picture() !== 'gone') {
        this.fail('webgl', '');
      }
    });
    this.follow(() => {
      const cause = this.catalogue.cause();
      if (cause) {
        this.fail('catalogue', wordsOf(cause));
      }
    });
    this.errors.heard
      .pipe(filter(isOurs), takeUntilDestroyed(this.destroyRef))
      .subscribe((error) => this.fail('page', wordsOf(error)));
  }

  private follow(signals: () => void): void {
    effect(signals, { injector: this.injector });
  }

  /**
   * In seconds, to one tenth. Empty for a visit that began without the hall or in a tab that nobody saw, because its
   * times would say nothing about the way to the visitor.
   */
  private times(): Pick<Shown, 'filesAfter' | 'shownAfter'> {
    const [files, shown] = [MARKS.files, MARKS.shown].map(
      (name) => performance.getEntriesByName(name)[0]?.startTime,
    );
    if (this.place === 'page' || this.lookedAway || files === undefined || shown === undefined) {
      return {};
    }
    const seconds = (ms: number) => Math.round(ms / 100) / 10;
    return { filesAfter: seconds(files), shownAfter: seconds(shown) };
  }

  private fail(failure: Failure, detail: string): void {
    this.write({ kind: 'failed', failure, detail: detail.slice(0, MOST_CHARACTERS) });
  }

  /** Only the first of each kind. */
  private write(note: Note): void {
    const kind = note.kind === 'failed' ? note.failure : note.kind;
    if (!this.written.has(kind)) {
      this.written.add(kind);
      this.waiting.push(note);
      if (!this.loading()) {
        this.sendSoon();
      }
    }
  }

  private sendSoon(): void {
    if (this.waiting.length > 0 && !this.asked) {
      this.asked = true;
      whenIdle(() => {
        this.asked = false;
        this.send();
      });
    }
  }

  private send(): void {
    const notes = this.waiting.splice(0);
    if (this.tools.measuring() || this.tools.benching()) {
      return;
    }
    for (const note of notes) {
      try {
        navigator.sendBeacon('/note', JSON.stringify(note));
      } catch {
        // That a browser cannot do it, or refuses to, is no concern of the visitor's.
      }
    }
  }
}

function asksNotToBeTracked(): boolean {
  // Not in every browser, and TypeScript does not know it.
  const { globalPrivacyControl } = navigator as { globalPrivacyControl?: boolean };
  return navigator.doNotTrack === '1' || globalPrivacyControl === true;
}

/** Safari cannot be asked for an idle moment, so a second has to do. */
function whenIdle(work: () => void): void {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(work, { timeout: 5000 });
  } else {
    setTimeout(work, 1000);
  }
}

/**
 * A browser adds programs of others to a page, and their mistakes end up here as well. Such a program names itself in
 * the stack. And what a browser tells without an error is a remark of its own, or comes from a program that it hides.
 */
function isOurs(error: unknown): boolean {
  const { stack, cause } = (error ?? {}) as Partial<Error>;
  return !/-extension:\/\//.test(stack ?? '') && !(cause instanceof ErrorEvent);
}

/** Where in the program it went wrong, as the build has its files and lines, and what. */
function wordsOf(error: unknown): string {
  const { name, message, stack } = (error ?? {}) as Partial<Error>;
  const place = /[\w-]+\.js:\d+:\d+/.exec(stack ?? '');
  return `${place ? `${place[0]}: ` : ''}${message ? `${name}: ${message}` : error}`;
}
