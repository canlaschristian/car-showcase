import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { switchMap } from 'rxjs';
import { HallDial } from '../../core/hall-dial';
import { NotFound } from '../../core/not-found';
import { waitingWords } from '../../core/waiting-words';
import { BuildDto } from '../../data/api/models';
import { codesOf } from '../../data/build-link';
import { Opening } from '../../data/build-repository';
import { BuildStore } from '../../data/build-store';
import { CatalogueStore } from '../../data/catalogue-store';
import { SceneStore } from '../../data/scene-store';
import { ShortLinks } from '../../data/short-links';

/**
 * The page of a short link, "/b/7kq2m9xt". It shows the hall while it asks the database for the saved build, which
 * may have to wake up first, and then opens the configurator with it, under the long address.
 */
@Component({
  selector: 'app-saved-build',
  imports: [HallDial, NotFound],
  template: `
    @if (missing(); as missing) {
      <app-not-found>{{ missing.words }}</app-not-found>
    } @else {
      <section aria-labelledby="saved-build">
        <h1 id="saved-build">
          {{ stopped() ? 'This build cannot be opened now' : 'Opening a saved build' }}
        </h1>
        <p aria-live="polite">{{ words() }}</p>
        @if (gaveUp() || tries() > 0) {
          <!-- Not disabled, so that it keeps the focus after a press, but marked as having nothing to do. -->
          <button
            type="button"
            class="button"
            [attr.aria-disabled]="!gaveUp() || null"
            (click)="tryAgain()"
          >
            Try again
          </button>
        }
      </section>
      <app-hall-dial />
    }
    <!-- It is always there, so that a screen reader also reads out that the wait has ended with nothing. -->
    <p class="for-screen-readers" aria-live="polite">{{ missing()?.words }}</p>
  `,
  styleUrl: './saved-build.css',
})
export class SavedBuild {
  private readonly build = inject(BuildStore);
  private readonly links = inject(ShortLinks);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly router = inject(Router);

  /** The share code, from the address. */
  readonly code = input.required<string>();

  /** How often the visitor has asked for another try. */
  protected readonly tries = signal(0);
  private readonly question = computed(() => ({ code: this.code(), tries: this.tries() }));
  protected readonly opening = toSignal<Opening, Opening>(
    toObservable(this.question).pipe(switchMap(({ code }) => this.links.find(code))),
    { initialValue: { state: 'asking' } },
  );

  protected readonly gaveUp = computed(() => this.opening().state === 'gave-up');
  protected readonly stopped = computed(() => this.gaveUp() || this.opening().state === 'used-up');

  protected readonly words = computed(() => {
    const { state } = this.opening();
    switch (state) {
      case 'here':
      case 'unknown':
        return '';
      case 'asking':
        return 'Looking it up.';
      case 'used-up':
        return `${waitingWords(state)} The link works again then.`;
      default:
        return waitingWords(state);
    }
  });

  /** Why the link leads nowhere, for the tab and for the page. Null while it may lead somewhere. */
  protected readonly missing = computed(() => {
    const opening = this.opening();
    if (opening.state === 'unknown') {
      return { tab: 'No saved build', words: 'There is no saved build behind this link' };
    }
    const gone =
      opening.state === 'here' &&
      this.catalogue.state() === 'ready' &&
      !this.catalogue.find(opening.build.carSlug);
    const words = 'The car of this saved build is no longer in the showroom';
    return gone ? { tab: 'No such car', words } : null;
  });

  constructor() {
    const title = inject(Title);
    effect(() => {
      const missing = this.missing();
      this.scene.destination.set(
        missing ? null : { at: 'hall', position: untracked(this.scene.standingInHall) },
      );
      if (missing) {
        title.setTitle(`${missing.tab} · Longhall`);
      }
    });
    effect(() => {
      const opening = this.opening();
      if (opening.state === 'here' && this.catalogue.state() === 'ready' && !this.missing()) {
        untracked(() => this.show(opening.build));
      }
    });
    inject(DestroyRef).onDestroy(() => this.scene.destination.set(null));
  }

  protected tryAgain(): void {
    if (this.gaveUp()) {
      this.tries.update((tries) => tries + 1);
    }
  }

  /** Opens the configurator. The long address takes the place of the short one, so Back leads out of both. */
  private show(build: BuildDto): void {
    this.build.openSaved(build);
    void this.router.navigate(['/cars', build.carSlug, 'configure'], {
      queryParams: { v: build.viewCode, o: codesOf(build) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
