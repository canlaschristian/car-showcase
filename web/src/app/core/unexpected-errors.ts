import {
  afterEveryRender,
  DOCUMENT,
  ErrorHandler,
  inject,
  Injectable,
  Injector,
  signal,
} from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Takes every error that nothing else has caught. Most of them leave a page that still works, and some come from
 * programs that a browser adds to every page. But a mistake in a page can keep Angular from drawing it to its end, ever
 * again, or leave no page at all. Then the frame of the page (app.ts) says so.
 */
@Injectable({ providedIn: 'root' })
export class UnexpectedErrors extends ErrorHandler {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private watching = false;

  /** Whether the page is not there, or not whole. */
  readonly stuck = signal(false);

  /** Every one of them, also when Angular cannot draw any more. */
  readonly heard = new Subject<unknown>();

  override handleError(error: unknown): void {
    super.handleError(error);
    this.heard.next(error);
    // The error may come from the middle of a round of drawing, in which a signal that changes starts no new one.
    queueMicrotask(() => {
      this.stuck.set(true);
      this.watch();
    });
  }

  /** A round of drawing that comes to its end takes the word back, before it was seen. */
  private watch(): void {
    if (!this.watching) {
      this.watching = true;
      afterEveryRender(
        { read: () => this.stuck.set(!this.pageIsOpen()) },
        { injector: this.injector },
      );
    }
  }

  /** The router puts a page right behind its outlet. */
  private pageIsOpen(): boolean {
    return this.document.querySelector('router-outlet + *') !== null;
  }
}
