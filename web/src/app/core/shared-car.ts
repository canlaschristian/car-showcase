import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { codesOf } from '../data/build-link';
import { Opening } from '../data/build-repository';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { OwnCars } from '../data/own-cars';
import { ShortLinks } from '../data/short-links';
import { CurrentPage, SHORT_LINK } from './current-page';

/** A short link that the visitor has opened. */
interface Asked {
  /** What the address says behind "/b/". */
  code: string;
  /** Since when its car has been on its way, as Date.now() tells it. */
  since: number;
  now: Opening;
}

/**
 * The car behind a short link: one that somebody has made for the visitor. It can take two minutes to come, while the
 * database wakes up, and it comes also while the visitor looks around. On the page of the link it opens by itself. On
 * every other page a line says that it is here (shared-car-line.ts).
 */
@Injectable({ providedIn: 'root' })
export class SharedCar {
  private readonly links = inject(ShortLinks);
  private readonly own = inject(OwnCars);
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly router = inject(Router);
  private readonly page = inject(CurrentPage);

  private readonly asked = signal<Asked | null>(null);
  private question = Subscription.EMPTY;
  private readonly hasOpened = signal(false);

  /** The link whose car is on its way, or has come and waits to be opened. */
  readonly code = computed(() => this.asked()?.code ?? null);
  readonly since = computed(() => this.asked()?.since ?? null);

  /** What is known about its car. Empty without one. */
  readonly state = computed(() => {
    const now = this.asked()?.now;
    if (now?.state !== 'here') {
      return now?.state ?? null;
    }
    if (this.catalogue.state() !== 'ready') {
      return 'asking';
    }
    return this.catalogue.find(now.build.carSlug) ? 'here' : 'car-gone';
  });

  /**
   * Whether the page shows a car as somebody else has made it, since it has opened: until the visitor changes something
   * or goes to another page.
   */
  readonly isOpen = computed(() => this.hasOpened() && this.build.saved() !== null);

  constructor() {
    this.page.changed.pipe(takeUntilDestroyed()).subscribe(({ before, now }) => {
      if (before?.kind !== now.kind || before.slug !== now.slug) {
        this.hasOpened.set(false);
      }
    });
  }

  /** Asks for the car behind a link. One that is on its way already goes on. */
  ask(code: string): void {
    if (this.asked()?.code !== code) {
      this.begin(code);
    }
  }

  askAgain(): void {
    const code = this.code();
    if (code) {
      this.begin(code);
    }
  }

  /** Shows it with all its options, under its long address. That one takes the place of the short link. */
  async open(): Promise<void> {
    const now = this.asked()?.now;
    if (now?.state !== 'here') {
      return;
    }
    const { build } = now;
    const isOwn = this.own.links().some(({ shareCode }) => shareCode === build.shareCode);
    this.asked.set(null);
    this.build.openSaved(build);
    await this.router.navigate(['/cars', build.carSlug, 'configure'], {
      queryParams: { v: build.viewCode, o: codesOf(build), part: null },
      queryParamsHandling: 'merge',
      replaceUrl: this.page.now()?.kind === SHORT_LINK,
    });
    this.hasOpened.set(!isOwn);
  }

  private begin(code: string): void {
    this.question.unsubscribe();
    this.asked.set({ code, since: Date.now(), now: { state: 'asking' } });
    this.question = this.links
      .find(code)
      .subscribe((now) => this.asked.update((asked) => asked && { ...asked, now }));
  }
}
