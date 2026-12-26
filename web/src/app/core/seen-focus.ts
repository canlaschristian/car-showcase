import { DOCUMENT, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { covers } from './side-panel';

/**
 * Whatever gets the focus can be seen: a list or a panel that lies over it closes. A side panel takes what it covers
 * from the keyboard (GivesWay), but a page can scroll under it, and the list of cars lies over other things in each
 * window.
 */
@Injectable({ providedIn: 'root' })
export class SeenFocus {
  private readonly document = inject(DOCUMENT);

  constructor() {
    fromEvent(this.document, 'focusin')
      .pipe(takeUntilDestroyed())
      .subscribe(({ target }) => this.uncover(target as Element));
  }

  private uncover(focused: Element): void {
    // Not one that opens only then: a panel can lie over the button that opens it.
    const open = [...this.document.querySelectorAll<HTMLElement>('[popover]')].filter(
      (panel) => panel.matches(':popover-open') && !panel.contains(focused),
    );
    if (open.length === 0) {
      return;
    }
    const look = () => {
      const box = focused.getBoundingClientRect();
      for (const panel of open) {
        if (this.document.activeElement === focused && covers(panel.getBoundingClientRect(), box)) {
          panel.hidePopover();
        }
      }
    };
    // Mostly the browser has scrolled to what has the focus by the next picture. Safari does it from a timer, which can
    // come only after that picture, but always before a timer that starts there.
    requestAnimationFrame(() => {
      look();
      setTimeout(look);
    });
  }
}
