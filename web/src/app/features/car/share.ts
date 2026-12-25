import { DOCUMENT } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Notes } from '../../core/notes';
import { SidePanel, SidePanels } from '../../core/side-panel';
import { isWaiting } from '../../data/ask-until-answered';
import { Saving } from '../../data/build-repository';
import { BuildStore } from '../../data/build-store';
import { smallCarPicture } from '../../data/car-pictures';
import { CatalogueStore } from '../../data/catalogue-store';
import { wordsOf } from '../../data/choices';
import { ShortLinks } from '../../data/short-links';
import { CopyWords } from '../../ui/copy-words';
import { dayOf, nextMonth } from '../../ui/day';
import { Icon } from '../../ui/icon';
import { PricePipe, priceText } from '../../ui/price-pipe';
import { AtTheCar } from './at-the-car';

/** So long a button says that it has copied something, in milliseconds. */
const SAYS_COPIED = 2500;

/**
 * Gives the visitor a link to the car as they have made it. The long one holds every option, so it is there at once and
 * works without the database. A short one is a row in the database, which sleeps when nobody needs it: that is why the
 * page makes one only for somebody who asks.
 */
@Component({
  selector: 'app-share',
  imports: [RouterLink, SidePanel, CopyWords, Icon, PricePipe],
  template: `
    @if (at.car(); as car) {
      <app-side-panel id="share" [heading]="'Share this ' + car.card.model">
        <div class="long">
          <p class="what">
            {{ made() }}<br />
            <!-- That of today, which whoever opens the long link sees. -->
            <span class="quiet">&ngsp;{{ price() | price }}</span>
          </p>
          <div class="ways">
            <button type="button" class="button main" (click)="copy(long())">
              <app-copy-words [done]="copied() === long()">Copy link</app-copy-words>
            </button>
            @if (sends) {
              <button type="button" class="button" (click)="send()">
                <app-icon name="share" />Send with…
              </button>
            }
          </div>
          <!-- Whoever holds it or right-clicks it can copy it, too. Its options are nothing to read out. -->
          <a class="address" target="_blank" [href]="long()"
            >{{ start() }}<span aria-hidden="true">{{ rest() }}</span></a
          >
          <p class="state">
            <app-icon [name]="refused() ? 'about' : 'tick'" /><span>{{
              refused() ? REFUSED : 'It works at once, for you and for whoever opens it.'
            }}</span>
          </p>
        </div>

        <div class="short">
          <!-- One button from the wish to the link, so that the focus stays on it. -->
          <button
            type="button"
            class="button"
            [attr.aria-disabled]="hasNothingToDo() || null"
            (click)="copyOrMake()"
          >
            @if (short(); as short) {
              <app-copy-words [done]="copied() === short.address">Copy short link</app-copy-words>
            } @else {
              @if (waits()) {
                <app-icon class="turns" name="wait" />
              }
              {{ now()?.state === 'gave-up' ? 'Try again' : 'Make a short link' }}
            }
          </button>
          <p>
            @if (short(); as short) {
              <a [href]="short.address" target="_blank">{{ short.words }}</a>&ngsp;
              <span class="quiet">{{ short.keeps }} Whoever opens it may wait two minutes.</span>
            } @else if (now(); as now) {
              {{ wordsAbout(now) }}
            } @else {
              <span class="quiet"
                >It keeps today's price in a database that sleeps. Making it and opening it can take
                two minutes.</span
              >
            }
          </p>
        </div>

        @if (others().length > 0) {
          <div class="others">
            <h3>Your short links</h3>
            <ul>
              @for (each of others(); track each.key) {
                <li>
                  <img alt="" width="192" height="112" loading="lazy" [src]="each.picture" />
                  <p>
                    @if (each.path) {
                      <a [routerLink]="each.path">{{ each.name }}</a>
                    } @else {
                      <strong>{{ each.name }}</strong>
                    }
                    <span class="quiet">&ngsp;{{ each.words }}</span>
                  </p>
                  @if (each.path) {
                    @let address = origin + each.path;
                    <button
                      type="button"
                      class="button quiet icon"
                      [attr.aria-label]="'Copy the short link of the ' + each.name"
                      [title]="copied() === address ? 'Copied' : 'Copy'"
                      (click)="copy(address)"
                    >
                      <app-icon [name]="copied() === address ? 'tick' : 'copy'" />
                    </button>
                  }
                </li>
              }
            </ul>
          </div>
        }

        <p class="kept quiet">
          This browser keeps your cars as you made them. No account, and nothing about you is
          stored.
        </p>
        <!-- It is always there, so that a screen reader notices its first words too. -->
        <p class="for-screen-readers" role="status">{{ says() }}</p>
      </app-side-panel>
    }
  `,
  styleUrl: './share.scss',
})
export class Share {
  protected readonly at = inject(AtTheCar);
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly links = inject(ShortLinks);
  private readonly notes = inject(Notes);
  private readonly panels = inject(SidePanels);
  private readonly router = inject(Router);
  private readonly location = inject(DOCUMENT).location;

  protected readonly REFUSED = 'Your browser refused to copy. Hold the link or right-click it.';
  protected readonly origin = this.location.origin;
  /** A phone has a list of people and apps of its own. A computer has one too, but nobody looks for it there. */
  protected readonly sends = 'share' in navigator && matchMedia('(hover: none)').matches;

  /** The address that the page has put on the clipboard a moment ago. */
  protected readonly copied = signal<string | null>(null);
  protected readonly refused = signal(false);

  private readonly choices = computed(() => this.build.choicesFor(this.at.slug()));
  /** What the car has: its paint, and everything that is not as it comes. */
  protected readonly made = computed(() =>
    this.choices()
      .filter(({ option }, index) => index === 0 || !option.isDefault)
      .map((choice, index) => (index === 0 ? wordsOf(choice) : inTheMiddle(wordsOf(choice))))
      .join(', '),
  );
  protected readonly price = computed(() => this.build.priceFor(this.at.slug()));

  protected readonly long = computed(() => {
    const page = this.router.createUrlTree(['/cars', this.at.slug(), 'configure'], {
      queryParams: { v: this.at.viewToShare(), o: this.build.link() },
    });
    return this.origin + this.router.serializeUrl(page);
  });
  /** As people write an address. */
  private readonly written = computed(() => this.long().replace(/^\w+:\/\//, ''));
  protected readonly start = computed(() => this.written().replace(/\?.*/, ''));
  protected readonly rest = computed(() => this.written().slice(this.start().length));

  private readonly link = computed(() => this.build.shortLinkIn(this.at.viewToShare()));
  /** What is known about the short link of the car that shows. Empty until somebody asks for one. */
  protected readonly now = computed(() => this.link()?.now ?? null);
  protected readonly waits = computed(() => {
    const now = this.now();
    return now !== null && isWaiting(now);
  });
  protected readonly hasNothingToDo = computed(() => {
    const state = this.now()?.state;
    return this.waits() || state === 'refused' || state === 'used-up';
  });
  protected readonly short = computed(() => {
    const now = this.now();
    if (now?.state !== 'saved') {
      return null;
    }
    const { shareCode, totalPrice, savedAtUtc } = now.build;
    const isOld = totalPrice !== this.price();
    return {
      address: `${this.origin}/b/${shareCode}`,
      words: `${this.location.host}/b/${shareCode}`,
      keeps: isOld ? `It keeps the price of ${dayOf(savedAtUtc)}, ${priceText(totalPrice)}.` : '',
    };
  });

  /** The other short links, also those that are on their way. */
  protected readonly others = computed(() =>
    this.links.all().flatMap(({ slug, view, codes, now }) => {
      const card = this.catalogue.find(slug)?.card;
      const build = now.state === 'saved' ? now.build : null;
      const shown = this.now();
      const isHere = build
        ? shown?.state === 'saved' && shown.build.shareCode === build.shareCode
        : now === shown;
      if (!card || isHere) {
        return [];
      }
      return {
        key: build?.shareCode ?? `${slug} ${view} ${codes}`,
        name: `${card.make} ${card.model}`,
        picture: smallCarPicture(slug, codes.split('.')[0]),
        path: build && `/b/${build.shareCode}`,
        words: build ? `${priceText(build.totalPrice)}, ${dayOf(build.savedAtUtc)}` : 'On its way',
      };
    }),
  );

  /** For a screen reader. */
  protected readonly says = computed(() => {
    if (this.refused()) {
      return this.REFUSED;
    }
    if (this.copied()) {
      return 'Copied.';
    }
    const [now, short] = [this.now(), this.short()];
    return short ? `The short link is ${short.words}.` : now ? this.wordsAbout(now) : '';
  });

  constructor() {
    effect(() => {
      // Whoever sees the panel sees how it has ended.
      if (this.links.news() && this.panels.open() === 'share') {
        untracked(() => this.links.haveReadNews());
      }
    });
  }

  protected async copy(address: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      this.refused.set(true);
      return;
    }
    this.refused.set(false);
    this.copied.set(address);
    this.notes.linkShared();
    setTimeout(() => this.copied.update((now) => (now === address ? null : now)), SAYS_COPIED);
  }

  protected async send(): Promise<void> {
    const { make, model } = this.at.car()!.card;
    const paint = this.choices()[0]?.option.label;
    try {
      await navigator.share({ title: `${make} ${model} in ${paint}`, url: this.long() });
      this.notes.linkShared();
    } catch {
      // The visitor has closed the list. The link stays.
    }
  }

  protected copyOrMake(): void {
    const short = this.short();
    if (short) {
      void this.copy(short.address);
    } else if (!this.hasNothingToDo()) {
      this.build.makeShortLink(this.at.viewToShare());
    }
  }

  /** What it waits for, or why there is none. */
  protected wordsAbout(now: Saving): string {
    switch (now.state) {
      case 'asking':
        return 'The short link is on its way.';
      case 'waking':
      case 'database-waking':
        return 'The short link is on its way. That can take two minutes. You may close this: it will be here.';
      case 'unreachable':
        return 'The database does not answer yet. Trying again.';
      case 'limit':
        return 'Ten short links a minute is the limit. This one follows in a minute.';
      case 'refused':
        return `This car cannot be saved. ${now.why}`;
      case 'used-up':
        return `Short links are back on ${nextMonth()}, when the free database opens again. The long link works.`;
      case 'gave-up':
        return 'Short links do not work at the moment. Your long link does.';
      case 'saved':
        return '';
    }
  }
}

/** Words that begin a sentence, as they stand in the middle of one. A name such as "BBS" stays as it is. */
const inTheMiddle = (words: string): string =>
  words.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());
