import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { waitingWords } from '../../core/waiting-words';
import { BuildStore, Save } from '../../data/build-store';
import { dayOf } from '../../ui/day';
import { priceText } from '../../ui/price-pipe';

/**
 * What the panel says about a save. The visitor may have changed the car while they waited, or look at it in another
 * view than the one that the link opens.
 */
function wordsOf({ now }: Save, changed: boolean, opens: string | undefined): string {
  switch (now.state) {
    case 'asking':
      return 'Saving your build.';
    case 'saved': {
      const price = priceText(now.build.totalPrice);
      if (changed) {
        return `Saved before your changes, at ${price}.`;
      }
      const saved = `Saved on ${dayOf(now.build.savedAtUtc)} at ${price}.`;
      return opens ? `${saved} The link opens the view ${opens}.` : saved;
    }
    case 'limit':
      return 'Ten saves a minute is the limit. This one follows in a minute.';
    case 'refused':
      return `This build cannot be saved. ${now.why}`;
    case 'gave-up':
      return `${waitingWords(now.state)} Press Save to try again.`;
    default:
      return waitingWords(now.state);
  }
}

/**
 * Says at the end of the panel how a save goes, and gives its short link. Until there is one, it offers the long
 * link, the address of the page, which needs no database.
 */
@Component({
  selector: 'app-save-status',
  template: `
    <!-- It is always there, so that a screen reader notices its first words too. -->
    <p aria-live="polite">
      {{ words() }}
      @if (copied()) {
        <span class="for-screen-readers">The link is copied.</span>
      }
    </p>
    @if (link(); as link) {
      <div class="link">
        <a [href]="link.address" target="_blank">{{ link.words }}</a>
        <button type="button" class="button copy" (click)="copy(link.address)">
          @if (copied()) {
            Copied
          } @else {
            Copy<span class="for-screen-readers"> the link</span>
          }
        </button>
        <button type="button" class="button" aria-label="Close" (click)="close()">×</button>
      </div>
    }
  `,
  styleUrl: './save-status.css',
  host: { '[class.open]': 'link() !== null' },
})
export class SaveStatus {
  protected readonly build = inject(BuildStore);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  /** The view that shows, which the long link opens. */
  readonly view = input<string>();
  /** The visitor closed it, and its button is gone. */
  readonly closed = output();

  /** The last try to put a link on the clipboard. */
  private readonly copying = signal<{ address: string; done: boolean } | null>(null);

  protected readonly link = computed(() => {
    const now = this.build.saving()?.now;
    if (!now) {
      return null;
    }
    const { origin, host } = this.document.location;
    if (now.state === 'saved') {
      const path = `/b/${now.build.shareCode}`;
      return { address: origin + path, words: host + path };
    }
    const page = this.router.createUrlTree(['/cars', this.build.slug(), 'configure'], {
      queryParams: { v: this.view(), o: this.build.link() },
    });
    return {
      address: origin + this.router.serializeUrl(page),
      words: 'The long link works now',
    };
  });

  protected readonly copied = computed(() => this.triedToCopy(true));
  protected readonly words = computed(() => {
    const save = this.build.saving();
    if (!save) {
      return '';
    }
    if (this.triedToCopy(false)) {
      return 'Your browser refused to copy. Hold the link or right-click it.';
    }
    const views = this.build.car()?.views ?? [];
    const other = views.find(({ code }) => code === save.view && code !== this.view());
    return wordsOf(save, this.build.changedSinceSave(), other?.label);
  });

  protected async copy(address: string): Promise<void> {
    let done = true;
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      done = false;
    }
    this.copying.set({ address, done });
  }

  protected close(): void {
    this.build.closeSave();
    this.closed.emit();
  }

  /** Whether the visitor copied the link that shows now, or tried to. */
  private triedToCopy(done: boolean): boolean {
    const tried = this.copying();
    return tried !== null && tried.address === this.link()?.address && tried.done === done;
  }
}
